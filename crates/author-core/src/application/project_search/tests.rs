use serde_json::{Value, json};
use tempfile::TempDir;

use super::*;
use crate::application::manuscript::Manuscript;
use crate::application::notes::Notes;
use crate::application::sheets::Sheets;
use crate::domain::manuscript::{BookDetails, NewNode, NodeKind};
use crate::domain::note::NoteFields;
use crate::domain::project_search::SnippetPart;
use crate::domain::relationship::NewRelationship;
use crate::infrastructure::project_store;

struct Fixture {
    _dir: TempDir,
    search: ProjectSearch,
    sheets: Sheets,
    notes: Notes,
    manuscript: Manuscript,
}

fn doc(text: &str) -> Value {
    json!({ "type": "doc", "content": [
        { "type": "paragraph", "content": [{ "type": "text", "text": text }] }
    ]})
}

impl Fixture {
    async fn new() -> Self {
        let dir = TempDir::new().unwrap();
        let database = Arc::new(project_store::open(dir.path()).await.unwrap());
        Self {
            _dir: dir,
            search: ProjectSearch::new(Arc::clone(&database)),
            sheets: Sheets::new(Arc::clone(&database)),
            notes: Notes::new(Arc::clone(&database)),
            manuscript: Manuscript::new(database),
        }
    }

    /// Um livro com um capítulo e o texto dado; devolve (livro, capítulo).
    async fn chapter(&self, title: &str, text: &str) -> (String, String) {
        let book = self
            .manuscript
            .create_book(BookDetails {
                title: String::from("Marés"),
                subtitle: String::new(),
                genre: String::new(),
                description: String::new(),
                word_goal: None,
            })
            .await
            .unwrap();
        let node = self
            .manuscript
            .create_node(
                &book.id,
                NewNode {
                    kind: NodeKind::Chapter,
                    parent_id: None,
                    title: title.to_owned(),
                },
            )
            .await
            .unwrap();
        self.manuscript
            .save_document(&node.id, 0, &doc(text))
            .await
            .unwrap();
        (book.id, node.id)
    }

    async fn titles(&self, query: &str) -> Vec<String> {
        self.search
            .search(query)
            .await
            .unwrap()
            .into_iter()
            .map(|hit| hit.title)
            .collect()
    }
}

#[tokio::test]
async fn finds_text_sheets_relationships_and_notes_without_accents() {
    let fixture = Fixture::new().await;
    let (book_id, node_id) = fixture
        .chapter("A chegada", "Inês subiu ao farol quando a maré baixou.")
        .await;
    let ines = fixture
        .sheets
        .create_entity("category-character", "Inês Duarte")
        .await
        .unwrap();
    fixture
        .sheets
        .set_aliases(&ines.id, &[String::from("Nena")])
        .await
        .unwrap();
    let farol = fixture
        .sheets
        .create_entity("category-place", "Farol da Ilha")
        .await
        .unwrap();
    fixture
        .sheets
        .set_value(
            &farol.id,
            "field-place-climate",
            &doc("Ventos fortes de agosto"),
        )
        .await
        .unwrap();
    let bento = fixture
        .sheets
        .create_entity("category-character", "Bento")
        .await
        .unwrap();
    fixture
        .sheets
        .create_relationship(
            &ines.id,
            NewRelationship {
                type_id: String::from("relationship-type-friendship"),
                source_id: ines.id.clone(),
                target_id: bento.id.clone(),
                state: String::from("Desconfiança mútua"),
                intensity: None,
            },
        )
        .await
        .unwrap();
    let note = fixture
        .notes
        .create(
            &NoteFields {
                title: String::from("Faróis do Brasil"),
                category: String::from("Pesquisa"),
            },
            None,
        )
        .await
        .unwrap();
    fixture
        .notes
        .set_content(&note.summary.id, &doc("Lentes de Fresnel e marés"))
        .await
        .unwrap();

    // Texto do manuscrito e ficha, em maiúsculas; o título pesa mais.
    let hits = fixture.search.search("FAROL").await.unwrap();
    let titles: Vec<&str> = hits.iter().map(|hit| hit.title.as_str()).collect();
    assert_eq!(titles, ["Farol da Ilha", "A chegada"]);
    // Sem acento acha com acento.
    assert_eq!(fixture.titles("farois brasil").await, ["Faróis do Brasil"]);
    let chapter = hits.iter().find(|hit| hit.title == "A chegada").unwrap();
    assert_eq!(chapter.context, "Marés");
    assert_eq!(
        chapter.target,
        SearchTarget::Node {
            book_id,
            node_id,
            node_kind: NodeKind::Chapter
        }
    );
    assert!(chapter.snippet.contains(&SnippetPart {
        text: String::from("farol"),
        hit: true
    }));

    // Apelido, campo da ficha, relação e começo de palavra.
    assert_eq!(fixture.titles("nena").await, ["Inês Duarte"]);
    assert_eq!(fixture.titles("ventos agosto").await, ["Farol da Ilha"]);
    let relationship = fixture.search.search("desconfianca").await.unwrap();
    assert_eq!(relationship.len(), 1);
    assert_eq!(relationship[0].title, "Inês Duarte · Bento");
    assert_eq!(relationship[0].context, "Amizade");
    assert_eq!(fixture.titles("fresn").await, ["Faróis do Brasil"]);
    assert!(fixture.titles("   ").await.is_empty());
    assert!(fixture.titles("\"OR NEAR(").await.is_empty());
}

#[tokio::test]
async fn the_index_follows_edits_the_trash_and_a_rebuild() {
    let fixture = Fixture::new().await;
    let (_, node_id) = fixture.chapter("Partida", "O navio zarpou cedo.").await;
    assert_eq!(fixture.titles("navio").await, ["Partida"]);

    // Um salvamento novo troca o texto no índice.
    fixture
        .manuscript
        .save_document(&node_id, 1, &doc("A barca zarpou cedo."))
        .await
        .unwrap();
    assert!(fixture.titles("navio").await.is_empty());
    assert_eq!(fixture.titles("barca").await, ["Partida"]);

    // Na lixeira some; restaurado, volta.
    fixture.manuscript.delete_node(&node_id).await.unwrap();
    assert!(fixture.titles("barca").await.is_empty());
    fixture.manuscript.restore(&node_id).await.unwrap();
    assert_eq!(fixture.titles("barca").await, ["Partida"]);

    let sheet = fixture
        .sheets
        .create_entity("category-creature", "Serpente do Cais")
        .await
        .unwrap();
    assert_eq!(fixture.titles("serpente").await, ["Serpente do Cais"]);
    fixture
        .sheets
        .rename_entity(&sheet.id, "Enguia do Cais")
        .await
        .unwrap();
    assert!(fixture.titles("serpente").await.is_empty());
    fixture.sheets.delete_entity(&sheet.id).await.unwrap();
    assert!(fixture.titles("enguia").await.is_empty());
    fixture.sheets.restore_entity(&sheet.id).await.unwrap();
    assert_eq!(fixture.titles("enguia").await, ["Enguia do Cais"]);
    fixture.sheets.delete_entity(&sheet.id).await.unwrap();
    fixture.sheets.purge_entity(&sheet.id).await.unwrap();

    // Refazer tudo dá o mesmo resultado.
    fixture.search.rebuild().await.unwrap();
    assert_eq!(fixture.titles("barca").await, ["Partida"]);
    assert!(fixture.titles("enguia").await.is_empty());
}
