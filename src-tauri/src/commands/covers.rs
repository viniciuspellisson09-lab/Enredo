//! Capas do projeto e dos livros.
//!
//! A imagem é escolhida no seletor do sistema, aberto aqui; a interface só
//! recebe o nome do arquivo guardado (`<sha256>.<ext>`) e pede os bytes com
//! `cover_get`, que chegam como binário e viram um endereço `blob:` na tela.

use author_core::domain::manuscript::Book;
use author_core::domain::project::ProjectSummary;
use tauri::ipc::Response;
use tauri::{AppHandle, State};

use super::backup::{dialog_for, pick};
use crate::error::CommandResult;
use crate::state::AppState;

const IMAGE_EXTENSIONS: [&str; 4] = ["png", "jpg", "jpeg", "webp"];

async fn choose_image(app: &AppHandle, title: &str) -> CommandResult<Option<std::path::PathBuf>> {
    let dialog = dialog_for(app)
        .set_title(title)
        .add_filter("Imagem (PNG, JPEG ou WebP)", &IMAGE_EXTENSIONS);
    pick(move || dialog.blocking_pick_file()).await
}

/// Escolhe a capa do projeto. `None` quando o autor cancela.
#[tauri::command]
pub async fn project_cover_choose(
    app: AppHandle,
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Option<ProjectSummary>> {
    let core = state.core()?;
    let Some(path) = choose_image(&app, "Escolher a capa do projeto").await? else {
        return Ok(None);
    };
    Ok(Some(
        core.library().set_project_cover(&project_id, &path).await?,
    ))
}

#[tauri::command]
pub async fn project_cover_remove(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<ProjectSummary> {
    Ok(state
        .core()?
        .library()
        .remove_project_cover(&project_id)
        .await?)
}

/// Escolhe a capa de um livro. `None` quando o autor cancela.
#[tauri::command]
pub async fn book_cover_choose(
    app: AppHandle,
    state: State<'_, AppState>,
    project_id: String,
    book_id: String,
) -> CommandResult<Option<Book>> {
    let core = state.core()?;
    let Some(path) = choose_image(&app, "Escolher a capa do livro").await? else {
        return Ok(None);
    };
    Ok(Some(
        core.library()
            .set_book_cover(&project_id, &book_id, Some(&path))
            .await?,
    ))
}

#[tauri::command]
pub async fn book_cover_remove(
    state: State<'_, AppState>,
    project_id: String,
    book_id: String,
) -> CommandResult<Book> {
    Ok(state
        .core()?
        .library()
        .set_book_cover(&project_id, &book_id, None)
        .await?)
}

/// Os bytes de uma capa, como binário (o tipo vem da extensão do nome).
#[tauri::command]
pub async fn cover_get(
    state: State<'_, AppState>,
    project_id: String,
    file: String,
) -> CommandResult<Response> {
    let cover = state.core()?.library().cover(&project_id, &file).await?;
    Ok(Response::new(cover.bytes))
}
