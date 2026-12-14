//! Exportação local. O caminho existe apenas no lado nativo.
use super::backup::{dialog_for, pick};
use crate::error::{CommandError, CommandResult};
use crate::state::AppState;
use author_core::application::library::{PublicationProof, PublicationTarget};
use author_core::domain::publication::{PdfOutput, ReadingFormat, ReadingOptions, ReadingPreview};
use author_core::domain::publication::{
    PublicationEdition, PublicationEditionInput, PublicationOptions, PublicationPreview,
};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, State, ipc::Channel};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_opener::OpenerExt;
use tokio_util::sync::CancellationToken;

#[derive(Default)]
pub struct PublicationSession {
    active: Mutex<Option<(String, CancellationToken)>>,
    last: Mutex<Option<(String, PathBuf)>>,
    proof: Mutex<Option<(String, Arc<PublicationProof>)>>,
}

impl PublicationSession {
    pub fn cancel(&self, request: Option<&str>) {
        if let Ok(active) = self.active.lock()
            && let Some((id, token)) = active.as_ref()
            && request.is_none_or(|value| id == value)
        {
            token.cancel();
        }
        if let Ok(mut proof) = self.proof.lock()
            && request.is_none_or(|id| proof.as_ref().is_some_and(|(key, _)| key == id))
        {
            *proof = None;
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
pub async fn publication_pdf(
    state: State<'_, AppState>,
    project_id: String,
    options: PublicationOptions,
    review_id: String,
    request_id: String,
    output: PdfOutput,
    on_resolution: Channel<bool>,
) -> CommandResult<tauri::ipc::Response> {
    let operation = state.publication.begin(request_id.clone())?;
    let proof = state
        .core()?
        .library()
        .prepare_pdf(&project_id, &options, &review_id, output)
        .await
        .map_err(failure)?;
    let mut slot = state.publication.proof.lock().map_err(|_| internal())?;
    if operation.token.is_cancelled() {
        return Err(failure(author_core::CoreError::PublicationChanged));
    }
    let bytes = proof.bytes().to_vec();
    on_resolution
        .send(proof.low_resolution)
        .map_err(|_| internal())?;
    *slot = Some((request_id, Arc::new(proof)));
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub async fn publication_epub(
    state: State<'_, AppState>,
    project_id: String,
    options: PublicationOptions,
    epub: ReadingOptions,
    request_id: String,
) -> CommandResult<ReadingPreview> {
    prepare_reading(
        state,
        project_id,
        options,
        epub,
        request_id,
        ReadingFormat::Epub,
    )
    .await
}

#[tauri::command]
pub async fn publication_docx(
    state: State<'_, AppState>,
    project_id: String,
    options: PublicationOptions,
    docx: ReadingOptions,
    request_id: String,
) -> CommandResult<ReadingPreview> {
    prepare_reading(
        state,
        project_id,
        options,
        docx,
        request_id,
        ReadingFormat::Docx,
    )
    .await
}

async fn prepare_reading(
    state: State<'_, AppState>,
    project_id: String,
    options: PublicationOptions,
    settings: ReadingOptions,
    request_id: String,
    format: ReadingFormat,
) -> CommandResult<ReadingPreview> {
    let operation = state.publication.begin(request_id.clone())?;
    let (preview, proof) = state
        .core()?
        .library()
        .prepare_reading(&project_id, &options, settings, format)
        .await
        .map_err(failure)?;
    let mut slot = state.publication.proof.lock().map_err(|_| internal())?;
    if operation.token.is_cancelled() {
        return Err(failure(author_core::CoreError::PublicationChanged));
    }
    *slot = proof.map(|p| (request_id, Arc::new(p)));
    Ok(preview)
}

// O Tauri injeta AppHandle e State além dos parâmetros do contrato IPC.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn publication_export(
    app: AppHandle,
    state: State<'_, AppState>,
    project_id: String,
    options: PublicationOptions,
    review_id: String,
    request_id: String,
    on_writing: Channel<()>,
    proof_id: Option<String>,
) -> CommandResult<Option<String>> {
    let operation = state.publication.begin(request_id.clone())?;
    let library = state.core()?.library();
    let proof = if let Some(id) = proof_id {
        let guard = state.publication.proof.lock().map_err(|_| internal())?;
        Some(
            guard
                .as_ref()
                .filter(|(key, p)| key == &id && p.matches(&review_id))
                .map(|(_, p)| Arc::clone(p))
                .ok_or_else(|| failure(author_core::CoreError::PublicationChanged))?,
        )
    } else {
        None
    };
    let extension = proof.as_ref().map_or("txt", |p| p.extension());
    let (title, name, filter) = match extension {
        "pdf" => ("Exportar a prova em PDF", "Publicação.pdf", "PDF"),
        "docx" => ("Exportar para revisão", "Livro.docx", "Documento do Word"),
        "epub" => ("Exportar livro em EPUB", "Livro.epub", "EPUB"),
        _ => (
            "Exportar manuscrito em TXT",
            "Manuscrito.txt",
            "Texto UTF-8",
        ),
    };
    let dialog = dialog_for(&app)
        .set_title(title)
        .set_file_name(name)
        .add_filter(filter, &[extension]);
    let Some(mut path) = pick(move || dialog.blocking_save_file()).await? else {
        return Ok(None);
    };
    if operation.token.is_cancelled() {
        return Ok(None);
    }
    if path.extension().is_none() {
        path.set_extension(extension);
    }
    let target = match extension {
        "pdf" => PublicationTarget::selected_pdf(&path),
        "docx" => PublicationTarget::selected_docx(&path),
        "epub" => PublicationTarget::selected_epub(&path),
        _ => PublicationTarget::selected(&path),
    }
    .map_err(failure)?;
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
                "Substituir o arquivo “{file}” pelo conteúdo da prévia?"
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
    let cancelled = || operation.token.is_cancelled();
    let written = if let Some(proof) = proof {
        library
            .export_proof(&project_id, &options, &proof, target, overwrite, cancelled)
            .await
    } else {
        library
            .export_txt(
                &project_id,
                &options,
                &review_id,
                target,
                overwrite,
                cancelled,
            )
            .await
    }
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
