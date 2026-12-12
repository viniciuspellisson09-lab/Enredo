use author_core::domain::settings::AppearanceSettings;
use serde::Serialize;
use tauri::{State, WebviewWindow};

use crate::error::CommandResult;
use crate::state::AppState;

/// O que a interface precisa para a primeira renderização.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct BootstrapInfo {
    pub app_version: String,
    pub appearance: AppearanceSettings,
}

/// Primeira chamada da interface. Falha com um erro tipado quando o núcleo
/// não iniciou (por exemplo, banco corrompido), para que a interface explique.
#[tauri::command]
pub async fn app_bootstrap(state: State<'_, AppState>) -> CommandResult<BootstrapInfo> {
    let core = state.core()?;
    Ok(BootstrapInfo {
        app_version: env!("CARGO_PKG_VERSION").to_owned(),
        appearance: core.settings().appearance().await?,
    })
}

/// Fecha a janela. A interface chama depois de salvar o que estava pendente,
/// em resposta a um pedido de fechamento (ver `window::save_before_closing`).
#[tauri::command]
pub async fn app_close_window(
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> CommandResult<()> {
    state.ai.cancel(None);
    if let Ok(core) = state.core() {
        core.library().prepare_exit().await;
    }
    if let Err(error) = window.destroy() {
        tracing::warn!(%error, "could not close the window");
    }
    Ok(())
}
