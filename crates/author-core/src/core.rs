//! Ponto de entrada do núcleo para a casca do aplicativo.

use std::path::Path;

use crate::application::diagnostics::{DatabaseDiagnostics, database_diagnostics};
use crate::application::settings::SettingsService;
use crate::error::CoreResult;
use crate::infrastructure::db::{Database, DatabaseKind};
use crate::infrastructure::settings_repository::SqliteSettingsRepository;

/// Nome do banco do aplicativo dentro da pasta de dados.
pub const APP_DATABASE_FILE: &str = "app.db";

/// Serviços do núcleo já ligados ao banco do aplicativo.
pub struct AppCore {
    database: Database,
    settings: SettingsService<SqliteSettingsRepository>,
}

impl AppCore {
    /// Abre (ou cria) o `app.db` em `data_dir` e aplica as migrações pendentes.
    pub async fn open(data_dir: &Path) -> CoreResult<Self> {
        let database = Database::open(&data_dir.join(APP_DATABASE_FILE), DatabaseKind::App).await?;
        let settings = SettingsService::new(SqliteSettingsRepository::new(database.pool().clone()));
        Ok(Self { database, settings })
    }

    pub fn settings(&self) -> &SettingsService<SqliteSettingsRepository> {
        &self.settings
    }

    pub async fn database_diagnostics(&self) -> CoreResult<DatabaseDiagnostics> {
        database_diagnostics(&self.database).await
    }

    /// Fecha as conexões, garantindo que o WAL seja consolidado no arquivo.
    pub async fn close(self) {
        self.database.close().await;
    }
}
