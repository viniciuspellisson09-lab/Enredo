//! SQL dos arcos narrativos (FASE 3, etapa 3.4).
//!
//! Um arco à vista está fora da lixeira e o assunto dele (ficha ou linha)
//! também. Um ponto à vista tem a marca (cena, cartão ou acontecimento) fora da
//! lixeira, ou nenhuma. A ordem do livro é calculada pelo núcleo.

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::plot::{ArcCard, ArcRef, ArcSummary, PlotEntity, PlotScene};
use crate::error::CoreResult;
use crate::infrastructure::manuscript_store::count;
use crate::infrastructure::plot_store::{
    entity_from_row, scene_from_row, stored_invalid, thread_ref_from_row,
};

/// Junções dos pontos com as marcas deles (só as fora da lixeira).
macro_rules! point_joins {
    () => {
        concat!(
            "LEFT JOIN manuscript_nodes n ON n.id = p.node_id AND n.kind = 'scene' ",
            "AND n.deleted_at IS NULL ",
            "LEFT JOIN books nb ON nb.id = n.book_id AND nb.deleted_at IS NULL ",
            "LEFT JOIN plot_cards c ON c.id = p.card_id AND c.deleted_at IS NULL ",
            "LEFT JOIN boards bo ON bo.id = c.board_id AND bo.deleted_at IS NULL ",
            "LEFT JOIN manuscript_nodes cn ON cn.id = c.node_id AND cn.kind = 'scene' ",
            "AND cn.deleted_at IS NULL ",
            "LEFT JOIN books cb ON cb.id = cn.book_id AND cb.deleted_at IS NULL ",
            "LEFT JOIN entities ev ON ev.id = p.event_id AND ev.deleted_at IS NULL "
        )
    };
}

/// O ponto aparece: a marca dele, se tem, está fora da lixeira.
macro_rules! point_visible {
    () => {
        concat!(
            "(p.node_id IS NULL OR nb.id IS NOT NULL) ",
            "AND (p.card_id IS NULL OR bo.id IS NOT NULL) ",
            "AND (p.event_id IS NULL OR ev.id IS NOT NULL)"
        )
    };
}

macro_rules! arc_columns {
    () => {
        concat!(
            "a.id, a.name, a.description, a.position, a.deleted_at, a.created_at, a.updated_at, ",
            "a.entity_id AS raw_entity_id, a.thread_id AS raw_thread_id, ",
            "e.id AS entity_id, e.name AS entity_name, e.category_id AS entity_category_id, ",
            "t.id AS thread_id, t.name AS thread_name, t.kind AS thread_kind, ",
            "t.tone AS thread_tone, ",
            "(SELECT COUNT(*) FROM arc_points p ",
            point_joins!(),
            "WHERE p.arc_id = a.id AND ",
            point_visible!(),
            ") AS point_count ",
            "FROM arcs a LEFT JOIN entities e ON e.id = a.entity_id AND e.deleted_at IS NULL ",
            "LEFT JOIN plot_threads t ON t.id = a.thread_id AND t.deleted_at IS NULL "
        )
    };
}

/// O arco aparece: fora da lixeira, com o assunto (se ainda há um) também.
macro_rules! arc_visible {
    () => {
        concat!(
            "a.deleted_at IS NULL AND (a.entity_id IS NULL OR e.id IS NOT NULL) ",
            "AND (a.thread_id IS NULL OR t.id IS NOT NULL)"
        )
    };
}

#[derive(Debug, Clone)]
pub struct ArcRecord {
    pub summary: ArcSummary,
    pub deleted_at: Option<String>,
    /// O assunto está na lixeira (o arco some com ele).
    pub subject_hidden: bool,
}

fn arc_from_row(row: &SqliteRow) -> CoreResult<ArcRecord> {
    let raw_entity: Option<String> = row.try_get("raw_entity_id")?;
    let raw_thread: Option<String> = row.try_get("raw_thread_id")?;
    let entity_id: Option<String> = row.try_get("entity_id")?;
    let thread_id: Option<String> = row.try_get("thread_id")?;
    Ok(ArcRecord {
        subject_hidden: (raw_entity.is_some() && entity_id.is_none())
            || (raw_thread.is_some() && thread_id.is_none()),
        summary: ArcSummary {
            id: row.try_get("id")?,
            name: row.try_get("name")?,
            description: row.try_get("description")?,
            entity: match entity_id {
                Some(_) => Some(entity_from_row(row, "entity_")?),
                None => None,
            },
            thread: match thread_id {
                Some(_) => Some(thread_ref_from_row(row)?),
                None => None,
            },
            position: count(row, "position")?,
            point_count: count(row, "point_count")?,
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
        },
        deleted_at: row.try_get("deleted_at")?,
    })
}

pub async fn live_arcs(conn: &mut SqliteConnection) -> CoreResult<Vec<ArcSummary>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        arc_columns!(),
        "WHERE ",
        arc_visible!(),
        " ORDER BY a.position, a.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| arc_from_row(row).map(|record| record.summary))
        .collect()
}

