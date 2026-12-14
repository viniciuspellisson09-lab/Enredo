//! Fichas de personagens e do universo (FASE 2).

use author_core::domain::sheet::{Category, EntityChange, EntitySheet, EntitySummary};
use serde_json::Value;
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

/// Categorias do projeto (ocultas inclusive), por grupo e na ordem.
#[tauri::command]
pub async fn categories_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<Category>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.categories().await?)
}

/// Fichas de uma categoria, fora da lixeira.
#[tauri::command]
pub async fn entities_list(
    state: State<'_, AppState>,
    project_id: String,
    category_id: String,
) -> CommandResult<Vec<EntitySummary>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.entities(&category_id).await?)
}

/// Todas as fichas fora da lixeira (para escolher uma referência).
#[tauri::command]
pub async fn entities_all(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<EntitySummary>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.all_entities().await?)
}

#[tauri::command]
pub async fn entity_get(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.entity(&id).await?)
}

#[tauri::command]
pub async fn entity_create(
    state: State<'_, AppState>,
    project_id: String,
    category_id: String,
    name: String,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.create_entity(&category_id, &name).await?)
}

#[tauri::command]
pub async fn entity_rename(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    name: String,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.rename_entity(&id, &name).await?)
}

#[tauri::command]
pub async fn entity_set_summary(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    summary: String,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_summary(&id, &summary).await?)
}

#[tauri::command]
pub async fn entity_set_aliases(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    aliases: Vec<String>,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_aliases(&id, &aliases).await?)
}

/// Grava o valor de um campo; `null` retira o valor.
#[tauri::command]
pub async fn entity_set_value(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    field_id: String,
    value: Value,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_value(&id, &field_id, &value).await?)
}

/// Oculta ou mostra uma seção só nesta ficha.
#[tauri::command]
pub async fn entity_set_section_hidden(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    section_id: String,
    hidden: bool,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_section_hidden(&id, &section_id, hidden).await?)
}

#[tauri::command]
pub async fn entity_duplicate(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.duplicate_entity(&id).await?)
}

/// Manda a ficha para a lixeira do projeto.
#[tauri::command]
pub async fn entity_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.delete_entity(&id).await?)
}

/// Fichas na lixeira, da excluída mais recentemente à mais antiga.
#[tauri::command]
pub async fn entities_trash(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<EntitySummary>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.trashed_entities().await?)
}

#[tauri::command]
pub async fn entity_restore(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.restore_entity(&id).await?)
}

/// Apaga de vez uma ficha da lixeira.
#[tauri::command]
pub async fn entity_purge(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.purge_entity(&id).await?)
}

/// Alterações da ficha, da mais recente à mais antiga.
#[tauri::command]
pub async fn entity_history(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Vec<EntityChange>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.history(&id).await?)
}

/// Volta o alvo de uma alteração ao valor de antes dela.
#[tauri::command]
pub async fn entity_change_restore(
    state: State<'_, AppState>,
    project_id: String,
    change_id: String,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.restore_change(&change_id).await?)
}

/// Troca as tags da ficha.
#[tauri::command]
pub async fn entity_set_tags(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    tags: Vec<String>,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_tags(&id, &tags).await?)
}

/// Escolhe (ou tira, com `None`) a imagem principal: uma imagem do acervo.
#[tauri::command]
pub async fn entity_set_image(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    asset_id: Option<String>,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_image(&id, asset_id.as_deref()).await?)
}
