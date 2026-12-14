//! Backups (`.enredo`), restauração e exclusão de projeto.
//!
//! A interface nunca informa caminhos: arquivos e pastas são escolhidos em
//! seletores do sistema abertos aqui, e os backups da pasta de backups são
//! identificados só pelo nome do arquivo, que o núcleo confere.

use std::path::PathBuf;

use author_core::domain::backup::{BACKUP_EXTENSION, BackupCheck, BackupEntry};
use author_core::domain::project::ProjectSummary;
use author_core::domain::settings::{BackupOptions, BackupSettingsView};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};
use tauri_plugin_opener::OpenerExt;

use crate::error::{CommandError, CommandResult};
use crate::state::AppState;
use crate::window::MAIN_WINDOW;

/// Backups do projeto, do mais recente para o mais antigo.
#[tauri::command]
pub async fn backups_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<BackupEntry>> {
    Ok(state.core()?.library().backups(&project_id).await?)
}

/// Faz um backup manual do projeto agora.
#[tauri::command]
pub async fn backup_create(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<BackupEntry> {
    Ok(state.core()?.library().create_backup(&project_id).await?)
}

/// Confere um backup da pasta de backups, pelo nome do arquivo.
#[tauri::command]
pub async fn backup_check(
    state: State<'_, AppState>,
    file_name: String,
) -> CommandResult<BackupCheck> {
    Ok(state.core()?.library().check_backup(&file_name).await?)
}

/// Abre o seletor de arquivos para importar um backup e confere o arquivo
/// escolhido. `None` quando o autor cancela.
#[tauri::command]
pub async fn backup_choose_file(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CommandResult<Option<BackupCheck>> {
    let core = state.core()?;
    let start = core.library().backup_policy().await.dir;
    let dialog = dialog_for(&app)
        .set_title("Importar backup do Enredo")
        .add_filter("Backup do Enredo", &[BACKUP_EXTENSION]);
    let dialog = if start.is_dir() {
        dialog.set_directory(start)
    } else {
        dialog
    };
    let Some(path) = pick(move || dialog.blocking_pick_file()).await? else {
        return Ok(None);
    };
    Ok(Some(core.library().check_backup_file(path).await?))
}

/// Restaura um backup já conferido como um projeto novo.
#[tauri::command]
pub async fn backup_restore(
    state: State<'_, AppState>,
    token: String,
    name: String,
) -> CommandResult<ProjectSummary> {
    Ok(state
        .core()?
        .library()
        .restore_backup(&token, &name)
        .await?)
}

/// Abre a pasta de backups no gerenciador de arquivos.
#[tauri::command]
pub async fn backups_open_folder(app: AppHandle, state: State<'_, AppState>) -> CommandResult<()> {
    let dir = state.core()?.library().backup_policy().await.dir;
    std::fs::create_dir_all(&dir)
        .map_err(|error| CommandError::internal(format!("cannot create backup folder: {error}")))?;
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(|error| CommandError::internal(format!("cannot open backup folder: {error}")))
}

/// Exclui o projeto depois de um backup final. `confirm_name` precisa ser o
/// nome do projeto, digitado pelo autor. Devolve o backup final.
#[tauri::command]
pub async fn library_delete_project(
    state: State<'_, AppState>,
    id: String,
    confirm_name: String,
) -> CommandResult<BackupEntry> {
    Ok(state
        .core()?
        .library()
        .delete_project(&id, &confirm_name)
        .await?)
}

#[tauri::command]
pub async fn settings_get_backup(state: State<'_, AppState>) -> CommandResult<BackupSettingsView> {
    Ok(state.core()?.backup_settings().await?)
}

#[tauri::command]
pub async fn settings_set_backup_options(
    state: State<'_, AppState>,
    options: BackupOptions,
) -> CommandResult<BackupSettingsView> {
    Ok(state.core()?.set_backup_options(options).await?)
}

/// Abre o seletor de pastas para trocar a pasta de backups. `None` quando o
/// autor cancela.
#[tauri::command]
pub async fn settings_choose_backup_folder(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CommandResult<Option<BackupSettingsView>> {
    let core = state.core()?;
    let current = core.library().backup_policy().await.dir;
    let dialog = dialog_for(&app).set_title("Escolher a pasta de backups");
    let dialog = if current.is_dir() {
        dialog.set_directory(current)
    } else {
        dialog
    };
    let Some(folder) = pick(move || dialog.blocking_pick_folder()).await? else {
        return Ok(None);
    };
    Ok(Some(core.set_backup_folder(Some(folder)).await?))
}

/// Volta a usar a pasta de backups padrão.
#[tauri::command]
pub async fn settings_reset_backup_folder(
    state: State<'_, AppState>,
) -> CommandResult<BackupSettingsView> {
    Ok(state.core()?.set_backup_folder(None).await?)
}

/// Seletor preso à janela principal, para que fique na frente dela.
pub(crate) fn dialog_for(app: &AppHandle) -> FileDialogBuilder<tauri::Wry> {
    let builder = app.dialog().file();
    match app.get_webview_window(MAIN_WINDOW) {
        Some(window) => builder.set_parent(&window),
        None => builder,
    }
}

/// Espera o seletor fora das tarefas assíncronas: ele bloqueia até o autor
/// escolher ou cancelar.
pub(crate) async fn pick(
    show: impl FnOnce() -> Option<tauri_plugin_dialog::FilePath> + Send + 'static,
) -> CommandResult<Option<PathBuf>> {
    let chosen = tauri::async_runtime::spawn_blocking(show)
        .await
        .map_err(|error| CommandError::internal(format!("file dialog failed: {error}")))?;
    match chosen {
        None => Ok(None),
        Some(path) => path
            .into_path()
            .map(Some)
            .map_err(|error| CommandError::internal(format!("unusable path: {error}"))),
    }
}