/// Arcos à vista de uma ficha: os dela e os das linhas que contam o arco dela.
pub async fn entity_arcs(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<Vec<ArcSummary>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        arc_columns!(),
        "WHERE ",
        arc_visible!(),
        " AND (a.entity_id = ?1 OR t.entity_id = ?1) ORDER BY a.position, a.id"
    ))
    .bind(entity_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| arc_from_row(row).map(|record| record.summary))
        .collect()
}

/// Arcos à vista de uma linha.
pub async fn thread_arcs(conn: &mut SqliteConnection, thread_id: &str) -> CoreResult<Vec<ArcRef>> {
    let rows = sqlx::query(
        "SELECT id, name FROM arcs WHERE thread_id = ?1 AND deleted_at IS NULL ORDER BY position, id",
    )
    .bind(thread_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(ArcRef {
                id: row.try_get("id")?,
                name: row.try_get("name")?,
            })
        })
        .collect()
}

pub async fn find_arc(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<ArcRecord>> {
    let row = sqlx::query(concat!("SELECT ", arc_columns!(), "WHERE a.id = ?1"))
        .bind(id)
        .fetch_optional(conn)
        .await?;
    row.as_ref().map(arc_from_row).transpose()
}

/// Ids dos arcos fora da lixeira (também os de assunto na lixeira), na ordem.
pub async fn arc_ids(conn: &mut SqliteConnection) -> CoreResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT id FROM arcs WHERE deleted_at IS NULL ORDER BY position, id")
            .fetch_all(conn)
            .await?,
    )
}

pub struct ArcWrite<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub description: &'a str,
    pub entity_id: Option<&'a str>,
    pub thread_id: Option<&'a str>,
    pub now: &'a str,
}

