use std::path::PathBuf;

use sqlx::migrate::Migrator;
use tempfile::TempDir;

use super::*;
use crate::error::ErrorCode;
use crate::infrastructure::db::DatabaseKind;

/// Uma biblioteca sobre uma pasta temporária, com `app.db` real.
struct Fixture {
    dir: TempDir,
    app_database: Database,
    library: Library,
}

impl Fixture {
    async fn new() -> Self {
        Self::open_in(TempDir::new().unwrap()).await
    }

    async fn open_in(dir: TempDir) -> Self {
        let app_database = Database::open(&dir.path().join("app.db"), DatabaseKind::App)
            .await
            .unwrap();
        let library = Library::new(
            ProjectCatalog::new(app_database.pool().clone()),
            dir.path().join("library"),
            BackupPolicy {
                dir: dir.path().join("Backups"),
                auto_enabled: false,
                keep: 3,
                utc_offset: UtcOffset::UTC,
            },
        )
        .unwrap();
        Self {
            dir,
            app_database,
            library,
        }
    }

    /// Fecha tudo e abre de novo sobre a mesma pasta, como ao reiniciar o aplicativo.
    async fn restart(self) -> Self {
        self.library.close_project().await;
        self.app_database.close().await;
        Self::open_in(self.dir).await
    }

    /// Como `restart`, mas sem o `app.db`: o catálogo começa vazio.
    async fn restart_without_catalog(self) -> Self {
        self.library.close_project().await;
        self.app_database.close().await;
        for file in ["app.db", "app.db-wal", "app.db-shm"] {
            let path = self.dir.path().join(file);
            if path.exists() {
                std::fs::remove_file(path).unwrap();
            }
        }
        Self::open_in(self.dir).await
    }

    fn library_dir(&self) -> PathBuf {
        self.dir.path().join("library")
    }

    async fn folder_of(&self, id: &str) -> PathBuf {
        let entry = self.library.catalog.get(id).await.unwrap().unwrap();
        self.library_dir().join(entry.folder_name)
    }

    fn folders(&self) -> Vec<String> {
        let mut folders: Vec<String> = std::fs::read_dir(self.library_dir())
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        folders.sort();
        folders
    }

    async fn create(&self, name: &str) -> ProjectSummary {
        self.library.create(details(name, "", "")).await.unwrap()
    }
}

fn details(name: &str, description: &str, genre: &str) -> ProjectDetails {
    ProjectDetails {
        name: name.to_owned(),
        description: description.to_owned(),
        genre: genre.to_owned(),
    }
}

fn code_of<T: std::fmt::Debug>(result: CoreResult<T>) -> ErrorCode {
    result.unwrap_err().code()
}

