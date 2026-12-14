//! Relações entre fichas (FASE 2, etapa 2.4): tipos, relações e evolução.
//!
//! As mudanças numa relação são pedidas a partir de uma das fichas dela
//! (`entityId`) e devolvem a lista de relações dessa ficha.

use author_core::domain::relationship::{
    EntityRelationship, NewRelationship, NewRelationshipType, PointDetails, RelationshipAnchor,
    RelationshipDetails, RelationshipType, RelationshipTypeLabels,
};
use author_core::domain::relationship_map::{
    MapPin, MapQuery, RelationshipGraph, SavedMap, SavedMapSummary,
};
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

// ---------------------------------------------------------------- tipos

#[tauri::command]
pub async fn relationship_types_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<RelationshipType>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.relationship_types().await?)
}

#[tauri::command]
pub async fn relationship_type_create(
    state: State<'_, AppState>,
    project_id: String,
    relationship_type: NewRelationshipType,
) -> CommandResult<RelationshipType> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.create_relationship_type(relationship_type).await?)
}

/// Troca o nome e as frases. A direção não muda.
#[tauri::command]
pub async fn relationship_type_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    labels: RelationshipTypeLabels,
) -> CommandResult<RelationshipType> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.update_relationship_type(&id, labels).await?)
}

#[tauri::command]
pub async fn relationship_type_set_hidden(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    hidden: bool,
) -> CommandResult<RelationshipType> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_relationship_type_hidden(&id, hidden).await?)
}

/// Só tipos do autor que nenhuma relação usa.
#[tauri::command]
pub async fn relationship_type_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.delete_relationship_type(&id).await?)
}

// ------------------------------------------------------------- relações

#[tauri::command]
pub async fn entity_relationships(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
) -> CommandResult<Vec<EntityRelationship>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.entity_relationships(&entity_id).await?)
}

#[tauri::command]
pub async fn relationship_create(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    relationship: NewRelationship,
) -> CommandResult<Vec<EntityRelationship>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.create_relationship(&entity_id, relationship).await?)
}

#[tauri::command]
pub async fn relationship_update(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    id: String,
    details: RelationshipDetails,
) -> CommandResult<Vec<EntityRelationship>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.update_relationship(&entity_id, &id, details).await?)
}

#[tauri::command]
pub async fn relationship_delete(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    id: String,
) -> CommandResult<Vec<EntityRelationship>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.delete_relationship(&entity_id, &id).await?)
}

// ------------------------------------------------------------- evolução

#[tauri::command]
pub async fn relationship_point_add(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    relationship_id: String,
    point: PointDetails,
) -> CommandResult<Vec<EntityRelationship>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets
        .add_relationship_point(&entity_id, &relationship_id, point)
        .await?)
}

#[tauri::command]
pub async fn relationship_point_update(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    id: String,
    point: PointDetails,
) -> CommandResult<Vec<EntityRelationship>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets
        .update_relationship_point(&entity_id, &id, point)
        .await?)
}

#[tauri::command]
pub async fn relationship_point_move(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    id: String,
    index: u32,
) -> CommandResult<Vec<EntityRelationship>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets
        .move_relationship_point(&entity_id, &id, index)
        .await?)
}

#[tauri::command]
pub async fn relationship_point_remove(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    id: String,
) -> CommandResult<Vec<EntityRelationship>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.remove_relationship_point(&entity_id, &id).await?)
}

/// Acontecimentos, capítulos e cenas que podem marcar um ponto.
#[tauri::command]
pub async fn relationship_anchors(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<RelationshipAnchor>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.relationship_anchors().await?)
}

// ------------------------------------------------- mapa de relações (3.5)

/// O mapa pedido, calculado a partir das fichas e relações vivas.
#[tauri::command]
pub async fn relationship_graph(
    state: State<'_, AppState>,
    project_id: String,
    query: MapQuery,
) -> CommandResult<RelationshipGraph> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.relationship_graph(query).await?)
}

#[tauri::command]
pub async fn relationship_maps_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<SavedMapSummary>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.saved_maps().await?)
}

#[tauri::command]
pub async fn relationship_map_get(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<SavedMap> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.saved_map(&id).await?)
}

#[tauri::command]
pub async fn relationship_map_create(
    state: State<'_, AppState>,
    project_id: String,
    name: String,
    query: MapQuery,
    pins: Vec<MapPin>,
) -> CommandResult<SavedMap> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.create_saved_map(&name, query, pins).await?)
}

#[tauri::command]
pub async fn relationship_map_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    name: String,
    query: MapQuery,
) -> CommandResult<SavedMap> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.update_saved_map(&id, &name, query).await?)
}

#[tauri::command]
pub async fn relationship_map_pin(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    pin: MapPin,
) -> CommandResult<SavedMap> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.pin_on_map(&id, pin).await?)
}

#[tauri::command]
pub async fn relationship_map_unpin(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    entity_id: String,
) -> CommandResult<SavedMap> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.unpin_on_map(&id, &entity_id).await?)
}

#[tauri::command]
pub async fn relationship_map_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.delete_saved_map(&id).await?)
}
