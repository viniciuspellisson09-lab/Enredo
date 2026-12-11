use serde_json::json;
use tempfile::TempDir;

use super::*;
use crate::application::manuscript::Manuscript;
use crate::application::sheets::Sheets;
use crate::domain::manuscript::{BookDetails, NewNode, NodeKind};
use crate::error::ErrorCode;
use crate::infrastructure::project_store;

struct Fixture {
    _dir: TempDir,
    database: Arc<Database>,
    notes: Notes,
    sheets: Sheets,
    manuscript: Manuscript,
}

impl Fixture {
    async fn new() -> Self {
        let dir = TempDir::new().unwrap();
        let database = Arc::new(project_store::open(dir.path()).await.unwrap());
        Self {
            _dir: dir,
            notes: Notes::new(Arc::clone(&database)),
            sheets: Sheets::new(Arc::clone(&database)),
            manuscript: Manuscript::new(Arc::clone(&database)),
            database,
        }
    }

    async fn note(&self, title: &str, category: &str) -> Note {
        self.notes
            .create(
                &NoteFields {
                    title: title.to_owned(),
                    category: category.to_owned(),
                },
                None,
            )
            .await
            .unwrap()
    }

    async fn chapter(&self, title: &str) -> String {
        let book = self
            .manuscript
            .create_book(BookDetails {
                title: String::from("Livro"),
                subtitle: String::new(),
                genre: String::new(),
                description: String::new(),
                word_goal: None,
            })
            .await
            .unwrap();
        self.manuscript
            .create_node(
                &book.id,
                NewNode {
                    kind: NodeKind::Chapter,
                    parent_id: None,
                    title: title.to_owned(),
                },
            )
            .await
            .unwrap()
            .id
    }
}

fn code(result: CoreResult<impl std::fmt::Debug>) -> ErrorCode {
    result.unwrap_err().code()
}

fn entity_target(id: &str) -> LinkTarget {
    LinkTarget {
        entity_id: Some(id.to_owned()),
        node_id: None,
    }
}

fn node_target(id: &str) -> LinkTarget {
    LinkTarget {
        entity_id: None,
        node_id: Some(id.to_owned()),
    }
}

#[tokio::test]
async fn notes_are_created_edited_and_listed_by_title() {
    let fixture = Fixture::new().await;
    let note = fixture.note("  Pesquisa sobre faróis ", "Pesquisa").await;
    assert_eq!(note.summary.title, "Pesquisa sobre faróis");
    assert_eq!(note.summary.word_count, 0);
    fixture.note("Anotações soltas", "").await;

    let content = json!({ "type": "doc", "content": [
        { "type": "paragraph", "content": [{ "type": "text", "text": "Luz de Fresnel, 1822." }] }
    ]});
    let summary = fixture
        .notes
        .set_content(&note.summary.id, &content)
        .await
        .unwrap();
    assert_eq!(summary.word_count, 4);
    assert_eq!(
        fixture.notes.note(&note.summary.id).await.unwrap().content,
        content
    );

    let bad = json!({ "type": "doc", "content": [{ "type": "script" }] });
    assert_eq!(
        code(fixture.notes.set_content(&note.summary.id, &bad).await),
        ErrorCode::Validation
    );

    let renamed = fixture
        .notes
        .update(
            &note.summary.id,
            &NoteFields {
                title: String::from("Faróis"),
                category: String::from("Pesquisa"),
            },
        )
        .await
        .unwrap();
    assert_eq!(renamed.summary.title, "Faróis");
    assert_eq!(
        code(
            fixture
                .notes
                .update(
                    &note.summary.id,
                    &NoteFields {
                        title: String::from("  "),
                        category: String::new(),
                    },
                )
                .await
        ),
        ErrorCode::Validation
    );

    let titles: Vec<String> = fixture
        .notes
        .list()
        .await
        .unwrap()
        .into_iter()
        .map(|note| note.title)
        .collect();
    assert_eq!(titles, ["Anotações soltas", "Faróis"]);

    let tagged = fixture
        .notes
        .set_tags(
            &note.summary.id,
            &[String::from("costa"), String::from("Costa")],
        )
        .await
        .unwrap();
    assert_eq!(tagged.summary.tags, ["costa"]);
}

