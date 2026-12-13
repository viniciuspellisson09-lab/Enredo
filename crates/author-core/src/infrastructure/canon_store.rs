use crate::domain::ai_writing::AiTurn;
use crate::domain::canon::{CanonLabel, CanonStatus};
use crate::error::{CoreError, CoreResult};
use sqlx::SqliteConnection;

fn invalid(source: serde_json::Error) -> CoreError {
    CoreError::StoredDataInvalid {
        context: "canon".into(),
        source,
    }
}

pub async fn labels(conn: &mut SqliteConnection, id: &str) -> CoreResult<Vec<CanonLabel>> {
    let rows: Vec<(String, String)> = sqlx::query_as(
        "SELECT target,json_quote(status) FROM canon_labels WHERE entity_id=? ORDER BY target",
    )
    .bind(id)
    .fetch_all(conn)
    .await?;
    rows.into_iter()
        .map(|(target, s)| {
            Ok(CanonLabel {
                target,
                status: serde_json::from_str(&s).map_err(invalid)?,
            })
        })
        .collect()
}

pub async fn set(
    conn: &mut SqliteConnection,
    id: &str,
    target: &str,
    status: Option<CanonStatus>,
) -> CoreResult<()> {
    if let Some(status) = status {
        sqlx::query("INSERT INTO canon_labels(entity_id,target,status) VALUES(?,?,json_extract(?,'$'))
            ON CONFLICT(entity_id,target) DO UPDATE SET status=excluded.status WHERE status<>excluded.status")
            .bind(id).bind(target).bind(serde_json::to_string(&status).map_err(invalid)?).execute(conn).await?;
    } else {
        sqlx::query("DELETE FROM canon_labels WHERE entity_id=? AND target=?")
            .bind(id)
            .bind(target)
            .execute(conn)
            .await?;
    }
    Ok(())
}

pub async fn turn(conn: &mut SqliteConnection, id: &str) -> CoreResult<AiTurn> {
    let json: String = sqlx::query_scalar("SELECT payload FROM ai_turns WHERE id=?")
        .bind(id)
        .fetch_optional(conn)
        .await?
        .ok_or_else(|| CoreError::not_found("turn", id))?;
    super::ai_store::decoded(&json)
}

pub async fn save_decision(conn: &mut SqliteConnection, id: &str, turn: &AiTurn) -> CoreResult<()> {
    sqlx::query("UPDATE ai_turns SET payload=? WHERE id=?")
        .bind(serde_json::to_string(turn).map_err(invalid)?)
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}
