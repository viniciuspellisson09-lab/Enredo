//! Única geração exposta na 4.1: teste sintético fixo, sem entrada de projeto.
use crate::error::{CommandError, CommandResult};
use crate::state::AppState;
use author_core::ErrorCode;
use author_core::domain::ai::{
    AIProvider, AiSettings, TEST_PROMPT, is_flash_lite, valid_test_answer,
};
use author_core::infrastructure::freellmapi::{DESKTOP_URL, FreeLlmApi};
use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, State, ipc::Channel};
use tokio_util::sync::CancellationToken;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct AiPreferences {
    settings: AiSettings,
    has_key: bool,
    endpoint: String,
    prompt: String,
}

fn failure(code: ErrorCode) -> CommandError {
    // Nunca propagar erros HTTP, cabeçalhos, corpos ou mensagens do cofre.
    CommandError {
        code,
        message: format!("FreeLLMAPI: {code:?}"),
    }
}

#[derive(Default)]
pub struct AiSession {
    active: Mutex<Option<(String, CancellationToken)>>,
}

struct Operation<'a> {
    session: &'a AiSession,
    token: CancellationToken,
}

impl Drop for Operation<'_> {
    fn drop(&mut self) {
        if let Ok(mut active) = self.session.active.lock() {
            *active = None;
        }
    }
}

impl AiSession {
    fn begin(&self, id: String) -> CommandResult<Operation<'_>> {
        let mut active = self
            .active
            .lock()
            .map_err(|_| failure(ErrorCode::Internal))?;
        if active.is_some() {
            return Err(failure(ErrorCode::AiBusy));
        }
        let token = CancellationToken::new();
        *active = Some((id, token.clone()));
        Ok(Operation {
            session: self,
            token,
        })
    }

    pub fn cancel(&self, id: Option<&str>) {
        if let Ok(active) = self.active.lock()
            && let Some((current, token)) = active.as_ref()
            && id.is_none_or(|value| current == value)
        {
            token.cancel();
        }
    }
}

impl Operation<'_> {
    async fn run<T>(&self, work: impl Future<Output = Result<T, ErrorCode>>) -> CommandResult<T> {
        tokio::select! {
            biased;
            _ = self.token.cancelled() => Err(failure(ErrorCode::AiCancelled)),
            result = work => result.map_err(failure),
        }
    }
}

#[cfg(windows)]
mod vault {
    use super::*;
    use keyring::{Entry, Error};
    fn entry(app: &AppHandle) -> CommandResult<Entry> {
        #[cfg(debug_assertions)]
        if let Some(port) = e2e_port() {
            return Entry::new("com.enredo.desktop.e2e", &format!("freellmapi-{port}"))
                .map_err(|_| failure(ErrorCode::AiCredential));
        }
        Entry::new(&app.config().identifier, "freellmapi")
            .map_err(|_| failure(ErrorCode::AiCredential))
    }
    pub fn read(app: &AppHandle) -> CommandResult<Option<String>> {
        match entry(app)?.get_password() {
            Ok(key) => Ok(Some(key)),
            Err(Error::NoEntry) => Ok(None),
            Err(_) => Err(failure(ErrorCode::AiCredential)),
        }
    }
    pub fn save(app: &AppHandle, key: &str) -> CommandResult<()> {
        entry(app)?
            .set_password(key)
            .map_err(|_| failure(ErrorCode::AiCredential))
    }
    pub fn forget(app: &AppHandle) -> CommandResult<()> {
        match entry(app)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(_) => Err(failure(ErrorCode::AiCredential)),
        }
    }
}

// A primeira entrega é Windows. Sem cofre nativo, nunca gravar em texto simples.
#[cfg(not(windows))]
mod vault {
    use super::*;
    pub fn read(_: &AppHandle) -> CommandResult<Option<String>> {
        Ok(None)
    }
    pub fn save(_: &AppHandle, _: &str) -> CommandResult<()> {
        Err(failure(ErrorCode::AiCredential))
    }
    pub fn forget(_: &AppHandle) -> CommandResult<()> {
        Ok(())
    }
}

#[cfg(debug_assertions)]
fn e2e_port() -> Option<u16> {
    std::env::var_os(crate::paths::DATA_DIR_OVERRIDE)?;
    std::env::var("ENREDO_E2E_AI_PORT").ok()?.parse().ok()
}