pub async fn insert_arc(
    conn: &mut SqliteConnection,
    arc: &ArcWrite<'_>,
    position: u32,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO arcs (id, name, description, entity_id, thread_id, position, created_at, ",
        "updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)"
    ))
    .bind(arc.id)
    .bind(arc.name)
    .bind(arc.description)
    .bind(arc.entity_id)
    .bind(arc.thread_id)
    .bind(i64::from(position))
    .bind(arc.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_arc(conn: &mut SqliteConnection, arc: &ArcWrite<'_>) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE arcs SET name = ?2, description = ?3, entity_id = ?4, thread_id = ?5, ",
        "updated_at = ?6 WHERE id = ?1"
    ))
    .bind(arc.id)
    .bind(arc.name)
    .bind(arc.description)
    .bind(arc.entity_id)
    .bind(arc.thread_id)
    .bind(arc.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn touch_arc(conn: &mut SqliteConnection, id: &str, now: &str) -> CoreResult<()> {
    sqlx::query("UPDATE arcs SET updated_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_arc_position(
    conn: &mut SqliteConnection,
    id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query("UPDATE arcs SET position = ?2 WHERE id = ?1 AND position <> ?2")
        .bind(id)
        .bind(i64::from(position))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_arc_deleted(
    conn: &mut SqliteConnection,
    id: &str,
    deleted_at: Option<&str>,
) -> CoreResult<()> {
    sqlx::query("UPDATE arcs SET deleted_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(deleted_at)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_arc(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM arcs WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

// ---------------------------------------------------------------- pontos

/// Um ponto à vista, com a cena que dá a ordem do livro (a da marca ou a do
/// cartão), se houver.
#[derive(Debug, Clone)]
pub struct PointRecord {
    pub id: String,
    pub state: String,
    pub tension: u8,
    pub note: String,
    pub scene: Option<PlotScene>,
    pub card: Option<ArcCard>,
    pub event: Option<PlotEntity>,
    pub created_at: String,
    pub updated_at: String,
}

impl PointRecord {
    pub fn book_scene(&self) -> Option<&str> {
        self.scene
            .as_ref()
            .or_else(|| self.card.as_ref().and_then(|card| card.scene.as_ref()))
            .map(|scene| scene.id.as_str())
    }
}

fn point_from_row(row: &SqliteRow) -> CoreResult<PointRecord> {
    let tension: i64 = row.try_get("tension")?;
    let scene_book: Option<String> = row.try_get("scene_book_id")?;
    let card_board: Option<String> = row.try_get("card_board_id")?;
    let card_scene_book: Option<String> = row.try_get("card_scene_book_id")?;
    let event: Option<String> = row.try_get("event_live_id")?;
    Ok(PointRecord {
        id: row.try_get("id")?,
        state: row.try_get("state")?,
        tension: u8::try_from(tension).map_err(|_| stored_invalid("tension"))?,
        note: row.try_get("note")?,
        scene: match scene_book {
            Some(_) => Some(scene_from_row(row)?),
            None => None,
        },
        card: match card_board {
            Some(board_id) => Some(ArcCard {
                id: row.try_get("card_live_id")?,
                title: row.try_get("card_title")?,
                board_id,
                board_name: row.try_get("card_board_name")?,
                scene: match card_scene_book {
                    Some(book_id) => Some(PlotScene {
                        id: row.try_get("card_scene_id")?,
                        title: row.try_get("card_scene_title")?,
                        book_id,
                        book_title: row.try_get("card_scene_book_title")?,
                    }),
                    None => None,
                },
            }),
            None => None,
        },
        event: match event {
            Some(id) => Some(PlotEntity {
                id,
                name: row.try_get("event_name")?,
                category_id: row.try_get("event_category_id")?,
            }),
            None => None,
        },
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
    })
}

/// Pontos à vista do arco, na ordem do autor.
pub async fn points(conn: &mut SqliteConnection, arc_id: &str) -> CoreResult<Vec<PointRecord>> {
    let rows = sqlx::query(concat!(
        "SELECT p.id, p.state, p.tension, p.note, p.created_at, p.updated_at, ",
        "n.id AS scene_id, n.title AS scene_title, nb.id AS scene_book_id, ",
        "nb.title AS scene_book_title, c.id AS card_live_id, c.title AS card_title, ",
        "bo.id AS card_board_id, bo.name AS card_board_name, cn.id AS card_scene_id, ",
        "cn.title AS card_scene_title, cb.id AS card_scene_book_id, ",
        "cb.title AS card_scene_book_title, ev.id AS event_live_id, ev.name AS event_name, ",
        "ev.category_id AS event_category_id FROM arc_points p ",
        point_joins!(),
        "WHERE p.arc_id = ?1 AND ",
        point_visible!(),
        " ORDER BY p.position, p.id"
    ))
    .bind(arc_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(point_from_row).collect()
}

/// Ids de todos os pontos do arco (também os escondidos), na ordem do autor.
pub async fn point_ids(conn: &mut SqliteConnection, arc_id: &str) -> CoreResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT id FROM arc_points WHERE arc_id = ?1 ORDER BY position, id")
            .bind(arc_id)
            .fetch_all(conn)
            .await?,
    )
}

/// O arco do ponto e os campos gravados (state, tension, note).
pub async fn find_point(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(String, String, String)>> {
    let row = sqlx::query("SELECT arc_id, state, note FROM arc_points WHERE id = ?1")
        .bind(id)
        .fetch_optional(conn)
        .await?;
    row.map(|row| {
        Ok((
            row.try_get("arc_id")?,
            row.try_get("state")?,
            row.try_get("note")?,
        ))
    })
    .transpose()
}

pub struct PointWrite<'a> {
    pub id: &'a str,
    pub state: &'a str,
    pub tension: u8,
    pub note: &'a str,
    pub node_id: Option<&'a str>,
    pub card_id: Option<&'a str>,
    pub event_id: Option<&'a str>,
    pub now: &'a str,
}

pub async fn insert_point(
    conn: &mut SqliteConnection,
    arc_id: &str,
    point: &PointWrite<'_>,
    position: u32,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO arc_points (id, arc_id, position, state, tension, note, node_id, card_id, ",
        "event_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)"
    ))
    .bind(point.id)
    .bind(arc_id)
    .bind(i64::from(position))
    .bind(point.state)
    .bind(i64::from(point.tension))
    .bind(point.note)
    .bind(point.node_id)
    .bind(point.card_id)
    .bind(point.event_id)
    .bind(point.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_point(conn: &mut SqliteConnection, point: &PointWrite<'_>) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE arc_points SET state = ?2, tension = ?3, note = ?4, node_id = ?5, card_id = ?6, ",
        "event_id = ?7, updated_at = ?8 WHERE id = ?1"
    ))
    .bind(point.id)
    .bind(point.state)
    .bind(i64::from(point.tension))
    .bind(point.note)
    .bind(point.node_id)
    .bind(point.card_id)
    .bind(point.event_id)
    .bind(point.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_point_position(
    conn: &mut SqliteConnection,
    id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query("UPDATE arc_points SET position = ?2 WHERE id = ?1 AND position <> ?2")
        .bind(id)
        .bind(i64::from(position))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_point(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM arc_points WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Posição no manuscrito de cada cena fora da lixeira (livros na ordem da
/// Biblioteca, depois partes, capítulos e cenas).
pub async fn scene_order(conn: &mut SqliteConnection) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(concat!(
        "SELECT s.id FROM manuscript_nodes s JOIN books b ON b.id = s.book_id ",
        "LEFT JOIN manuscript_nodes c ON c.id = s.parent_id ",
        "LEFT JOIN manuscript_nodes p ON p.id = c.parent_id ",
        "WHERE s.kind = 'scene' AND s.deleted_at IS NULL AND b.deleted_at IS NULL ",
        "ORDER BY b.position, COALESCE(p.position, c.position), ",
        "CASE WHEN p.id IS NULL THEN 0 ELSE 1 END, c.position, s.position, s.id"
    ))
    .fetch_all(conn)
    .await?)
}

/// O acontecimento (ficha da categoria Acontecimento), se existe fora da lixeira.
pub async fn live_event(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let found: Option<i64> = sqlx::query_scalar(concat!(
        "SELECT 1 FROM entities e JOIN categories c ON c.id = e.category_id ",
        "WHERE e.id = ?1 AND e.deleted_at IS NULL AND c.built_in_key = 'event'"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    Ok(found.is_some())
}
