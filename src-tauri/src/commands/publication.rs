//! Exportação local. O caminho existe apenas no lado nativo.
use super::backup::{dialog_for, pick};
use crate::error::{CommandError, CommandResult};
use crate::state::AppState;
use author_core::application::library::PublicationTarget;
use author_core::domain::publication::{
    PublicationEdition, PublicationEditionInput, PublicationOptions, PublicationPreview,
};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, State, ipc::Channel};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_opener::OpenerExt;
use tokio_util::sync::CancellationToken;

#[derive(Default)]
pub struct PublicationSession {
    active: Mutex<Option<(String, CancellationToken)>>,
    last: Mutex<Option<(String, PathBuf)>>,
}

impl PublicationSession {
    pub fn cancel(&self, request: Option<&str>) {
        if let Ok(active) = self.active.lock()
            && let Some((id, token)) = active.as_ref()
            && request.is_none_or(|value| id == value)
        {
            token.cancel();
        }
        if request.is_none()
            && let Ok(mut last) = self.last.lock()
        {
            *last = None;
        }
    }
    fn begin(&self, id: String) -> CommandResult<Operation<'_>> {
        let mut active = self.active.lock().map_err(|_| internal())?;
        if active.is_some() {
            return Err(internal());
        }
        let token = CancellationToken::new();
        *active = Some((id, token.clone()));
        Ok(Operation {
            session: self,
            token,
        })
    }
}

struct Operation<'a> {
    session: &'a PublicationSession,
    token: CancellationToken,
}
impl Drop for Operation<'_> {
    fn drop(&mut self) {
        if let Ok(mut active) = self.session.active.lock() {
            *active = None;
        }
    }
}

fn internal() -> CommandError {
    CommandError::internal("publication operation unavailable")
}
fn failure(error: author_core::CoreError) -> CommandError {
    CommandError {
        code: error.code(),
        message: "publication failed".to_owned(),
    }
}

#[tauri::command]
pub async fn publication_edition_get(
    state: State<'_, AppState>,
    project_id: String,
    book_id: String,
) -> CommandResult<PublicationEdition> {
    state
        .core()?
        .library()
        .publication_edition(&project_id, &book_id)
        .await
        .map_err(failure)
}

#[tauri::command]
pub async fn publication_edition_save(
    state: State<'_, AppState>,
    project_id: String,
    book_id: String,
    edition: PublicationEditionInput,
) -> CommandResult<PublicationEdition> {
    state
        .core()?
        .library()
        .save_publication_edition(&project_id, &book_id, edition)
        .await
        .map_err(failure)
}

#[tauri::command]
pub async fn publication_preview(
    state: State<'_, AppState>,
    project_id: String,
    options: PublicationOptions,
) -> CommandResult<PublicationPreview> {
    state
        .core()?
        .library()
        .publication_preview(&project_id, &options)
        .await
        .map_err(failure)
}

#[tauri::command]
pub async fn publication_export(
    app: AppHandle,
    state: State<'_, AppState>,
    project_id: String,
    options: PublicationOptions,
    review_id: String,
    request_id: String,
    on_writing: Channel<()>,
) -> CommandResult<Option<String>> {
    let operation = state.publication.begin(request_id.clone())?;
    let library = state.core()?.library();
    let dialog = dialog_for(&app)
        .set_title("Exportar manuscrito em TXT")
        .set_file_name("Manuscrito.txt")
        .add_filter("Texto UTF-8", &["txt"]);
    let Some(mut path) = pick(move || dialog.blocking_save_file()).await? else {
        return Ok(None);
    };
    if operation.token.is_cancelled() {
        return Ok(None);
    }
    if path.extension().is_none() {
        path.set_extension("txt");
    }
    let target = PublicationTarget::selected(&path).map_err(failure)?;
    let file = path
        .file_name()
        .and_then(|v| v.to_str())
        .ok_or_else(internal)?
        .to_owned();
    let overwrite = target.needs_confirmation();
    if overwrite {
        let confirm = app
            .dialog()
            .message(format!(
                "Substituir o arquivo “{file}” pelo texto da prévia?"
            ))
            .title("Confirmar substituição")
            .buttons(MessageDialogButtons::OkCancelCustom(
                "Substituir".to_owned(),
                "Cancelar".to_owned(),
            ));
        if !tauri::async_runtime::spawn_blocking(move || confirm.blocking_show())
            .await
            .map_err(|_| internal())?
        {
            return Ok(None);
        }
    }
    if operation.token.is_cancelled() || on_writing.send(()).is_err() {
        return Ok(None);
    }
    let written = library
        .export_txt(&project_id, &options, &review_id, target, overwrite, || {
            operation.token.is_cancelled()
        })
        .await
        .map_err(failure)?;
    if !written {
        return Ok(None);
    }
    if let Ok(mut last) = state.publication.last.lock() {
        *last = Some((request_id, path));
    }
    Ok(Some(file))
}

#[tauri::command]
pub fn publication_cancel(state: State<'_, AppState>, request_id: String) {
    state.publication.cancel(Some(&request_id));
}

#[tauri::command]
pub fn publication_reveal(
    app: AppHandle,
    state: State<'_, AppState>,
    request_id: String,
) -> CommandResult<()> {
    let path = state
        .publication
        .last
        .lock()
        .map_err(|_| internal())?
        .as_ref()
        .filter(|(id, _)| *id == request_id)
        .map(|(_, path)| path.clone())
        .ok_or_else(internal)?;
    app.opener()
        .reveal_item_in_dir(path)
        .map_err(|_| internal())
}
