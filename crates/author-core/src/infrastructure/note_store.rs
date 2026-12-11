//! SQL das notas (etapa 2.6): notas, ligações com fichas e com o
//! manuscrito, e links externos.

use serde_json::Value;
use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::asset::NoteRef;
use crate::domain::manuscript::NodeKind;
use crate::domain::note::{LinkedItem, LinkedKind, NoteSummary, NoteTrashItem, NoteUrl};
use crate::error::{CoreError, CoreResult};

fn stored_invalid(what: &str) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(
        format!("stored {what} is invalid").into(),
    ))
}

macro_rules! note_columns {
    () => {
        concat!(
            "n.id, n.title, n.category, n.word_count, n.created_at, n.updated_at, n.deleted_at, ",
            $crate::tags_json!("note", "n.id"),
            " AS tags"
        )
    };
}

#[derive(Debug, Clone)]
pub struct NoteRecord {
    pub summary: NoteSummary,
    pub deleted_at: Option<String>,
}

fn note_from_row(row: &SqliteRow) -> CoreResult<NoteRecord> {
    let words: i64 = row.try_get("word_count")?;
    let tags: String = row.try_get("tags")?;
    Ok(NoteRecord {
        summary: NoteSummary {
            id: row.try_get("id")?,
            title: row.try_get("title")?,
            category: row.try_get("category")?,
            tags: serde_json::from_str(&tags).map_err(|_| stored_invalid("tags"))?,
            word_count: u32::try_from(words).unwrap_or(u32::MAX),
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
        },
        deleted_at: row.try_get("deleted_at")?,
    })
}

/// Notas fora da lixeira, por título.
pub async fn live_notes(conn: &mut SqliteConnection) -> CoreResult<Vec<NoteSummary>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        note_columns!(),
        " FROM notes n WHERE n.deleted_at IS NULL ORDER BY n.title COLLATE NOCASE, n.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| note_from_row(row).map(|record| record.summary))
        .collect()
}

pub async fn find_note(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<NoteRecord>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        note_columns!(),
        " FROM notes n WHERE n.id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(note_from_row).transpose()
}

pub async fn note_content(conn: &mut SqliteConnection, id: &str) -> CoreResult<Value> {
    let text: String = sqlx::query_scalar("SELECT content FROM notes WHERE id = ?1")
        .bind(id)
        .fetch_one(conn)
        .await?;
    serde_json::from_str(&text).map_err(|_| stored_invalid("note content"))
}

pub struct NoteWrite<'a> {
    pub id: &'a str,
    pub title: &'a str,
    pub category: &'a str,
    pub content: &'a str,
    pub word_count: u32,
    pub now: &'a str,
}

