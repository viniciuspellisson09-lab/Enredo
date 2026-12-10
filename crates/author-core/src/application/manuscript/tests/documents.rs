//! Textos: leitura, salvamento com revisão e a regra de que só as folhas têm texto.

use serde_json::{Value, json};

use super::*;
use crate::domain::document::{MAX_CONTENT_BYTES, SCHEMA_VERSION, empty_content};

fn text(paragraphs: &[&str]) -> Value {
    let blocks: Vec<Value> = paragraphs
        .iter()
        .map(|paragraph| {
            json!({ "type": "paragraph", "content": [{ "type": "text", "text": paragraph }] })
        })
        .collect();
    json!({ "type": "doc", "content": blocks })
}

impl Fixture {
    /// Salva um texto novo em um item que ainda não tem texto.
    async fn write(&self, node_id: &str, paragraphs: &[&str]) {
        self.manuscript
            .save_document(node_id, 0, &text(paragraphs))
            .await
            .unwrap();
    }

    async fn words(&self, node_id: &str) -> u32 {
        self.manuscript.document(node_id).await.unwrap().word_count
    }
}

// -------------------------------------------------------------------- leitura

#[tokio::test]
async fn an_item_never_saved_opens_empty_at_revision_zero() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    let document = fixture.manuscript.document(&sample.scene_a).await.unwrap();

    assert_eq!(document.node_id, sample.scene_a);
    assert_eq!(document.content, empty_content());
    assert_eq!(document.revision, 0);
    assert_eq!((document.word_count, document.char_count), (0, 0));
    assert_eq!(document.updated_at, None);
    assert_eq!(document.schema_version, SCHEMA_VERSION);
    assert!(document.intact);
    // Abrir não grava nada.
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM documents")
        .fetch_one(fixture.database.pool())
        .await
        .unwrap();
    assert_eq!(rows, 0);
}

#[tokio::test]
async fn only_leaves_have_text() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    // Parte e capítulo com cenas não têm texto próprio.
    for id in [&sample.part_one, &sample.chapter_one] {
        assert_eq!(
            code(fixture.manuscript.document(id).await),
            ErrorCode::Validation
        );
        assert_eq!(
            code(fixture.manuscript.save_document(id, 0, &text(&["x"])).await),
            ErrorCode::Validation
        );
    }
    // Cena e capítulo sem cenas têm.
    fixture.write(&sample.scene_a, &["Na cena."]).await;
    fixture.write(&sample.chapter_two, &["No capítulo."]).await;

    // Itens inexistentes ou na lixeira não são encontrados.
    assert_eq!(
        code(fixture.manuscript.document("nao-existe").await),
        ErrorCode::NotFound
    );
    fixture
        .manuscript
        .delete_node(&sample.scene_a)
        .await
        .unwrap();
    assert_eq!(
        code(fixture.manuscript.document(&sample.scene_a).await),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(
            fixture
                .manuscript
                .save_document(&sample.scene_a, 1, &text(&["y"]))
                .await
        ),
        ErrorCode::NotFound
    );
}

// ----------------------------------------------------------------- salvamento

#[tokio::test]
async fn saving_stores_the_text_counts_it_and_advances_the_revision() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let first = text(&["Era uma vez um farol.", "Ninguém subia lá."]);

    let saved = fixture
        .manuscript
        .save_document(&sample.scene_a, 0, &first)
        .await
        .unwrap();
    assert_eq!(saved.revision, 1);
    assert_eq!(saved.word_count, 8);
    assert_eq!(saved.char_count, 21 + 17);

    let document = fixture.manuscript.document(&sample.scene_a).await.unwrap();
    assert_eq!(document.content, first);
    assert_eq!(document.revision, 1);
    assert_eq!(document.word_count, 8);
    assert_eq!(
        document.updated_at.as_deref(),
        Some(saved.updated_at.as_str())
    );
    assert!(document.intact);

    let second = text(&["Era uma vez um farol apagado."]);
    let saved = fixture
        .manuscript
        .save_document(&sample.scene_a, 1, &second)
        .await
        .unwrap();
    assert_eq!(saved.revision, 2);
    assert_eq!(saved.word_count, 6);
    assert_eq!(
        fixture
            .manuscript
            .document(&sample.scene_a)
            .await
            .unwrap()
            .content,
        second
    );
}