#[tokio::test]
async fn context_cannot_open_another_project_or_reuse_a_closed_session() {
    let fixture = Fixture::new().await;
    let first = fixture.create("Um").await;
    let second = fixture.create("Dois").await;
    let library = &fixture.library;
    library.open(&first.id).await.unwrap();
    library
        .sheets(&first.id)
        .await
        .unwrap()
        .create_entity("category-character", "Inês")
        .await
        .unwrap();
    let request = crate::domain::ai_context::ContextRequest {
        node_id: None,
        selection: None,
        include_drafts: false,
        include_current: false,
        kinds: vec![crate::domain::project_search::SearchKind::Entity],
        query: "ines".into(),
        excluded: vec![],
        budget: 512,
    };
    assert_eq!(
        library
            .ai_context(&first.id, &request)
            .await
            .unwrap()
            .sources
            .len(),
        1
    );
    library.open(&second.id).await.unwrap();
    assert_eq!(
        code_of(library.ai_context(&first.id, &request).await),
        ErrorCode::NotFound
    );
    assert_eq!(library.open_project_id().await, Some(second.id.clone()));
    assert!(
        library
            .ai_context(&second.id, &request)
            .await
            .unwrap()
            .sources
            .is_empty()
    );
    library.close_project().await;
    assert_eq!(
        code_of(library.ai_context(&second.id, &request).await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn creating_a_project_makes_its_folder_and_database_and_lists_it() {
    let fixture = Fixture::new().await;

    let project = fixture
        .library
        .create(details(
            "  A Saga do Vento ",
            " Uma jornada. ",
            " Fantasia ",
        ))
        .await
        .unwrap();

    assert_eq!(project.name, "A Saga do Vento");
    assert_eq!(project.description, "Uma jornada.");
    assert_eq!(project.genre, "Fantasia");
    assert!(project.available);
    assert_eq!(project.archived_at, None);
    assert_eq!(project.last_opened_at, None);
    assert_eq!(project.created_at, project.updated_at);

    let folder = fixture.folder_of(&project.id).await;
    assert!(
        folder
            .file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("a-saga-do-vento-")
    );
    assert!(folder.join(PROJECT_DATABASE_FILE).is_file());

    assert_eq!(fixture.library.list().await.unwrap(), vec![project]);
}

#[tokio::test]
async fn projects_with_the_same_name_are_distinct_and_live_in_distinct_folders() {
    let fixture = Fixture::new().await;

    let first = fixture.create("Rascunho").await;
    let second = fixture.create("Rascunho").await;

    assert_ne!(first.id, second.id);
    assert_ne!(
        fixture.folder_of(&first.id).await,
        fixture.folder_of(&second.id).await
    );
    assert_eq!(fixture.library.list().await.unwrap().len(), 2);
}

#[tokio::test]
async fn an_invalid_project_is_refused_and_leaves_nothing_behind() {
    let fixture = Fixture::new().await;

    assert_eq!(
        code_of(fixture.library.create(details("   ", "", "")).await),
        ErrorCode::Validation
    );
    assert_eq!(
        code_of(
            fixture
                .library
                .create(details("Nome", "", &"g".repeat(200)))
                .await
        ),
        ErrorCode::Validation
    );

    assert!(fixture.folders().is_empty());
    assert!(fixture.library.list().await.unwrap().is_empty());
}

#[tokio::test]
async fn editing_details_changes_the_project_but_not_its_folder() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Título provisório").await;
    let folder_before = fixture.folder_of(&project.id).await;

    let updated = fixture
        .library
        .update(
            &project.id,
            details("Coração de Ônix", "Volume um.", "Romance"),
        )
        .await
        .unwrap();

    assert_eq!(updated.id, project.id);
    assert_eq!(updated.name, "Coração de Ônix");
    assert_eq!(updated.description, "Volume um.");
    assert_eq!(updated.genre, "Romance");
    assert_eq!(updated.created_at, project.created_at);
    assert!(updated.updated_at >= project.updated_at);
    assert_eq!(fixture.folder_of(&project.id).await, folder_before);

    // O dado vive no projeto, não só no catálogo: sobrevive à perda do catálogo.
    let fixture = fixture.restart_without_catalog().await;
    fixture.library.reconcile().await.unwrap();
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].name, "Coração de Ônix");
    assert_eq!(listed[0].genre, "Romance");
}

#[tokio::test]
async fn editing_refuses_invalid_details_and_unknown_projects() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Original").await;

    assert_eq!(
        code_of(
            fixture
                .library
                .update(&project.id, details("", "", ""))
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code_of(
            fixture
                .library
                .update("nao-existe", details("Nome", "", ""))
                .await
        ),
        ErrorCode::NotFound
    );
    assert_eq!(fixture.library.list().await.unwrap()[0].name, "Original");
}

#[tokio::test]
async fn archiving_is_reversible_keeps_the_files_and_survives_a_lost_catalog() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Projeto engavetado").await;

    let archived = fixture
        .library
        .set_archived(&project.id, true)
        .await
        .unwrap();
    let archived_at = archived.archived_at.clone().unwrap();
    assert!(archived.available);
    assert!(
        fixture
            .folder_of(&project.id)
            .await
            .join(PROJECT_DATABASE_FILE)
            .is_file()
    );

    // Arquivar de novo não muda a data original.
    let again = fixture
        .library
        .set_archived(&project.id, true)
        .await
        .unwrap();
    assert_eq!(again.archived_at.as_deref(), Some(archived_at.as_str()));

    let fixture = fixture.restart_without_catalog().await;
    fixture.library.reconcile().await.unwrap();
    assert_eq!(
        fixture.library.list().await.unwrap()[0]
            .archived_at
            .as_deref(),
        Some(archived_at.as_str())
    );

    let restored = fixture
        .library
        .set_archived(&project.id, false)
        .await
        .unwrap();
    assert_eq!(restored.archived_at, None);
}

