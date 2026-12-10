//! Comentários e notas.

use super::*;
use crate::domain::comment::{CommentKind, NewComment};

fn comment(body: &str, quote: &str) -> NewComment {
    NewComment {
        kind: CommentKind::Comment,
        body: body.to_owned(),
        quote: quote.to_owned(),
    }
}

#[tokio::test]
async fn comments_and_notes_are_kept_per_text() {
    let fixture = Fixture::new().await;
    let book = fixture.book("O Farol").await;
    let chapter = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let other = fixture.node(&book, NodeKind::Chapter, None, "Dois").await;
    let manuscript = &fixture.manuscript;

    let first = manuscript
        .create_comment(&chapter, comment("  Rever a data. ", "  em  1901\n"))
        .await
        .unwrap();
    assert_eq!(first.kind, CommentKind::Comment);
    assert_eq!(first.body, "Rever a data.");
    assert_eq!(first.quote, "em 1901");
    assert_eq!(first.resolved_at, None);
    let note = manuscript
        .create_comment(
            &chapter,
            NewComment {
                kind: CommentKind::Note,
                body: "Capítulo curto demais?".to_owned(),
                quote: "ignorado".to_owned(),
            },
        )
        .await
        .unwrap();
    assert_eq!(note.quote, "");

    let listed = manuscript.comments(&chapter).await.unwrap();
    assert_eq!(listed, vec![first.clone(), note.clone()]);
    assert!(manuscript.comments(&other).await.unwrap().is_empty());

    let edited = manuscript
        .update_comment(&first.id, "Rever a data: 1902.")
        .await
        .unwrap();
    assert_eq!(edited.body, "Rever a data: 1902.");

    let resolved = manuscript
        .set_comment_resolved(&first.id, true)
        .await
        .unwrap();
    let again = manuscript
        .set_comment_resolved(&first.id, true)
        .await
        .unwrap();
    assert!(resolved.resolved_at.is_some());
    assert_eq!(again.resolved_at, resolved.resolved_at);
    let reopened = manuscript
        .set_comment_resolved(&first.id, false)
        .await
        .unwrap();
    assert_eq!(reopened.resolved_at, None);

    manuscript.delete_comment(&note.id).await.unwrap();
    assert_eq!(
        code(manuscript.delete_comment(&note.id).await),
        ErrorCode::NotFound
    );
    assert_eq!(manuscript.comments(&chapter).await.unwrap().len(), 1);
}

#[tokio::test]
async fn invalid_comments_are_refused() {
    let fixture = Fixture::new().await;
    let book = fixture.book("O Farol").await;
    let part = fixture.node(&book, NodeKind::Part, None, "Parte").await;
    let chapter = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let manuscript = &fixture.manuscript;

    assert_eq!(
        code(
            manuscript
                .create_comment(&chapter, comment("   ", "x"))
                .await
        ),
        ErrorCode::Validation
    );
    // Uma parte não tem texto próprio, então não tem comentários.
    assert_eq!(
        code(manuscript.create_comment(&part, comment("Oi", "x")).await),
        ErrorCode::Validation
    );
    assert_eq!(
        code(manuscript.create_comment("nada", comment("Oi", "x")).await),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(manuscript.update_comment("nada", "Oi").await),
        ErrorCode::NotFound
    );
    assert!(manuscript.comments(&chapter).await.unwrap().is_empty());
}

#[tokio::test]
async fn comments_follow_the_text_when_a_chapter_gains_scenes() {
    let fixture = Fixture::new().await;
    let book = fixture.book("O Farol").await;
    let chapter = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let manuscript = &fixture.manuscript;
    let made = manuscript
        .create_comment(&chapter, comment("Rever.", "trecho"))
        .await
        .unwrap();

    let scene = fixture
        .node(&book, NodeKind::Scene, Some(&chapter), "Cena")
        .await;

    let listed = manuscript.comments(&scene).await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, made.id);
    assert_eq!(listed[0].node_id, scene);
}
