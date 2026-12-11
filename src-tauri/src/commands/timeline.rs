//! Cronologia e calendários (FASE 2, etapa 2.5): calendários, datas,
//! participantes e cenas dos acontecimentos, períodos e linha do tempo.

use author_core::domain::calendar::{Calendar, CalendarDraft};
use author_core::domain::timeline::{EventDatesInput, EventDetails, Period, PeriodInput, Timeline};
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

/// Calendários na ordem, com quantas datas usam cada um.
#[tauri::command]
pub async fn calendars_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<Calendar>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.calendars().await?)
}

#[tauri::command]
pub async fn calendar_create(
    state: State<'_, AppState>,
    project_id: String,
    calendar: CalendarDraft,
) -> CommandResult<Calendar> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.create_calendar(calendar).await?)
}

/// Recusa a mudança se uma data escrita no calendário deixar de caber nele.
#[tauri::command]
pub async fn calendar_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    calendar: CalendarDraft,
) -> CommandResult<Calendar> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.update_calendar(&id, calendar).await?)
}

#[tauri::command]
pub async fn calendar_set_default(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Vec<Calendar>> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_default_calendar(&id).await?)
}

/// Só calendários do autor, sem datas e que não são o padrão.
#[tauri::command]
pub async fn calendar_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.delete_calendar(&id).await?)
}

#[tauri::command]
pub async fn event_get(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
) -> CommandResult<EventDetails> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.event(&entity_id).await?)
}

#[tauri::command]
pub async fn event_set_dates(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    dates: EventDatesInput,
) -> CommandResult<EventDetails> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.set_event_dates(&entity_id, dates).await?)
}

#[tauri::command]
pub async fn event_participant_add(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    participant_id: String,
    role: String,
) -> CommandResult<EventDetails> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets
        .add_event_participant(&entity_id, &participant_id, &role)
        .await?)
}

#[tauri::command]
pub async fn event_participant_update(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    participant_id: String,
    role: String,
) -> CommandResult<EventDetails> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets
        .update_event_participant(&entity_id, &participant_id, &role)
        .await?)
}

#[tauri::command]
pub async fn event_participant_remove(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    participant_id: String,
) -> CommandResult<EventDetails> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets
        .remove_event_participant(&entity_id, &participant_id)
        .await?)
}

#[tauri::command]
pub async fn event_node_link(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    node_id: String,
) -> CommandResult<EventDetails> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.link_event_node(&entity_id, &node_id).await?)
}

#[tauri::command]
pub async fn event_node_unlink(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    node_id: String,
) -> CommandResult<EventDetails> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.unlink_event_node(&entity_id, &node_id).await?)
}

#[tauri::command]
pub async fn event_move_undated(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    index: u32,
) -> CommandResult<()> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.move_undated_event(&entity_id, index).await?)
}

/// A linha do tempo, com as datas também escritas no calendário pedido.
#[tauri::command]
pub async fn timeline_get(
    state: State<'_, AppState>,
    project_id: String,
    calendar_id: Option<String>,
) -> CommandResult<Timeline> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.timeline(calendar_id.as_deref()).await?)
}

#[tauri::command]
pub async fn period_create(
    state: State<'_, AppState>,
    project_id: String,
    period: PeriodInput,
) -> CommandResult<Period> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.create_period(period).await?)
}

#[tauri::command]
pub async fn period_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    period: PeriodInput,
) -> CommandResult<Period> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.update_period(&id, period).await?)
}

#[tauri::command]
pub async fn period_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let sheets = state.core()?.library().sheets(&project_id).await?;
    Ok(sheets.delete_period(&id).await?)
}