#[tokio::test]
async fn a_save_based_on_an_old_revision_is_refused_and_overwrites_nothing() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture.write(&sample.scene_a, &["primeira"]).await;
    let newer = text(&["segunda, mais nova"]);
    fixture
        .manuscript
        .save_document(&sample.scene_a, 1, &newer)
        .await
        .unwrap();

    // Alguém ainda com a revisão 1 em mãos tenta salvar por cima.
    let stale = fixture
        .manuscript
        .save_document(&sample.scene_a, 1, &text(&["texto velho"]))
        .await;
    let error = stale.unwrap_err();
    assert_eq!(error.code(), ErrorCode::Conflict);
    assert!(error.to_string().contains("revision 2"), "{error}");

    // Revisão que ainda nem existe também é recusada.
    assert_eq!(
        code(
            fixture
                .manuscript
                .save_document(&sample.scene_a, 9, &text(&["do futuro"]))
                .await
        ),
        ErrorCode::Conflict
    );
    // E quem acha que o texto nunca foi salvo não o substitui.
    assert_eq!(
        code(
            fixture
                .manuscript
                .save_document(&sample.scene_a, 0, &text(&["do zero"]))
                .await
        ),
        ErrorCode::Conflict
    );
    // Um texto nunca salvo só aceita a revisão zero.
    assert_eq!(
        code(
            fixture
                .manuscript
                .save_document(&sample.scene_b, 3, &text(&["x"]))
                .await
        ),
        ErrorCode::Conflict
    );

    let document = fixture.manuscript.document(&sample.scene_a).await.unwrap();
    assert_eq!(document.content, newer);
    assert_eq!(document.revision, 2);
}

#[tokio::test]
async fn saving_the_same_content_again_does_not_create_a_revision() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let content = text(&["sempre igual"]);
    let first = fixture
        .manuscript
        .save_document(&sample.scene_a, 0, &content)
        .await
        .unwrap();

    let again = fixture
        .manuscript
        .save_document(&sample.scene_a, 1, &content)
        .await
        .unwrap();

    assert_eq!(again.revision, 1);
    assert_eq!(again.updated_at, first.updated_at);
}

#[tokio::test]
async fn invalid_content_is_refused_and_nothing_is_stored() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture.write(&sample.scene_a, &["bom"]).await;

    let script = json!({ "type": "doc", "content": [{ "type": "script" }] });
    let huge = text(&["a".repeat(MAX_CONTENT_BYTES).as_str()]);
    for bad in [&script, &huge, &json!("<p>html</p>")] {
        assert_eq!(
            code(
                fixture
                    .manuscript
                    .save_document(&sample.scene_a, 1, bad)
                    .await
            ),
            ErrorCode::Validation
        );
    }

    let document = fixture.manuscript.document(&sample.scene_a).await.unwrap();
    assert_eq!(document.content, text(&["bom"]));
    assert_eq!(document.revision, 1);
}

#[tokio::test]
async fn word_counts_show_up_in_the_outline_and_in_the_book() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture.write(&sample.scene_a, &["um dois três"]).await;
    fixture.write(&sample.scene_b, &["quatro cinco"]).await;
    fixture.write(&sample.chapter_two, &["seis"]).await;

    let outline = fixture.manuscript.outline(&sample.book.id).await.unwrap();
    let words: Vec<(&str, u32)> = outline
        .nodes
        .iter()
        .map(|node| (node.title.as_str(), node.word_count))
        .collect();
    assert_eq!(
        words,
        [
            ("Parte I", 0),
            ("Capítulo 1", 0),
            ("Cena A", 3),
            ("Cena B", 2),
            ("Capítulo 2", 1),
            ("Parte II", 0),
            ("Capítulo 3", 0),
        ]
    );
    assert_eq!(outline.book.word_count, 6);

    // O que está na lixeira não entra na conta do livro; ao voltar, entra.
    fixture
        .manuscript
        .delete_node(&sample.scene_a)
        .await
        .unwrap();
    assert_eq!(fixture.manuscript.books().await.unwrap()[0].word_count, 3);
    fixture.manuscript.restore(&sample.scene_a).await.unwrap();
    assert_eq!(fixture.manuscript.books().await.unwrap()[0].word_count, 6);
}

// ------------------------------------------------- texto e mudanças na árvore

