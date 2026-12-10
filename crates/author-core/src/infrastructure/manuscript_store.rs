//! Livros e estrutura do manuscrito em `project.db`.
//!
//! As funções recebem uma conexão, para que cada caso de uso rode inteiro em
//! uma transação. Aqui não há regra de negócio: só leitura e escrita.

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::manuscript::{Book, BookDetails, ManuscriptNode, NodeKind, StoredNode};
use crate::error::{CoreError, CoreResult};

/// Um livro gravado, esteja ou não na lixeira.
#[derive(Debug, Clone)]
pub struct BookRecord {
    pub book: Book,
    pub deleted_at: Option<String>,
}

/// Um item gravado, esteja ou não na lixeira.
#[derive(Debug, Clone)]
pub struct NodeRecord {
    pub node: ManuscriptNode,
    pub deleted_at: Option<String>,
    pub deleted_with: Option<String>,
}

impl NodeRecord {
    pub fn is_live(&self) -> bool {
        self.deleted_at.is_none()
    }
}

/// Consulta de livros com a contagem de itens visíveis; `$tail` é o filtro.
/// É uma macro para que o SQL continue sendo um texto literal.
macro_rules! book_query {
    ($tail:literal) => {
        concat!(
            "SELECT b.id, b.title, b.subtitle, b.genre, b.description, b.word_goal, b.position, b.archived_at, ",
            "b.deleted_at, b.created_at, b.updated_at, ",
            "(SELECT a.file_name FROM assets a WHERE a.id = b.cover_asset_id) AS cover, ",
            "(SELECT count(*) FROM manuscript_nodes n ",
            "WHERE n.book_id = b.id AND n.deleted_at IS NULL AND n.kind = 'part') AS part_count, ",
            "(SELECT count(*) FROM manuscript_nodes n ",
            "WHERE n.book_id = b.id AND n.deleted_at IS NULL AND n.kind = 'chapter') AS chapter_count, ",
            "(SELECT count(*) FROM manuscript_nodes n ",
            "WHERE n.book_id = b.id AND n.deleted_at IS NULL AND n.kind = 'scene') AS scene_count, ",
            "(SELECT coalesce(sum(d.word_count), 0) FROM documents d ",
            "JOIN manuscript_nodes n ON n.id = d.node_id ",
            "WHERE n.book_id = b.id AND n.deleted_at IS NULL) AS word_count ",
            "FROM books b ",
            $tail
        )
    };
}

/// Consulta de itens da estrutura; `$tail` é o filtro.
macro_rules! node_query {
    ($tail:literal) => {
        concat!(
            "SELECT id, book_id, parent_id, kind, title, summary, position, deleted_at, ",
            "deleted_with, created_at, updated_at, ",
            "coalesce((SELECT d.word_count FROM documents d ",
            "WHERE d.node_id = manuscript_nodes.id), 0) AS word_count ",
            "FROM manuscript_nodes ",
            $tail
        )
    };
}

pub(crate) fn count(row: &SqliteRow, column: &str) -> CoreResult<u32> {
    let value: i64 = row.try_get(column)?;
    u32::try_from(value).map_err(|_| stored_value_out_of_range(column, value))
}

pub(crate) fn optional_count(row: &SqliteRow, column: &str) -> CoreResult<Option<u32>> {
    let value: Option<i64> = row.try_get(column)?;
    value
        .map(|value| u32::try_from(value).map_err(|_| stored_value_out_of_range(column, value)))
        .transpose()
}

fn stored_value_out_of_range(column: &str, value: i64) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(
        format!("column `{column}` holds {value}, outside the expected range").into(),
    ))
}

