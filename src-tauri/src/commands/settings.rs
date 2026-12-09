use author_core::domain::settings::{AppearanceSettings, Theme};
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

#[tauri::command]
pub async fn settings_get_appearance(
    state: State<'_, AppState>,
) -> CommandResult<AppearanceSettings> {
    Ok(state.core()?.settings().appearance().await?)
}

/// `theme` é desserializado para o enum do domínio: qualquer valor fora de
/// `dark` ou `light` é recusado antes de chegar aqui.
#[tauri::command]
pub async fn settings_set_theme(
    state: State<'_, AppState>,
    theme: Theme,
) -> CommandResult<AppearanceSettings> {
    Ok(state.core()?.settings().set_theme(theme).await?)
}
