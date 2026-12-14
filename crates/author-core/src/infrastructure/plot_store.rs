//! SQL do planejamento narrativo (FASE 3): linhas de enredo, planejamento das
//! cenas, quadros, colunas, faixas, cartões e o histórico deles.
//!
//! As leituras só devolvem o que está fora da lixeira: linhas, fichas, cenas
//! (e o livro delas) e cartões. O que está na lixeira some das listas e volta
//! com o item, porque as ligações continuam gravadas.

use std::collections::HashMap;

use serde_json::Value;
use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::plot::{
    BoardColumn, BoardLane, BoardSummary, CardKind, PlanStatus, PlotCard, PlotChange, PlotEntity,
    PlotScene, PlotTarget, PlotThread, PlotTrashItem, PlotTrashKind, ScenePlan, ScenePlanFields,
    ThreadCard, ThreadFields, ThreadKind, ThreadRef, ThreadStatus,
};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::manuscript_store::count;

pub(crate) fn stored_invalid(what: &str) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(
        format!("stored {what} is invalid").into(),
    ))
}

pub(crate) fn tone(row: &SqliteRow, column: &str) -> CoreResult<u8> {
    let value: i64 = row.try_get(column)?;
    u8::try_from(value).map_err(|_| stored_invalid(column))
}

fn plan_status(row: &SqliteRow, column: &str) -> CoreResult<Option<PlanStatus>> {
    let text: Option<String> = row.try_get(column)?;
    text.map(|text| PlanStatus::from_db(&text).ok_or_else(|| stored_invalid(column)))
        .transpose()
}

fn optional_json(row: &SqliteRow, column: &str) -> CoreResult<Option<Value>> {
    let text: Option<String> = row.try_get(column)?;
    text.map(|text| serde_json::from_str(&text).map_err(|_| stored_invalid(column)))
        .transpose()
}

// ------------------------------------------------------------- conferências

