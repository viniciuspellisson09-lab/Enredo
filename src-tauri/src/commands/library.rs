//! Biblioteca e projetos.
//!
//! A interface identifica projetos apenas pelo identificador. Caminhos de
//! pastas nunca vêm da interface: são resolvidos pelo núcleo.

use author_core::domain::project::{ProjectDetails, ProjectSummary};
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

#[tauri::command]
pub async fn library_list(state: State<'_, AppState>) -> CommandResult<Vec<ProjectSummary>> {
    Ok(state.core()?.library().list().await?)
}

#[tauri::command]
pub async fn library_create_project(
    state: State<'_, AppState>,
    details: ProjectDetails,
) -> CommandResult<ProjectSummary> {
    Ok(state.core()?.library().create(details).await?)
}

#[tauri::command]
pub async fn library_update_project(
    state: State<'_, AppState>,
    id: String,
    details: ProjectDetails,
) -> CommandResult<ProjectSummary> {
    Ok(state.core()?.library().update(&id, details).await?)
}

#[tauri::command]
pub async fn library_set_project_archived(
    state: State<'_, AppState>,
    id: String,
    archived: bool,
) -> CommandResult<ProjectSummary> {
    Ok(state.core()?.library().set_archived(&id, archived).await?)
}

#[tauri::command]
pub async fn library_duplicate_project(
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> CommandResult<ProjectSummary> {
    Ok(state.core()?.library().duplicate(&id, &name).await?)
}

/// Tira da biblioteca um projeto cuja pasta não existe mais. Não apaga arquivos.
#[tauri::command]
pub async fn library_forget_missing_project(
    state: State<'_, AppState>,
    id: String,
) -> CommandResult<()> {
    Ok(state.core()?.library().forget_missing(&id).await?)
}

/// Abre o projeto e o mantém como o projeto em uso.
#[tauri::command]
pub async fn project_open(state: State<'_, AppState>, id: String) -> CommandResult<ProjectSummary> {
    Ok(state.core()?.library().open(&id).await?)
}

#[tauri::command]
pub async fn project_close(state: State<'_, AppState>) -> CommandResult<()> {
    state.core()?.library().close_project().await;
    Ok(())
}
