//! SQL da verificação temporal e das vistas da régua (etapa 3.6).

use std::collections::HashMap;

use sqlx::{Row, SqliteConnection};

use crate::domain::relationship::RelatedEntity;
use crate::domain::timeline::{IgnoredCheck, LaneKind, TimelineView, WarningKind};
use crate::error::{CoreError, CoreResult};

fn stored_invalid(what: &str) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(
        format!("stored {what} is invalid").into(),
    ))
}

// ------------------------------------------------------- verificação

/// Capítulos e cenas fora da lixeira ligados a acontecimentos fora da lixeira.
pub async fn event_nodes(conn: &mut SqliteConnection) -> CoreResult<Vec<(String, String)>> {
    let rows = sqlx::query(concat!(
        "SELECT ne.node_id, ne.entity_id FROM node_entities ne ",
        "JOIN entities e ON e.id = ne.entity_id JOIN categories c ON c.id = e.category_id ",
        "JOIN manuscript_nodes n ON n.id = ne.node_id ",
        "WHERE c.built_in_key = 'event' AND e.deleted_at IS NULL AND n.deleted_at IS NULL"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| Ok((row.try_get("node_id")?, row.try_get("entity_id")?)))
        .collect()
}

/// Um momento da evolução de uma relação entre fichas fora da lixeira.
pub struct PointRow {
    pub relationship_id: String,
    pub point_id: String,
    pub event_id: Option<String>,
    pub node_id: Option<String>,
    pub source: RelatedEntity,
    pub target: RelatedEntity,
}

/// Momentos das relações vivas, relação a relação, na ordem do autor.
pub async fn relationship_points(conn: &mut SqliteConnection) -> CoreResult<Vec<PointRow>> {
    let rows = sqlx::query(concat!(
        "SELECT r.id AS relationship_id, p.id AS point_id, p.event_id, p.node_id, ",
        "s.id AS s_id, s.name AS s_name, s.category_id AS s_category, ",
        "t.id AS t_id, t.name AS t_name, t.category_id AS t_category ",
        "FROM relationship_points p JOIN relationships r ON r.id = p.relationship_id ",
        "JOIN entities s ON s.id = r.source_id JOIN entities t ON t.id = r.target_id ",
        "WHERE s.deleted_at IS NULL AND t.deleted_at IS NULL ",
        "AND (p.event_id IS NOT NULL OR p.node_id IS NOT NULL) ",
        "ORDER BY s.name COLLATE NOCASE, r.created_at, r.id, p.position, p.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(PointRow {
                relationship_id: row.try_get("relationship_id")?,
                point_id: row.try_get("point_id")?,
                event_id: row.try_get("event_id")?,
                node_id: row.try_get("node_id")?,
                source: RelatedEntity {
                    id: row.try_get("s_id")?,
                    name: row.try_get("s_name")?,
                    category_id: row.try_get("s_category")?,
                },
                target: RelatedEntity {
                    id: row.try_get("t_id")?,
                    name: row.try_get("t_name")?,
                    category_id: row.try_get("t_category")?,
                },
            })
        })
        .collect()
}

pub async fn ignored_checks(
    conn: &mut SqliteConnection,
) -> CoreResult<HashMap<String, IgnoredCheck>> {
    let rows = sqlx::query("SELECT check_key, reason, created_at FROM timeline_checks_ignored")
        .fetch_all(conn)
        .await?;
    rows.iter()
        .map(|row| {
            Ok((
                row.try_get("check_key")?,
                IgnoredCheck {
                    reason: row.try_get("reason")?,
                    at: row.try_get("created_at")?,
                },
            ))
        })
        .collect()
}

pub async fn ignore_check(
    conn: &mut SqliteConnection,
    key: &str,
    kind: WarningKind,
    reason: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO timeline_checks_ignored (check_key, kind, reason, created_at) ",
        "VALUES (?1, ?2, ?3, ?4) ON CONFLICT (check_key) DO UPDATE SET ",
        "reason = excluded.reason, created_at = excluded.created_at"
    ))
    .bind(key)
    .bind(kind.as_str())
    .bind(reason)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn restore_check(conn: &mut SqliteConnection, key: &str) -> CoreResult<bool> {
    let done = sqlx::query("DELETE FROM timeline_checks_ignored WHERE check_key = ?1")
        .bind(key)
        .execute(conn)
        .await?;
    Ok(done.rows_affected() > 0)
}

// ------------------------------------------------- vistas da régua