#[tokio::test]
async fn a_duplicate_is_a_new_independent_project_with_the_same_content() {
    let fixture = Fixture::new().await;
    let original = fixture
        .library
        .create(details("Original", "Descrição original.", "Fantasia"))
        .await
        .unwrap();
    fixture
        .library
        .set_archived(&original.id, true)
        .await
        .unwrap();
    let assets = fixture.folder_of(&original.id).await.join(ASSETS_DIR);
    std::fs::create_dir_all(assets.join("capas")).unwrap();
    std::fs::write(assets.join("capas").join("capa.png"), b"imagem").unwrap();

    let copy = fixture
        .library
        .duplicate(&original.id, "  Original (cópia) ")
        .await
        .unwrap();

    assert_ne!(copy.id, original.id);
    assert_eq!(copy.name, "Original (cópia)");
    assert_eq!(copy.description, "Descrição original.");
    assert_eq!(copy.genre, "Fantasia");
    assert_eq!(
        copy.archived_at, None,
        "a copy starts active even when the source is archived"
    );
    assert_eq!(copy.last_opened_at, None);
    assert!(copy.available);

    let copy_folder = fixture.folder_of(&copy.id).await;
    assert_ne!(copy_folder, fixture.folder_of(&original.id).await);
    assert_eq!(
        std::fs::read(copy_folder.join(ASSETS_DIR).join("capas").join("capa.png")).unwrap(),
        b"imagem"
    );

    // Alterar a cópia não toca no original, e vice-versa.
    fixture
        .library
        .update(&copy.id, details("Outro rumo", "", ""))
        .await
        .unwrap();
    std::fs::write(
        copy_folder.join(ASSETS_DIR).join("capas").join("capa.png"),
        b"outra",
    )
    .unwrap();

    let projects = fixture.library.list().await.unwrap();
    let original_now = projects
        .iter()
        .find(|project| project.id == original.id)
        .unwrap();
    assert_eq!(original_now.name, "Original");
    assert_eq!(original_now.description, "Descrição original.");
    assert!(original_now.archived_at.is_some());
    assert_eq!(
        std::fs::read(assets.join("capas").join("capa.png")).unwrap(),
        b"imagem"
    );

    // A cópia tem identidade própria também dentro do seu banco.
    let fixture = fixture.restart_without_catalog().await;
    let report = fixture.library.reconcile().await.unwrap();
    assert_eq!(report.registered, 2);
    assert!(report.skipped.is_empty());
}

#[tokio::test]
async fn duplicating_refuses_an_invalid_name_and_leaves_nothing_behind() {
    let fixture = Fixture::new().await;
    let original = fixture.create("Original").await;

    assert_eq!(
        code_of(fixture.library.duplicate(&original.id, "  ").await),
        ErrorCode::Validation
    );
    assert_eq!(
        code_of(fixture.library.duplicate("nao-existe", "Cópia").await),
        ErrorCode::NotFound
    );
    assert_eq!(fixture.folders().len(), 1);
}

