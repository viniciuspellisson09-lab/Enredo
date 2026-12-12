use std::path::Path;

use sqlx::migrate::Migrator;
use tempfile::TempDir;

use super::*;

/// Cria um conjunto de migrações em disco a partir de pares (arquivo, SQL).
async fn migrator_from(directory: &Path, migrations: &[(&str, &str)]) -> Migrator {
    std::fs::create_dir_all(directory).unwrap();
    for (file_name, sql) in migrations {
        std::fs::write(directory.join(file_name), sql).unwrap();
    }
    Migrator::new(directory).await.unwrap()
}

const V1: (&str, &str) = (
    "0001_notes.sql",
    "CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL) STRICT;",
);
const V2: (&str, &str) = (
    "0002_tags.sql",
    "CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT NOT NULL) STRICT;",
);
const V2_BROKEN: (&str, &str) = (
    "0002_broken.sql",
    "CREATE TABLE tags (id INTEGER PRIMARY KEY) STRICT; INSERT INTO table_that_does_not_exist VALUES (1);",
);

async fn table_exists(database: &Database, table: &str) -> bool {
    sqlx::query_scalar::<_, i64>("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1")
        .bind(table)
        .fetch_optional(database.pool())
        .await
        .unwrap()
        .is_some()
}

fn backups_in(directory: &Path) -> Vec<std::path::PathBuf> {
    let backups = directory.join(BACKUP_DIR);
    if !backups.exists() {
        return Vec::new();
    }
    std::fs::read_dir(backups)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect()
}

#[tokio::test]
async fn fresh_app_database_is_created_and_migrated() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("nested").join("app.db");

    let database = Database::open(&path, DatabaseKind::App).await.unwrap();

    assert!(path.exists());
    assert_eq!(
        database.schema_version().await.unwrap(),
        database.latest_known_version()
    );
    assert!(database.latest_known_version() >= 1);
    assert!(table_exists(&database, "app_settings").await);
    assert!(
        backups_in(path.parent().unwrap()).is_empty(),
        "a fresh database needs no backup"
    );
}

#[tokio::test]
async fn connections_use_the_required_pragmas() {
    let dir = TempDir::new().unwrap();
    let database = Database::open(&dir.path().join("app.db"), DatabaseKind::App)
        .await
        .unwrap();

    let foreign_keys: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
        .fetch_one(database.pool())
        .await
        .unwrap();
    let synchronous: i64 = sqlx::query_scalar("PRAGMA synchronous")
        .fetch_one(database.pool())
        .await
        .unwrap();
    let busy_timeout: i64 = sqlx::query_scalar("PRAGMA busy_timeout")
        .fetch_one(database.pool())
        .await
        .unwrap();

    assert_eq!(foreign_keys, 1, "foreign_keys must be ON");
    assert_eq!(synchronous, 2, "synchronous must be FULL");
    assert_eq!(busy_timeout, 5000);
    assert_eq!(database.journal_mode().await.unwrap(), "wal");
}

#[tokio::test]
async fn reopening_does_not_reapply_migrations_nor_create_backups() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("app.db");

    let first = Database::open(&path, DatabaseKind::App).await.unwrap();
    let installed_on: Vec<String> =
        sqlx::query_scalar("SELECT installed_on FROM _sqlx_migrations ORDER BY version")
            .fetch_all(first.pool())
            .await
            .unwrap();
    first.close().await;

    let second = Database::open(&path, DatabaseKind::App).await.unwrap();
    let installed_on_after: Vec<String> =
        sqlx::query_scalar("SELECT installed_on FROM _sqlx_migrations ORDER BY version")
            .fetch_all(second.pool())
            .await
            .unwrap();

    assert_eq!(installed_on, installed_on_after);
    assert!(backups_in(dir.path()).is_empty());
}

#[tokio::test]
async fn pending_migration_on_existing_database_backs_up_first_and_keeps_data() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("data.db");
    let v1 = migrator_from(&dir.path().join("m1"), &[V1]).await;
    let v2 = migrator_from(&dir.path().join("m2"), &[V1, V2]).await;

    let old = Database::open_with_migrator(&path, &v1).await.unwrap();
    sqlx::query("INSERT INTO notes (body) VALUES ('primeiro capítulo')")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let upgraded = Database::open_with_migrator(&path, &v2).await.unwrap();

    assert_eq!(upgraded.schema_version().await.unwrap(), 2);
    assert!(table_exists(&upgraded, "tags").await);
    let body: String = sqlx::query_scalar("SELECT body FROM notes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(body, "primeiro capítulo");

    let backups = backups_in(dir.path());
    assert_eq!(backups.len(), 1, "exactly one backup before migrating");
    let name = backups[0]
        .file_name()
        .unwrap()
        .to_string_lossy()
        .into_owned();
    assert!(
        name.starts_with("data-pre-migration-v1-"),
        "unexpected backup name: {name}"
    );

    // O backup é um banco íntegro, na versão anterior, com os dados originais.
    let backup = Database::open_with_migrator(&backups[0], &v1)
        .await
        .unwrap();
    assert_eq!(backup.schema_version().await.unwrap(), 1);
    assert!(!table_exists(&backup, "tags").await);
    let backup_body: String = sqlx::query_scalar("SELECT body FROM notes")
        .fetch_one(backup.pool())
        .await
        .unwrap();
    assert_eq!(backup_body, "primeiro capítulo");
}

#[tokio::test]
async fn failed_migration_leaves_database_at_previous_version_with_data_intact() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("data.db");
    let v1 = migrator_from(&dir.path().join("m1"), &[V1]).await;
    let broken = migrator_from(&dir.path().join("m2"), &[V1, V2_BROKEN]).await;

    let old = Database::open_with_migrator(&path, &v1).await.unwrap();
    sqlx::query("INSERT INTO notes (body) VALUES ('texto que não pode sumir')")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let error = Database::open_with_migrator(&path, &broken)
        .await
        .unwrap_err();
    assert!(
        matches!(error, CoreError::MigrationFailed { .. }),
        "got: {error:?}"
    );

    // Reabrir com o conjunto antigo mostra que nada da migração quebrada ficou para trás.
    let reopened = Database::open_with_migrator(&path, &v1).await.unwrap();
    assert_eq!(reopened.schema_version().await.unwrap(), 1);
    assert!(
        !table_exists(&reopened, "tags").await,
        "the failed migration must roll back"
    );
    let body: String = sqlx::query_scalar("SELECT body FROM notes")
        .fetch_one(reopened.pool())
        .await
        .unwrap();
    assert_eq!(body, "texto que não pode sumir");
    assert!(reopened.integrity_check().await.unwrap().is_ok());
    assert_eq!(
        backups_in(dir.path()).len(),
        1,
        "the pre-migration backup must exist"
    );
}

