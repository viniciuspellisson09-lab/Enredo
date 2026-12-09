//! Diagnóstico do banco do aplicativo.

use serde::{Deserialize, Serialize};

use crate::error::CoreResult;
use crate::infrastructure::db::Database;

/// Estado real do banco, para a tela de Diagnóstico.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct DatabaseDiagnostics {
    /// Caminho absoluto do arquivo.
    pub path: String,
    /// Tamanho do arquivo principal em bytes.
    #[cfg_attr(feature = "ts-export", ts(type = "number"))]
    pub size_bytes: u64,
    /// Última migração aplicada.
    #[cfg_attr(feature = "ts-export", ts(type = "number"))]
    pub schema_version: i64,
    /// Última migração conhecida por esta versão do aplicativo.
    #[cfg_attr(feature = "ts-export", ts(type = "number"))]
    pub latest_schema_version: i64,
    pub sqlite_version: String,
    pub journal_mode: String,
    pub integrity_ok: bool,
    /// Problemas relatados pelo SQLite; vazio quando `integrity_ok`.
    pub integrity_problems: Vec<String>,
}

pub async fn database_diagnostics(database: &Database) -> CoreResult<DatabaseDiagnostics> {
    let integrity = database.integrity_check().await?;
    Ok(DatabaseDiagnostics {
        path: database.path().display().to_string(),
        size_bytes: database.size_bytes()?,
        schema_version: database.schema_version().await?,
        latest_schema_version: database.latest_known_version(),
        sqlite_version: database.sqlite_version().await?,
        journal_mode: database.journal_mode().await?,
        integrity_ok: integrity.is_ok(),
        integrity_problems: integrity.problems,
    })
}