#[tokio::test]
async fn opening_records_the_access_and_keeps_one_project_open_at_a_time() {
    let fixture = Fixture::new().await;
    let first = fixture.create("Primeiro").await;
    let second = fixture.create("Segundo").await;
    assert_eq!(fixture.library.open_project_id().await, None);

    let opened = fixture.library.open(&first.id).await.unwrap();
    assert!(opened.last_opened_at.is_some());
    assert_eq!(
        fixture.library.open_project_id().await.as_deref(),
        Some(first.id.as_str())
    );

    // Editar o projeto aberto usa a conexão já aberta.
    let renamed = fixture
        .library
        .update(&first.id, details("Primeiro, revisto", "", ""))
        .await
        .unwrap();
    assert_eq!(renamed.name, "Primeiro, revisto");
    assert_eq!(renamed.last_opened_at, opened.last_opened_at);

    fixture.library.open(&second.id).await.unwrap();
    assert_eq!(
        fixture.library.open_project_id().await.as_deref(),
        Some(second.id.as_str())
    );

    // O aberto mais recentemente vem primeiro na biblioteca.
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed[0].id, second.id);

    fixture.library.close_project().await;
    assert_eq!(fixture.library.open_project_id().await, None);
    assert_eq!(
        code_of(fixture.library.open("nao-existe").await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn a_project_whose_folder_vanished_is_flagged_and_can_only_be_forgotten() {
    let fixture = Fixture::new().await;
    let kept = fixture.create("Fica").await;
    let lost = fixture.create("Some").await;
    let lost_folder = fixture.folder_of(&lost.id).await;
    let moved_away = fixture.dir.path().join("fora-da-biblioteca");
    std::fs::rename(&lost_folder, &moved_away).unwrap();

    let listed = fixture.library.list().await.unwrap();
    let lost_now = listed.iter().find(|project| project.id == lost.id).unwrap();
    assert!(!lost_now.available);
    assert_eq!(lost_now.name, "Some");

    assert_eq!(
        code_of(fixture.library.open(&lost.id).await),
        ErrorCode::NotFound
    );
    assert_eq!(
        code_of(
            fixture
                .library
                .update(&lost.id, details("Novo", "", ""))
                .await
        ),
        ErrorCode::NotFound
    );
    assert_eq!(
        code_of(fixture.library.duplicate(&lost.id, "Cópia").await),
        ErrorCode::NotFound
    );

    // Um projeto disponível não pode ser esquecido por este caminho.
    assert_eq!(
        code_of(fixture.library.forget_missing(&kept.id).await),
        ErrorCode::Validation
    );

    fixture.library.forget_missing(&lost.id).await.unwrap();
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, kept.id);
    assert!(
        moved_away.join(PROJECT_DATABASE_FILE).is_file(),
        "forgetting never deletes files"
    );
}

#[tokio::test]
async fn reconcile_rebuilds_a_lost_catalog_from_the_folders() {
    let fixture = Fixture::new().await;
    let first = fixture
        .library
        .create(details("Um", "Primeiro.", "Conto"))
        .await
        .unwrap();
    let second = fixture.create("Dois").await;

    let fixture = fixture.restart_without_catalog().await;
    assert!(fixture.library.list().await.unwrap().is_empty());

    let report = fixture.library.reconcile().await.unwrap();
    assert_eq!(
        report,
        ReconcileReport {
            registered: 2,
            ..ReconcileReport::default()
        }
    );

    let mut listed = fixture.library.list().await.unwrap();
    listed.sort_by(|a, b| a.created_at.cmp(&b.created_at).then(a.id.cmp(&b.id)));
    assert_eq!(listed[0].id, first.id);
    assert_eq!(listed[0].description, "Primeiro.");
    assert_eq!(listed[0].genre, "Conto");
    assert_eq!(listed[1].id, second.id);
    assert!(listed.iter().all(|project| project.available));

    // Rodar de novo não muda nada.
    assert_eq!(
        fixture.library.reconcile().await.unwrap(),
        ReconcileReport::default()
    );
}

#[tokio::test]
async fn reconcile_follows_a_renamed_folder() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Itinerante").await;
    fixture.library.open(&project.id).await.unwrap();
    fixture.library.close_project().await;
    let renamed_folder = fixture.library_dir().join("pasta-renomeada");
    std::fs::rename(fixture.folder_of(&project.id).await, &renamed_folder).unwrap();
    assert!(!fixture.library.list().await.unwrap()[0].available);

    let report = fixture.library.reconcile().await.unwrap();

    assert_eq!(report.relocated, 1);
    assert_eq!(report.registered, 0);
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed.len(), 1);
    assert!(listed[0].available);
    assert!(listed[0].last_opened_at.is_some(), "access history is kept");
    assert_eq!(fixture.folder_of(&project.id).await, renamed_folder);
    fixture.library.open(&project.id).await.unwrap();
}

#[tokio::test]
async fn reconcile_ignores_a_copied_folder_with_a_repeated_identity() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Único").await;
    let folder = fixture.folder_of(&project.id).await;
    let manual_copy = fixture.library_dir().join("copia-manual");
    project_store::copy_dir(&folder, &manual_copy).unwrap();

    let report = fixture.library.reconcile().await.unwrap();

    assert_eq!(report.skipped, vec![String::from("copia-manual")]);
    assert_eq!(report.registered, 0);
    assert_eq!(fixture.library.list().await.unwrap().len(), 1);
    assert_eq!(fixture.folder_of(&project.id).await, folder);
    assert!(manual_copy.join(PROJECT_DATABASE_FILE).is_file());
}