pub async fn insert_note(conn: &mut SqliteConnection, note: &NoteWrite<'_>) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO notes (id, title, category, content, word_count, created_at, updated_at) ",
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)"
    ))
    .bind(note.id)
    .bind(note.title)
    .bind(note.category)
    .bind(note.content)
    .bind(i64::from(note.word_count))
    .bind(note.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_fields(
    conn: &mut SqliteConnection,
    id: &str,
    title: &str,
    category: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE notes SET title = ?2, category = ?3, updated_at = ?4 WHERE id = ?1")
        .bind(id)
        .bind(title)
        .bind(category)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_content(
    conn: &mut SqliteConnection,
    id: &str,
    content: &str,
    word_count: u32,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE notes SET content = ?2, word_count = ?3, updated_at = ?4 WHERE id = ?1")
        .bind(id)
        .bind(content)
        .bind(i64::from(word_count))
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn touch(conn: &mut SqliteConnection, id: &str, now: &str) -> CoreResult<()> {
    sqlx::query("UPDATE notes SET updated_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_deleted(
    conn: &mut SqliteConnection,
    id: &str,
    deleted_at: Option<&str>,
) -> CoreResult<()> {
    sqlx::query("UPDATE notes SET deleted_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(deleted_at)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn trashed_notes(conn: &mut SqliteConnection) -> CoreResult<Vec<NoteTrashItem>> {
    let rows = sqlx::query(concat!(
        "SELECT id, title, deleted_at FROM notes WHERE deleted_at IS NOT NULL ",
        "ORDER BY deleted_at DESC, id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(NoteTrashItem {
                id: row.try_get("id")?,
                title: row.try_get("title")?,
                deleted_at: row.try_get("deleted_at")?,
            })
        })
        .collect()
}

pub async fn delete_note(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM notes WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

// ---------------------------------------------------------------- ligações

/// Fichas, capítulos e cenas ligados à nota (fora da lixeira): fichas por
/// nome, depois o manuscrito na ordem dos livros.
pub async fn links(conn: &mut SqliteConnection, note_id: &str) -> CoreResult<Vec<LinkedItem>> {
    let entities = sqlx::query(concat!(
        "SELECT e.id, e.name, e.category_id, c.name AS category_name FROM note_links l ",
        "JOIN entities e ON e.id = l.entity_id JOIN categories c ON c.id = e.category_id ",
        "WHERE l.note_id = ?1 AND e.deleted_at IS NULL ORDER BY e.name COLLATE NOCASE, e.id"
    ))
    .bind(note_id)
    .fetch_all(&mut *conn)
    .await?;
    let nodes = sqlx::query(concat!(
        "SELECT n.id, n.title, n.kind, b.title AS book_title FROM note_links l ",
        "JOIN manuscript_nodes n ON n.id = l.node_id JOIN books b ON b.id = n.book_id ",
        "WHERE l.note_id = ?1 AND n.deleted_at IS NULL AND b.deleted_at IS NULL ",
        "ORDER BY b.position, b.id, l.created_at, n.id"
    ))
    .bind(note_id)
    .fetch_all(conn)
    .await?;
    let mut items = Vec::with_capacity(entities.len() + nodes.len());
    for row in &entities {
        items.push(LinkedItem {
            kind: LinkedKind::Entity,
            id: row.try_get("id")?,
            label: row.try_get("name")?,
            group: row.try_get("category_name")?,
            category_id: Some(row.try_get("category_id")?),
            node_kind: None,
        });
    }
    for row in &nodes {
        let kind: String = row.try_get("kind")?;
        items.push(LinkedItem {
            kind: LinkedKind::Node,
            id: row.try_get("id")?,
            label: row.try_get("title")?,
            group: row.try_get("book_title")?,
            category_id: None,
            node_kind: Some(NodeKind::parse(&kind).ok_or_else(|| stored_invalid("node kind"))?),
        });
    }
    Ok(items)
}

pub async fn add_link(
    conn: &mut SqliteConnection,
    note_id: &str,
    kind: LinkedKind,
    target_id: &str,
    now: &str,
) -> CoreResult<()> {
    let query = match kind {
        LinkedKind::Entity => {
            "INSERT OR IGNORE INTO note_links (note_id, entity_id, created_at) VALUES (?1, ?2, ?3)"
        }
        LinkedKind::Node => {
            "INSERT OR IGNORE INTO note_links (note_id, node_id, created_at) VALUES (?1, ?2, ?3)"
        }
    };
    sqlx::query(query)
        .bind(note_id)
        .bind(target_id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn remove_link(
    conn: &mut SqliteConnection,
    note_id: &str,
    kind: LinkedKind,
    target_id: &str,
) -> CoreResult<()> {
    let query = match kind {
        LinkedKind::Entity => "DELETE FROM note_links WHERE note_id = ?1 AND entity_id = ?2",
        LinkedKind::Node => "DELETE FROM note_links WHERE note_id = ?1 AND node_id = ?2",
    };
    sqlx::query(query)
        .bind(note_id)
        .bind(target_id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Notas fora da lixeira ligadas a uma ficha, por título.
pub async fn entity_notes(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<Vec<NoteRef>> {
    let rows = sqlx::query(concat!(
        "SELECT n.id, n.title FROM note_links l JOIN notes n ON n.id = l.note_id ",
        "WHERE l.entity_id = ?1 AND n.deleted_at IS NULL ORDER BY n.title COLLATE NOCASE, n.id"
    ))
    .bind(entity_id)
    .fetch_all(conn)
    .await?;
    super::file_store::note_refs(&rows)
}

// ------------------------------------------------------------ links externos

pub async fn urls(conn: &mut SqliteConnection, note_id: &str) -> CoreResult<Vec<NoteUrl>> {
    let rows = sqlx::query(
        "SELECT id, title, url FROM note_urls WHERE note_id = ?1 ORDER BY position, id",
    )
    .bind(note_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(NoteUrl {
                id: row.try_get("id")?,
                title: row.try_get("title")?,
                url: row.try_get("url")?,
            })
        })
        .collect()
}

/// O link e a nota dele.
pub async fn find_url(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(String, NoteUrl)>> {
    let row = sqlx::query("SELECT id, note_id, title, url FROM note_urls WHERE id = ?1")
        .bind(id)
        .fetch_optional(conn)
        .await?;
    row.map(|row| {
        Ok((
            row.try_get("note_id")?,
            NoteUrl {
                id: row.try_get("id")?,
                title: row.try_get("title")?,
                url: row.try_get("url")?,
            },
        ))
    })
    .transpose()
}

pub async fn insert_url(
    conn: &mut SqliteConnection,
    id: &str,
    note_id: &str,
    title: &str,
    url: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO note_urls (id, note_id, position, title, url, created_at) VALUES ",
        "(?1, ?2, (SELECT coalesce(max(position) + 1, 0) FROM note_urls WHERE note_id = ?2), ",
        "?3, ?4, ?5)"
    ))
    .bind(id)
    .bind(note_id)
    .bind(title)
    .bind(url)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_url(
    conn: &mut SqliteConnection,
    id: &str,
    title: &str,
    url: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE note_urls SET title = ?2, url = ?3 WHERE id = ?1")
        .bind(id)
        .bind(title)
        .bind(url)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_url(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM note_urls WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}
