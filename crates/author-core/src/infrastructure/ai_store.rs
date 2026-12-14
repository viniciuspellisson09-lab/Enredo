//! Não há rascunhos parciais no banco. O turno completo e a conversa
//! aparecem juntos, ou nenhuma das duas alterações é confirmada.
use crate::domain::ai_writing::{AiConversation, AiTurn};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::db::Database;
use sqlx::Row;

pub(crate) async fn list(db: &Database) -> CoreResult<Vec<AiConversation>> {
    let rows = sqlx::query(
        "SELECT id, title, updated_at FROM ai_conversations ORDER BY updated_at DESC, id DESC",
    )
    .fetch_all(db.pool())
    .await?;
    rows.into_iter()
        .map(|row| {
            Ok(AiConversation {
                id: row.try_get("id")?,
                title: row.try_get("title")?,
                updated_at: row.try_get("updated_at")?,
            })
        })
        .collect()
}

pub(crate) fn decoded(payload: &str) -> CoreResult<AiTurn> {
    serde_json::from_str(payload).map_err(|source| CoreError::StoredDataInvalid {
        context: "ai_turns".into(),
        source,
    })
}

pub(crate) async fn history(db: &Database, id: &str) -> CoreResult<Vec<AiTurn>> {
    let rows: Vec<String> = sqlx::query_scalar(
        "SELECT payload FROM ai_turns WHERE conversation_id = ? ORDER BY sequence",
    )
    .bind(id)
    .fetch_all(db.pool())
    .await?;
    if rows.is_empty() {
        return Err(CoreError::not_found("conversation", id));
    }
    rows.iter().map(|row| decoded(row)).collect()
}

pub(crate) async fn last(db: &Database, id: &str) -> CoreResult<AiTurn> {
    let row: Option<String> = sqlx::query_scalar(
        "SELECT payload FROM ai_turns WHERE conversation_id = ? ORDER BY sequence DESC LIMIT 1",
    )
    .bind(id)
    .fetch_optional(db.pool())
    .await?;
    let payload = row.ok_or_else(|| CoreError::not_found("conversation", id))?;
    decoded(&payload)
}

pub(crate) async fn append(db: &Database, turn: &AiTurn, new: bool) -> CoreResult<()> {
    let payload = serde_json::to_string(turn).map_err(|source| CoreError::StoredDataInvalid {
        context: "ai_turns".into(),
        source,
    })?;
    let mut tx = db.pool().begin().await?;
    if new {
        let title: String = turn
            .instruction
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .chars()
            .take(80)
            .collect();
        sqlx::query("INSERT INTO ai_conversations(id, title, updated_at) VALUES (?, ?, ?)")
            .bind(&turn.conversation_id)
            .bind(title)
            .bind(&turn.created_at)
            .execute(&mut *tx)
            .await?;
    } else {
        let changed = sqlx::query("UPDATE ai_conversations SET updated_at = ? WHERE id = ?")
            .bind(&turn.created_at)
            .bind(&turn.conversation_id)
            .execute(&mut *tx)
            .await?;
        if changed.rows_affected() != 1 {
            return Err(CoreError::not_found("conversation", &turn.conversation_id));
        }
    }
    sqlx::query("INSERT INTO ai_turns(id, conversation_id, payload) VALUES (?, ?, ?)")
        .bind(&turn.id)
        .bind(&turn.conversation_id)
        .bind(payload)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

pub(crate) async fn delete(db: &Database, id: &str) -> CoreResult<()> {
    let result = sqlx::query("DELETE FROM ai_conversations WHERE id = ?")
        .bind(id)
        .execute(db.pool())
        .await?;
    if result.rows_affected() == 0 {
        return Err(CoreError::not_found("conversation", id));
    }
    Ok(())
}