fn provider(app: &AppHandle, key: Option<&str>) -> CommandResult<FreeLlmApi> {
    let key = match key {
        Some(value) => value.trim().to_owned(),
        None => vault::read(app)?.ok_or_else(|| failure(ErrorCode::AiAuthentication))?,
    };
    #[cfg(debug_assertions)]
    if let Some(port) = e2e_port() {
        return FreeLlmApi::for_e2e(key, port).map_err(failure);
    }
    FreeLlmApi::new(key).map_err(failure)
}

fn preferences(mut settings: AiSettings, has_key: bool) -> AiPreferences {
    settings.enabled &= has_key;
    AiPreferences {
        settings,
        has_key,
        endpoint: DESKTOP_URL.into(),
        prompt: TEST_PROMPT.into(),
    }
}

#[tauri::command]
pub async fn ai_get_settings(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CommandResult<AiPreferences> {
    Ok(preferences(
        state.core()?.settings().ai().await?,
        vault::read(&app)?.is_some(),
    ))
}

#[tauri::command]
pub async fn ai_list_models(
    app: AppHandle,
    state: State<'_, AppState>,
    request_id: String,
    key: Option<String>,
) -> CommandResult<Vec<String>> {
    let op = state.ai.begin(request_id)?;
    let api = provider(&app, key.as_deref())?;
    op.run(api.models()).await
}

#[tauri::command]
pub async fn ai_test(
    app: AppHandle,
    state: State<'_, AppState>,
    request_id: String,
    key: Option<String>,
    model: String,
    on_text: Channel<String>,
) -> CommandResult<AiPreferences> {
    let op = state.ai.begin(request_id)?;
    let service = state.core()?.settings();
    let api = provider(&app, key.as_deref())?;
    if !is_flash_lite(&model) || !op.run(api.models()).await?.contains(&model) {
        return Err(failure(ErrorCode::AiModel));
    }
    let mut answer = String::new();
    let result = op
        .run(api.stream(&model, TEST_PROMPT, |part| {
            answer.push_str(part);
            on_text
                .send(part.to_owned())
                .map_err(|_| ErrorCode::AiCancelled)
        }))
        .await?;
    if !valid_test_answer(&answer) {
        return Err(failure(ErrorCode::AiResponse));
    }
    let settings = AiSettings {
        enabled: true,
        last_test: Some(result),
    };
    if let Some(value) = key {
        // Uma falha entre o cofre e o SQLite não pode ativar uma chave nova
        // com o modelo da configuração anterior.
        service.set_ai(&AiSettings::default()).await?;
        vault::save(&app, value.trim())?;
    }
    service.set_ai(&settings).await?;
    Ok(preferences(settings, true))
}

#[tauri::command]
pub fn ai_cancel(state: State<'_, AppState>, request_id: String) {
    state.ai.cancel(Some(&request_id));
}

#[tauri::command]
pub async fn ai_disable(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CommandResult<AiPreferences> {
    let _op = state.ai.begin(String::new())?;
    let service = state.core()?.settings();
    let mut settings = service.ai().await?;
    settings.enabled = false;
    service.set_ai(&settings).await?;
    Ok(preferences(settings, vault::read(&app)?.is_some()))
}

#[tauri::command]
pub async fn ai_forget_key(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CommandResult<AiPreferences> {
    let _op = state.ai.begin(String::new())?;
    let settings = AiSettings::default();
    state.core()?.settings().set_ai(&settings).await?;
    vault::forget(&app)?;
    Ok(preferences(settings, false))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn cancellation_is_scoped_and_releases_the_session() {
        let session = AiSession::default();
        let op = session.begin("test".into()).unwrap();
        assert!(session.begin("another".into()).is_err());
        session.cancel(Some("old"));
        assert!(!op.token.is_cancelled());
        let (result, ()) = tokio::join!(
            op.run(std::future::pending::<Result<(), ErrorCode>>()),
            async {
                tokio::task::yield_now().await;
                session.cancel(Some("test"));
            }
        );
        assert_eq!(result.unwrap_err().code, ErrorCode::AiCancelled);
        drop(op);
        let next = session.begin("next".into()).unwrap();
        session.cancel(None);
        assert!(next.token.is_cancelled());
    }

    #[test]
    fn missing_key_disables_an_existing_configuration() {
        let view = preferences(
            AiSettings {
                enabled: true,
                last_test: None,
            },
            false,
        );
        assert!(!view.settings.enabled);
        assert!(!view.has_key);
    }
}
