//! Notas (FASE 2, etapa 2.6): texto, categoria, tags, links externos,
//! anexos do acervo e ligações com fichas, capítulos e cenas.
//!
//! Um link externo abre no navegador do sistema pelo id: a interface nunca
//! manda o endereço, e o núcleo só devolve `http://` ou `https://`.

use author_core::domain::note::{
    LinkTarget, Note, NoteFields, NoteSummary, NoteTrashItem, NoteUrlInput,
};
use serde_json::Value;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use crate::error::{CommandError, CommandResult};
use crate::state::AppState;

/// Notas fora da lixeira, por título.
#[tauri::command]
pub async fn notes_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<NoteSummary>> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.list().await?)
}

#[tauri::command]
pub async fn note_get(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.note(&id).await?)
}

/// Cria uma nota, já ligada a uma ficha ou a um capítulo/cena se `link` vier.
#[tauri::command]
pub async fn note_create(
    state: State<'_, AppState>,
    project_id: String,
    fields: NoteFields,
    link: Option<LinkTarget>,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.create(&fields, link.as_ref()).await?)
}

#[tauri::command]
pub async fn note_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    fields: NoteFields,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.update(&id, &fields).await?)
}

#[tauri::command]
pub async fn note_set_content(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    content: Value,
) -> CommandResult<NoteSummary> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.set_content(&id, &content).await?)
}

#[tauri::command]
pub async fn note_set_tags(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    tags: Vec<String>,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.set_tags(&id, &tags).await?)
}

#[tauri::command]
pub async fn note_link_add(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    target: LinkTarget,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.add_link(&id, &target).await?)
}

#[tauri::command]
pub async fn note_link_remove(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    target: LinkTarget,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.remove_link(&id, &target).await?)
}

#[tauri::command]
pub async fn note_url_add(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    url: NoteUrlInput,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.add_url(&id, &url).await?)
}

#[tauri::command]
pub async fn note_url_update(
    state: State<'_, AppState>,
    project_id: String,
    url_id: String,
    url: NoteUrlInput,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.update_url(&url_id, &url).await?)
}

#[tauri::command]
pub async fn note_url_remove(
    state: State<'_, AppState>,
    project_id: String,
    url_id: String,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.remove_url(&url_id).await?)
}

#[tauri::command]
pub async fn note_attach(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    asset_id: String,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.attach(&id, &asset_id).await?)
}

#[tauri::command]
pub async fn note_detach(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    asset_id: String,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.detach(&id, &asset_id).await?)
}

/// Manda a nota para a lixeira.
#[tauri::command]
pub async fn note_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.delete(&id).await?)
}

#[tauri::command]
pub async fn notes_trash(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<NoteTrashItem>> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.trashed().await?)
}

#[tauri::command]
pub async fn note_restore(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Note> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.restore(&id).await?)
}

/// Apaga de vez uma nota da lixeira.
#[tauri::command]
pub async fn note_purge(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.purge(&id).await?)
}

/// Todas as tags do projeto, para sugerir ao digitar.
#[tauri::command]
pub async fn tags_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<String>> {
    let notes = state.core()?.library().notes(&project_id).await?;
    Ok(notes.tags().await?)
}

/// Abre um link externo da nota no navegador do sistema (a interface pede
/// confirmação antes).
#[tauri::command]
pub async fn note_url_open(
    app: AppHandle,
    state: State<'_, AppState>,
    project_id: String,
    url_id: String,
) -> CommandResult<()> {
    let notes = state.core()?.library().notes(&project_id).await?;
    let url = notes.url_to_open(&url_id).await?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| CommandError::internal(format!("cannot open link: {error}")))
}
