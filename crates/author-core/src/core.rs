//! Ponto de entrada do núcleo para a casca do aplicativo.

use std::path::Path;

use crate::application::diagnostics::{DatabaseDiagnostics, database_diagnostics};
use crate::application::library::Library;
use crate::application::settings::SettingsService;
use crate::error::CoreResult;
use crate::infrastructure::db::{Database, DatabaseKind};
use crate::infrastructure::project_catalog::ProjectCatalog;
use crate::infrastructure::settings_repository::SqliteSettingsRepository;

/// Nome do banco do aplicativo dentro da pasta de dados.
pub const APP_DATABASE_FILE: &str = "app.db";
/// Pasta, dentro da pasta de dados, com uma subpasta por projeto.
pub const LIBRARY_DIR: &str = "library";

/// Serviços do núcleo já ligados ao banco do aplicativo.
pub struct AppCore {
    database: Database,
    settings: SettingsService<SqliteSettingsRepository>,
    library: Library,
}

impl AppCore {
    /// Abre o núcleo com os projetos em `data_dir/library`.
    pub async fn open(data_dir: &Path) -> CoreResult<Self> {
        Self::open_with_library_dir(data_dir, &data_dir.join(LIBRARY_DIR)).await
    }

    /// Abre (ou cria) o `app.db` em `data_dir`, aplica as migrações pendentes
    /// e confere o catálogo de projetos com as pastas em `library_dir`.
    ///
    /// As duas pastas são separadas porque, no Windows, as preferências ficam
    /// no perfil móvel e os projetos, que são bancos em uso, ficam só neste
    /// computador.
    pub async fn open_with_library_dir(data_dir: &Path, library_dir: &Path) -> CoreResult<Self> {
        let database = Database::open(&data_dir.join(APP_DATABASE_FILE), DatabaseKind::App).await?;
        let settings = SettingsService::new(SqliteSettingsRepository::new(database.pool().clone()));
        let library = Library::new(
            ProjectCatalog::new(database.pool().clone()),
            library_dir.to_path_buf(),
        )?;

        // Um problema ao conferir a biblioteca não impede o aplicativo de
        // abrir: os projetos já catalogados continuam acessíveis.
        match library.reconcile().await {
            Ok(report) => tracing::info!(
                registered = report.registered,
                relocated = report.relocated,
                refreshed = report.refreshed,
                skipped = report.skipped.len(),
                "library reconciled"
            ),
            Err(error) => tracing::error!(%error, "could not reconcile the library"),
        }

        Ok(Self {
            database,
            settings,
            library,
        })
    }

    pub fn settings(&self) -> &SettingsService<SqliteSettingsRepository> {
        &self.settings
    }

    pub fn library(&self) -> &Library {
        &self.library
    }

    pub async fn database_diagnostics(&self) -> CoreResult<DatabaseDiagnostics> {
        database_diagnostics(&self.database).await
    }

    /// Fecha as conexões, garantindo que o WAL seja consolidado nos arquivos.
    pub async fn close(self) {
        self.shutdown().await;
    }

    /// Como [`AppCore::close`], para quando o núcleo é compartilhado (o
    /// aplicativo o guarda no estado do Tauri). Depois disso, nenhuma
    /// operação deve ser feita.
    pub async fn shutdown(&self) {
        self.library.close_project().await;
        self.database.close().await;
    }
}
