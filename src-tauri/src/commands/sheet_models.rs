//! Personalização das fichas (FASE 2, etapa 2.3): categorias, modelos,
//! seções e campos, e troca do modelo de uma ficha.

use author_core::domain::sheet::{
    Category, EntitySheet, FieldOptions, NewCategory, NewField, Template, TemplateSummary,
};
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

// ---------------------------------------------------------- categorias

/// Cria uma categoria no fim do grupo. Sem `templateId`, ela ganha um
/// modelo novo e curto, com o nome dela.
#[tauri::command]
pub async fn category_create(
    state: State<'_, AppState>,
    project_id: String,
    category: NewCategory,
) -> CommandResult<Category> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.create_category(category).await?)
}

#[tauri::command]
pub async fn category_rename(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    name: String,
) -> CommandResult<Category> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.rename_category(&id, &name).await?)
}

/// Oculta ou mostra a categoria. As fichas dela continuam guardadas.
#[tauri::command]
pub async fn category_set_hidden(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    hidden: bool,
) -> CommandResult<Category> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_category_hidden(&id, hidden).await?)
}

/// Troca o modelo das fichas novas da categoria.
#[tauri::command]
pub async fn category_set_template(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    template_id: String,
) -> CommandResult<Category> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_category_template(&id, &template_id).await?)
}

/// Move a categoria dentro do grupo dela e devolve todas, na ordem nova.
#[tauri::command]
pub async fn category_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    index: u32,
) -> CommandResult<Vec<Category>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.move_category(&id, index).await?)
}

/// Exclui uma categoria do autor sem fichas (nem na lixeira).
#[tauri::command]
pub async fn category_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.delete_category(&id).await?)
}

// ------------------------------------------------------------- modelos

#[tauri::command]
pub async fn templates_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<TemplateSummary>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.templates().await?)
}

#[tauri::command]
pub async fn template_get(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.template(&id).await?)
}

/// Cria um modelo vazio ou, com `copyFrom`, uma cópia de outro modelo.
#[tauri::command]
pub async fn template_create(
    state: State<'_, AppState>,
    project_id: String,
    name: String,
    copy_from: Option<String>,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.create_template(&name, copy_from.as_deref()).await?)
}

#[tauri::command]
pub async fn template_rename(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    name: String,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.rename_template(&id, &name).await?)
}

#[tauri::command]
pub async fn section_add(
    state: State<'_, AppState>,
    project_id: String,
    template_id: String,
    title: String,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.add_section(&template_id, &title).await?)
}

/// Muda o título da seção ou a oculta em todas as fichas do modelo.
#[tauri::command]
pub async fn section_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    title: Option<String>,
    hidden: Option<bool>,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.update_section(&id, title.as_deref(), hidden).await?)
}

#[tauri::command]
pub async fn section_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    index: u32,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.move_section(&id, index).await?)
}

/// Tira a seção do modelo; os valores dos campos ficam nas fichas, fora do
/// modelo.
#[tauri::command]
pub async fn section_remove(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.remove_section(&id).await?)
}

#[tauri::command]
pub async fn field_add(
    state: State<'_, AppState>,
    project_id: String,
    section_id: String,
    field: NewField,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.add_field(&section_id, field).await?)
}

/// Muda o rótulo e as opções do campo. O tipo não muda.
#[tauri::command]
pub async fn field_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    label: String,
    options: FieldOptions,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.update_field(&id, &label, options).await?)
}

#[tauri::command]
pub async fn field_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    section_id: String,
    index: u32,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.move_field(&id, &section_id, index).await?)
}

/// Tira o campo do modelo; os valores ficam nas fichas, fora do modelo.
#[tauri::command]
pub async fn field_remove(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Template> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.remove_field(&id).await?)
}

/// Passa a ficha para outro modelo. Valores de campos que não existem no
/// modelo novo ficam guardados, fora do modelo.
#[tauri::command]
pub async fn entity_change_template(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    template_id: String,
) -> CommandResult<EntitySheet> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.change_template(&id, &template_id).await?)
}
