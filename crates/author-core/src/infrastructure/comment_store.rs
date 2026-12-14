//! SQL dos comentários e notas de um projeto.

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::comment::{Comment, CommentKind};
use crate::error::{CoreError, CoreResult};

macro_rules! comment_columns {
    () => {
        "id, node_id, kind, body, quote, resolved_at, created_at, updated_at"
    };
}

fn comment_from_row(row: &SqliteRow) -> CoreResult<Comment> {
    let kind: String = row.try_get("kind")?;
    Ok(Comment {
        id: row.try_get("id")?,
        node_id: row.try_get("node_id")?,
        kind: CommentKind::from_db(&kind).ok_or_else(|| {
            CoreError::Database(sqlx::Error::Decode(
                format!("unknown comment kind `{kind}`").into(),
            ))
        })?,
        body: row.try_get("body")?,
        quote: row.try_get("quote")?,
        resolved_at: row.try_get("resolved_at")?,
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
    })
}

/// Comentários e notas de um item, do mais antigo ao mais novo.
pub async fn node_comments(conn: &mut SqliteConnection, node_id: &str) -> CoreResult<Vec<Comment>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        comment_columns!(),
        " FROM comments WHERE node_id = ?1 ORDER BY created_at, id"
    ))
    .bind(node_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(comment_from_row).collect()
}

pub async fn find_comment(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<Comment>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        comment_columns!(),
        " FROM comments WHERE id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(comment_from_row).transpose()
}

pub struct CommentWrite<'a> {
    pub id: &'a str,
    pub node_id: &'a str,
    pub kind: CommentKind,
    pub body: &'a str,
    pub quote: &'a str,
    pub now: &'a str,
}

pub async fn insert_comment(
    conn: &mut SqliteConnection,
    new: &CommentWrite<'_>,
) -> CoreResult<Comment> {
    let row = sqlx::query(concat!(
        "INSERT INTO comments (id, node_id, kind, body, quote, created_at, updated_at) ",
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6) RETURNING ",
        comment_columns!()
    ))
    .bind(new.id)
    .bind(new.node_id)
    .bind(new.kind.as_db())
    .bind(new.body)
    .bind(new.quote)
    .bind(new.now)
    .fetch_one(conn)
    .await?;
    comment_from_row(&row)
}

pub async fn update_body(
    conn: &mut SqliteConnection,
    id: &str,
    body: &str,
    now: &str,
) -> CoreResult<Option<Comment>> {
    let row = sqlx::query(concat!(
        "UPDATE comments SET body = ?2, updated_at = ?3 WHERE id = ?1 RETURNING ",
        comment_columns!()
    ))
    .bind(id)
    .bind(body)
    .bind(now)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(comment_from_row).transpose()
}

/// Marca como resolvido (`Some(instante)`) ou reabre (`None`).
pub async fn set_resolved(
    conn: &mut SqliteConnection,
    id: &str,
    resolved_at: Option<&str>,
    now: &str,
) -> CoreResult<Option<Comment>> {
    let row = sqlx::query(concat!(
        "UPDATE comments SET resolved_at = ?2, updated_at = ?3 WHERE id = ?1 RETURNING ",
        comment_columns!()
    ))
    .bind(id)
    .bind(resolved_at)
    .bind(now)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(comment_from_row).transpose()
}

pub async fn delete_comment(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let done = sqlx::query("DELETE FROM comments WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(done.rows_affected() > 0)
}
