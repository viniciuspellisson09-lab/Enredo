//! Teste sintético e assistência à escrita com o modelo ativado no Windows.
use crate::error::{CommandError, CommandResult};
use crate::state::AppState;
use author_core::ErrorCode;
use author_core::domain::ai::{
    AIProvider, AiSettings, Prompt, ProviderKind, TEST_PROMPT, valid_test_answer,
};
use author_core::domain::ai_writing::{AiConversation, AiTurn, WritingRequest};
use author_core::domain::canon::{CanonLabel, CanonStatus};
#[cfg(debug_assertions)]
use author_core::infrastructure::freellmapi::FreeLlmApi;
use author_core::infrastructure::providers::Provider;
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
    saved_keys: Vec<ProviderKind>,
    endpoint: String,
    prompt: String,
}

fn failure(code: ErrorCode) -> CommandError {
    // Nunca propagar erros HTTP, cabeçalhos, corpos ou mensagens do cofre.
    CommandError {
        code,
        message: format!("IA: {code:?}"),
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
    fn entry(app: &AppHandle, kind: ProviderKind) -> CommandResult<Entry> {
        #[cfg(debug_assertions)]
        if let Some(port) = e2e_port() {
            return Entry::new(
                "com.enredo.desktop.e2e",
                &format!("{}-{port}", kind.credential()),
            )
            .map_err(|_| failure(ErrorCode::AiCredential));
        }
        Entry::new(&app.config().identifier, kind.credential())
            .map_err(|_| failure(ErrorCode::AiCredential))
    }
    pub fn read(app: &AppHandle, kind: ProviderKind) -> CommandResult<Option<String>> {
        match entry(app, kind)?.get_password() {
            Ok(key) => Ok(Some(key)),
            Err(Error::NoEntry) => Ok(None),
            Err(_) => Err(failure(ErrorCode::AiCredential)),
        }
    }
    pub fn save(app: &AppHandle, kind: ProviderKind, key: &str) -> CommandResult<()> {
        entry(app, kind)?
            .set_password(key)
            .map_err(|_| failure(ErrorCode::AiCredential))
    }
    pub fn forget(app: &AppHandle, kind: ProviderKind) -> CommandResult<()> {
        match entry(app, kind)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(_) => Err(failure(ErrorCode::AiCredential)),
        }
    }
}

// A primeira entrega é Windows. Sem cofre nativo, nunca gravar em texto simples.
#[cfg(not(windows))]
mod vault {
    use super::*;
    // O WebDriver no Linux só simula a presença da chave sintética em memória.
    #[cfg(debug_assertions)]
    static TESTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    pub fn read(_: &AppHandle, _kind: ProviderKind) -> CommandResult<Option<String>> {
        #[cfg(debug_assertions)]
        if _kind == ProviderKind::FreeLlmApi
            && e2e_port().is_some()
            && TESTED.load(std::sync::atomic::Ordering::Relaxed)
        {
            return Ok(Some("freellmapi-enredo-e2e".into()));
        }
        Ok(None)
    }
    pub fn save(_: &AppHandle, _kind: ProviderKind, _key: &str) -> CommandResult<()> {
        #[cfg(debug_assertions)]
        if _kind == ProviderKind::FreeLlmApi
            && e2e_port().is_some()
            && _key == "freellmapi-enredo-e2e"
        {
            TESTED.store(true, std::sync::atomic::Ordering::Relaxed);
            return Ok(());
        }
        Err(failure(ErrorCode::AiCredential))
    }
    pub fn forget(_: &AppHandle, _kind: ProviderKind) -> CommandResult<()> {
        #[cfg(debug_assertions)]
        TESTED.store(false, std::sync::atomic::Ordering::Relaxed);
        Ok(())
    }
}

#[cfg(debug_assertions)]
fn e2e_port() -> Option<u16> {
    std::env::var_os(crate::paths::DATA_DIR_OVERRIDE)?;
    std::env::var("ENREDO_E2E_AI_PORT").ok()?.parse().ok()
}

fn provider(app: &AppHandle, kind: ProviderKind, key: Option<&str>) -> CommandResult<Provider> {
    if kind == ProviderKind::Ollama {
        if key.is_some() {
            return Err(failure(ErrorCode::AiAuthentication));
        }
        return Provider::new(kind, None).map_err(failure);
    }
    let key = match key {
        Some(value) => value.trim().to_owned(),
        None => vault::read(app, kind)?.ok_or_else(|| failure(ErrorCode::AiAuthentication))?,
    };
    #[cfg(debug_assertions)]
    if let Some(port) = e2e_port() {
        if kind != ProviderKind::FreeLlmApi {
            return Err(failure(ErrorCode::AiUnavailable));
        }
        return FreeLlmApi::for_e2e(key, port)
            .map(Provider::Desktop)
            .map_err(failure);
    }
    Provider::new(kind, Some(key)).map_err(failure)
}

fn saved(app: &AppHandle) -> Vec<ProviderKind> {
    ProviderKind::REMOTE
        .into_iter()
        .filter(|kind| matches!(vault::read(app, *kind), Ok(Some(_))))
        .collect()
}