#[tokio::test]
async fn the_first_scene_of_a_chapter_with_text_takes_that_text() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture
        .write(&sample.chapter_two, &["Texto escrito no capítulo."])
        .await;

    let scene = fixture
        .node(
            &sample.book,
            NodeKind::Scene,
            Some(&sample.chapter_two),
            "Primeira cena",
        )
        .await;

    // O texto agora é da cena, com a mesma revisão; o capítulo não tem mais texto próprio.
    let document = fixture.manuscript.document(&scene).await.unwrap();
    assert_eq!(document.content, text(&["Texto escrito no capítulo."]));
    assert_eq!(document.revision, 1);
    assert_eq!(
        code(fixture.manuscript.document(&sample.chapter_two).await),
        ErrorCode::Validation
    );
    // Uma segunda cena começa vazia.
    let second = fixture
        .node(
            &sample.book,
            NodeKind::Scene,
            Some(&sample.chapter_two),
            "Segunda cena",
        )
        .await;
    assert_eq!(fixture.words(&second).await, 0);
    assert_eq!(fixture.words(&scene).await, 4);
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn a_scene_moved_into_a_chapter_with_text_does_not_hide_that_text() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture
        .write(&sample.chapter_two, &["Texto do capítulo dois."])
        .await;
    fixture.write(&sample.scene_b, &["Texto da cena B."]).await;

    fixture
        .manuscript
        .move_node(&sample.scene_b, Some(&sample.chapter_two), 0)
        .await
        .unwrap();

    // O texto do capítulo virou uma cena sem título, antes da cena que chegou.
    let shown = fixture
        .outline(&sample.book)
        .await
        .lines()
        .map(|line| {
            if line.trim().is_empty() {
                format!("{line}(sem título)")
            } else {
                line.to_owned()
            }
        })
        .collect::<Vec<_>>()
        .join("\n");
    assert_eq!(
        shown,
        "\
Parte I
  Capítulo 1
    Cena A
  Capítulo 2
    (sem título)
    Cena B
Parte II
  Capítulo 3"
    );
    let outline = fixture.manuscript.outline(&sample.book.id).await.unwrap();
    let implicit = outline
        .nodes
        .iter()
        .find(|node| {
            node.parent_id.as_deref() == Some(&sample.chapter_two) && node.title.is_empty()
        })
        .unwrap();
    assert_eq!(
        fixture
            .manuscript
            .document(&implicit.id)
            .await
            .unwrap()
            .content,
        text(&["Texto do capítulo dois."])
    );
    assert_eq!(
        fixture
            .manuscript
            .document(&sample.scene_b)
            .await
            .unwrap()
            .content,
        text(&["Texto da cena B."])
    );
    assert_eq!(outline.book.word_count, 8);
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn a_chapter_with_an_empty_text_receives_scenes_without_an_extra_scene() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    // O autor abriu o capítulo, digitou e apagou tudo: há um texto, vazio.
    fixture
        .manuscript
        .save_document(&sample.chapter_two, 0, &empty_content())
        .await
        .unwrap();

    fixture
        .manuscript
        .move_node(&sample.scene_b, Some(&sample.chapter_two), 0)
        .await
        .unwrap();

    assert_eq!(
        fixture.outline(&sample.book).await,
        "\
Parte I
  Capítulo 1
    Cena A
  Capítulo 2
    Cena B
Parte II
  Capítulo 3"
    );
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn a_restored_scene_does_not_hide_text_written_in_its_chapter_meanwhile() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let scene = fixture
        .node(
            &sample.book,
            NodeKind::Scene,
            Some(&sample.chapter_two),
            "Cena única",
        )
        .await;
    fixture.write(&scene, &["Texto da cena."]).await;
    fixture.manuscript.delete_node(&scene).await.unwrap();
    // Sem cenas visíveis, o capítulo volta a ter texto próprio.
    fixture
        .write(&sample.chapter_two, &["Escrito depois, no capítulo."])
        .await;

    fixture.manuscript.restore(&scene).await.unwrap();

    let outline = fixture.manuscript.outline(&sample.book.id).await.unwrap();
    let scenes: Vec<&ManuscriptNode> = outline
        .nodes
        .iter()
        .filter(|node| node.parent_id.as_deref() == Some(&sample.chapter_two))
        .collect();
    assert_eq!(
        scenes
            .iter()
            .map(|node| node.title.as_str())
            .collect::<Vec<_>>(),
        ["", "Cena única"]
    );
    assert_eq!(
        fixture
            .manuscript
            .document(&scenes[0].id)
            .await
            .unwrap()
            .content,
        text(&["Escrito depois, no capítulo."])
    );
    assert_eq!(
        fixture.manuscript.document(&scene).await.unwrap().content,
        text(&["Texto da cena."])
    );
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn text_goes_to_the_trash_with_its_item_and_is_erased_only_on_purge() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture.write(&sample.scene_a, &["Texto da cena A."]).await;
    fixture.write(&sample.scene_b, &["Texto da cena B."]).await;
    let stored = || async {
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM documents")
            .fetch_one(fixture.database.pool())
            .await
            .unwrap()
    };

    // Excluir o capítulo leva as cenas e os textos para a lixeira, intactos.
    fixture
        .manuscript
        .delete_node(&sample.chapter_one)
        .await
        .unwrap();
    assert_eq!(stored().await, 2);
    fixture
        .manuscript
        .restore(&sample.chapter_one)
        .await
        .unwrap();
    assert_eq!(
        fixture
            .manuscript
            .document(&sample.scene_a)
            .await
            .unwrap()
            .content,
        text(&["Texto da cena A."])
    );

    // Apagar de vez uma cena apaga só o texto dela.
    fixture
        .manuscript
        .delete_node(&sample.scene_a)
        .await
        .unwrap();
    fixture.manuscript.purge(&sample.scene_a).await.unwrap();
    assert_eq!(stored().await, 1);
    assert_eq!(fixture.words(&sample.scene_b).await, 4);

    // Esvaziar a lixeira com um livro inteiro dentro apaga os textos dele.
    fixture
        .manuscript
        .delete_book(&sample.book.id)
        .await
        .unwrap();
    fixture.manuscript.empty_trash().await.unwrap();
    assert_eq!(stored().await, 0);
}