#[tokio::test]
async fn reconcile_skips_unreadable_folders_without_touching_them() {
    let fixture = Fixture::new().await;
    let healthy = fixture.create("Saudável").await;

    let garbage = fixture.library_dir().join("lixo");
    std::fs::create_dir(&garbage).unwrap();
    let garbage_bytes =
        b"isto nao e um banco SQLite, apenas um arquivo qualquer com bytes".repeat(4);
    std::fs::write(garbage.join(PROJECT_DATABASE_FILE), &garbage_bytes).unwrap();

    let without_database = fixture.library_dir().join("sem-banco");
    std::fs::create_dir(&without_database).unwrap();
    std::fs::write(without_database.join("notas.txt"), b"oi").unwrap();

    let report = fixture.library.reconcile().await.unwrap();

    assert_eq!(report.skipped, vec![String::from("lixo")]);
    assert_eq!(
        std::fs::read(garbage.join(PROJECT_DATABASE_FILE)).unwrap(),
        garbage_bytes
    );
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, healthy.id);
}

#[tokio::test]
async fn reconcile_updates_catalog_data_that_drifted_from_the_project() {
    let fixture = Fixture::new().await;
    let project = fixture
        .library
        .create(details("Nome certo", "", "Drama"))
        .await
        .unwrap();
    sqlx::query("UPDATE projects SET name = 'Nome velho', genre = '' WHERE id = ?1")
        .bind(&project.id)
        .execute(fixture.app_database.pool())
        .await
        .unwrap();

    let report = fixture.library.reconcile().await.unwrap();

    assert_eq!(report.refreshed, 1);
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed[0].name, "Nome certo");
    assert_eq!(listed[0].genre, "Drama");
}

#[tokio::test]
async fn a_phase_0_project_is_recognized_without_being_changed_and_upgrades_on_open() {
    let fixture = Fixture::new().await;
    let folder = fixture.library_dir().join("livro-antigo");
    std::fs::create_dir(&folder).unwrap();
    let database_path = folder.join(PROJECT_DATABASE_FILE);

    let migrations = fixture.dir.path().join("phase-0-migrations");
    std::fs::create_dir(&migrations).unwrap();
    std::fs::write(
        migrations.join("0001_baseline.sql"),
        include_str!("../../../migrations/project/0001_baseline.sql"),
    )
    .unwrap();
    let phase_0 = Migrator::new(migrations.as_path()).await.unwrap();
    let old = Database::open_with_migrator(&database_path, &phase_0)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO project_meta (id, name, format_version, created_with, created_at, updated_at) \
         VALUES ('antigo-1', 'Livro antigo', 1, '0.1.0', '2026-12-09T20:00:00.000Z', '2026-12-09T20:00:00.000Z')",
    )
    .execute(old.pool())
    .await
    .unwrap();
    old.close().await;
    let bytes_before = std::fs::read(&database_path).unwrap();

    let report = fixture.library.reconcile().await.unwrap();

    assert_eq!(report.registered, 1);
    assert_eq!(
        std::fs::read(&database_path).unwrap(),
        bytes_before,
        "recognizing a project must not modify its database"
    );
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed[0].id, "antigo-1");
    assert_eq!(listed[0].name, "Livro antigo");
    assert_eq!(listed[0].description, "");

    // Abrir migra o banco, com cópia de segurança antes.
    let opened = fixture.library.open("antigo-1").await.unwrap();
    assert_eq!(opened.name, "Livro antigo");
    assert_eq!(opened.genre, "");
    let backups: Vec<_> = std::fs::read_dir(folder.join("backups")).unwrap().collect();
    assert_eq!(backups.len(), 1);
}

#[tokio::test]
async fn a_tampered_catalog_cannot_point_outside_the_library() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Alvo").await;
    let outside = fixture.dir.path().join("fora");
    project_store::copy_dir(&fixture.folder_of(&project.id).await, &outside).unwrap();

    sqlx::query("UPDATE projects SET folder_name = '../fora' WHERE id = ?1")
        .bind(&project.id)
        .execute(fixture.app_database.pool())
        .await
        .unwrap();

    let listed = fixture.library.list().await.unwrap();
    assert!(!listed[0].available);
    assert_eq!(
        code_of(fixture.library.open(&project.id).await),
        ErrorCode::NotFound
    );
    assert_eq!(
        code_of(
            fixture
                .library
                .update(&project.id, details("Invadido", "", ""))
                .await
        ),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn projects_and_their_state_survive_restarting_the_app() {
    let fixture = Fixture::new().await;
    let active = fixture
        .library
        .create(details("Ativo", "Em andamento.", "Ficção"))
        .await
        .unwrap();
    let archived = fixture.create("Arquivado").await;
    fixture
        .library
        .set_archived(&archived.id, true)
        .await
        .unwrap();
    fixture.library.open(&active.id).await.unwrap();

    let fixture = fixture.restart().await;
    assert_eq!(
        fixture.library.open_project_id().await,
        None,
        "no project is open after a restart"
    );
    assert_eq!(
        fixture.library.reconcile().await.unwrap(),
        ReconcileReport::default()
    );

    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed.len(), 2);
    let active_now = listed
        .iter()
        .find(|project| project.id == active.id)
        .unwrap();
    assert_eq!(active_now.description, "Em andamento.");
    assert!(active_now.last_opened_at.is_some());
    let archived_now = listed
        .iter()
        .find(|project| project.id == archived.id)
        .unwrap();
    assert!(archived_now.archived_at.is_some());
}

