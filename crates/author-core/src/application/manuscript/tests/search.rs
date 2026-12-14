//! Localizar e substituir no livro.

use serde_json::{Value, json};

use super::*;
use crate::domain::search::SearchQuery;
use crate::domain::version::VersionKind;

fn text(paragraph: &str) -> Value {
    json!({
        "type": "doc",
        "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": paragraph }] }]
    })
}

fn query(text: &str) -> SearchQuery {
    SearchQuery {
        text: text.to_owned(),
        match_case: false,
        whole_word: true,
    }
}

async fn write(manuscript: &Manuscript, node_id: &str, paragraph: &str) {
    let revision = manuscript.document(node_id).await.unwrap().revision;
    manuscript
        .save_document(node_id, revision, &text(paragraph))
        .await
        .unwrap();
}

#[tokio::test]
async fn finds_in_reading_order_only_in_texts_of_the_book() {
    let fixture = Fixture::new().await;
    let book = fixture.book("O Farol").await;
    let other_book = fixture.book("Outro").await;
    let one = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let two = fixture.node(&book, NodeKind::Chapter, None, "Dois").await;
    let scene = fixture
        .node(&book, NodeKind::Scene, Some(&two), "Cena")
        .await;
    let elsewhere = fixture
        .node(&other_book, NodeKind::Chapter, None, "X")
        .await;
    let manuscript = &fixture.manuscript;
    write(manuscript, &scene, "Inês viu o mar. Inês riu.").await;
    write(manuscript, &one, "Chegou Inês.").await;
    write(manuscript, &elsewhere, "Inês também aqui.").await;

    let found = manuscript
        .find_in_book(&book.id, &query("inês"))
        .await
        .unwrap();
    assert_eq!(found.total, 3);
    let order: Vec<(&str, u32)> = found
        .texts
        .iter()
        .map(|text| (text.node_id.as_str(), text.count))
        .collect();
    assert_eq!(order, vec![(one.as_str(), 1), (scene.as_str(), 2)]);
    assert_eq!(found.texts[0].snippets[0].matched, "Inês");
}

#[tokio::test]
async fn replacing_in_the_book_keeps_a_version_of_each_changed_text() {
    let fixture = Fixture::new().await;
    let book = fixture.book("O Farol").await;
    let one = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let two = fixture.node(&book, NodeKind::Chapter, None, "Dois").await;
    let untouched = fixture.node(&book, NodeKind::Chapter, None, "Três").await;
    let manuscript = &fixture.manuscript;
    write(manuscript, &one, "Inês e Inesita.").await;
    write(manuscript, &two, "Disse Inês.").await;
    write(manuscript, &untouched, "Ninguém.").await;
    let words_before = manuscript.writing_progress().await.unwrap().words_today;

    let done = manuscript
        .replace_in_book(&book.id, &query("Inês"), "Maria Clara")
        .await
        .unwrap();
    assert_eq!(done.total, 2);
    assert_eq!(done.texts.len(), 2);
    assert_eq!(done.texts[0].revision, 2);
    assert_eq!(done.texts[0].word_count, 4);

    let first = manuscript.document(&one).await.unwrap();
    assert_eq!(first.content, text("Maria Clara e Inesita."));
    assert_eq!(first.revision, 2);
    assert_eq!(first.word_count, 4);
    let versions = manuscript.versions(&one).await.unwrap();
    assert_eq!(versions[0].kind, VersionKind::BeforeReplace);
    assert_eq!(versions[0].revision, 1);
    assert_eq!(manuscript.document(&untouched).await.unwrap().revision, 1);
    // Trocar palavras não é escrever.
    assert_eq!(
        manuscript.writing_progress().await.unwrap().words_today,
        words_before
    );

    let again = manuscript
        .replace_in_book(&book.id, &query("Inês"), "Maria Clara")
        .await
        .unwrap();
    assert_eq!(again.total, 0);
}

#[tokio::test]
async fn invalid_searches_change_nothing() {
    let fixture = Fixture::new().await;
    let book = fixture.book("O Farol").await;
    let one = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let manuscript = &fixture.manuscript;
    write(manuscript, &one, "Inês.").await;

    assert_eq!(
        code(manuscript.find_in_book(&book.id, &query("")).await),
        ErrorCode::Validation
    );
    assert_eq!(
        code(
            manuscript
                .replace_in_book(&book.id, &query("Inês"), "a\u{0}b")
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(manuscript.find_in_book("nada", &query("Inês")).await),
        ErrorCode::NotFound
    );
    assert_eq!(manuscript.document(&one).await.unwrap().revision, 1);
}