// ---------------------------------------------------------------- integridade

#[tokio::test]
async fn text_changed_outside_the_app_is_flagged_but_still_readable() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture.write(&sample.scene_a, &["original"]).await;
    fixture.write(&sample.scene_b, &["intocado"]).await;

    let tampered = serde_json::to_string(&text(&["adulterado"])).unwrap();
    sqlx::query("UPDATE documents SET content = ?1 WHERE node_id = ?2")
        .bind(&tampered)
        .bind(&sample.scene_a)
        .execute(fixture.database.pool())
        .await
        .unwrap();

    let document = fixture.manuscript.document(&sample.scene_a).await.unwrap();
    assert!(!document.intact);
    assert_eq!(document.content, text(&["adulterado"]));
    assert!(
        fixture
            .manuscript
            .document(&sample.scene_b)
            .await
            .unwrap()
            .intact
    );

    let problems = fixture.manuscript.check_structure().await.unwrap();
    assert_eq!(
        problems
            .iter()
            .map(|problem| (problem.kind, problem.node_id.as_str()))
            .collect::<Vec<_>>(),
        [(StructureProblemKind::TextIntegrity, sample.scene_a.as_str())]
    );

    // Um novo salvamento pelo aplicativo volta a deixar o texto íntegro.
    fixture
        .manuscript
        .save_document(&sample.scene_a, 1, &text(&["corrigido"]))
        .await
        .unwrap();
    assert!(
        fixture
            .manuscript
            .document(&sample.scene_a)
            .await
            .unwrap()
            .intact
    );
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn the_database_refuses_text_that_is_not_json_and_a_second_text_for_the_same_item() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture.write(&sample.scene_a, &["um"]).await;
    let insert = |id: &'static str, node: String, content: &'static str| {
        let pool = fixture.database.pool().clone();
        async move {
            sqlx::query(
                "INSERT INTO documents (id, node_id, content, schema_version, revision, word_count, \
                 char_count, content_hash, created_at, updated_at) \
                 VALUES (?1, ?2, ?3, 1, 1, 0, 0, ?4, 'x', 'x')",
            )
            .bind(id)
            .bind(node)
            .bind(content)
            .bind("0".repeat(64))
            .execute(&pool)
            .await
        }
    };

    assert!(
        insert("html", sample.scene_b.clone(), "<p>html</p>")
            .await
            .is_err(),
        "conteúdo que não é JSON"
    );
    assert!(
        insert("dup", sample.scene_a.clone(), "{}").await.is_err(),
        "segundo texto para o mesmo item"
    );
    assert!(
        insert("orphan", String::from("nowhere"), "{}")
            .await
            .is_err(),
        "texto de item inexistente"
    );
}

#[tokio::test]
async fn text_survives_closing_and_reopening_the_project() {
    let dir = TempDir::new().unwrap();
    let database = Arc::new(project_store::open(dir.path()).await.unwrap());
    let fixture = Fixture {
        _dir: TempDir::new().unwrap(),
        manuscript: Manuscript::new(Arc::clone(&database)),
        database,
    };
    let sample = sample(&fixture).await;
    let content = text(&["Guardado em disco.", "Com dois parágrafos."]);
    fixture
        .manuscript
        .save_document(&sample.scene_a, 0, &content)
        .await
        .unwrap();
    fixture.database.close().await;

    let reopened = Arc::new(project_store::open(dir.path()).await.unwrap());
    let manuscript = Manuscript::new(Arc::clone(&reopened));
    let document = manuscript.document(&sample.scene_a).await.unwrap();
    assert_eq!(document.content, content);
    assert_eq!(document.revision, 1);
    assert_eq!(document.word_count, 6);
    assert!(document.intact);
}