#[tokio::test]
async fn database_from_a_newer_app_version_is_refused_and_untouched() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("data.db");
    let v1 = migrator_from(&dir.path().join("m1"), &[V1]).await;
    let v2 = migrator_from(&dir.path().join("m2"), &[V1, V2]).await;

    let newer = Database::open_with_migrator(&path, &v2).await.unwrap();
    newer.close().await;
    let before = std::fs::read(&path).unwrap();

    let error = Database::open_with_migrator(&path, &v1).await.unwrap_err();

    match error {
        CoreError::DatabaseNewerThanApp {
            found, supported, ..
        } => {
            assert_eq!(found, 2);
            assert_eq!(supported, 1);
        }
        other => panic!("expected DatabaseNewerThanApp, got: {other:?}"),
    }
    assert_eq!(
        std::fs::read(&path).unwrap(),
        before,
        "the file must not be modified"
    );
    assert!(backups_in(dir.path()).is_empty());
}

#[tokio::test]
async fn file_that_is_not_a_database_is_reported_as_corrupted_and_preserved() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("app.db");
    let garbage = b"isto nao e um banco SQLite, e sim um arquivo qualquer com bytes suficientes \
                    para passar do tamanho do cabecalho de cem bytes que o SQLite verifica ao abrir."
        .to_vec();
    std::fs::write(&path, &garbage).unwrap();

    let error = Database::open(&path, DatabaseKind::App).await.unwrap_err();

    assert!(
        matches!(error, CoreError::DatabaseCorrupted { .. }),
        "got: {error:?}"
    );
    assert_eq!(error.code(), crate::ErrorCode::DatabaseCorrupted);
    assert_eq!(
        std::fs::read(&path).unwrap(),
        garbage,
        "the original file must be preserved"
    );
}

#[tokio::test]
async fn project_baseline_creates_project_meta_with_constraints() {
    let dir = TempDir::new().unwrap();
    let database = Database::open(&dir.path().join("project.db"), DatabaseKind::Project)
        .await
        .unwrap();

    assert!(table_exists(&database, "project_meta").await);
    assert!(
        !table_exists(&database, "app_settings").await,
        "migration sets must not mix"
    );

    let insert = "INSERT INTO project_meta (id, name, format_version, created_with, created_at, updated_at) \
                  VALUES (?1, ?2, ?3, '0.1.0', '2026-12-09T20:00:00.000Z', '2026-12-09T20:00:00.000Z')";

    sqlx::query(insert)
        .bind("0193a1b2-0000-7000-8000-000000000001")
        .bind("Meu romance")
        .bind(1_i64)
        .execute(database.pool())
        .await
        .unwrap();

    let blank_name = sqlx::query(insert)
        .bind("0193a1b2-0000-7000-8000-000000000002")
        .bind("   ")
        .bind(1_i64)
        .execute(database.pool())
        .await;
    assert!(blank_name.is_err(), "a blank project name must be rejected");

    let wrong_type = sqlx::query(insert)
        .bind("0193a1b2-0000-7000-8000-000000000003")
        .bind("Outro")
        .bind("não é número")
        .execute(database.pool())
        .await;
    assert!(wrong_type.is_err(), "STRICT tables must reject wrong types");
}

#[tokio::test]
async fn integrity_check_reports_ok_for_a_healthy_database() {
    let dir = TempDir::new().unwrap();
    let database = Database::open(&dir.path().join("app.db"), DatabaseKind::App)
        .await
        .unwrap();

    let report = database.integrity_check().await.unwrap();

    assert!(report.is_ok(), "problems: {:?}", report.problems);
    assert!(database.size_bytes().unwrap() > 0);
    assert!(!database.sqlite_version().await.unwrap().is_empty());
}

#[tokio::test]
async fn integrity_check_reports_foreign_key_violations() {
    let dir = TempDir::new().unwrap();
    let migrator = migrator_from(
        &dir.path().join("m"),
        &[(
            "0001_fk.sql",
            "CREATE TABLE parents (id INTEGER PRIMARY KEY) STRICT; \
             CREATE TABLE children (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES parents (id)) STRICT;",
        )],
    )
    .await;
    let database = Database::open_with_migrator(&dir.path().join("fk.db"), &migrator)
        .await
        .unwrap();

    // Com as chaves ativas, a violação é recusada na escrita.
    let rejected = sqlx::query("INSERT INTO children (id, parent_id) VALUES (1, 999)")
        .execute(database.pool())
        .await;
    assert!(
        rejected.is_err(),
        "foreign keys must be enforced on every connection"
    );

    // Simula um arquivo adulterado por fora: a verificação precisa apontar o problema.
    let mut connection = database.pool().acquire().await.unwrap();
    sqlx::query("PRAGMA foreign_keys = OFF")
        .execute(&mut *connection)
        .await
        .unwrap();
    sqlx::query("INSERT INTO children (id, parent_id) VALUES (1, 999)")
        .execute(&mut *connection)
        .await
        .unwrap();
    sqlx::query("PRAGMA foreign_keys = ON")
        .execute(&mut *connection)
        .await
        .unwrap();
    drop(connection);

    let report = database.integrity_check().await.unwrap();
    assert!(!report.is_ok());
    assert!(
        report.problems[0].contains("children"),
        "problems: {:?}",
        report.problems
    );
}

/// As migrações da FASE 0, como foram distribuídas.
const APP_PHASE_0: (&str, &str) = (
    "0001_init.sql",
    include_str!("../../../migrations/app/0001_init.sql"),
);
const PROJECT_PHASE_0: (&str, &str) = (
    "0001_baseline.sql",
    include_str!("../../../migrations/project/0001_baseline.sql"),
);

#[tokio::test]
async fn app_database_from_phase_0_gains_the_catalog_and_keeps_settings() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("app.db");

    let phase_0 = migrator_from(&dir.path().join("phase-0"), &[APP_PHASE_0]).await;
    let old = Database::open_with_migrator(&path, &phase_0).await.unwrap();
    sqlx::query("INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3)")
        .bind("appearance.theme")
        .bind("\"light\"")
        .bind("2026-12-09T20:00:00.000Z")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::App).await.unwrap();

    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    assert!(table_exists(&upgraded, "projects").await);
    let theme: String =
        sqlx::query_scalar("SELECT value FROM app_settings WHERE key = 'appearance.theme'")
            .fetch_one(upgraded.pool())
            .await
            .unwrap();
    assert_eq!(theme, "\"light\"");
    assert_eq!(
        backups_in(dir.path()).len(),
        1,
        "a database with data is backed up before migrating"
    );
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