fn preferences(mut settings: AiSettings, saved_keys: Vec<ProviderKind>) -> AiPreferences {
    let kind = settings.provider();
    let has_key = saved_keys.contains(&kind);
    settings.enabled &= has_key || kind == ProviderKind::Ollama;
    AiPreferences {
        settings,
        has_key,
        saved_keys,
        endpoint: kind.endpoint().into(),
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
        saved(&app),
    ))
}

#[tauri::command]
pub async fn ai_list_models(
    app: AppHandle,
    state: State<'_, AppState>,
    request_id: String,
    kind: ProviderKind,
    key: Option<String>,
) -> CommandResult<Vec<String>> {
    let op = state.ai.begin(request_id)?;
    let api = provider(&app, kind, key.as_deref())?;
    op.run(api.models()).await
}

#[tauri::command]
pub async fn ai_test(
    app: AppHandle,
    state: State<'_, AppState>,
    request_id: String,
    kind: ProviderKind,
    key: Option<String>,
    model: String,
    on_text: Channel<String>,
) -> CommandResult<AiPreferences> {
    let op = state.ai.begin(request_id)?;
    let service = state.core()?.settings();
    let api = provider(&app, kind, key.as_deref())?;
    if !kind.accepts(&model) || !op.run(api.models()).await?.contains(&model) {
        return Err(failure(ErrorCode::AiModel));
    }
    let mut answer = String::new();
    let result = op
        .run(api.stream(&model, Prompt::Test, |part| {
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
        let old = service.ai().await?;
        if old.provider() == kind {
            service.set_ai(&AiSettings::default()).await?;
        }
        vault::save(&app, kind, value.trim())?;
    }
    service.set_ai(&settings).await?;
    Ok(preferences(settings, saved(&app)))
}

#[tauri::command]
pub async fn ai_conversations(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<AiConversation>> {
    state
        .core()?
        .library()
        .ai_conversations(&project_id)
        .await
        .map_err(|e| failure(e.code()))
}

#[tauri::command]
pub async fn canon_labels(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
) -> CommandResult<Vec<CanonLabel>> {
    Ok(state
        .core()?
        .library()
        .canon_labels(&project_id, &entity_id)
        .await?)
}

#[tauri::command]
pub async fn canon_set(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    target: String,
    status: Option<CanonStatus>,
) -> CommandResult<Vec<CanonLabel>> {
    Ok(state
        .core()?
        .library()
        .canon_set(&project_id, &entity_id, &target, status)
        .await?)
}

#[tauri::command]
pub async fn canon_decide(
    state: State<'_, AppState>,
    project_id: String,
    turn_id: String,
    index: u32,
    accept: bool,
) -> CommandResult<AiTurn> {
    let _op = state.ai.begin(String::new())?;
    Ok(state
        .core()?
        .library()
        .canon_decide(&project_id, &turn_id, index, accept)
        .await?)
}

#[tauri::command]
pub async fn ai_history(
    state: State<'_, AppState>,
    project_id: String,
    conversation_id: String,
) -> CommandResult<Vec<AiTurn>> {
    state
        .core()?
        .library()
        .ai_history(&project_id, &conversation_id)
        .await
        .map_err(|e| failure(e.code()))
}

#[tauri::command]
pub async fn ai_delete_conversation(
    state: State<'_, AppState>,
    project_id: String,
    conversation_id: String,
) -> CommandResult<()> {
    let _op = state.ai.begin(String::new())?;
    state
        .core()?
        .library()
        .ai_delete_conversation(&project_id, &conversation_id)
        .await
        .map_err(|e| failure(e.code()))
}

#[tauri::command]
pub async fn ai_write(
    app: AppHandle,
    state: State<'_, AppState>,
    project_id: String,
    request_id: String,
    request: WritingRequest,
    on_text: Channel<String>,
) -> CommandResult<AiTurn> {
    let op = state.ai.begin(request_id)?;
    let core = state.core()?;
    let settings = core.settings().ai().await?;
    if !settings.enabled {
        return Err(failure(ErrorCode::AiDisabled));
    }
    if request.provider != settings.provider() {
        return Err(failure(ErrorCode::AiModel));
    }
    let api = provider(&app, settings.provider(), None)?;
    op.run(
        core.library()
            .ai_write(&project_id, &settings, request, &api, |part| {
                if op.token.is_cancelled() {
                    return Err(ErrorCode::AiCancelled);
                }
                on_text
                    .send(part.to_owned())
                    .map_err(|_| ErrorCode::AiCancelled)
            }),
    )
    .await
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
    Ok(preferences(settings, saved(&app)))
}

#[tauri::command]
pub async fn ai_forget_key(
    app: AppHandle,
    kind: ProviderKind,
    state: State<'_, AppState>,
) -> CommandResult<AiPreferences> {
    let _op = state.ai.begin(String::new())?;
    if kind == ProviderKind::Ollama {
        return Err(failure(ErrorCode::AiModel));
    }
    let service = state.core()?.settings();
    let mut settings = service.ai().await?;
    if settings.provider() == kind {
        settings = AiSettings::default();
        service.set_ai(&settings).await?;
    }
    vault::forget(&app, kind)?;
    Ok(preferences(settings, saved(&app)))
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
            vec![],
        );
        assert!(!view.settings.enabled);
        assert!(!view.has_key);
    }
}