// ------------------------------------------------------------ sessões

/// Uma cena com texto salvo no projeto `id`. Devolve o identificador da cena.
async fn write_scene(library: &Library, id: &str, title: &str, text: &str) -> String {
    use crate::domain::manuscript::{BookDetails, NewNode, NodeKind};
    let manuscript = library.manuscript(id).await.unwrap();
    let book = manuscript
        .create_book(BookDetails {
            title: String::from("Livro"),
            subtitle: String::new(),
            genre: String::new(),
            description: String::new(),
            word_goal: None,
        })
        .await
        .unwrap();
    let scene = manuscript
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
    let content = serde_json::json!({
        "type": "doc",
        "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": text }] }]
    });
    manuscript
        .save_document(&scene.id, 0, &content)
        .await
        .unwrap();
    scene.id
}

/// Simula uma queda: o banco do projeto em uso é fechado sem encerrar a
/// sessão, como acontece quando o processo morre.
async fn crash(library: &Library) {
    let open = library.open.lock().await.take().unwrap();
    open.database.close().await;
}

#[tokio::test]
async fn a_session_that_ended_normally_leaves_no_notice() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Sereno").await;
    fixture.library.open(&project.id).await.unwrap();
    write_scene(&fixture.library, &project.id, "Capítulo", "Texto").await;

    let fixture = fixture.restart().await;
    fixture.library.open(&project.id).await.unwrap();
    assert_eq!(
        fixture.library.previous_session(&project.id).await.unwrap(),
        None
    );
}

#[tokio::test]
async fn a_process_killed_after_preparing_to_exit_leaves_no_notice() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Saída").await;
    fixture.library.open(&project.id).await.unwrap();
    write_scene(&fixture.library, &project.id, "Capítulo", "Texto").await;
    fixture.library.prepare_exit().await;
    // O processo morre antes do fechamento completo.
    crash(&fixture.library).await;

    let fixture = fixture.restart().await;
    fixture.library.open(&project.id).await.unwrap();
    assert_eq!(
        fixture.library.previous_session(&project.id).await.unwrap(),
        None
    );
}

#[tokio::test]
async fn after_an_unexpected_end_the_texts_saved_in_that_session_are_listed() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Interrompido").await;
    let other = fixture.create("Outro").await;
    fixture.library.open(&project.id).await.unwrap();
    let scene = write_scene(&fixture.library, &project.id, "Capítulo 1", "Quase").await;
    crash(&fixture.library).await;

    let fixture = fixture.restart().await;
    fixture.library.open(&project.id).await.unwrap();
    let previous = fixture
        .library
        .previous_session(&project.id)
        .await
        .unwrap()
        .expect("the previous session did not end normally");
    assert_eq!(previous.changed_texts.len(), 1);
    let changed = &previous.changed_texts[0];
    assert_eq!(changed.node_id, scene);
    assert_eq!(changed.title, "Capítulo 1");
    assert_eq!(changed.book_title, "Livro");
    let document = fixture
        .library
        .manuscript(&project.id)
        .await
        .unwrap()
        .document(&scene)
        .await
        .unwrap();
    assert_eq!(Some(changed.saved_at.clone()), document.updated_at);
    assert!(previous.started_at <= changed.saved_at);

    // O aviso fica até ser dispensado...
    assert!(
        fixture
            .library
            .previous_session(&project.id)
            .await
            .unwrap()
            .is_some()
    );
    fixture
        .library
        .dismiss_previous_session(&project.id)
        .await
        .unwrap();
    assert_eq!(
        fixture.library.previous_session(&project.id).await.unwrap(),
        None
    );
    // ...e não volta depois de um encerramento normal.
    let fixture = fixture.restart().await;
    fixture.library.open(&project.id).await.unwrap();
    assert_eq!(
        fixture.library.previous_session(&project.id).await.unwrap(),
        None
    );
    // Os outros projetos não são afetados.
    fixture.library.open(&other.id).await.unwrap();
    assert_eq!(
        fixture.library.previous_session(&other.id).await.unwrap(),
        None
    );
}