#[tokio::test]
async fn project_database_from_phase_0_gains_details_and_keeps_its_identity() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let phase_0 = migrator_from(&dir.path().join("phase-0"), &[PROJECT_PHASE_0]).await;
    let old = Database::open_with_migrator(&path, &phase_0).await.unwrap();
    sqlx::query(
        "INSERT INTO project_meta (id, name, format_version, created_with, created_at, updated_at) \
         VALUES ('p-1', 'Livro antigo', 1, '0.1.0', '2026-12-09T20:00:00.000Z', '2026-12-09T20:00:00.000Z')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();

    let row = sqlx::query("SELECT id, name, description, genre, archived_at FROM project_meta")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(row.get::<String, _>("id"), "p-1");
    assert_eq!(row.get::<String, _>("name"), "Livro antigo");
    assert_eq!(row.get::<String, _>("description"), "");
    assert_eq!(row.get::<String, _>("genre"), "");
    assert_eq!(row.get::<Option<String>, _>("archived_at"), None);
    assert_eq!(backups_in(dir.path()).len(), 1);
}

/// As migrações do projeto na etapa 1.1 da FASE 1.
const PROJECT_STEP_1_1: [(&str, &str); 2] = [
    PROJECT_PHASE_0,
    (
        "0002_project_details.sql",
        include_str!("../../../migrations/project/0002_project_details.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_1_1_gains_books_and_structure_and_keeps_its_data() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_1_1 = migrator_from(&dir.path().join("step-1-1"), &PROJECT_STEP_1_1).await;
    let old = Database::open_with_migrator(&path, &step_1_1)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO project_meta \
         (id, name, format_version, created_with, created_at, updated_at, description, genre) \
         VALUES ('p-1', 'Maré Alta', 1, '0.1.0', '2026-12-10T02:00:00.000Z', \
                 '2026-12-10T02:00:00.000Z', 'Três irmãs.', 'Romance')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();

    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    assert!(table_exists(&upgraded, "books").await);
    assert!(table_exists(&upgraded, "manuscript_nodes").await);
    let row = sqlx::query("SELECT id, name, description, genre FROM project_meta")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(row.get::<String, _>("id"), "p-1");
    assert_eq!(row.get::<String, _>("name"), "Maré Alta");
    assert_eq!(row.get::<String, _>("description"), "Três irmãs.");
    assert_eq!(row.get::<String, _>("genre"), "Romance");
    assert_eq!(backups_in(dir.path()).len(), 1);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

/// As migrações do projeto na etapa 1.2 da FASE 1.
const PROJECT_STEP_1_2: [(&str, &str); 3] = [
    PROJECT_STEP_1_1[0],
    PROJECT_STEP_1_1[1],
    (
        "0003_manuscript_structure.sql",
        include_str!("../../../migrations/project/0003_manuscript_structure.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_1_2_gains_documents_and_keeps_its_structure() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_1_2 = migrator_from(&dir.path().join("step-1-2"), &PROJECT_STEP_1_2).await;
    let old = Database::open_with_migrator(&path, &step_1_2)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO books (id, title, position, created_at, updated_at) \
         VALUES ('b-1', 'O Farol', 0, '2026-12-10T03:00:00.000Z', '2026-12-10T03:00:00.000Z')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    for (id, parent, kind, title) in [
        ("c-1", None, "chapter", "Capítulo 1"),
        ("s-1", Some("c-1"), "scene", "Cena A"),
    ] {
        sqlx::query(
            "INSERT INTO manuscript_nodes \
             (id, book_id, parent_id, kind, title, position, created_at, updated_at) \
             VALUES (?1, 'b-1', ?2, ?3, ?4, 0, '2026-12-10T03:00:00.000Z', '2026-12-10T03:00:00.000Z')",
        )
        .bind(id)
        .bind(parent)
        .bind(kind)
        .bind(title)
        .execute(old.pool())
        .await
        .unwrap();
    }
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();

    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    assert!(table_exists(&upgraded, "documents").await);
    let titles: Vec<String> = sqlx::query_scalar("SELECT title FROM manuscript_nodes ORDER BY id")
        .fetch_all(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(titles, ["Capítulo 1", "Cena A"]);
    // Os itens que já existiam ficam sem texto até o primeiro salvamento.
    let documents: i64 = sqlx::query_scalar("SELECT count(*) FROM documents")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(documents, 0);
    assert_eq!(backups_in(dir.path()).len(), 1);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

/// As migrações do projeto na etapa 1.3 da FASE 1.
const PROJECT_STEP_1_3: [(&str, &str); 4] = [
    PROJECT_STEP_1_2[0],
    PROJECT_STEP_1_2[1],
    PROJECT_STEP_1_2[2],
    (
        "0004_documents.sql",
        include_str!("../../../migrations/project/0004_documents.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_1_3_gains_history_and_keeps_its_texts() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_1_3 = migrator_from(&dir.path().join("step-1-3"), &PROJECT_STEP_1_3).await;
    let old = Database::open_with_migrator(&path, &step_1_3)
        .await
        .unwrap();
    for statement in [
        "INSERT INTO books (id, title, position, created_at, updated_at) \
         VALUES ('b-1', 'O Farol', 0, '2026-12-10T03:00:00.000Z', '2026-12-10T03:00:00.000Z')",
        "INSERT INTO manuscript_nodes \
         (id, book_id, parent_id, kind, title, position, created_at, updated_at) \
         VALUES ('c-1', 'b-1', NULL, 'chapter', 'Capítulo 1', 0, \
         '2026-12-10T03:00:00.000Z', '2026-12-10T03:00:00.000Z')",
        "INSERT INTO documents (id, node_id, content, schema_version, revision, word_count, \
         char_count, content_hash, created_at, updated_at) \
         VALUES ('d-1', 'c-1', '{\"type\":\"doc\",\"content\":[]}', 1, 7, 0, 0, \
         'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', \
         '2026-12-10T03:00:00.000Z', '2026-12-10T04:00:00.000Z')",
    ] {
        sqlx::query(statement).execute(old.pool()).await.unwrap();
    }
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();

    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    assert!(table_exists(&upgraded, "document_versions").await);
    assert!(table_exists(&upgraded, "project_session").await);
    let revision: i64 = sqlx::query_scalar("SELECT revision FROM documents WHERE id = 'd-1'")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(revision, 7);
    // Os textos que já existiam começam sem histórico e sem sessão aberta.
    let rows: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM document_versions) + (SELECT count(*) FROM project_session)",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    assert_eq!(rows, 0);
    assert_eq!(backups_in(dir.path()).len(), 1);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

/// As migrações do projeto na etapa 1.4 da FASE 1.
const PROJECT_STEP_1_4: [(&str, &str); 5] = [
    PROJECT_STEP_1_3[0],
    PROJECT_STEP_1_3[1],
    PROJECT_STEP_1_3[2],
    PROJECT_STEP_1_3[3],
    (
        "0005_versions_and_sessions.sql",
        include_str!("../../../migrations/project/0005_versions_and_sessions.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_1_4_gains_the_change_counter() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_1_4 = migrator_from(&dir.path().join("step-1-4"), &PROJECT_STEP_1_4).await;
    let old = Database::open_with_migrator(&path, &step_1_4)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO books (id, title, position, created_at, updated_at) \
         VALUES ('b-1', 'O Farol', 0, '2026-12-10T03:00:00.000Z', '2026-12-10T03:00:00.000Z')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    let counter = || async {
        sqlx::query_scalar::<_, i64>("SELECT counter - backed_up FROM project_changes")
            .fetch_one(upgraded.pool())
            .await
            .unwrap()
    };
    // Um projeto que já existia conta como alterado.
    assert_eq!(counter().await, 1);
    // Cada alteração soma; o histórico e a sessão não contam.
    sqlx::query("UPDATE books SET title = 'O Farol Novo'")
        .execute(upgraded.pool())
        .await
        .unwrap();
    sqlx::query("DELETE FROM books")
        .execute(upgraded.pool())
        .await
        .unwrap();
    sqlx::query("INSERT INTO project_session (id, started_at, app_version) VALUES (1, 'x', 'y')")
        .execute(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(counter().await, 3);
    assert_eq!(backups_in(dir.path()).len(), 1);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

/// As migrações do projeto na etapa 1.5 da FASE 1.
const PROJECT_STEP_1_5: [(&str, &str); 6] = [
    PROJECT_STEP_1_4[0],
    PROJECT_STEP_1_4[1],
    PROJECT_STEP_1_4[2],
    PROJECT_STEP_1_4[3],
    PROJECT_STEP_1_4[4],
    (
        "0006_change_counter.sql",
        include_str!("../../../migrations/project/0006_change_counter.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_1_5_gains_goals_comments_and_covers_without_losing_books() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_1_5 = migrator_from(&dir.path().join("step-1-5"), &PROJECT_STEP_1_5).await;
    let old = Database::open_with_migrator(&path, &step_1_5)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO books (id, title, position, created_at, updated_at) \
         VALUES ('b-1', 'O Farol', 0, '2026-12-10T03:00:00.000Z', '2026-12-10T03:00:00.000Z')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    let goal: (String, Option<i64>) = sqlx::query_as("SELECT title, word_goal FROM books")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(goal, (String::from("O Farol"), None));
    // As metas respeitam os limites também no banco.
    let refused = sqlx::query("UPDATE books SET word_goal = 0")
        .execute(upgraded.pool())
        .await;
    assert!(refused.is_err());
    let days: i64 = sqlx::query_scalar("SELECT count(*) FROM writing_days")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(days, 0);
    // Etapas 1.6 e 1.7: comentários e capas começam vazios.
    let cover: Option<String> = sqlx::query_scalar("SELECT cover_asset_id FROM books")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(cover, None);
    let rows: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM comments) + (SELECT count(*) FROM assets)",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    assert_eq!(rows, 0);
    assert_eq!(backups_in(dir.path()).len(), 1);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

/// As migrações do projeto na etapa 1.7 da FASE 1 (última antes das fichas).
const PROJECT_STEP_1_7: [(&str, &str); 9] = [
    PROJECT_STEP_1_5[0],
    PROJECT_STEP_1_5[1],
    PROJECT_STEP_1_5[2],
    PROJECT_STEP_1_5[3],
    PROJECT_STEP_1_5[4],
    PROJECT_STEP_1_5[5],
    (
        "0007_goals.sql",
        include_str!("../../../migrations/project/0007_goals.sql"),
    ),
    (
        "0008_comments.sql",
        include_str!("../../../migrations/project/0008_comments.sql"),
    ),
    (
        "0009_covers.sql",
        include_str!("../../../migrations/project/0009_covers.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_1_7_gains_the_sheets_without_counting_as_changed() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_1_7 = migrator_from(&dir.path().join("step-1-7"), &PROJECT_STEP_1_7).await;
    let old = Database::open_with_migrator(&path, &step_1_7)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO books (id, title, position, created_at, updated_at) \
         VALUES ('b-1', 'O Farol', 0, '2026-12-10T03:00:00.000Z', '2026-12-10T03:00:00.000Z')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    let title: String = sqlx::query_scalar("SELECT title FROM books")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(title, "O Farol");
    let counts: (i64, i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM categories), (SELECT count(*) FROM templates), \
         (SELECT count(*) FROM template_fields), (SELECT count(*) FROM entities)",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    // 112 campos da etapa 2.1 e 264 da 0014 (modelos próprios do Mundo).
    assert_eq!(counts, (19, 19, 112 + 264, 0));
    // As categorias prontas não contam como alteração do autor.
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0);
    // Criar uma ficha conta.
    sqlx::query(
        "INSERT INTO entities (id, category_id, template_id, name, created_at, updated_at) \
         VALUES ('e-1', 'category-character', 'template-character', 'Inês', 'x', 'x')",
    )
    .execute(upgraded.pool())
    .await
    .unwrap();
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 1);
    assert_eq!(backups_in(dir.path()).len(), 1);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

const PROJECT_STEP_2_3: [(&str, &str); 10] = [
    PROJECT_STEP_1_7[0],
    PROJECT_STEP_1_7[1],
    PROJECT_STEP_1_7[2],
    PROJECT_STEP_1_7[3],
    PROJECT_STEP_1_7[4],
    PROJECT_STEP_1_7[5],
    PROJECT_STEP_1_7[6],
    PROJECT_STEP_1_7[7],
    PROJECT_STEP_1_7[8],
    (
        "0010_sheets.sql",
        include_str!("../../../migrations/project/0010_sheets.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_2_3_gains_relationship_types_and_keeps_its_sheets() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_2_3 = migrator_from(&dir.path().join("step-2-3"), &PROJECT_STEP_2_3).await;
    let old = Database::open_with_migrator(&path, &step_2_3)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO entities (id, category_id, template_id, name, created_at, updated_at) \
         VALUES ('e-1', 'category-character', 'template-character', 'Inês', 'x', 'x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    let counts: (i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM entities), (SELECT count(*) FROM relationship_types), \
         (SELECT count(*) FROM relationships)",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    assert_eq!(counts, (1, 14, 0));
    // Os tipos prontos não contam como alteração do autor.
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0);
    assert_eq!(backups_in(dir.path()).len(), 1);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

const PROJECT_STEP_2_4: [(&str, &str); 11] = [
    PROJECT_STEP_2_3[0],
    PROJECT_STEP_2_3[1],
    PROJECT_STEP_2_3[2],
    PROJECT_STEP_2_3[3],
    PROJECT_STEP_2_3[4],
    PROJECT_STEP_2_3[5],
    PROJECT_STEP_2_3[6],
    PROJECT_STEP_2_3[7],
    PROJECT_STEP_2_3[8],
    PROJECT_STEP_2_3[9],
    (
        "0011_relationships.sql",
        include_str!("../../../migrations/project/0011_relationships.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_2_4_gains_calendars_and_dates_keep_their_meaning() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_2_4 = migrator_from(&dir.path().join("step-2-4"), &PROJECT_STEP_2_4).await;
    let old = Database::open_with_migrator(&path, &step_2_4)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO entities (id, category_id, template_id, name, created_at, updated_at) \
         VALUES ('e-1', 'category-character', 'template-character', 'Inês', 'x', 'x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    // Uma data da etapa 2.2, sem calendário, e o registro dela no histórico.
    sqlx::query(
        "INSERT INTO entity_values (entity_id, field_id, value, updated_at) VALUES \
         ('e-1', 'field-character-birth_date', '{\"year\":302,\"month\":3}', 'x'), \
         ('e-1', 'field-character-occupation', '\"Faroleira\"', 'x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO entity_changes (id, entity_id, target, field_id, old_value, new_value, \
         changed_at) VALUES ('c-1', 'e-1', 'field', 'field-character-birth_date', NULL, \
         '{\"year\":302,\"month\":3}', 'x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    let calendars: (i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM calendars WHERE is_default = 1), \
         (SELECT count(*) FROM calendar_months), (SELECT count(*) FROM calendar_eras)",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    assert_eq!(calendars, (1, 12, 2));
    let values: Vec<String> =
        sqlx::query_scalar("SELECT value FROM entity_values ORDER BY field_id")
            .fetch_all(upgraded.pool())
            .await
            .unwrap();
    assert_eq!(
        values,
        [
            "{\"year\":302,\"month\":3,\"calendarId\":\"calendar-gregorian\"}",
            "\"Faroleira\""
        ]
    );
    let change: (Option<String>, String) =
        sqlx::query_as("SELECT old_value, new_value FROM entity_changes")
            .fetch_one(upgraded.pool())
            .await
            .unwrap();
    assert_eq!(change.0, None);
    assert!(change.1.contains("calendar-gregorian"));
    // Nada disso conta como alteração do autor.
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

const PROJECT_STEP_2_5: [(&str, &str); 12] = [
    PROJECT_STEP_2_4[0],
    PROJECT_STEP_2_4[1],
    PROJECT_STEP_2_4[2],
    PROJECT_STEP_2_4[3],
    PROJECT_STEP_2_4[4],
    PROJECT_STEP_2_4[5],
    PROJECT_STEP_2_4[6],
    PROJECT_STEP_2_4[7],
    PROJECT_STEP_2_4[8],
    PROJECT_STEP_2_4[9],
    PROJECT_STEP_2_4[10],
    (
        "0012_timeline.sql",
        include_str!("../../../migrations/project/0012_timeline.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_2_5_keeps_covers_and_images_when_assets_is_rebuilt() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_2_5 = migrator_from(&dir.path().join("step-2-5"), &PROJECT_STEP_2_5).await;
    let old = Database::open_with_migrator(&path, &step_2_5)
        .await
        .unwrap();
    let sha = "b".repeat(64);
    sqlx::query(
        "INSERT INTO assets (id, kind, file_name, mime, sha256, byte_size, width, height, \
         created_at) VALUES ('a-1', 'cover', ?1 || '.png', 'image/png', ?1, 10, 300, 450, \
         '2026-12-01T10:00:00.000Z')",
    )
    .bind(&sha)
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO entities (id, category_id, template_id, name, image_asset_id, created_at, \
         updated_at) VALUES ('e-1', 'category-character', 'template-character', 'Inês', 'a-1', \
         'x', 'x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    let asset: (String, String, String, Option<String>, Option<i64>) = sqlx::query_as(
        "SELECT kind, name, updated_at, deleted_at, width FROM assets WHERE id = 'a-1'",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    assert_eq!(
        asset,
        (
            String::from("cover"),
            String::new(),
            String::from("2026-12-01T10:00:00.000Z"),
            None,
            Some(300)
        )
    );
    let image: Option<String> =
        sqlx::query_scalar("SELECT image_asset_id FROM entities WHERE id = 'e-1'")
            .fetch_one(upgraded.pool())
            .await
            .unwrap();
    assert_eq!(image.as_deref(), Some("a-1"));
    let broken: Vec<(String,)> = sqlx::query_as("SELECT \"table\" FROM pragma_foreign_key_check")
        .fetch_all(upgraded.pool())
        .await
        .unwrap();
    assert!(broken.is_empty());
    // A troca da tabela não conta como alteração do autor.
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

const PROJECT_STEP_2_6: [(&str, &str); 13] = [
    PROJECT_STEP_2_5[0],
    PROJECT_STEP_2_5[1],
    PROJECT_STEP_2_5[2],
    PROJECT_STEP_2_5[3],
    PROJECT_STEP_2_5[4],
    PROJECT_STEP_2_5[5],
    PROJECT_STEP_2_5[6],
    PROJECT_STEP_2_5[7],
    PROJECT_STEP_2_5[8],
    PROJECT_STEP_2_5[9],
    PROJECT_STEP_2_5[10],
    PROJECT_STEP_2_5[11],
    (
        "0013_notes_files.sql",
        include_str!("../../../migrations/project/0013_notes_files.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_2_6_gets_richer_world_templates_and_keeps_values() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let step_2_6 = migrator_from(&dir.path().join("step-2-6"), &PROJECT_STEP_2_6).await;
    let old = Database::open_with_migrator(&path, &step_2_6)
        .await
        .unwrap();
    // O autor já tinha mexido no modelo de Cidade (uma seção própria) e
    // escrito na ficha de um lugar.
    sqlx::query(
        "INSERT INTO template_sections (id, template_id, key, title, position) \
         VALUES ('s-own', 'template-city', NULL, 'Bairros', 1)",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO entities (id, category_id, template_id, name, created_at, updated_at) \
         VALUES ('e-1', 'category-place', 'template-place', 'Farol', 'x', 'x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO entity_values (entity_id, field_id, value, updated_at) \
         VALUES ('e-1', 'field-place-history', '\"antigo\"', 'x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    let place: Vec<(String, i64)> = sqlx::query_as(
        "SELECT title, position FROM template_sections WHERE template_id = 'template-place' \
         ORDER BY position",
    )
    .fetch_all(upgraded.pool())
    .await
    .unwrap();
    let titles: Vec<&str> = place.iter().map(|(title, _)| title.as_str()).collect();
    assert_eq!(titles, ["Geral", "Geografia", "Ocupação", "Na história"]);
    // As seções novas vêm depois da que o autor criou.
    let city: Vec<String> = sqlx::query_scalar(
        "SELECT title FROM template_sections WHERE template_id = 'template-city' \
         ORDER BY position",
    )
    .fetch_all(upgraded.pool())
    .await
    .unwrap();
    assert_eq!(&city[..2], ["Geral", "Bairros"]);
    assert_eq!(city.len(), 6);
    let value: String = sqlx::query_scalar(
        "SELECT value FROM entity_values WHERE entity_id = 'e-1' \
         AND field_id = 'field-place-history'",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    assert_eq!(value, "\"antigo\"");
    let world_without_own_sections: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM templates t WHERE t.built_in_key IS NOT NULL \
         AND t.built_in_key <> 'character' \
         AND (SELECT COUNT(*) FROM template_sections s WHERE s.template_id = t.id) < 3",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    assert_eq!(world_without_own_sections, 0);
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

const PROJECT_STEP_2_7: [(&str, &str); 14] = [
    PROJECT_STEP_2_6[0],
    PROJECT_STEP_2_6[1],
    PROJECT_STEP_2_6[2],
    PROJECT_STEP_2_6[3],
    PROJECT_STEP_2_6[4],
    PROJECT_STEP_2_6[5],
    PROJECT_STEP_2_6[6],
    PROJECT_STEP_2_6[7],
    PROJECT_STEP_2_6[8],
    PROJECT_STEP_2_6[9],
    PROJECT_STEP_2_6[10],
    PROJECT_STEP_2_6[11],
    PROJECT_STEP_2_6[12],
    (
        "0014_world_templates.sql",
        include_str!("../../../migrations/project/0014_world_templates.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_before_step_2_7_is_searchable_without_new_changes() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let before = migrator_from(&dir.path().join("step-2-7"), &PROJECT_STEP_2_7).await;
    let old = Database::open_with_migrator(&path, &before).await.unwrap();
    sqlx::query(
        "INSERT INTO entities (id, category_id, template_id, name, summary, created_at, \
         updated_at) VALUES ('e-1', 'category-place', 'template-place', 'Farol da Ilha', \
         'Luz apagada desde a tempestade.', 'x', 'x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let upgraded = std::sync::Arc::new(Database::open(&path, DatabaseKind::Project).await.unwrap());
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    // O que já existia fica marcado para entrar no índice na primeira busca.
    let marked: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM search_dirty WHERE kind = 'entity' AND target_id = 'e-1'",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    assert_eq!(marked, 1);

    let search = crate::application::project_search::ProjectSearch::new(upgraded.clone());
    let hits = search.search("tempestade").await.unwrap();
    assert_eq!(
        hits.iter()
            .map(|hit| hit.title.as_str())
            .collect::<Vec<_>>(),
        ["Farol da Ilha"]
    );
    // Montar o índice não conta como alteração do projeto (sem backup novo).
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

const PROJECT_STEP_3_1: [(&str, &str); 15] = [
    PROJECT_STEP_2_7[0],
    PROJECT_STEP_2_7[1],
    PROJECT_STEP_2_7[2],
    PROJECT_STEP_2_7[3],
    PROJECT_STEP_2_7[4],
    PROJECT_STEP_2_7[5],
    PROJECT_STEP_2_7[6],
    PROJECT_STEP_2_7[7],
    PROJECT_STEP_2_7[8],
    PROJECT_STEP_2_7[9],
    PROJECT_STEP_2_7[10],
    PROJECT_STEP_2_7[11],
    PROJECT_STEP_2_7[12],
    PROJECT_STEP_2_7[13],
    (
        "0015_project_search.sql",
        include_str!("../../../migrations/project/0015_project_search.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_phase_2_gains_the_planning_without_counting_as_changed() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let before = migrator_from(&dir.path().join("step-3-1"), &PROJECT_STEP_3_1).await;
    let old = Database::open_with_migrator(&path, &before).await.unwrap();
    sqlx::query(
        "INSERT INTO entities (id, category_id, template_id, name, created_at, updated_at) \
         VALUES ('e-1', 'category-character', 'template-character', 'Inês', 'x', 'x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    for table in [
        "plot_threads",
        "scene_plans",
        "scene_threads",
        "plot_changes",
        "boards",
        "board_columns",
        "board_lanes",
        "plot_cards",
        "card_entities",
        "card_threads",
    ] {
        assert!(table_exists(&upgraded, table).await, "{table}");
    }
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0, "atualizar não conta como alteração");
    // Uma linha que cita a ficha de antes.
    sqlx::query(
        "INSERT INTO plot_threads (id, name, kind, tone, entity_id, position, created_at, \
         updated_at) VALUES ('t-1', 'Arco', 'character', 0, 'e-1', 0, 'x', 'x')",
    )
    .execute(upgraded.pool())
    .await
    .unwrap();
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

const PROJECT_STEP_3_4: [(&str, &str); 17] = [
    PROJECT_STEP_3_1[0],
    PROJECT_STEP_3_1[1],
    PROJECT_STEP_3_1[2],
    PROJECT_STEP_3_1[3],
    PROJECT_STEP_3_1[4],
    PROJECT_STEP_3_1[5],
    PROJECT_STEP_3_1[6],
    PROJECT_STEP_3_1[7],
    PROJECT_STEP_3_1[8],
    PROJECT_STEP_3_1[9],
    PROJECT_STEP_3_1[10],
    PROJECT_STEP_3_1[11],
    PROJECT_STEP_3_1[12],
    PROJECT_STEP_3_1[13],
    PROJECT_STEP_3_1[14],
    (
        "0016_plot_threads.sql",
        include_str!("../../../migrations/project/0016_plot_threads.sql"),
    ),
    (
        "0017_plot_boards.sql",
        include_str!("../../../migrations/project/0017_plot_boards.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_3_3_gains_arcs_and_keeps_the_plot_history() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let before = migrator_from(&dir.path().join("step-3-4"), &PROJECT_STEP_3_4).await;
    let old = Database::open_with_migrator(&path, &before).await.unwrap();
    for statement in [
        "INSERT INTO plot_threads (id, name, kind, tone, position, created_at, updated_at) \
         VALUES ('t-1', 'A herança', 'main', 0, 0, 'x', 'x')",
        "INSERT INTO plot_changes (id, target_kind, target_id, field, old_value, new_value, \
         changed_at) VALUES ('c-1', 'thread', 't-1', 'name', '\"A casa\"', '\"A herança\"', 'x')",
        "UPDATE project_changes SET backed_up = counter",
    ] {
        sqlx::query(statement).execute(old.pool()).await.unwrap();
    }
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    for table in ["arcs", "arc_points", "plot_changes"] {
        assert!(table_exists(&upgraded, table).await, "{table}");
    }
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0, "atualizar não conta como alteração");
    let kept: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM plot_changes WHERE id = 'c-1'")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(kept, 1, "o histórico de antes continua");
    // O histórico aceita arcos e ainda some junto com a linha.
    sqlx::query(
        "INSERT INTO plot_changes (id, target_kind, target_id, field, changed_at) \
         VALUES ('c-2', 'arcPoint', 'p-1', 'state', 'x')",
    )
    .execute(upgraded.pool())
    .await
    .unwrap();
    sqlx::query("DELETE FROM plot_threads WHERE id = 't-1'")
        .execute(upgraded.pool())
        .await
        .unwrap();
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM plot_changes WHERE id = 'c-1'")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(left, 0);
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

const PROJECT_STEP_3_5: [(&str, &str); 18] = [
    PROJECT_STEP_3_4[0],
    PROJECT_STEP_3_4[1],
    PROJECT_STEP_3_4[2],
    PROJECT_STEP_3_4[3],
    PROJECT_STEP_3_4[4],
    PROJECT_STEP_3_4[5],
    PROJECT_STEP_3_4[6],
    PROJECT_STEP_3_4[7],
    PROJECT_STEP_3_4[8],
    PROJECT_STEP_3_4[9],
    PROJECT_STEP_3_4[10],
    PROJECT_STEP_3_4[11],
    PROJECT_STEP_3_4[12],
    PROJECT_STEP_3_4[13],
    PROJECT_STEP_3_4[14],
    PROJECT_STEP_3_4[15],
    PROJECT_STEP_3_4[16],
    (
        "0018_plot_arcs.sql",
        include_str!("../../../migrations/project/0018_plot_arcs.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_3_4_gains_saved_maps_that_follow_the_sheets() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let before = migrator_from(&dir.path().join("step-3-5"), &PROJECT_STEP_3_5).await;
    let old = Database::open_with_migrator(&path, &before).await.unwrap();
    for statement in [
        "INSERT INTO entities (id, category_id, template_id, name, created_at, updated_at) \
         VALUES ('ines', 'category-character', 'template-character', 'Inês', 'x', 'x')",
        "UPDATE project_changes SET backed_up = counter",
    ] {
        sqlx::query(statement).execute(old.pool()).await.unwrap();
    }
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0, "atualizar não conta como alteração");
    for statement in [
        "INSERT INTO relationship_maps (id, name, center_entity_id, position, created_at, \
         updated_at) VALUES ('m-1', 'Família', 'ines', 0, 'x', 'x')",
        "INSERT INTO relationship_map_pins (map_id, entity_id, x, y) VALUES ('m-1', 'ines', 10, -4)",
        "INSERT INTO relationship_map_categories (map_id, category_id) \
         VALUES ('m-1', 'category-character')",
        "DELETE FROM entities WHERE id = 'ines'",
    ] {
        sqlx::query(statement)
            .execute(upgraded.pool())
            .await
            .unwrap();
    }
    // Apagar a ficha de vez tira a posição e o centro; o mapa continua.
    let (center, pins): (Option<String>, i64) = sqlx::query_as(
        "SELECT center_entity_id, (SELECT COUNT(*) FROM relationship_map_pins) \
         FROM relationship_maps WHERE id = 'm-1'",
    )
    .fetch_one(upgraded.pool())
    .await
    .unwrap();
    assert_eq!((center, pins), (None, 0));
    assert!(upgraded.integrity_check().await.unwrap().is_ok());
}

const PROJECT_STEP_3_6: [(&str, &str); 19] = [
    PROJECT_STEP_3_5[0],
    PROJECT_STEP_3_5[1],
    PROJECT_STEP_3_5[2],
    PROJECT_STEP_3_5[3],
    PROJECT_STEP_3_5[4],
    PROJECT_STEP_3_5[5],
    PROJECT_STEP_3_5[6],
    PROJECT_STEP_3_5[7],
    PROJECT_STEP_3_5[8],
    PROJECT_STEP_3_5[9],
    PROJECT_STEP_3_5[10],
    PROJECT_STEP_3_5[11],
    PROJECT_STEP_3_5[12],
    PROJECT_STEP_3_5[13],
    PROJECT_STEP_3_5[14],
    PROJECT_STEP_3_5[15],
    PROJECT_STEP_3_5[16],
    PROJECT_STEP_3_5[17],
    (
        "0019_relationship_maps.sql",
        include_str!("../../../migrations/project/0019_relationship_maps.sql"),
    ),
];

#[tokio::test]
async fn project_database_from_step_3_5_gains_timeline_checks_and_ruler_views() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");

    let before = migrator_from(&dir.path().join("step-3-6"), &PROJECT_STEP_3_6).await;
    let old = Database::open_with_migrator(&path, &before).await.unwrap();
    for statement in [
        "INSERT INTO entities (id, category_id, template_id, name, created_at, updated_at) \
         VALUES ('ines', 'category-character', 'template-character', 'Inês', 'x', 'x')",
        "UPDATE project_changes SET backed_up = counter",
    ] {
        sqlx::query(statement).execute(old.pool()).await.unwrap();
    }
    old.close().await;

    let upgraded = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(
        upgraded.schema_version().await.unwrap(),
        upgraded.latest_known_version()
    );
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0, "atualizar não conta como alteração");
    for statement in [
        "INSERT INTO timeline_checks_ignored (check_key, kind, reason, created_at) \
         VALUES ('sceneOutOfOrder:a:b', 'sceneOutOfOrder', 'Flashback', 'x')",
        "INSERT INTO timeline_views (id, name, lane_kind, position, created_at, updated_at) \
         VALUES ('v-1', 'Família', 'character', 0, 'x', 'x')",
        "INSERT INTO timeline_view_lanes (view_id, position, entity_id) VALUES ('v-1', 0, 'ines')",
        "DELETE FROM entities WHERE id = 'ines'",
    ] {
        sqlx::query(statement)
            .execute(upgraded.pool())
            .await
            .unwrap();
    }
    let lanes: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM timeline_view_lanes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert_eq!(lanes, 0, "a faixa some com a ficha apagada de vez");
    // Faixa sem ficha nem linha, ou com as duas, é recusada; motivo vazio também.
    for statement in [
        "INSERT INTO timeline_view_lanes (view_id, position) VALUES ('v-1', 1)",
        "INSERT INTO timeline_checks_ignored (check_key, kind, reason, created_at) \
         VALUES ('k', 'afterDeath', '  ', 'x')",
        "INSERT INTO timeline_checks_ignored (check_key, kind, reason, created_at) \
         VALUES ('k', 'outraCoisa', 'Motivo', 'x')",
    ] {
        assert!(
            sqlx::query(statement)
                .execute(upgraded.pool())
                .await
                .is_err()
        );
    }
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(upgraded.pool())
        .await
        .unwrap();
    assert!(pending > 0, "marcas e vistas contam como alteração");
}

#[tokio::test]
async fn project_from_step_3_6_keeps_index_and_pending_changes_and_adds_plot() {
    use crate::application::project_search::ProjectSearch;
    use std::sync::Arc;

    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");
    let mut migrations = PROJECT_STEP_3_6.to_vec();
    migrations.push((
        "0020_timeline_checks.sql",
        include_str!("../../../migrations/project/0020_timeline_checks.sql"),
    ));
    let before = migrator_from(&dir.path().join("step-3-7"), &migrations).await;
    let old = Arc::new(Database::open_with_migrator(&path, &before).await.unwrap());
    for statement in [
        "INSERT INTO entities (id, category_id, template_id, name, created_at, updated_at) VALUES
         ('e1','category-place','template-place','Farol','x','x'),
         ('e2','category-place','template-place','Porto','x','x')",
        "INSERT INTO plot_threads (id,name,kind,tone,position,created_at,updated_at)
         VALUES ('t','A herança','main',0,0,'x','x')",
        "INSERT INTO boards (id,name,position,created_at,updated_at) VALUES ('b','Atos',0,'x','x')",
        "INSERT INTO board_columns (id,board_id,name,position,created_at) VALUES ('col','b','Ato I',0,'x')",
        "INSERT INTO plot_cards (id,board_id,column_id,title,kind,position,created_at,updated_at)
         VALUES ('c','b','col','Revelação','scene',0,'x','x')",
    ] {
        sqlx::query(statement).execute(old.pool()).await.unwrap();
    }
    ProjectSearch::new(old.clone()).refresh().await.unwrap();
    sqlx::query("UPDATE entities SET name = 'Ilha' WHERE id = 'e2'")
        .execute(old.pool())
        .await
        .unwrap();
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(old.pool())
        .await
        .unwrap();
    old.close().await;

    let db = Arc::new(Database::open(&path, DatabaseKind::Project).await.unwrap());
    assert!(db.integrity_check().await.unwrap().is_ok());
    let search = ProjectSearch::new(db.clone());
    for (query, title) in [
        ("heranca", "A herança"),
        ("revel", "Revelação"),
        ("farol", "Farol"),
        ("ilha", "Ilha"),
    ] {
        assert_eq!(search.search(query).await.unwrap()[0].title, title);
    }
    assert!(search.search("porto").await.unwrap().is_empty());
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(db.pool())
        .await
        .unwrap();
    assert_eq!(pending, 0);
    sqlx::query("DELETE FROM entities WHERE id = 'e1'")
        .execute(db.pool())
        .await
        .unwrap();
    search.refresh().await.unwrap();
    let indexed: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM search_docs WHERE target_id = 'e1'")
            .fetch_one(db.pool())
            .await
            .unwrap();
    assert_eq!(indexed, 0, "gatilho da 0015 continua ativo");
    // Como na restauração de um backup, confira o arquivo reaberto. Uma
    // conexão que leu o FTS5 antes da exclusão pode reter o índice antigo.
    db.close().await;
    let reopened = Database::open(&path, DatabaseKind::Project).await.unwrap();
    let report = reopened.integrity_check().await.unwrap();
    assert!(report.is_ok(), "{report:?}");
}

#[tokio::test]
async fn step_4_2_projects_keep_their_content_and_back_up_changes_to_conversations() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("project.db");
    let mut migrations = PROJECT_STEP_3_6.to_vec();
    migrations.extend([
        (
            "0020_timeline_checks.sql",
            include_str!("../../../migrations/project/0020_timeline_checks.sql"),
        ),
        (
            "0021_plot_search.sql",
            include_str!("../../../migrations/project/0021_plot_search.sql"),
        ),
    ]);
    let before = migrator_from(&dir.path().join("step-4-2"), &migrations).await;
    let old = Database::open_with_migrator(&path, &before).await.unwrap();
    sqlx::query(
        "INSERT INTO plot_threads (id,name,kind,tone,position,created_at,updated_at)
                 VALUES ('t','A herança','main',0,0,'x','x')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(old.pool())
        .await
        .unwrap();
    assert!(!table_exists(&old, "ai_turns").await);
    old.close().await;
    let db = Database::open(&path, DatabaseKind::Project).await.unwrap();
    assert_eq!(backups_in(dir.path()).len(), 1);
    let name: String = sqlx::query_scalar("SELECT name FROM plot_threads WHERE id='t'")
        .fetch_one(db.pool())
        .await
        .unwrap();
    assert_eq!(name, "A herança");
    for statement in [
        "INSERT INTO ai_conversations VALUES ('c','Cena','x')",
        "INSERT INTO ai_turns(id,conversation_id,payload) VALUES ('t','c','{}')",
        "DELETE FROM ai_conversations WHERE id='c'",
    ] {
        sqlx::query(statement).execute(db.pool()).await.unwrap();
    }
    let remaining: i64 = sqlx::query_scalar("SELECT count(*) FROM ai_turns")
        .fetch_one(db.pool())
        .await
        .unwrap();
    assert_eq!(remaining, 0);
    let pending: i64 = sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
        .fetch_one(db.pool())
        .await
        .unwrap();
    assert_eq!(pending, 2);
    assert!(db.integrity_check().await.unwrap().is_ok());
}
