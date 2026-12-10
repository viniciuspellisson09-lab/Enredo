//! Histórico de versões dos textos e aviso de sessão não encerrada.

use author_core::domain::document::TextDocument;
use author_core::domain::session::PreviousSession;
use author_core::domain::version::{DocumentVersion, VersionContent};
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

/// Versões de um texto, da mais recente para a mais antiga.
#[tauri::command]
pub async fn versions_list(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
) -> CommandResult<Vec<DocumentVersion>> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.versions(&node_id).await?)
}

/// Conteúdo de uma versão, para visualizar.
#[tauri::command]
pub async fn version_get(
    state: State<'_, AppState>,
    project_id: String,
    version_id: String,
) -> CommandResult<VersionContent> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.version(&version_id).await?)
}

/// Cria uma versão manual, com nome, do texto como está salvo.
#[tauri::command]
pub async fn version_create(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
    label: String,
) -> CommandResult<DocumentVersion> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.create_version(&node_id, &label).await?)
}

/// Restaura uma versão. Antes, o estado atual vira uma versão; se o texto
/// mudou depois de `base_revision`, o comando falha com `CONFLICT`.
#[tauri::command]
pub async fn version_restore(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
    version_id: String,
    base_revision: u32,
) -> CommandResult<TextDocument> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript
        .restore_version(&node_id, &version_id, base_revision)
        .await?)
}

/// A sessão anterior do projeto, se ela não terminou normalmente.
#[tauri::command]
pub async fn project_previous_session(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Option<PreviousSession>> {
    Ok(state
        .core()?
        .library()
        .previous_session(&project_id)
        .await?)
}

/// Dispensa o aviso da sessão anterior.
#[tauri::command]
pub async fn project_dismiss_previous_session(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<()> {
    Ok(state
        .core()?
        .library()
        .dismiss_previous_session(&project_id)
        .await?)
}
