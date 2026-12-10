//! Livros, estrutura do manuscrito, textos e lixeira de um projeto.
//!
//! Todo comando informa o projeto pelo identificador; o núcleo abre o projeto
//! se ele ainda não estiver em uso. Nenhum caminho vem da interface.

use author_core::domain::comment::{Comment, NewComment};
use author_core::domain::document::{DocumentSaved, TextDocument};
use author_core::domain::manuscript::{
    Book, BookDetails, BookOutline, ManuscriptNode, NewNode, NodeDetails, StructureProblem,
    TrashItem, WritingProgress,
};
use author_core::domain::search::{BookReplace, BookSearch, SearchQuery};
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

#[tauri::command]
pub async fn books_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<Book>> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.books().await?)
}

#[tauri::command]
pub async fn books_create(
    state: State<'_, AppState>,
    project_id: String,
    details: BookDetails,
) -> CommandResult<Book> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.create_book(details).await?)
}

#[tauri::command]
pub async fn books_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    details: BookDetails,
) -> CommandResult<Book> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.update_book(&id, details).await?)
}

#[tauri::command]
pub async fn books_set_archived(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    archived: bool,
) -> CommandResult<Book> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.set_book_archived(&id, archived).await?)
}

/// Muda a posição de um livro na lista e devolve a lista na nova ordem.
#[tauri::command]
pub async fn books_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    index: u32,
) -> CommandResult<Vec<Book>> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.move_book(&id, index).await?)
}

/// Manda um livro para a lixeira do projeto. Nada é apagado.
#[tauri::command]
pub async fn books_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.delete_book(&id).await?)
}

#[tauri::command]
pub async fn manuscript_outline(
    state: State<'_, AppState>,
    project_id: String,
    book_id: String,
) -> CommandResult<BookOutline> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.outline(&book_id).await?)
}

#[tauri::command]
pub async fn manuscript_create_node(
    state: State<'_, AppState>,
    project_id: String,
    book_id: String,
    node: NewNode,
) -> CommandResult<ManuscriptNode> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.create_node(&book_id, node).await?)
}

#[tauri::command]
pub async fn manuscript_update_node(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    details: NodeDetails,
) -> CommandResult<ManuscriptNode> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.update_node(&id, details).await?)
}

/// Reordena um item ou o muda de lugar. `parent_id` ausente é a raiz do livro.
#[tauri::command]
pub async fn manuscript_move_node(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    parent_id: Option<String>,
    index: u32,
) -> CommandResult<ManuscriptNode> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript
        .move_node(&id, parent_id.as_deref(), index)
        .await?)
}

/// Manda um item para a lixeira do projeto, com o que está dentro dele.
#[tauri::command]
pub async fn manuscript_delete_node(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.delete_node(&id).await?)
}

#[tauri::command]
pub async fn trash_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<TrashItem>> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.trash().await?)
}

#[tauri::command]
pub async fn trash_restore(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.restore(&id).await?)
}

/// Apaga de vez um item da lixeira. Não tem volta; a interface confirma antes.
#[tauri::command]
pub async fn trash_purge(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.purge(&id).await?)
}

/// Apaga de vez tudo o que está na lixeira e devolve quantos itens saíram.
/// Não tem volta; a interface confirma antes.
#[tauri::command]
pub async fn trash_empty(state: State<'_, AppState>, project_id: String) -> CommandResult<u32> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.empty_trash().await?)
}

/// Confere a estrutura gravada contra as regras da árvore. Só lê.
#[tauri::command]
pub async fn project_check_structure(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<StructureProblem>> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.check_structure().await?)
}

/// O texto de um capítulo sem cenas ou de uma cena, para edição.
#[tauri::command]
pub async fn document_get(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
) -> CommandResult<TextDocument> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.document(&node_id).await?)
}

/// Salva um texto. `base_revision` é a revisão que a interface tinha em mãos;
/// se o texto gravado está em outra, o comando falha com `CONFLICT` e nada é
/// sobrescrito. O conteúdo é conferido pelo núcleo antes de ser gravado.
#[tauri::command]
pub async fn document_save(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
    base_revision: u32,
    content: serde_json::Value,
) -> CommandResult<DocumentSaved> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript
        .save_document(&node_id, base_revision, &content)
        .await?)
}

/// O editor deixou de mostrar o texto. Se ele mudou desde a última versão,
/// o núcleo cria uma versão automática do estado final.
#[tauri::command]
pub async fn document_close(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
) -> CommandResult<()> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.close_document(&node_id).await?)
}

/// Palavras escritas hoje no projeto e a meta diária.
#[tauri::command]
pub async fn writing_progress_get(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<WritingProgress> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.writing_progress().await?)
}

/// Define a meta diária de palavras do projeto (`null` tira a meta).
#[tauri::command]
pub async fn writing_set_daily_goal(
    state: State<'_, AppState>,
    project_id: String,
    goal: Option<u32>,
) -> CommandResult<WritingProgress> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.set_daily_goal(goal).await?)
}

/// Comentários e notas de um texto, inclusive resolvidos e órfãos.
#[tauri::command]
pub async fn comments_list(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
) -> CommandResult<Vec<Comment>> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.comments(&node_id).await?)
}

#[tauri::command]
pub async fn comment_create(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
    comment: NewComment,
) -> CommandResult<Comment> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.create_comment(&node_id, comment).await?)
}

#[tauri::command]
pub async fn comment_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    body: String,
) -> CommandResult<Comment> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.update_comment(&id, &body).await?)
}

#[tauri::command]
pub async fn comment_set_resolved(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    resolved: bool,
) -> CommandResult<Comment> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.set_comment_resolved(&id, resolved).await?)
}

#[tauri::command]
pub async fn comment_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.delete_comment(&id).await?)
}

/// Onde um termo aparece nos textos de um livro.
#[tauri::command]
pub async fn book_find(
    state: State<'_, AppState>,
    project_id: String,
    book_id: String,
    query: SearchQuery,
) -> CommandResult<BookSearch> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript.find_in_book(&book_id, &query).await?)
}

/// Substitui um termo em todos os textos de um livro. Cada texto alterado
/// ganha antes uma versão no histórico.
#[tauri::command]
pub async fn book_replace(
    state: State<'_, AppState>,
    project_id: String,
    book_id: String,
    query: SearchQuery,
    replacement: String,
) -> CommandResult<BookReplace> {
    let manuscript = state.core()?.library().manuscript(&project_id).await?;
    Ok(manuscript
        .replace_in_book(&book_id, &query, &replacement)
        .await?)
}