#[tokio::test]
async fn an_unexpected_end_without_saved_texts_needs_no_notice() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Parado").await;
    fixture.library.open(&project.id).await.unwrap();
    crash(&fixture.library).await;

    let fixture = fixture.restart().await;
    fixture.library.open(&project.id).await.unwrap();
    assert_eq!(
        fixture.library.previous_session(&project.id).await.unwrap(),
        None
    );
}

#[tokio::test]
async fn switching_projects_ends_the_session_and_versions_the_changed_texts() {
    let fixture = Fixture::new().await;
    let first = fixture.create("Primeiro").await;
    let second = fixture.create("Segundo").await;
    fixture.library.open(&first.id).await.unwrap();
    let scene = write_scene(&fixture.library, &first.id, "Capítulo", "Um").await;
    let manuscript = fixture.library.manuscript(&first.id).await.unwrap();
    let revision = manuscript.document(&scene).await.unwrap().revision;
    let changed = serde_json::json!({
        "type": "doc",
        "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Um dois" }] }]
    });
    manuscript
        .save_document(&scene, revision, &changed)
        .await
        .unwrap();

    // Abrir outro projeto fecha o primeiro normalmente.
    fixture.library.open(&second.id).await.unwrap();
    crash(&fixture.library).await;

    let fixture = fixture.restart().await;
    fixture.library.open(&first.id).await.unwrap();
    assert_eq!(
        fixture.library.previous_session(&first.id).await.unwrap(),
        None
    );
    let versions = fixture
        .library
        .manuscript(&first.id)
        .await
        .unwrap()
        .versions(&scene)
        .await
        .unwrap();
    assert_eq!(
        versions.iter().map(|v| v.revision).collect::<Vec<_>>(),
        [2, 1]
    );
}

#[tokio::test]
async fn a_duplicate_of_a_project_in_use_starts_without_its_session() {
    let fixture = Fixture::new().await;
    let source = fixture.create("Original").await;
    fixture.library.open(&source.id).await.unwrap();
    write_scene(&fixture.library, &source.id, "Capítulo", "Texto").await;

    let copy = fixture
        .library
        .duplicate(&source.id, "Cópia")
        .await
        .unwrap();
    fixture.library.open(&copy.id).await.unwrap();
    assert_eq!(
        fixture.library.previous_session(&copy.id).await.unwrap(),
        None
    );
}

mod ai;
mod backup;
mod covers;
mod publication;
mod publication_reading;

#[tokio::test]
async fn planning_and_search_stay_in_the_requested_project() {
    use crate::domain::plot::{BoardStarter, CardFields, CardKind, NewBoard};

    let fixture = Fixture::new().await;
    let first = fixture.create("Primeiro").await;
    let second = fixture.create("Segundo").await;
    let library = &fixture.library;
    let plot = library.plot(&first.id).await.unwrap();
    let board = plot
        .create_board(&NewBoard {
            name: "Quadro privado".into(),
            description: String::new(),
            starter: BoardStarter::Blank,
            book_id: None,
        })
        .await
        .unwrap();
    let title = "Crisântemo";
    plot.create_card(
        &board.summary.id,
        &board.columns[0].id,
        None,
        &CardFields {
            title: title.into(),
            summary: String::new(),
            kind: CardKind::Scene,
            status: None,
        },
    )
    .await
    .unwrap();
    let search = library.search(&first.id).await.unwrap();
    assert_eq!(search.search(title).await.unwrap().len(), 1);

    let other = library.plot(&second.id).await.unwrap();
    assert_eq!(
        code_of(other.board(&board.summary.id).await),
        ErrorCode::NotFound
    );
    let search = library.search(&second.id).await.unwrap();
    assert!(search.search(title).await.unwrap().is_empty());

    let reopened = library.plot(&first.id).await.unwrap();
    assert_eq!(
        reopened.board(&board.summary.id).await.unwrap().cards.len(),
        1
    );
    assert_eq!(
        library
            .search(&first.id)
            .await
            .unwrap()
            .search(title)
            .await
            .unwrap()
            .len(),
        1
    );
}
