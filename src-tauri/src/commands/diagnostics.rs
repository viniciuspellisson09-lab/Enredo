use author_core::application::diagnostics::DatabaseDiagnostics;
use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use crate::error::{CommandError, CommandResult};
use crate::state::AppState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct DiagnosticsReport {
    pub app_version: String,
    pub tauri_version: String,
    /// Versão do motor de renderização; ausente se não puder ser lida.
    pub webview_version: Option<String>,
    pub os: String,
    pub arch: String,
    pub data_dir: String,
    /// Pasta que guarda os projetos.
    pub library_dir: String,
    pub log_dir: String,
    pub database: DatabaseDiagnostics,
}

#[tauri::command]
pub async fn diagnostics_get(state: State<'_, AppState>) -> CommandResult<DiagnosticsReport> {
    let database = state.core()?.database_diagnostics().await?;
    let paths = state.paths();
    Ok(DiagnosticsReport {
        app_version: env!("CARGO_PKG_VERSION").to_owned(),
        tauri_version: tauri::VERSION.to_owned(),
        webview_version: tauri::webview_version().ok(),
        os: std::env::consts::OS.to_owned(),
        arch: std::env::consts::ARCH.to_owned(),
        data_dir: paths.data_dir.display().to_string(),
        library_dir: paths.library_dir.display().to_string(),
        log_dir: paths.log_dir.display().to_string(),
        database,
    })
}

/// Abre a pasta de logs no gerenciador de arquivos do sistema.
///
/// O caminho vem do estado do aplicativo, nunca da interface, então não há
/// como este comando abrir um local arbitrário.
#[tauri::command]
pub async fn diagnostics_open_logs_folder(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    let log_dir = state.paths().log_dir.clone();
    std::fs::create_dir_all(&log_dir)
        .map_err(|error| CommandError::internal(format!("cannot create log folder: {error}")))?;
    app.opener()
        .open_path(log_dir.to_string_lossy(), None::<&str>)
        .map_err(|error| CommandError::internal(format!("cannot open log folder: {error}")))
}
