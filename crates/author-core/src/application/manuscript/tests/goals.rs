//! Metas: meta do livro, meta diária e palavras escritas por dia.

use serde_json::{Value, json};
use time::{Duration, OffsetDateTime, UtcOffset, macros::datetime};

use super::*;

fn text(paragraph: &str) -> Value {
    json!({
        "type": "doc",
        "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": paragraph }] }]
    })
}

async fn save(manuscript: &Manuscript, node_id: &str, paragraph: &str, at: OffsetDateTime) -> i32 {
    let current = manuscript.document(node_id).await.unwrap().revision;
    manuscript
        .save_document_at(node_id, current, &text(paragraph), at)
        .await
        .unwrap()
        .words_today
}

#[tokio::test]
async fn words_written_today_add_up_the_difference_of_each_save() {
    let fixture = Fixture::new().await;
    let book = fixture.book("O Farol").await;
    let first = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let second = fixture.node(&book, NodeKind::Chapter, None, "Dois").await;
    let morning = datetime!(2026-12-10 09:00 UTC);

    assert_eq!(
        save(&fixture.manuscript, &first, "uma duas três", morning).await,
        3
    );
    assert_eq!(
        save(&fixture.manuscript, &first, "uma duas três quatro", morning).await,
        4
    );
    assert_eq!(
        save(&fixture.manuscript, &second, "cinco seis", morning).await,
        6
    );
    // Salvar o mesmo texto não conta de novo; cortar desconta.
    assert_eq!(
        save(&fixture.manuscript, &second, "cinco seis", morning).await,
        6
    );
    assert_eq!(save(&fixture.manuscript, &first, "uma", morning).await, 3);

    // No dia seguinte, a conta recomeça; um dia de cortes fica negativo.
    let tomorrow = morning + Duration::days(1);
    assert_eq!(
        save(&fixture.manuscript, &second, "cinco", tomorrow).await,
        -1
    );
    let progress = fixture
        .manuscript
        .writing_progress_at(tomorrow)
        .await
        .unwrap();
    assert_eq!(progress.day, "2026-12-11");
    assert_eq!(progress.words_today, -1);
    assert_eq!(
        fixture
            .manuscript
            .writing_progress_at(morning)
            .await
            .unwrap()
            .words_today,
        3
    );
}

#[tokio::test]
async fn the_day_follows_the_local_clock() {
    let fixture = Fixture::new().await;
    let manuscript = Manuscript::new(Arc::clone(&fixture.database))
        .with_utc_offset(UtcOffset::from_hms(-3, 0, 0).unwrap());
    let book = fixture.book("O Farol").await;
    let node = fixture.node(&book, NodeKind::Chapter, None, "Um").await;

    // 01:30 em UTC ainda é o dia anterior em Brasília.
    save(
        &manuscript,
        &node,
        "noite adentro",
        datetime!(2026-12-11 01:30 UTC),
    )
    .await;

    let progress = manuscript
        .writing_progress_at(datetime!(2026-12-11 01:45 UTC))
        .await
        .unwrap();
    assert_eq!(
        (progress.day.as_str(), progress.words_today),
        ("2026-12-10", 2)
    );
}

#[tokio::test]
async fn the_daily_goal_is_optional_and_limited() {
    let fixture = Fixture::new().await;
    sqlx::query(
        "INSERT INTO project_meta (id, name, format_version, created_with, created_at, updated_at) \
         VALUES ('p-1', 'Saga', 1, 'teste', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z')",
    )
    .execute(fixture.database.pool())
    .await
    .unwrap();
    assert_eq!(
        fixture
            .manuscript
            .writing_progress()
            .await
            .unwrap()
            .daily_goal,
        None
    );

    let progress = fixture.manuscript.set_daily_goal(Some(500)).await.unwrap();
    assert_eq!(progress.daily_goal, Some(500));
    assert_eq!(progress.words_today, 0);

    for goal in [0, DAILY_WORD_GOAL_MAX + 1] {
        let error = fixture
            .manuscript
            .set_daily_goal(Some(goal))
            .await
            .unwrap_err();
        assert!(matches!(
            error,
            CoreError::Validation {
                field: "dailyGoal",
                ..
            }
        ));
    }
    assert_eq!(
        fixture
            .manuscript
            .writing_progress()
            .await
            .unwrap()
            .daily_goal,
        Some(500)
    );
    assert_eq!(
        fixture
            .manuscript
            .set_daily_goal(None)
            .await
            .unwrap()
            .daily_goal,
        None
    );
}

#[tokio::test]
async fn a_book_keeps_its_word_goal_until_it_is_removed() {
    let fixture = Fixture::new().await;
    let book = fixture.book("O Farol").await;
    assert_eq!(book.word_goal, None);

    let details = |word_goal| BookDetails {
        title: book.title.clone(),
        subtitle: String::new(),
        genre: String::new(),
        description: String::new(),
        word_goal,
    };
    let updated = fixture
        .manuscript
        .update_book(&book.id, details(Some(90_000)))
        .await
        .unwrap();
    assert_eq!(updated.word_goal, Some(90_000));
    assert_eq!(
        fixture.manuscript.books().await.unwrap()[0].word_goal,
        Some(90_000)
    );
    let cleared = fixture
        .manuscript
        .update_book(&book.id, details(None))
        .await
        .unwrap();
    assert_eq!(cleared.word_goal, None);
}