/// A categoria (chave pronta e grupo) de uma ficha fora da lixeira.
pub async fn live_entity_kind(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(Option<String>, String)>> {
    let row = sqlx::query(concat!(
        "SELECT c.built_in_key, c.group_key FROM entities e ",
        "JOIN categories c ON c.id = e.category_id WHERE e.id = ?1 AND e.deleted_at IS NULL"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.map(|row| Ok((row.try_get("built_in_key")?, row.try_get("group_key")?)))
        .transpose()
}

pub async fn is_live_thread(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let row = sqlx::query("SELECT 1 FROM plot_threads WHERE id = ?1 AND deleted_at IS NULL")
        .bind(id)
        .fetch_optional(conn)
        .await?;
    Ok(row.is_some())
}

/// Vistas na ordem, com as faixas fora da lixeira.
pub async fn views(conn: &mut SqliteConnection) -> CoreResult<Vec<TimelineView>> {
    let rows = sqlx::query(concat!(
        "SELECT id, name, lane_kind, updated_at FROM timeline_views ",
        "ORDER BY position, created_at, id"
    ))
    .fetch_all(&mut *conn)
    .await?;
    let lanes = sqlx::query(concat!(
        "SELECT l.view_id, coalesce(l.entity_id, l.thread_id) AS lane_id FROM timeline_view_lanes l ",
        "LEFT JOIN entities e ON e.id = l.entity_id LEFT JOIN plot_threads t ON t.id = l.thread_id ",
        "WHERE (l.entity_id IS NOT NULL AND e.deleted_at IS NULL) ",
        "OR (l.thread_id IS NOT NULL AND t.deleted_at IS NULL) ",
        "ORDER BY l.view_id, l.position"
    ))
    .fetch_all(conn)
    .await?;
    let mut by_view: HashMap<String, Vec<String>> = HashMap::new();
    for row in &lanes {
        let view: String = row.try_get("view_id")?;
        by_view
            .entry(view)
            .or_default()
            .push(row.try_get("lane_id")?);
    }
    rows.iter()
        .map(|row| {
            let id: String = row.try_get("id")?;
            let kind: String = row.try_get("lane_kind")?;
            Ok(TimelineView {
                lane_kind: LaneKind::parse(&kind).ok_or_else(|| stored_invalid("lane kind"))?,
                lane_ids: by_view.remove(&id).unwrap_or_default(),
                name: row.try_get("name")?,
                updated_at: row.try_get("updated_at")?,
                id,
            })
        })
        .collect()
}

pub async fn view_exists(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let row = sqlx::query("SELECT 1 FROM timeline_views WHERE id = ?1")
        .bind(id)
        .fetch_optional(conn)
        .await?;
    Ok(row.is_some())
}

pub async fn next_view_position(conn: &mut SqliteConnection) -> CoreResult<i64> {
    let row = sqlx::query("SELECT coalesce(max(position) + 1, 0) AS next FROM timeline_views")
        .fetch_one(conn)
        .await?;
    Ok(row.try_get("next")?)
}

pub struct ViewWrite<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub kind: LaneKind,
    pub lanes: &'a [String],
    pub now: &'a str,
}

pub async fn insert_view(
    conn: &mut SqliteConnection,
    view: &ViewWrite<'_>,
    position: i64,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO timeline_views (id, name, lane_kind, position, created_at, updated_at) ",
        "VALUES (?1, ?2, ?3, ?4, ?5, ?5)"
    ))
    .bind(view.id)
    .bind(view.name)
    .bind(view.kind.as_str())
    .bind(position)
    .bind(view.now)
    .execute(&mut *conn)
    .await?;
    set_lanes(conn, view).await
}

pub async fn update_view(conn: &mut SqliteConnection, view: &ViewWrite<'_>) -> CoreResult<()> {
    sqlx::query(
        "UPDATE timeline_views SET name = ?2, lane_kind = ?3, updated_at = ?4 WHERE id = ?1",
    )
    .bind(view.id)
    .bind(view.name)
    .bind(view.kind.as_str())
    .bind(view.now)
    .execute(&mut *conn)
    .await?;
    set_lanes(conn, view).await
}

async fn set_lanes(conn: &mut SqliteConnection, view: &ViewWrite<'_>) -> CoreResult<()> {
    sqlx::query("DELETE FROM timeline_view_lanes WHERE view_id = ?1")
        .bind(view.id)
        .execute(&mut *conn)
        .await?;
    for (position, lane) in view.lanes.iter().enumerate() {
        let position = i64::try_from(position).unwrap_or(i64::MAX);
        let (entity, thread) = if view.kind == LaneKind::Thread {
            (None, Some(lane))
        } else {
            (Some(lane), None)
        };
        sqlx::query(concat!(
            "INSERT INTO timeline_view_lanes (view_id, position, entity_id, thread_id) ",
            "VALUES (?1, ?2, ?3, ?4)"
        ))
        .bind(view.id)
        .bind(position)
        .bind(entity)
        .bind(thread)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

pub async fn delete_view(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let done = sqlx::query("DELETE FROM timeline_views WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(done.rows_affected() > 0)
}