fn book_from_row(row: &SqliteRow) -> CoreResult<BookRecord> {
    Ok(BookRecord {
        book: Book {
            id: row.try_get("id")?,
            title: row.try_get("title")?,
            subtitle: row.try_get("subtitle")?,
            genre: row.try_get("genre")?,
            description: row.try_get("description")?,
            position: count(row, "position")?,
            archived_at: row.try_get("archived_at")?,
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
            part_count: count(row, "part_count")?,
            chapter_count: count(row, "chapter_count")?,
            scene_count: count(row, "scene_count")?,
            word_count: count(row, "word_count")?,
            word_goal: optional_count(row, "word_goal")?,
            cover: row.try_get("cover")?,
        },
        deleted_at: row.try_get("deleted_at")?,
    })
}

fn node_from_row(row: &SqliteRow) -> CoreResult<NodeRecord> {
    let kind: String = row.try_get("kind")?;
    let kind = NodeKind::parse(&kind).ok_or_else(|| {
        CoreError::Database(sqlx::Error::Decode(
            format!("unknown manuscript node kind `{kind}`").into(),
        ))
    })?;
    Ok(NodeRecord {
        node: ManuscriptNode {
            id: row.try_get("id")?,
            book_id: row.try_get("book_id")?,
            parent_id: row.try_get("parent_id")?,
            kind,
            title: row.try_get("title")?,
            summary: row.try_get("summary")?,
            position: count(row, "position")?,
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
            word_count: count(row, "word_count")?,
        },
        deleted_at: row.try_get("deleted_at")?,
        deleted_with: row.try_get("deleted_with")?,
    })
}

fn position_value(index: usize) -> i64 {
    i64::try_from(index).unwrap_or(i64::MAX)
}

// ----------------------------------------------------------------- livros

