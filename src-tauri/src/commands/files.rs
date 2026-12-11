//! Acervo de arquivos (FASE 2, etapa 2.6): pastas, importação, dados,
//! tags, lixeira e ligações com fichas.
//!
//! Os arquivos são escolhidos no seletor do sistema, aberto aqui; a
//! interface só manda ids. Imagens e áudio chegam como binário
//! (`asset_bytes`) e viram endereços `blob:` na tela. Documentos abrem no
//! programa padrão do sistema, pelo caminho que o núcleo devolve.

use author_core::domain::asset::{
    AssetDetails, AssetFields, AssetFolder, AssetSummary, AssetTrashItem, EntityAttachments,
    FileType, ImportReport,
};
use tauri::ipc::Response;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use super::backup::dialog_for;
use crate::error::{CommandError, CommandResult};
use crate::state::AppState;

/// Arquivos do acervo fora da lixeira, por nome.
#[tauri::command]
pub async fn assets_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<AssetSummary>> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.list().await?)
}

#[tauri::command]
pub async fn asset_folders_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<AssetFolder>> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.folders().await?)
}

#[tauri::command]
pub async fn asset_folder_create(
    state: State<'_, AppState>,
    project_id: String,
    name: String,
) -> CommandResult<AssetFolder> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.create_folder(&name).await?)
}

#[tauri::command]
pub async fn asset_folder_rename(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    name: String,
) -> CommandResult<AssetFolder> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.rename_folder(&id, &name).await?)
}

/// Apaga a pasta; os arquivos ficam no acervo, sem pasta.
#[tauri::command]
pub async fn asset_folder_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.delete_folder(&id).await?)
}

#[tauri::command]
pub async fn asset_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    fields: AssetFields,
) -> CommandResult<AssetSummary> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.update(&id, &fields).await?)
}

#[tauri::command]
pub async fn asset_set_tags(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    tags: Vec<String>,
) -> CommandResult<AssetSummary> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.set_tags(&id, &tags).await?)
}

#[tauri::command]
pub async fn asset_details(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<AssetDetails> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.details(&id).await?)
}

/// Manda o arquivo para a lixeira (recusado se for capa ou imagem de ficha).
#[tauri::command]
pub async fn asset_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.delete(&id).await?)
}

#[tauri::command]
pub async fn assets_trash(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<AssetTrashItem>> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.trashed().await?)
}

#[tauri::command]
pub async fn asset_restore(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<AssetSummary> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.restore(&id).await?)
}

/// Apaga de vez um arquivo da lixeira, também do disco.
#[tauri::command]
pub async fn asset_purge(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.purge(&id).await?)
}

/// Notas e arquivos ligados a uma ficha.
#[tauri::command]
pub async fn entity_attachments(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
) -> CommandResult<EntityAttachments> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.entity_attachments(&entity_id).await?)
}

#[tauri::command]
pub async fn entity_asset_link(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    asset_id: String,
) -> CommandResult<EntityAttachments> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.link_entity(&entity_id, &asset_id).await?)
}

#[tauri::command]
pub async fn entity_asset_unlink(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
    asset_id: String,
) -> CommandResult<EntityAttachments> {
    let files = state.core()?.library().files(&project_id).await?;
    Ok(files.unlink_entity(&entity_id, &asset_id).await?)
}

/// Abre o seletor (vários arquivos) e importa o que foi escolhido, na pasta
/// `folder_id` se vier. `None` quando o autor cancela.
#[tauri::command]
pub async fn asset_import(
    app: AppHandle,
    state: State<'_, AppState>,
    project_id: String,
    folder_id: Option<String>,
) -> CommandResult<Option<ImportReport>> {
    let files = state.core()?.library().files(&project_id).await?;
    #[cfg(debug_assertions)]
    if let Some(paths) = e2e_import_paths()? {
        return Ok(Some(files.import_paths(paths, folder_id.as_deref()).await?));
    }
    let extensions = FileType::picker_extensions();
    let dialog = dialog_for(&app)
        .set_title("Importar arquivos para o acervo")
        .add_filter("Imagens, documentos e áudio", &extensions);
    let chosen = tauri::async_runtime::spawn_blocking(move || dialog.blocking_pick_files())
        .await
        .map_err(|error| CommandError::internal(format!("file dialog failed: {error}")))?;
    let Some(chosen) = chosen else {
        return Ok(None);
    };
    let paths = chosen
        .into_iter()
        .map(|path| {
            path.into_path()
                .map_err(|error| CommandError::internal(format!("unusable path: {error}")))
        })
        .collect::<CommandResult<Vec<_>>>()?;
    let report = files.import_paths(paths, folder_id.as_deref()).await?;
    Ok(Some(report))
}

/// Só em build de depuração, para o E2E (o seletor nativo não é
/// controlável pelo WebDriver): com `ENREDO_E2E_IMPORT_DIR` definida, a
/// importação leva todos os arquivos dessa pasta, em ordem de nome, no lugar
/// do seletor. O instalador é gerado em modo release e não tem este desvio.
#[cfg(debug_assertions)]
fn e2e_import_paths() -> CommandResult<Option<Vec<std::path::PathBuf>>> {
    let Some(dir) = std::env::var_os("ENREDO_E2E_IMPORT_DIR") else {
        return Ok(None);
    };
    let mut paths = std::fs::read_dir(dir)
        .map_err(|error| CommandError::internal(format!("e2e import dir: {error}")))?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| path.is_file())
        .collect::<Vec<_>>();
    paths.sort();
    Ok(Some(paths))
}

/// Os bytes de um arquivo (imagem ou áudio), como binário.
#[tauri::command]
pub async fn asset_bytes(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Response> {
    let files = state.core()?.library().files(&project_id).await?;
    let (bytes, _mime) = files.bytes(&id).await?;
    Ok(Response::new(bytes))
}

/// Abre um documento do acervo no programa padrão do sistema (a interface
/// pede confirmação antes). Só documentos; nunca um executável.
#[tauri::command]
pub async fn asset_open(
    app: AppHandle,
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let files = state.core()?.library().files(&project_id).await?;
    let path = files.document_path(&id).await?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|error| CommandError::internal(format!("cannot open document: {error}")))
}
