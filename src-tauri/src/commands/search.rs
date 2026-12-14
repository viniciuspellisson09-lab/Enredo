//! Pesquisa interna do projeto e participação das fichas nas cenas (FASE 2,
//! etapa 2.7).

use author_core::domain::ai_context::{ContextRequest, ContextReview};
use author_core::domain::project_search::{Appearance, SceneCast, SearchHit};
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

#[tauri::command]
pub async fn ai_context_review(
    state: State<'_, AppState>,
    project_id: String,
    request: ContextRequest,
) -> CommandResult<ContextReview> {
    Ok(state
        .core()?
        .library()
        .ai_context(&project_id, &request)
        .await?)
}

/// Busca no projeto inteiro: texto, fichas, relações e notas.
#[tauri::command]
pub async fn project_search(
    state: State<'_, AppState>,
    project_id: String,
    query: String,
) -> CommandResult<Vec<SearchHit>> {
    let search = state.core()?.library().search(&project_id).await?;
    Ok(search.search(&query).await?)
}

/// Fichas ligadas ao capítulo ou cena e as que o texto menciona.
#[tauri::command]
pub async fn scene_cast(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
) -> CommandResult<SceneCast> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.scene_cast(&node_id).await?)
}

#[tauri::command]
pub async fn scene_link(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
    entity_id: String,
) -> CommandResult<SceneCast> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.link_scene(&node_id, &entity_id).await?)
}

#[tauri::command]
pub async fn scene_unlink(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
    entity_id: String,
) -> CommandResult<SceneCast> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.unlink_scene(&node_id, &entity_id).await?)
}

/// Capítulos e cenas em que a ficha aparece.
#[tauri::command]
pub async fn entity_appearances(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Vec<Appearance>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.appearances(&id).await?)
}