/// Livros fora da lixeira, na ordem definida pelo autor.
pub async fn live_books(conn: &mut SqliteConnection) -> CoreResult<Vec<Book>> {
    let rows = sqlx::query(book_query!(
        "WHERE b.deleted_at IS NULL ORDER BY b.position, b.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| book_from_row(row).map(|record| record.book))
        .collect()
}

pub async fn find_book(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<BookRecord>> {
    let row = sqlx::query(book_query!("WHERE b.id = ?1"))
        .bind(id)
        .fetch_optional(conn)
        .await?;
    row.as_ref().map(book_from_row).transpose()
}

/// Livros na lixeira, do excluído mais recentemente para o mais antigo.
pub async fn trashed_books(conn: &mut SqliteConnection) -> CoreResult<Vec<BookRecord>> {
    let rows = sqlx::query(book_query!(
        "WHERE b.deleted_at IS NOT NULL ORDER BY b.deleted_at DESC, b.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter().map(book_from_row).collect()
}

pub async fn live_book_ids(conn: &mut SqliteConnection) -> CoreResult<Vec<String>> {
    let rows = sqlx::query("SELECT id FROM books WHERE deleted_at IS NULL ORDER BY position, id")
        .fetch_all(conn)
        .await?;
    rows.iter()
        .map(|row| row.try_get("id").map_err(CoreError::from))
        .collect()
}

pub async fn all_book_ids(conn: &mut SqliteConnection) -> CoreResult<Vec<String>> {
    let rows = sqlx::query("SELECT id FROM books").fetch_all(conn).await?;
    rows.iter()
        .map(|row| row.try_get("id").map_err(CoreError::from))
        .collect()
}

pub async fn insert_book(
    conn: &mut SqliteConnection,
    id: &str,
    details: &BookDetails,
    position: usize,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(
        "INSERT INTO books (id, title, subtitle, genre, description, position, created_at, updated_at, \
         word_goal) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?8)",
    )
    .bind(id)
    .bind(&details.title)
    .bind(&details.subtitle)
    .bind(&details.genre)
    .bind(&details.description)
    .bind(position_value(position))
    .bind(now)
    .bind(details.word_goal)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_book_details(
    conn: &mut SqliteConnection,
    id: &str,
    details: &BookDetails,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(
        "UPDATE books SET title = ?2, subtitle = ?3, genre = ?4, description = ?5, updated_at = ?6, \
         word_goal = ?7 WHERE id = ?1",
    )
    .bind(id)
    .bind(&details.title)
    .bind(&details.subtitle)
    .bind(&details.genre)
    .bind(&details.description)
    .bind(now)
    .bind(details.word_goal)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_book_archived(
    conn: &mut SqliteConnection,
    id: &str,
    archived_at: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE books SET archived_at = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(archived_at)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

/// Grava a ordem dos livros: cada um recebe a posição que ocupa em `ids`.
pub async fn write_book_order(conn: &mut SqliteConnection, ids: &[String]) -> CoreResult<()> {
    for (index, id) in ids.iter().enumerate() {
        sqlx::query("UPDATE books SET position = ?2 WHERE id = ?1")
            .bind(id)
            .bind(position_value(index))
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

pub async fn set_book_deleted(
    conn: &mut SqliteConnection,
    id: &str,
    deleted_at: Option<&str>,
) -> CoreResult<()> {
    sqlx::query("UPDATE books SET deleted_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(deleted_at)
        .execute(conn)
        .await?;
    Ok(())
}

/// Manda para a lixeira, junto com o livro, os itens dele que estavam visíveis.
pub async fn trash_nodes_of_book(
    conn: &mut SqliteConnection,
    book_id: &str,
    deleted_at: &str,
) -> CoreResult<()> {
    sqlx::query(
        "UPDATE manuscript_nodes SET deleted_at = ?2, deleted_with = ?1 \
         WHERE book_id = ?1 AND deleted_at IS NULL",
    )
    .bind(book_id)
    .bind(deleted_at)
    .execute(conn)
    .await?;
    Ok(())
}

// ------------------------------------------------------------------ itens

pub async fn find_node(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<NodeRecord>> {
    let row = sqlx::query(node_query!("WHERE id = ?1"))
        .bind(id)
        .fetch_optional(conn)
        .await?;
    row.as_ref().map(node_from_row).transpose()
}

/// Itens visíveis de um livro, sem ordem garantida entre grupos de irmãos.
pub async fn live_nodes_of_book(
    conn: &mut SqliteConnection,
    book_id: &str,
) -> CoreResult<Vec<ManuscriptNode>> {
    let rows = sqlx::query(node_query!(
        "WHERE book_id = ?1 AND deleted_at IS NULL ORDER BY position, id"
    ))
    .bind(book_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| node_from_row(row).map(|record| record.node))
        .collect()
}

/// Identificadores dos irmãos visíveis em um lugar da árvore, em ordem.
pub async fn live_sibling_ids(
    conn: &mut SqliteConnection,
    book_id: &str,
    parent_id: Option<&str>,
) -> CoreResult<Vec<String>> {
    // `IS` compara também com NULL, o que cobre a raiz do livro.
    let rows = sqlx::query(
        "SELECT id FROM manuscript_nodes \
         WHERE book_id = ?1 AND parent_id IS ?2 AND deleted_at IS NULL ORDER BY position, id",
    )
    .bind(book_id)
    .bind(parent_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| row.try_get("id").map_err(CoreError::from))
        .collect()
}

pub struct NewNodeRecord<'a> {
    pub id: &'a str,
    pub book_id: &'a str,
    pub parent_id: Option<&'a str>,
    pub kind: NodeKind,
    pub title: &'a str,
    pub position: usize,
    pub now: &'a str,
}

pub async fn insert_node(conn: &mut SqliteConnection, node: &NewNodeRecord<'_>) -> CoreResult<()> {
    sqlx::query(
        "INSERT INTO manuscript_nodes (id, book_id, parent_id, kind, title, position, created_at, updated_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
    )
    .bind(node.id)
    .bind(node.book_id)
    .bind(node.parent_id)
    .bind(node.kind.as_str())
    .bind(node.title)
    .bind(position_value(node.position))
    .bind(node.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_node_details(
    conn: &mut SqliteConnection,
    id: &str,
    title: &str,
    summary: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(
        "UPDATE manuscript_nodes SET title = ?2, summary = ?3, updated_at = ?4 WHERE id = ?1",
    )
    .bind(id)
    .bind(title)
    .bind(summary)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_node_parent(
    conn: &mut SqliteConnection,
    id: &str,
    parent_id: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE manuscript_nodes SET parent_id = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(parent_id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

/// Grava a ordem de um grupo de irmãos: cada um recebe a posição que ocupa em `ids`.
pub async fn write_node_order(conn: &mut SqliteConnection, ids: &[String]) -> CoreResult<()> {
    for (index, id) in ids.iter().enumerate() {
        sqlx::query("UPDATE manuscript_nodes SET position = ?2 WHERE id = ?1")
            .bind(id)
            .bind(position_value(index))
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

/// Manda um item para a lixeira com tudo o que estava visível dentro dele.
pub async fn trash_subtree(
    conn: &mut SqliteConnection,
    root_id: &str,
    deleted_at: &str,
) -> CoreResult<()> {
    sqlx::query(
        "WITH RECURSIVE subtree (id) AS ( \
           SELECT id FROM manuscript_nodes WHERE id = ?1 \
           UNION \
           SELECT n.id FROM manuscript_nodes n JOIN subtree s ON n.parent_id = s.id \
            WHERE n.deleted_at IS NULL \
         ) \
         UPDATE manuscript_nodes SET deleted_at = ?2, deleted_with = ?1 \
          WHERE deleted_at IS NULL AND id IN (SELECT id FROM subtree)",
    )
    .bind(root_id)
    .bind(deleted_at)
    .execute(conn)
    .await?;
    Ok(())
}

/// Tira da lixeira tudo o que foi para lá junto com `deleted_with`.
pub async fn restore_group(conn: &mut SqliteConnection, deleted_with: &str) -> CoreResult<()> {
    sqlx::query(
        "UPDATE manuscript_nodes SET deleted_at = NULL, deleted_with = NULL WHERE deleted_with = ?1",
    )
    .bind(deleted_with)
    .execute(conn)
    .await?;
    Ok(())
}

/// Itens excluídos diretamente pelo autor (não os que foram junto com outro),
/// do mais recente para o mais antigo.
pub async fn trashed_roots(conn: &mut SqliteConnection) -> CoreResult<Vec<NodeRecord>> {
    let rows = sqlx::query(node_query!(
        "WHERE deleted_with = id ORDER BY deleted_at DESC, id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter().map(node_from_row).collect()
}

/// Quantos itens foram para a lixeira junto com `deleted_with`, contando ele.
pub async fn group_size(conn: &mut SqliteConnection, deleted_with: &str) -> CoreResult<u32> {
    let row = sqlx::query("SELECT count(*) AS total FROM manuscript_nodes WHERE deleted_with = ?1")
        .bind(deleted_with)
        .fetch_one(conn)
        .await?;
    count(&row, "total")
}

/// Apaga de vez um item e tudo o que está abaixo dele. As cenas saem antes
/// dos capítulos e estes antes das partes, por causa das chaves estrangeiras.
pub async fn purge_subtree(conn: &mut SqliteConnection, root_id: &str) -> CoreResult<()> {
    for kind in [NodeKind::Scene, NodeKind::Chapter, NodeKind::Part] {
        sqlx::query(
            "WITH RECURSIVE subtree (id) AS ( \
               SELECT id FROM manuscript_nodes WHERE id = ?1 \
               UNION \
               SELECT n.id FROM manuscript_nodes n JOIN subtree s ON n.parent_id = s.id \
             ) \
             DELETE FROM manuscript_nodes WHERE kind = ?2 AND id IN (SELECT id FROM subtree)",
        )
        .bind(root_id)
        .bind(kind.as_str())
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// Apaga de vez um livro que está na lixeira, com todos os itens dele.
pub async fn purge_book(conn: &mut SqliteConnection, book_id: &str) -> CoreResult<()> {
    for kind in [NodeKind::Scene, NodeKind::Chapter, NodeKind::Part] {
        sqlx::query("DELETE FROM manuscript_nodes WHERE book_id = ?1 AND kind = ?2")
            .bind(book_id)
            .bind(kind.as_str())
            .execute(&mut *conn)
            .await?;
    }
    sqlx::query("DELETE FROM books WHERE id = ?1")
        .bind(book_id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Apaga de vez tudo o que está na lixeira.
pub async fn purge_all_trash(conn: &mut SqliteConnection) -> CoreResult<()> {
    for kind in [NodeKind::Scene, NodeKind::Chapter, NodeKind::Part] {
        sqlx::query("DELETE FROM manuscript_nodes WHERE deleted_at IS NOT NULL AND kind = ?1")
            .bind(kind.as_str())
            .execute(&mut *conn)
            .await?;
    }
    sqlx::query("DELETE FROM books WHERE deleted_at IS NOT NULL")
        .execute(conn)
        .await?;
    Ok(())
}

/// Todos os itens gravados, como o verificador de estrutura os lê.
pub async fn all_stored_nodes(conn: &mut SqliteConnection) -> CoreResult<Vec<StoredNode>> {
    let rows = sqlx::query(
        "SELECT id, book_id, parent_id, kind, position, deleted_at, \
         EXISTS (SELECT 1 FROM documents d WHERE d.node_id = manuscript_nodes.id) AS has_text \
         FROM manuscript_nodes ORDER BY id",
    )
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            let deleted_at: Option<String> = row.try_get("deleted_at")?;
            Ok(StoredNode {
                id: row.try_get("id")?,
                book_id: row.try_get("book_id")?,
                parent_id: row.try_get("parent_id")?,
                kind: row.try_get("kind")?,
                position: row.try_get("position")?,
                deleted: deleted_at.is_some(),
                has_text: row.try_get("has_text")?,
            })
        })
        .collect()
}

// ----------------------------------------------------------------- textos

/// O texto gravado de um item.
#[derive(Debug, Clone)]
pub struct DocumentRecord {
    pub id: String,
    pub content: String,
    pub schema_version: u32,
    pub revision: u32,
    pub word_count: u32,
    pub char_count: u32,
    pub content_hash: String,
    pub updated_at: String,
}

/// O que um salvamento grava.
pub struct DocumentWrite<'a> {
    pub node_id: &'a str,
    pub content: &'a str,
    pub schema_version: u32,
    pub word_count: u32,
    pub char_count: u32,
    pub content_hash: &'a str,
    pub now: &'a str,
}

pub async fn find_document(
    conn: &mut SqliteConnection,
    node_id: &str,
) -> CoreResult<Option<DocumentRecord>> {
    let row = sqlx::query(
        "SELECT id, content, schema_version, revision, word_count, char_count, content_hash, \
         updated_at FROM documents WHERE node_id = ?1",
    )
    .bind(node_id)
    .fetch_optional(conn)
    .await?;
    row.map(|row| {
        Ok(DocumentRecord {
            id: row.try_get("id")?,
            content: row.try_get("content")?,
            schema_version: count(&row, "schema_version")?,
            revision: count(&row, "revision")?,
            word_count: count(&row, "word_count")?,
            char_count: count(&row, "char_count")?,
            content_hash: row.try_get("content_hash")?,
            updated_at: row.try_get("updated_at")?,
        })
    })
    .transpose()
}

/// Grava o primeiro salvamento de um texto, na revisão 1.
pub async fn insert_document(
    conn: &mut SqliteConnection,
    id: &str,
    write: &DocumentWrite<'_>,
) -> CoreResult<()> {
    sqlx::query(
        "INSERT INTO documents (id, node_id, content, schema_version, revision, word_count, \
         char_count, content_hash, created_at, updated_at) \
         VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7, ?8, ?8)",
    )
    .bind(id)
    .bind(write.node_id)
    .bind(write.content)
    .bind(i64::from(write.schema_version))
    .bind(i64::from(write.word_count))
    .bind(i64::from(write.char_count))
    .bind(write.content_hash)
    .bind(write.now)
    .execute(conn)
    .await?;
    Ok(())
}

/// Grava um novo salvamento sobre a revisão `base_revision`. Devolve `false`
/// se o texto não está mais nessa revisão; nesse caso nada muda.
pub async fn update_document(
    conn: &mut SqliteConnection,
    base_revision: u32,
    write: &DocumentWrite<'_>,
) -> CoreResult<bool> {
    let result = sqlx::query(
        "UPDATE documents SET content = ?3, schema_version = ?4, revision = revision + 1, \
         word_count = ?5, char_count = ?6, content_hash = ?7, updated_at = ?8 \
         WHERE node_id = ?1 AND revision = ?2",
    )
    .bind(write.node_id)
    .bind(i64::from(base_revision))
    .bind(write.content)
    .bind(i64::from(write.schema_version))
    .bind(i64::from(write.word_count))
    .bind(i64::from(write.char_count))
    .bind(write.content_hash)
    .bind(write.now)
    .execute(conn)
    .await?;
    Ok(result.rows_affected() == 1)
}

/// Passa o texto de um item para outro. O destino não pode ter texto.
pub async fn move_document(
    conn: &mut SqliteConnection,
    from_node_id: &str,
    to_node_id: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE documents SET node_id = ?2 WHERE node_id = ?1")
        .bind(from_node_id)
        .bind(to_node_id)
        .execute(&mut *conn)
        .await?;
    // Os comentários e notas acompanham o texto.
    sqlx::query("UPDATE comments SET node_id = ?2 WHERE node_id = ?1")
        .bind(from_node_id)
        .bind(to_node_id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Apaga o texto de um item. Só para textos vazios que deixam de ter lugar.
pub async fn delete_document(conn: &mut SqliteConnection, node_id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM documents WHERE node_id = ?1")
        .bind(node_id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Conteúdo e hash de todos os textos gravados, para a verificação de integridade.
pub async fn all_document_hashes(
    conn: &mut SqliteConnection,
) -> CoreResult<Vec<(String, String, String)>> {
    let rows = sqlx::query("SELECT node_id, content, content_hash FROM documents ORDER BY node_id")
        .fetch_all(conn)
        .await?;
    rows.iter()
        .map(|row| {
            Ok((
                row.try_get("node_id")?,
                row.try_get("content")?,
                row.try_get("content_hash")?,
            ))
        })
        .collect()
}

// ------------------------------------------------------- metas e progresso

/// Soma `words` (pode ser negativo) às palavras escritas em `day`.
pub async fn add_written_words(
    conn: &mut SqliteConnection,
    day: &str,
    words: i64,
) -> CoreResult<()> {
    sqlx::query(
        "INSERT INTO writing_days (day, words) VALUES (?1, ?2) \
         ON CONFLICT (day) DO UPDATE SET words = words + excluded.words",
    )
    .bind(day)
    .bind(words)
    .execute(conn)
    .await?;
    Ok(())
}

/// Palavras escritas em `day` (zero se nada foi salvo nesse dia).
pub async fn written_words(conn: &mut SqliteConnection, day: &str) -> CoreResult<i64> {
    let words: Option<i64> = sqlx::query_scalar("SELECT words FROM writing_days WHERE day = ?1")
        .bind(day)
        .fetch_optional(conn)
        .await?;
    Ok(words.unwrap_or(0))
}

pub async fn daily_word_goal(conn: &mut SqliteConnection) -> CoreResult<Option<u32>> {
    let row = sqlx::query("SELECT daily_word_goal FROM project_meta LIMIT 1")
        .fetch_optional(conn)
        .await?;
    match row {
        Some(row) => optional_count(&row, "daily_word_goal"),
        None => Ok(None),
    }
}

pub async fn set_daily_word_goal(conn: &mut SqliteConnection, goal: Option<u32>) -> CoreResult<()> {
    let result = sqlx::query("UPDATE project_meta SET daily_word_goal = ?1")
        .bind(goal)
        .execute(conn)
        .await?;
    if result.rows_affected() == 0 {
        return Err(CoreError::not_found("project information", "project_meta"));
    }
    Ok(())
}
