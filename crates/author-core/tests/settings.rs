//! Fluxo de preferências pela API pública do núcleo, com SQLite real em disco.

use author_core::AppCore;
use author_core::domain::settings::Theme;
use tempfile::TempDir;

#[tokio::test]
async fn theme_defaults_to_dark_on_first_run() {
    let dir = TempDir::new().unwrap();
    let core = AppCore::open(dir.path()).await.unwrap();

    assert_eq!(
        core.settings().appearance().await.unwrap().theme,
        Theme::Dark
    );
}

#[tokio::test]
async fn chosen_theme_survives_closing_and_reopening_the_app() {
    let dir = TempDir::new().unwrap();

    let core = AppCore::open(dir.path()).await.unwrap();
    let saved = core.settings().set_theme(Theme::Light).await.unwrap();
    assert_eq!(saved.theme, Theme::Light);
    core.close().await;

    let reopened = AppCore::open(dir.path()).await.unwrap();
    assert_eq!(
        reopened.settings().appearance().await.unwrap().theme,
        Theme::Light
    );

    reopened.settings().set_theme(Theme::Dark).await.unwrap();
    reopened.close().await;

    let third = AppCore::open(dir.path()).await.unwrap();
    assert_eq!(
        third.settings().appearance().await.unwrap().theme,
        Theme::Dark
    );
}

#[tokio::test]
async fn setting_the_theme_twice_keeps_a_single_row() {
    let dir = TempDir::new().unwrap();
    let core = AppCore::open(dir.path()).await.unwrap();

    core.settings().set_theme(Theme::Light).await.unwrap();
    core.settings().set_theme(Theme::Dark).await.unwrap();
    core.close().await;

    let pool =
        sqlx::SqlitePool::connect(&format!("sqlite://{}", dir.path().join("app.db").display()))
            .await
            .unwrap();
    let rows: Vec<(String, String, String)> =
        sqlx::query_as("SELECT key, value, updated_at FROM app_settings")
            .fetch_all(&pool)
            .await
            .unwrap();

    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].0, "appearance.theme");
    assert_eq!(rows[0].1, "\"dark\"");
    assert!(
        rows[0].2.ends_with('Z') && rows[0].2.len() == 24,
        "timestamp: {}",
        rows[0].2
    );
}

#[tokio::test]
async fn unreadable_stored_theme_falls_back_to_default_instead_of_failing() {
    let dir = TempDir::new().unwrap();
    let core = AppCore::open(dir.path()).await.unwrap();
    core.close().await;

    let pool =
        sqlx::SqlitePool::connect(&format!("sqlite://{}", dir.path().join("app.db").display()))
            .await
            .unwrap();
    sqlx::query(
        "INSERT INTO app_settings (key, value, updated_at) \
         VALUES ('appearance.theme', '\"sepia\"', '2026-12-09T20:00:00.000Z')",
    )
    .execute(&pool)
    .await
    .unwrap();
    pool.close().await;

    let reopened = AppCore::open(dir.path()).await.unwrap();
    assert_eq!(
        reopened.settings().appearance().await.unwrap().theme,
        Theme::Dark
    );
}

#[tokio::test]
async fn settings_table_rejects_values_that_are_not_json() {
    let dir = TempDir::new().unwrap();
    let core = AppCore::open(dir.path()).await.unwrap();
    core.close().await;

    let pool =
        sqlx::SqlitePool::connect(&format!("sqlite://{}", dir.path().join("app.db").display()))
            .await
            .unwrap();
    let result = sqlx::query(
        "INSERT INTO app_settings (key, value, updated_at) \
         VALUES ('qualquer.chave', 'isto não é JSON', '2026-12-09T20:00:00.000Z')",
    )
    .execute(&pool)
    .await;

    assert!(
        result.is_err(),
        "the CHECK (json_valid(value)) constraint must reject this"
    );
}

#[tokio::test]
async fn diagnostics_report_real_values() {
    let dir = TempDir::new().unwrap();
    let core = AppCore::open(dir.path()).await.unwrap();

    let diagnostics = core.database_diagnostics().await.unwrap();

    assert!(diagnostics.path.ends_with("app.db"));
    assert!(diagnostics.size_bytes > 0);
    assert_eq!(
        diagnostics.schema_version,
        diagnostics.latest_schema_version
    );
    assert_eq!(diagnostics.journal_mode, "wal");
    assert!(diagnostics.integrity_ok);
    assert!(diagnostics.integrity_problems.is_empty());
    assert!(diagnostics.sqlite_version.starts_with('3'));
}