#[tokio::test]
async fn notes_link_sheets_and_manuscript_items() {
    let fixture = Fixture::new().await;
    let ana = fixture
        .sheets
        .create_entity("category-character", "Ana")
        .await
        .unwrap();
    let chapter = fixture.chapter("Capítulo 1").await;
    let note = fixture
        .notes
        .create(
            &NoteFields {
                title: String::from("Sobre Ana"),
                category: String::new(),
            },
            Some(&entity_target(&ana.id)),
        )
        .await
        .unwrap();
    assert_eq!(note.links.len(), 1);
    assert_eq!(note.links[0].label, "Ana");
    assert_eq!(
        note.links[0].category_id.as_deref(),
        Some("category-character")
    );

    let note = fixture
        .notes
        .add_link(&note.summary.id, &node_target(&chapter))
        .await
        .unwrap();
    assert_eq!(note.links.len(), 2);
    assert_eq!(note.links[1].kind, LinkedKind::Node);
    assert_eq!(note.links[1].node_kind, Some(NodeKind::Chapter));
    // Ligar de novo não repete.
    let again = fixture
        .notes
        .add_link(&note.summary.id, &node_target(&chapter))
        .await
        .unwrap();
    assert_eq!(again.links.len(), 2);

    assert_eq!(
        code(
            fixture
                .notes
                .add_link(&note.summary.id, &entity_target("nada"))
                .await
        ),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(
            fixture
                .notes
                .add_link(
                    &note.summary.id,
                    &LinkTarget {
                        entity_id: Some(ana.id.clone()),
                        node_id: Some(chapter.clone()),
                    },
                )
                .await
        ),
        ErrorCode::Validation
    );

    // A ficha aparece com a nota ligada.
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    let notes = store::entity_notes(&mut conn, &ana.id).await.unwrap();
    assert_eq!(notes.len(), 1);
    drop(conn);

    // Ficha na lixeira some das ligações; apagada de vez, a ligação sai.
    fixture.sheets.delete_entity(&ana.id).await.unwrap();
    assert_eq!(
        fixture
            .notes
            .note(&note.summary.id)
            .await
            .unwrap()
            .links
            .len(),
        1
    );
    fixture.sheets.purge_entity(&ana.id).await.unwrap();
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    let left: i64 =
        sqlx::query_scalar("SELECT count(*) FROM note_links WHERE entity_id IS NOT NULL")
            .fetch_one(&mut *conn)
            .await
            .unwrap();
    assert_eq!(left, 0);
    drop(conn);

    let note = fixture
        .notes
        .remove_link(&note.summary.id, &node_target(&chapter))
        .await
        .unwrap();
    assert!(note.links.is_empty());
}

#[tokio::test]
async fn external_links_accept_only_web_addresses() {
    let fixture = Fixture::new().await;
    let note = fixture.note("Fontes", "").await;
    let input = |title: &str, url: &str| NoteUrlInput {
        title: title.to_owned(),
        url: url.to_owned(),
    };
    let note = fixture
        .notes
        .add_url(
            &note.summary.id,
            &input("Marinha", " https://www.marinha.mil.br/faróis "),
        )
        .await
        .unwrap();
    assert_eq!(note.urls.len(), 1);
    assert_eq!(note.urls[0].url, "https://www.marinha.mil.br/faróis");
    let url_id = note.urls[0].id.clone();

    for wrong in [
        "javascript:alert(1)",
        "file:///C:/Windows/system32/calc.exe",
        "ftp://exemplo.com",
        "https://",
        "https:///caminho",
        "https://exemplo.com/com espaço",
        "exemplo.com",
    ] {
        assert_eq!(
            code(
                fixture
                    .notes
                    .add_url(&note.summary.id, &input("", wrong))
                    .await
            ),
            ErrorCode::Validation,
            "{wrong}"
        );
    }

    let note = fixture
        .notes
        .update_url(&url_id, &input("Arquivo", "http://arquivo.org/x"))
        .await
        .unwrap();
    assert_eq!(note.urls[0].title, "Arquivo");
    assert_eq!(
        fixture.notes.url_to_open(&url_id).await.unwrap(),
        "http://arquivo.org/x"
    );

    // Um link de nota na lixeira não abre.
    fixture.notes.delete(&note.summary.id).await.unwrap();
    assert_eq!(
        code(fixture.notes.url_to_open(&url_id).await),
        ErrorCode::NotFound
    );
    fixture.notes.restore(&note.summary.id).await.unwrap();

    let note = fixture.notes.remove_url(&url_id).await.unwrap();
    assert!(note.urls.is_empty());
    assert_eq!(
        code(fixture.notes.remove_url(&url_id).await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn trash_restores_and_purge_removes_everything_but_files() {
    let fixture = Fixture::new().await;
    let note = fixture.note("Rascunho", "").await;
    fixture
        .notes
        .set_tags(&note.summary.id, &[String::from("velho")])
        .await
        .unwrap();
    fixture.notes.delete(&note.summary.id).await.unwrap();
    assert!(fixture.notes.list().await.unwrap().is_empty());
    assert_eq!(fixture.notes.trashed().await.unwrap().len(), 1);
    // Na lixeira não se edita.
    assert_eq!(
        code(fixture.notes.set_tags(&note.summary.id, &[]).await),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(
            fixture
                .notes
                .purge(&fixture.note("Outra", "").await.summary.id)
                .await
        ),
        ErrorCode::NotFound
    );

    fixture.notes.restore(&note.summary.id).await.unwrap();
    assert_eq!(fixture.notes.list().await.unwrap().len(), 2);
    fixture.notes.delete(&note.summary.id).await.unwrap();
    fixture.notes.purge(&note.summary.id).await.unwrap();
    assert_eq!(
        code(fixture.notes.note(&note.summary.id).await),
        ErrorCode::NotFound
    );
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    assert!(
        crate::infrastructure::tag_store::all_tags(&mut conn)
            .await
            .unwrap()
            .is_empty()
    );
}