/// A ficha, se existe e está fora da lixeira.
pub async fn live_entity(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<PlotEntity>> {
    let row = sqlx::query(
        "SELECT id, name, category_id FROM entities WHERE id = ?1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.map(|row| entity_from_row(&row, "")).transpose()
}

/// A cena, se existe, é uma cena e está fora da lixeira com o livro dela.
pub async fn live_scene(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<PlotScene>> {
    let row = sqlx::query(concat!(
        "SELECT n.id AS scene_id, n.title AS scene_title, b.id AS scene_book_id, ",
        "b.title AS scene_book_title FROM manuscript_nodes n JOIN books b ON b.id = n.book_id ",
        "WHERE n.id = ?1 AND n.kind = 'scene' AND n.deleted_at IS NULL AND b.deleted_at IS NULL"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.map(|row| scene_from_row(&row)).transpose()
}

/// Capítulos fora da lixeira de um livro fora da lixeira, na ordem do livro
/// (partes primeiro, depois os capítulos de cada uma). Nulo se o livro não
/// existe ou está na lixeira.
pub async fn book_chapters(
    conn: &mut SqliteConnection,
    book_id: &str,
) -> CoreResult<Option<Vec<String>>> {
    let book: Option<i64> =
        sqlx::query_scalar("SELECT 1 FROM books WHERE id = ?1 AND deleted_at IS NULL")
            .bind(book_id)
            .fetch_optional(&mut *conn)
            .await?;
    if book.is_none() {
        return Ok(None);
    }
    let rows = sqlx::query(concat!(
        "SELECT c.title FROM manuscript_nodes c LEFT JOIN manuscript_nodes p ON p.id = c.parent_id ",
        "WHERE c.book_id = ?1 AND c.kind = 'chapter' AND c.deleted_at IS NULL ",
        "ORDER BY COALESCE(p.position, c.position), CASE WHEN p.id IS NULL THEN 0 ELSE 1 END, ",
        "c.position"
    ))
    .bind(book_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| Ok(row.try_get::<String, _>("title")?))
        .collect::<CoreResult<Vec<_>>>()
        .map(Some)
}

pub(crate) fn entity_from_row(row: &SqliteRow, prefix: &str) -> CoreResult<PlotEntity> {
    Ok(PlotEntity {
        id: row.try_get(format!("{prefix}id").as_str())?,
        name: row.try_get(format!("{prefix}name").as_str())?,
        category_id: row.try_get(format!("{prefix}category_id").as_str())?,
    })
}

pub(crate) fn scene_from_row(row: &SqliteRow) -> CoreResult<PlotScene> {
    Ok(PlotScene {
        id: row.try_get("scene_id")?,
        title: row.try_get("scene_title")?,
        book_id: row.try_get("scene_book_id")?,
        book_title: row.try_get("scene_book_title")?,
    })
}

// ---------------------------------------------------------------- linhas

#[derive(Debug, Clone)]
pub struct ThreadRecord {
    pub thread: PlotThread,
    pub deleted_at: Option<String>,
}

macro_rules! thread_columns {
    () => {
        concat!(
            "t.id, t.name, t.description, t.kind, t.status, t.tone, t.position, t.deleted_at, ",
            "t.created_at, t.updated_at, e.id AS entity_id, e.name AS entity_name, ",
            "e.category_id AS entity_category_id, ",
            "(SELECT COUNT(*) FROM scene_threads st JOIN manuscript_nodes n ON n.id = st.node_id ",
            "JOIN books b ON b.id = n.book_id WHERE st.thread_id = t.id ",
            "AND n.deleted_at IS NULL AND b.deleted_at IS NULL) AS scene_count, ",
            "(SELECT COUNT(*) FROM plot_cards c JOIN boards bo ON bo.id = c.board_id ",
            "WHERE c.deleted_at IS NULL AND bo.deleted_at IS NULL AND (",
            "EXISTS (SELECT 1 FROM card_threads ct WHERE ct.card_id = c.id AND ct.thread_id = t.id) ",
            "OR EXISTS (SELECT 1 FROM board_lanes l WHERE l.id = c.lane_id AND l.thread_id = t.id)",
            ")) AS card_count ",
            "FROM plot_threads t LEFT JOIN entities e ON e.id = t.entity_id AND e.deleted_at IS NULL"
        )
    };
}

fn thread_from_row(row: &SqliteRow) -> CoreResult<ThreadRecord> {
    let kind: String = row.try_get("kind")?;
    let status: String = row.try_get("status")?;
    let entity_id: Option<String> = row.try_get("entity_id")?;
    Ok(ThreadRecord {
        thread: PlotThread {
            id: row.try_get("id")?,
            name: row.try_get("name")?,
            description: row.try_get("description")?,
            kind: ThreadKind::from_db(&kind).ok_or_else(|| stored_invalid("thread kind"))?,
            status: ThreadStatus::from_db(&status)
                .ok_or_else(|| stored_invalid("thread status"))?,
            tone: tone(row, "tone")?,
            entity: match entity_id {
                Some(_) => Some(entity_from_row(row, "entity_")?),
                None => None,
            },
            position: count(row, "position")?,
            scene_count: count(row, "scene_count")?,
            card_count: count(row, "card_count")?,
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
        },
        deleted_at: row.try_get("deleted_at")?,
    })
}

pub async fn live_threads(conn: &mut SqliteConnection) -> CoreResult<Vec<PlotThread>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        thread_columns!(),
        " WHERE t.deleted_at IS NULL ORDER BY t.position, t.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| thread_from_row(row).map(|record| record.thread))
        .collect()
}

pub async fn find_thread(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<ThreadRecord>> {
    let row = sqlx::query(concat!("SELECT ", thread_columns!(), " WHERE t.id = ?1"))
        .bind(id)
        .fetch_optional(conn)
        .await?;
    row.as_ref().map(thread_from_row).transpose()
}

pub async fn live_thread_ids(conn: &mut SqliteConnection) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(
        "SELECT id FROM plot_threads WHERE deleted_at IS NULL ORDER BY position, id",
    )
    .fetch_all(conn)
    .await?)
}

pub async fn insert_thread(
    conn: &mut SqliteConnection,
    id: &str,
    fields: &ThreadFields,
    position: u32,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO plot_threads (id, name, description, kind, status, tone, entity_id, ",
        "position, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)"
    ))
    .bind(id)
    .bind(&fields.name)
    .bind(&fields.description)
    .bind(fields.kind.as_db())
    .bind(fields.status.as_db())
    .bind(i64::from(fields.tone))
    .bind(fields.entity_id.as_deref())
    .bind(i64::from(position))
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_thread(
    conn: &mut SqliteConnection,
    id: &str,
    fields: &ThreadFields,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE plot_threads SET name = ?2, description = ?3, kind = ?4, status = ?5, tone = ?6, ",
        "entity_id = ?7, updated_at = ?8 WHERE id = ?1"
    ))
    .bind(id)
    .bind(&fields.name)
    .bind(&fields.description)
    .bind(fields.kind.as_db())
    .bind(fields.status.as_db())
    .bind(i64::from(fields.tone))
    .bind(fields.entity_id.as_deref())
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_thread_position(
    conn: &mut SqliteConnection,
    id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query("UPDATE plot_threads SET position = ?2 WHERE id = ?1 AND position <> ?2")
        .bind(id)
        .bind(i64::from(position))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_thread_deleted(
    conn: &mut SqliteConnection,
    id: &str,
    deleted_at: Option<&str>,
) -> CoreResult<()> {
    sqlx::query("UPDATE plot_threads SET deleted_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(deleted_at)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_thread(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM plot_threads WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

pub(crate) fn thread_ref_from_row(row: &SqliteRow) -> CoreResult<ThreadRef> {
    let kind: String = row.try_get("thread_kind")?;
    Ok(ThreadRef {
        id: row.try_get("thread_id")?,
        name: row.try_get("thread_name")?,
        kind: ThreadKind::from_db(&kind).ok_or_else(|| stored_invalid("thread kind"))?,
        tone: tone(row, "thread_tone")?,
    })
}

// ------------------------------------------------- planejamento das cenas

#[derive(Debug, Clone, Default)]
pub struct PlanRecord {
    pub status: Option<PlanStatus>,
    pub pov: Option<PlotEntity>,
    pub goal: String,
    pub conflict: String,
    pub outcome: String,
}

pub async fn scene_plan(conn: &mut SqliteConnection, node_id: &str) -> CoreResult<PlanRecord> {
    let row = sqlx::query(concat!(
        "SELECT p.status, p.goal, p.conflict, p.outcome, e.id AS pov_id, e.name AS pov_name, ",
        "e.category_id AS pov_category_id FROM scene_plans p ",
        "LEFT JOIN entities e ON e.id = p.pov_entity_id AND e.deleted_at IS NULL ",
        "WHERE p.node_id = ?1"
    ))
    .bind(node_id)
    .fetch_optional(conn)
    .await?;
    let Some(row) = row else {
        return Ok(PlanRecord::default());
    };
    let pov: Option<String> = row.try_get("pov_id")?;
    Ok(PlanRecord {
        status: plan_status(&row, "status")?,
        pov: match pov {
            Some(_) => Some(entity_from_row(&row, "pov_")?),
            None => None,
        },
        goal: row.try_get("goal")?,
        conflict: row.try_get("conflict")?,
        outcome: row.try_get("outcome")?,
    })
}

pub async fn upsert_plan(
    conn: &mut SqliteConnection,
    node_id: &str,
    fields: &ScenePlanFields,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO scene_plans (node_id, status, pov_entity_id, goal, conflict, outcome, ",
        "updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT (node_id) DO UPDATE SET ",
        "status = excluded.status, pov_entity_id = excluded.pov_entity_id, goal = excluded.goal, ",
        "conflict = excluded.conflict, outcome = excluded.outcome, updated_at = excluded.updated_at"
    ))
    .bind(node_id)
    .bind(fields.status.map(PlanStatus::as_db))
    .bind(fields.pov_entity_id.as_deref())
    .bind(&fields.goal)
    .bind(&fields.conflict)
    .bind(&fields.outcome)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

/// Linhas fora da lixeira por onde a cena passa, na ordem marcada.
pub async fn scene_threads(
    conn: &mut SqliteConnection,
    node_id: &str,
) -> CoreResult<Vec<ThreadRef>> {
    let rows = sqlx::query(concat!(
        "SELECT t.id AS thread_id, t.name AS thread_name, t.kind AS thread_kind, ",
        "t.tone AS thread_tone FROM scene_threads st JOIN plot_threads t ON t.id = st.thread_id ",
        "WHERE st.node_id = ?1 AND t.deleted_at IS NULL ORDER BY st.position, t.position"
    ))
    .bind(node_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(thread_ref_from_row).collect()
}

/// Troca as linhas da cena. As que estão na lixeira continuam gravadas.
pub async fn set_scene_threads(
    conn: &mut SqliteConnection,
    node_id: &str,
    thread_ids: &[String],
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "DELETE FROM scene_threads WHERE node_id = ?1 AND thread_id IN ",
        "(SELECT id FROM plot_threads WHERE deleted_at IS NULL)"
    ))
    .bind(node_id)
    .execute(&mut *conn)
    .await?;
    for (position, thread_id) in thread_ids.iter().enumerate() {
        sqlx::query(concat!(
            "INSERT INTO scene_threads (node_id, thread_id, position, created_at) ",
            "VALUES (?1, ?2, ?3, ?4)"
        ))
        .bind(node_id)
        .bind(thread_id)
        .bind(i64::try_from(position).unwrap_or(i64::MAX))
        .bind(now)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// Planejamento de todas as cenas fora da lixeira de um livro (só as que têm
/// algo gravado), com as linhas de cada uma.
pub async fn book_plans(conn: &mut SqliteConnection, book_id: &str) -> CoreResult<Vec<ScenePlan>> {
    let rows = sqlx::query(concat!(
        "SELECT n.id AS node_id, p.status, p.goal, p.conflict, p.outcome, e.id AS pov_id, ",
        "e.name AS pov_name, e.category_id AS pov_category_id FROM manuscript_nodes n ",
        "LEFT JOIN scene_plans p ON p.node_id = n.id ",
        "LEFT JOIN entities e ON e.id = p.pov_entity_id AND e.deleted_at IS NULL ",
        "WHERE n.book_id = ?1 AND n.kind = 'scene' AND n.deleted_at IS NULL AND (p.node_id IS ",
        "NOT NULL OR EXISTS (SELECT 1 FROM scene_threads st WHERE st.node_id = n.id))"
    ))
    .bind(book_id)
    .fetch_all(&mut *conn)
    .await?;
    let mut plans = Vec::with_capacity(rows.len());
    let mut index = HashMap::with_capacity(rows.len());
    for row in &rows {
        let node_id: String = row.try_get("node_id")?;
        let pov: Option<String> = row.try_get("pov_id")?;
        index.insert(node_id.clone(), plans.len());
        plans.push(ScenePlan {
            node_id,
            status: plan_status(row, "status")?,
            pov: match pov {
                Some(_) => Some(entity_from_row(row, "pov_")?),
                None => None,
            },
            goal: row
                .try_get::<Option<String>, _>("goal")?
                .unwrap_or_default(),
            conflict: row
                .try_get::<Option<String>, _>("conflict")?
                .unwrap_or_default(),
            outcome: row
                .try_get::<Option<String>, _>("outcome")?
                .unwrap_or_default(),
            threads: Vec::new(),
        });
    }
    let rows = sqlx::query(concat!(
        "SELECT st.node_id, t.id AS thread_id, t.name AS thread_name, t.kind AS thread_kind, ",
        "t.tone AS thread_tone FROM scene_threads st JOIN plot_threads t ON t.id = st.thread_id ",
        "JOIN manuscript_nodes n ON n.id = st.node_id WHERE n.book_id = ?1 AND n.deleted_at IS ",
        "NULL AND t.deleted_at IS NULL ORDER BY st.node_id, st.position, t.position"
    ))
    .bind(book_id)
    .fetch_all(conn)
    .await?;
    for row in &rows {
        let node_id: String = row.try_get("node_id")?;
        if let Some(&at) = index.get(&node_id) {
            plans[at].threads.push(thread_ref_from_row(row)?);
        }
    }
    Ok(plans)
}

/// Cenas fora da lixeira (de livros fora da lixeira) que passam pela linha,
/// na ordem dos livros e do manuscrito.
pub async fn thread_scenes(
    conn: &mut SqliteConnection,
    thread_id: &str,
) -> CoreResult<Vec<PlotScene>> {
    let rows = sqlx::query(concat!(
        "SELECT s.id AS scene_id, s.title AS scene_title, b.id AS scene_book_id, ",
        "b.title AS scene_book_title FROM scene_threads st ",
        "JOIN manuscript_nodes s ON s.id = st.node_id ",
        "JOIN books b ON b.id = s.book_id ",
        "LEFT JOIN manuscript_nodes c ON c.id = s.parent_id ",
        "LEFT JOIN manuscript_nodes p ON p.id = c.parent_id ",
        "WHERE st.thread_id = ?1 AND s.kind = 'scene' AND s.deleted_at IS NULL ",
        "AND b.deleted_at IS NULL AND (c.id IS NULL OR c.deleted_at IS NULL) ",
        "AND (p.id IS NULL OR p.deleted_at IS NULL) ",
        "ORDER BY b.position, COALESCE(p.position, c.position), ",
        "CASE WHEN p.id IS NULL THEN 0 ELSE 1 END, c.position, s.position"
    ))
    .bind(thread_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(scene_from_row).collect()
}

/// Cartões fora da lixeira, de quadros fora da lixeira, com a linha na faixa
/// ou marcada, por quadro e posição.
pub async fn thread_cards(
    conn: &mut SqliteConnection,
    thread_id: &str,
) -> CoreResult<Vec<ThreadCard>> {
    let rows = sqlx::query(concat!(
        "SELECT c.id, c.title, b.id AS board_id, b.name AS board_name FROM plot_cards c ",
        "JOIN boards b ON b.id = c.board_id ",
        "JOIN board_columns col ON col.id = c.column_id ",
        "LEFT JOIN board_lanes l ON l.id = c.lane_id ",
        "WHERE c.deleted_at IS NULL AND b.deleted_at IS NULL AND (l.thread_id = ?1 OR EXISTS ",
        "(SELECT 1 FROM card_threads ct WHERE ct.card_id = c.id AND ct.thread_id = ?1)) ",
        "ORDER BY b.position, col.position, COALESCE(l.position, -1), c.position"
    ))
    .bind(thread_id)
    .fetch_all(conn)
    .await?;
    card_refs(&rows)
}

/// Só os cartões ligados diretamente à cena, mesmo que ela não tenha plano.
pub async fn scene_cards(
    conn: &mut SqliteConnection,
    node_id: &str,
) -> CoreResult<Vec<ThreadCard>> {
    let rows = sqlx::query(concat!(
        "SELECT c.id, c.title, b.id AS board_id, b.name AS board_name FROM plot_cards c ",
        "JOIN boards b ON b.id = c.board_id ",
        "JOIN board_columns col ON col.id = c.column_id ",
        "LEFT JOIN board_lanes l ON l.id = c.lane_id ",
        "WHERE c.node_id = ?1 AND c.deleted_at IS NULL AND b.deleted_at IS NULL ",
        "ORDER BY b.position, col.position, COALESCE(l.position, -1), c.position, c.id"
    ))
    .bind(node_id)
    .fetch_all(conn)
    .await?;
    card_refs(&rows)
}

fn card_refs(rows: &[SqliteRow]) -> CoreResult<Vec<ThreadCard>> {
    rows.iter()
        .map(|row| {
            Ok(ThreadCard {
                id: row.try_get("id")?,
                title: row.try_get("title")?,
                board_id: row.try_get("board_id")?,
                board_name: row.try_get("board_name")?,
            })
        })
        .collect()
}

// ---------------------------------------------------------------- quadros

#[derive(Debug, Clone)]
pub struct BoardRecord {
    pub summary: BoardSummary,
    pub deleted_at: Option<String>,
}

macro_rules! board_columns {
    () => {
        concat!(
            "bo.id, bo.name, bo.description, bo.position, bo.deleted_at, bo.created_at, ",
            "bo.updated_at, (SELECT COUNT(*) FROM plot_cards c WHERE c.board_id = bo.id ",
            "AND c.deleted_at IS NULL) AS card_count FROM boards bo"
        )
    };
}

fn board_from_row(row: &SqliteRow) -> CoreResult<BoardRecord> {
    Ok(BoardRecord {
        summary: BoardSummary {
            id: row.try_get("id")?,
            name: row.try_get("name")?,
            description: row.try_get("description")?,
            position: count(row, "position")?,
            card_count: count(row, "card_count")?,
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
        },
        deleted_at: row.try_get("deleted_at")?,
    })
}

pub async fn live_boards(conn: &mut SqliteConnection) -> CoreResult<Vec<BoardSummary>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        board_columns!(),
        " WHERE bo.deleted_at IS NULL ORDER BY bo.position, bo.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| board_from_row(row).map(|record| record.summary))
        .collect()
}

pub async fn find_board(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<BoardRecord>> {
    let row = sqlx::query(concat!("SELECT ", board_columns!(), " WHERE bo.id = ?1"))
        .bind(id)
        .fetch_optional(conn)
        .await?;
    row.as_ref().map(board_from_row).transpose()
}

pub async fn live_board_ids(conn: &mut SqliteConnection) -> CoreResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT id FROM boards WHERE deleted_at IS NULL ORDER BY position, id")
            .fetch_all(conn)
            .await?,
    )
}

pub async fn insert_board(
    conn: &mut SqliteConnection,
    id: &str,
    name: &str,
    description: &str,
    position: u32,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO boards (id, name, description, position, created_at, updated_at) ",
        "VALUES (?1, ?2, ?3, ?4, ?5, ?5)"
    ))
    .bind(id)
    .bind(name)
    .bind(description)
    .bind(i64::from(position))
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_board(
    conn: &mut SqliteConnection,
    id: &str,
    name: &str,
    description: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE boards SET name = ?2, description = ?3, updated_at = ?4 WHERE id = ?1")
        .bind(id)
        .bind(name)
        .bind(description)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn touch_board(conn: &mut SqliteConnection, id: &str, now: &str) -> CoreResult<()> {
    sqlx::query("UPDATE boards SET updated_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_board_position(
    conn: &mut SqliteConnection,
    id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query("UPDATE boards SET position = ?2 WHERE id = ?1 AND position <> ?2")
        .bind(id)
        .bind(i64::from(position))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_board_deleted(
    conn: &mut SqliteConnection,
    id: &str,
    deleted_at: Option<&str>,
) -> CoreResult<()> {
    sqlx::query("UPDATE boards SET deleted_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(deleted_at)
        .execute(conn)
        .await?;
    Ok(())
}

/// Apaga o quadro com colunas, faixas e cartões (e o histórico deles).
pub async fn delete_board(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM plot_cards WHERE board_id = ?1")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    sqlx::query("DELETE FROM boards WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

// ----------------------------------------------------- colunas e faixas

pub async fn columns(conn: &mut SqliteConnection, board_id: &str) -> CoreResult<Vec<BoardColumn>> {
    let rows = sqlx::query(
        "SELECT id, name, position FROM board_columns WHERE board_id = ?1 ORDER BY position, id",
    )
    .bind(board_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(BoardColumn {
                id: row.try_get("id")?,
                name: row.try_get("name")?,
                position: count(row, "position")?,
            })
        })
        .collect()
}

/// O quadro de uma coluna.
pub async fn column_board(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<String>> {
    Ok(
        sqlx::query_scalar("SELECT board_id FROM board_columns WHERE id = ?1")
            .bind(id)
            .fetch_optional(conn)
            .await?,
    )
}

pub async fn insert_column(
    conn: &mut SqliteConnection,
    id: &str,
    board_id: &str,
    name: &str,
    position: u32,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO board_columns (id, board_id, name, position, created_at) ",
        "VALUES (?1, ?2, ?3, ?4, ?5)"
    ))
    .bind(id)
    .bind(board_id)
    .bind(name)
    .bind(i64::from(position))
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn rename_column(conn: &mut SqliteConnection, id: &str, name: &str) -> CoreResult<()> {
    sqlx::query("UPDATE board_columns SET name = ?2 WHERE id = ?1")
        .bind(id)
        .bind(name)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_column_position(
    conn: &mut SqliteConnection,
    id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query("UPDATE board_columns SET position = ?2 WHERE id = ?1 AND position <> ?2")
        .bind(id)
        .bind(i64::from(position))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_column(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM board_columns WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Faixas do quadro cujas linhas estão fora da lixeira.
pub async fn lanes(conn: &mut SqliteConnection, board_id: &str) -> CoreResult<Vec<BoardLane>> {
    let rows = sqlx::query(concat!(
        "SELECT l.id, l.position, t.id AS thread_id, t.name AS thread_name, t.kind AS thread_kind, ",
        "t.tone AS thread_tone FROM board_lanes l JOIN plot_threads t ON t.id = l.thread_id ",
        "WHERE l.board_id = ?1 AND t.deleted_at IS NULL ORDER BY l.position, l.id"
    ))
    .bind(board_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(BoardLane {
                id: row.try_get("id")?,
                thread: thread_ref_from_row(row)?,
                position: count(row, "position")?,
            })
        })
        .collect()
}

/// Ids de todas as faixas do quadro (também as de linhas na lixeira), na ordem.
pub async fn lane_ids(conn: &mut SqliteConnection, board_id: &str) -> CoreResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT id FROM board_lanes WHERE board_id = ?1 ORDER BY position, id")
            .bind(board_id)
            .fetch_all(conn)
            .await?,
    )
}

/// O quadro de uma faixa cuja linha está fora da lixeira.
pub async fn live_lane_board(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<String>> {
    Ok(sqlx::query_scalar(concat!(
        "SELECT l.board_id FROM board_lanes l JOIN plot_threads t ON t.id = l.thread_id ",
        "WHERE l.id = ?1 AND t.deleted_at IS NULL"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?)
}

pub async fn insert_lane(
    conn: &mut SqliteConnection,
    id: &str,
    board_id: &str,
    thread_id: &str,
    position: u32,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO board_lanes (id, board_id, thread_id, position, created_at) ",
        "VALUES (?1, ?2, ?3, ?4, ?5)"
    ))
    .bind(id)
    .bind(board_id)
    .bind(thread_id)
    .bind(i64::from(position))
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn board_has_thread(
    conn: &mut SqliteConnection,
    board_id: &str,
    thread_id: &str,
) -> CoreResult<bool> {
    let found: Option<i64> =
        sqlx::query_scalar("SELECT 1 FROM board_lanes WHERE board_id = ?1 AND thread_id = ?2")
            .bind(board_id)
            .bind(thread_id)
            .fetch_optional(conn)
            .await?;
    Ok(found.is_some())
}

pub async fn set_lane_position(
    conn: &mut SqliteConnection,
    id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query("UPDATE board_lanes SET position = ?2 WHERE id = ?1 AND position <> ?2")
        .bind(id)
        .bind(i64::from(position))
        .execute(conn)
        .await?;
    Ok(())
}

/// Tira a faixa; os cartões dela vão para "sem linha" (pela chave estrangeira).
pub async fn delete_lane(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM board_lanes WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

// ---------------------------------------------------------------- cartões

#[derive(Debug, Clone)]
pub struct CardRecord {
    pub card: PlotCard,
    pub deleted_at: Option<String>,
    /// A faixa gravada, mesmo que a linha dela esteja na lixeira.
    pub stored_lane_id: Option<String>,
}

macro_rules! card_columns {
    () => {
        concat!(
            "c.id, c.board_id, c.column_id, c.lane_id, c.position, c.title, c.summary, c.kind, ",
            "c.status, c.deleted_at, c.created_at, c.updated_at, ",
            "(SELECT 1 FROM board_lanes l JOIN plot_threads t ON t.id = l.thread_id ",
            "WHERE l.id = c.lane_id AND t.deleted_at IS NULL) AS lane_live, ",
            "n.id AS scene_id, n.title AS scene_title, b.id AS scene_book_id, ",
            "b.title AS scene_book_title, p.status AS scene_status ",
            "FROM plot_cards c LEFT JOIN manuscript_nodes n ON n.id = c.node_id ",
            "AND n.deleted_at IS NULL ",
            "LEFT JOIN books b ON b.id = n.book_id AND b.deleted_at IS NULL ",
            "LEFT JOIN scene_plans p ON p.node_id = n.id"
        )
    };
}

fn card_from_row(row: &SqliteRow) -> CoreResult<CardRecord> {
    let kind: String = row.try_get("kind")?;
    let lane: Option<String> = row.try_get("lane_id")?;
    let lane_live: Option<i64> = row.try_get("lane_live")?;
    let book: Option<String> = row.try_get("scene_book_id")?;
    let scene = match book {
        Some(_) => Some(scene_from_row(row)?),
        None => None,
    };
    let status = if scene.is_some() {
        plan_status(row, "scene_status")?
    } else {
        plan_status(row, "status")?
    };
    Ok(CardRecord {
        card: PlotCard {
            id: row.try_get("id")?,
            board_id: row.try_get("board_id")?,
            column_id: row.try_get("column_id")?,
            lane_id: lane.clone().filter(|_| lane_live.is_some()),
            position: count(row, "position")?,
            title: row.try_get("title")?,
            summary: row.try_get("summary")?,
            kind: CardKind::from_db(&kind).ok_or_else(|| stored_invalid("card kind"))?,
            status,
            scene,
            entities: Vec::new(),
            threads: Vec::new(),
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
        },
        deleted_at: row.try_get("deleted_at")?,
        stored_lane_id: lane,
    })
}

/// Cartões fora da lixeira do quadro, com fichas e linhas, por coluna,
/// faixa e posição.
pub async fn board_cards(conn: &mut SqliteConnection, board_id: &str) -> CoreResult<Vec<PlotCard>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        card_columns!(),
        " WHERE c.board_id = ?1 AND c.deleted_at IS NULL ORDER BY c.column_id, c.lane_id, ",
        "c.position, c.id"
    ))
    .bind(board_id)
    .fetch_all(&mut *conn)
    .await?;
    let mut cards: Vec<PlotCard> = rows
        .iter()
        .map(|row| card_from_row(row).map(|record| record.card))
        .collect::<CoreResult<_>>()?;
    let mut entities = board_card_entities(conn, board_id).await?;
    let mut threads = board_card_threads(conn, board_id).await?;
    for card in &mut cards {
        card.entities = entities.remove(&card.id).unwrap_or_default();
        card.threads = threads.remove(&card.id).unwrap_or_default();
    }
    Ok(cards)
}

pub async fn find_card(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<CardRecord>> {
    let row = sqlx::query(concat!("SELECT ", card_columns!(), " WHERE c.id = ?1"))
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?;
    let Some(row) = row else {
        return Ok(None);
    };
    let mut record = card_from_row(&row)?;
    record.card.entities = card_entities(conn, id).await?;
    record.card.threads = card_threads(conn, id).await?;
    Ok(Some(record))
}

async fn board_card_entities(
    conn: &mut SqliteConnection,
    board_id: &str,
) -> CoreResult<HashMap<String, Vec<PlotEntity>>> {
    let rows = sqlx::query(concat!(
        "SELECT ce.card_id, e.id, e.name, e.category_id FROM card_entities ce ",
        "JOIN entities e ON e.id = ce.entity_id JOIN plot_cards c ON c.id = ce.card_id ",
        "WHERE c.board_id = ?1 AND e.deleted_at IS NULL ORDER BY ce.card_id, ce.position"
    ))
    .bind(board_id)
    .fetch_all(conn)
    .await?;
    let mut map: HashMap<String, Vec<PlotEntity>> = HashMap::new();
    for row in &rows {
        map.entry(row.try_get("card_id")?)
            .or_default()
            .push(entity_from_row(row, "")?);
    }
    Ok(map)
}

async fn board_card_threads(
    conn: &mut SqliteConnection,
    board_id: &str,
) -> CoreResult<HashMap<String, Vec<ThreadRef>>> {
    let rows = sqlx::query(concat!(
        "SELECT ct.card_id, t.id AS thread_id, t.name AS thread_name, t.kind AS thread_kind, ",
        "t.tone AS thread_tone FROM card_threads ct JOIN plot_threads t ON t.id = ct.thread_id ",
        "JOIN plot_cards c ON c.id = ct.card_id WHERE c.board_id = ?1 AND t.deleted_at IS NULL ",
        "ORDER BY ct.card_id, ct.position"
    ))
    .bind(board_id)
    .fetch_all(conn)
    .await?;
    let mut map: HashMap<String, Vec<ThreadRef>> = HashMap::new();
    for row in &rows {
        map.entry(row.try_get("card_id")?)
            .or_default()
            .push(thread_ref_from_row(row)?);
    }
    Ok(map)
}

async fn card_entities(conn: &mut SqliteConnection, card_id: &str) -> CoreResult<Vec<PlotEntity>> {
    let rows = sqlx::query(concat!(
        "SELECT ce.card_id, e.id, e.name, e.category_id FROM card_entities ce ",
        "JOIN entities e ON e.id = ce.entity_id WHERE ce.card_id = ?1 AND e.deleted_at IS NULL ",
        "ORDER BY ce.position"
    ))
    .bind(card_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(|row| entity_from_row(row, "")).collect()
}

async fn card_threads(conn: &mut SqliteConnection, card_id: &str) -> CoreResult<Vec<ThreadRef>> {
    let rows = sqlx::query(concat!(
        "SELECT ct.card_id, t.id AS thread_id, t.name AS thread_name, t.kind AS thread_kind, ",
        "t.tone AS thread_tone FROM card_threads ct JOIN plot_threads t ON t.id = ct.thread_id ",
        "WHERE ct.card_id = ?1 AND t.deleted_at IS NULL ORDER BY ct.position"
    ))
    .bind(card_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(thread_ref_from_row).collect()
}

pub struct CardWrite<'a> {
    pub id: &'a str,
    pub board_id: &'a str,
    pub column_id: &'a str,
    pub lane_id: Option<&'a str>,
    pub position: u32,
    pub title: &'a str,
    pub summary: &'a str,
    pub kind: CardKind,
    pub status: Option<PlanStatus>,
    pub now: &'a str,
}

pub async fn insert_card(conn: &mut SqliteConnection, card: &CardWrite<'_>) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO plot_cards (id, board_id, column_id, lane_id, position, title, summary, ",
        "kind, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)"
    ))
    .bind(card.id)
    .bind(card.board_id)
    .bind(card.column_id)
    .bind(card.lane_id)
    .bind(i64::from(card.position))
    .bind(card.title)
    .bind(card.summary)
    .bind(card.kind.as_db())
    .bind(card.status.map(PlanStatus::as_db))
    .bind(card.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_card(
    conn: &mut SqliteConnection,
    id: &str,
    title: &str,
    summary: &str,
    kind: CardKind,
    status: Option<PlanStatus>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE plot_cards SET title = ?2, summary = ?3, kind = ?4, status = ?5, updated_at = ?6 ",
        "WHERE id = ?1"
    ))
    .bind(id)
    .bind(title)
    .bind(summary)
    .bind(kind.as_db())
    .bind(status.map(PlanStatus::as_db))
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn touch_card(conn: &mut SqliteConnection, id: &str, now: &str) -> CoreResult<()> {
    sqlx::query("UPDATE plot_cards SET updated_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

/// Ids dos cartões fora da lixeira de uma casa (coluna e faixa), na ordem.
pub async fn cell_card_ids(
    conn: &mut SqliteConnection,
    column_id: &str,
    lane_id: Option<&str>,
) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(concat!(
        "SELECT id FROM plot_cards WHERE column_id = ?1 AND lane_id IS ?2 ",
        "AND deleted_at IS NULL ORDER BY position, id"
    ))
    .bind(column_id)
    .bind(lane_id)
    .fetch_all(conn)
    .await?)
}

/// Ids de todos os cartões de uma coluna (lixeira inclusive), na ordem.
pub async fn column_card_ids(
    conn: &mut SqliteConnection,
    column_id: &str,
) -> CoreResult<Vec<(String, Option<String>)>> {
    let rows = sqlx::query(
        "SELECT id, lane_id FROM plot_cards WHERE column_id = ?1 ORDER BY position, id",
    )
    .bind(column_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| Ok((row.try_get("id")?, row.try_get("lane_id")?)))
        .collect()
}

pub async fn place_card(
    conn: &mut SqliteConnection,
    id: &str,
    column_id: &str,
    lane_id: Option<&str>,
    position: u32,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE plot_cards SET column_id = ?2, lane_id = ?3, position = ?4 WHERE id = ?1 ",
        "AND (column_id <> ?2 OR lane_id IS NOT ?3 OR position <> ?4)"
    ))
    .bind(id)
    .bind(column_id)
    .bind(lane_id)
    .bind(i64::from(position))
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_card_node(
    conn: &mut SqliteConnection,
    id: &str,
    node_id: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE plot_cards SET node_id = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(node_id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

/// Troca as fichas do cartão. As que estão na lixeira continuam gravadas.
pub async fn set_card_entities(
    conn: &mut SqliteConnection,
    card_id: &str,
    entity_ids: &[String],
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "DELETE FROM card_entities WHERE card_id = ?1 AND entity_id IN ",
        "(SELECT id FROM entities WHERE deleted_at IS NULL)"
    ))
    .bind(card_id)
    .execute(&mut *conn)
    .await?;
    for (position, entity_id) in entity_ids.iter().enumerate() {
        sqlx::query(concat!(
            "INSERT INTO card_entities (card_id, entity_id, position, created_at) ",
            "VALUES (?1, ?2, ?3, ?4) ON CONFLICT (card_id, entity_id) DO UPDATE SET ",
            "position = excluded.position"
        ))
        .bind(card_id)
        .bind(entity_id)
        .bind(i64::try_from(position).unwrap_or(i64::MAX))
        .bind(now)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// Troca as linhas do cartão. As que estão na lixeira continuam gravadas.
pub async fn set_card_threads(
    conn: &mut SqliteConnection,
    card_id: &str,
    thread_ids: &[String],
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "DELETE FROM card_threads WHERE card_id = ?1 AND thread_id IN ",
        "(SELECT id FROM plot_threads WHERE deleted_at IS NULL)"
    ))
    .bind(card_id)
    .execute(&mut *conn)
    .await?;
    for (position, thread_id) in thread_ids.iter().enumerate() {
        sqlx::query(concat!(
            "INSERT INTO card_threads (card_id, thread_id, position, created_at) ",
            "VALUES (?1, ?2, ?3, ?4) ON CONFLICT (card_id, thread_id) DO UPDATE SET ",
            "position = excluded.position"
        ))
        .bind(card_id)
        .bind(thread_id)
        .bind(i64::try_from(position).unwrap_or(i64::MAX))
        .bind(now)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

pub async fn set_card_deleted(
    conn: &mut SqliteConnection,
    id: &str,
    deleted_at: Option<&str>,
) -> CoreResult<()> {
    sqlx::query("UPDATE plot_cards SET deleted_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(deleted_at)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_card(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM plot_cards WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

// ---------------------------------------------------------------- lixeira

pub async fn trash(conn: &mut SqliteConnection) -> CoreResult<Vec<PlotTrashItem>> {
    let rows = sqlx::query(concat!(
        "SELECT 'thread' AS kind, id, name AS title, NULL AS board_name, deleted_at ",
        "FROM plot_threads WHERE deleted_at IS NOT NULL ",
        "UNION ALL SELECT 'board', id, name, NULL, deleted_at FROM boards ",
        "WHERE deleted_at IS NOT NULL ",
        "UNION ALL SELECT 'card', c.id, c.title, bo.name, c.deleted_at FROM plot_cards c ",
        "JOIN boards bo ON bo.id = c.board_id WHERE c.deleted_at IS NOT NULL ",
        "AND bo.deleted_at IS NULL ",
        "UNION ALL SELECT 'arc', id, name, NULL, deleted_at FROM arcs WHERE deleted_at IS NOT NULL ",
        "ORDER BY deleted_at DESC, id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            let kind: String = row.try_get("kind")?;
            Ok(PlotTrashItem {
                kind: PlotTrashKind::from_db(&kind).ok_or_else(|| stored_invalid("trash kind"))?,
                id: row.try_get("id")?,
                title: row.try_get("title")?,
                board_name: row.try_get("board_name")?,
                deleted_at: row.try_get("deleted_at")?,
            })
        })
        .collect()
}

// --------------------------------------------------------------- histórico

fn change_from_row(row: &SqliteRow) -> CoreResult<PlotChange> {
    let target: String = row.try_get("target_kind")?;
    Ok(PlotChange {
        id: row.try_get("id")?,
        target: PlotTarget::from_db(&target).ok_or_else(|| stored_invalid("change target"))?,
        target_id: row.try_get("target_id")?,
        field: row.try_get("field")?,
        old_value: optional_json(row, "old_value")?,
        new_value: optional_json(row, "new_value")?,
        changed_at: row.try_get("changed_at")?,
    })
}

macro_rules! change_select {
    () => {
        "SELECT id, target_kind, target_id, field, old_value, new_value, changed_at FROM plot_changes "
    };
}

/// Alterações do item, da mais recente à mais antiga.
pub async fn changes(
    conn: &mut SqliteConnection,
    target: PlotTarget,
    target_id: &str,
) -> CoreResult<Vec<PlotChange>> {
    let rows = sqlx::query(concat!(
        change_select!(),
        "WHERE target_kind = ?1 AND target_id = ?2 ORDER BY changed_at DESC, id DESC"
    ))
    .bind(target.as_db())
    .bind(target_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(change_from_row).collect()
}

pub async fn find_change(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<PlotChange>> {
    let row = sqlx::query(concat!(change_select!(), "WHERE id = ?1"))
        .bind(id)
        .fetch_optional(conn)
        .await?;
    row.as_ref().map(change_from_row).transpose()
}

pub async fn last_change(
    conn: &mut SqliteConnection,
    target: PlotTarget,
    target_id: &str,
    field: &str,
) -> CoreResult<Option<PlotChange>> {
    let row = sqlx::query(concat!(
        change_select!(),
        "WHERE target_kind = ?1 AND target_id = ?2 AND field = ?3 ",
        "ORDER BY changed_at DESC, id DESC LIMIT 1"
    ))
    .bind(target.as_db())
    .bind(target_id)
    .bind(field)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(change_from_row).transpose()
}

pub async fn insert_change(conn: &mut SqliteConnection, change: &PlotChange) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO plot_changes (id, target_kind, target_id, field, old_value, new_value, ",
        "changed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"
    ))
    .bind(&change.id)
    .bind(change.target.as_db())
    .bind(&change.target_id)
    .bind(&change.field)
    .bind(change.old_value.as_ref().map(Value::to_string))
    .bind(change.new_value.as_ref().map(Value::to_string))
    .bind(&change.changed_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn extend_change(
    conn: &mut SqliteConnection,
    id: &str,
    new_value: Option<&Value>,
    changed_at: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE plot_changes SET new_value = ?2, changed_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(new_value.map(Value::to_string))
        .bind(changed_at)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_change(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM plot_changes WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Apaga as alterações do campo mais antigas que `cutoff`, mas sempre guarda
/// as `keep` mais recentes.
pub async fn prune_changes(
    conn: &mut SqliteConnection,
    target: PlotTarget,
    target_id: &str,
    field: &str,
    cutoff: &str,
    keep: u32,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "DELETE FROM plot_changes WHERE target_kind = ?1 AND target_id = ?2 AND field = ?3 ",
        "AND changed_at < ?4 AND id NOT IN (SELECT id FROM plot_changes WHERE target_kind = ?1 ",
        "AND target_id = ?2 AND field = ?3 ORDER BY changed_at DESC, id DESC LIMIT ?5)"
    ))
    .bind(target.as_db())
    .bind(target_id)
    .bind(field)
    .bind(cutoff)
    .bind(i64::from(keep))
    .execute(conn)
    .await?;
    Ok(())
}
