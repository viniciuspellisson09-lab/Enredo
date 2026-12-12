//! SQL das relações: tipos, relações, pontos da evolução e marcos.

use std::collections::HashMap;

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::manuscript::NodeKind;
use crate::domain::relationship::{
    AnchorKind, PointDetails, RelatedEntity, RelationshipAnchor, RelationshipDetails,
    RelationshipDirection, RelationshipPoint, RelationshipType,
};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::manuscript_store::count;

fn stored_invalid(what: &str) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(
        format!("stored {what} is invalid").into(),
    ))
}

fn intensity(row: &SqliteRow, column: &str) -> CoreResult<Option<u8>> {
    let value: Option<i64> = row.try_get(column)?;
    value
        .map(|value| u8::try_from(value).map_err(|_| stored_invalid(column)))
        .transpose()
}

fn node_kind(text: &str) -> CoreResult<NodeKind> {
    NodeKind::ALL
        .into_iter()
        .find(|kind| kind.as_str() == text)
        .ok_or_else(|| stored_invalid("node kind"))
}

// ------------------------------------------------------------------ tipos

macro_rules! type_columns {
    () => {
        concat!(
            "t.id, t.name, t.built_in_key, t.directed, t.forward_label, t.reverse_label, ",
            "t.position, t.hidden_at, (SELECT count(*) FROM relationships r ",
            "JOIN entities s ON s.id = r.source_id JOIN entities g ON g.id = r.target_id ",
            "WHERE r.type_id = t.id AND s.deleted_at IS NULL AND g.deleted_at IS NULL) ",
            "AS relationship_count"
        )
    };
}

fn type_from_row(row: &SqliteRow) -> CoreResult<RelationshipType> {
    let directed: i64 = row.try_get("directed")?;
    let hidden_at: Option<String> = row.try_get("hidden_at")?;
    Ok(RelationshipType {
        id: row.try_get("id")?,
        name: row.try_get("name")?,
        built_in_key: row.try_get("built_in_key")?,
        directed: directed == 1,
        forward_label: row.try_get("forward_label")?,
        reverse_label: row.try_get("reverse_label")?,
        position: count(row, "position")?,
        hidden: hidden_at.is_some(),
        relationship_count: count(row, "relationship_count")?,
    })
}

pub async fn relationship_types(conn: &mut SqliteConnection) -> CoreResult<Vec<RelationshipType>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        type_columns!(),
        " FROM relationship_types t ORDER BY t.position, t.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter().map(type_from_row).collect()
}

pub async fn find_relationship_type(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<RelationshipType>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        type_columns!(),
        " FROM relationship_types t WHERE t.id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(type_from_row).transpose()
}

pub async fn next_type_position(conn: &mut SqliteConnection) -> CoreResult<u32> {
    let next: i64 =
        sqlx::query_scalar("SELECT coalesce(max(position) + 1, 0) FROM relationship_types")
            .fetch_one(conn)
            .await?;
    u32::try_from(next).map_err(|_| stored_invalid("position"))
}

pub struct TypeWrite<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub directed: bool,
    pub forward_label: &'a str,
    pub reverse_label: Option<&'a str>,
    pub position: u32,
    pub now: &'a str,
}

pub async fn insert_relationship_type(
    conn: &mut SqliteConnection,
    new: &TypeWrite<'_>,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO relationship_types (id, name, directed, forward_label, reverse_label, ",
        "position, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)"
    ))
    .bind(new.id)
    .bind(new.name)
    .bind(i64::from(new.directed))
    .bind(new.forward_label)
    .bind(new.reverse_label)
    .bind(i64::from(new.position))
    .bind(new.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_relationship_type(
    conn: &mut SqliteConnection,
    id: &str,
    name: &str,
    forward_label: &str,
    reverse_label: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE relationship_types SET name = ?2, forward_label = ?3, reverse_label = ?4, ",
        "updated_at = ?5 WHERE id = ?1"
    ))
    .bind(id)
    .bind(name)
    .bind(forward_label)
    .bind(reverse_label)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_relationship_type_hidden(
    conn: &mut SqliteConnection,
    id: &str,
    hidden: bool,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE relationship_types SET hidden_at = CASE WHEN ?2 THEN ?3 ELSE NULL END, ",
        "updated_at = ?3 WHERE id = ?1"
    ))
    .bind(id)
    .bind(hidden)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

/// Relações do tipo, inclusive as de fichas na lixeira.
pub async fn relationship_type_total(conn: &mut SqliteConnection, id: &str) -> CoreResult<u32> {
    let total: i64 = sqlx::query_scalar("SELECT count(*) FROM relationships WHERE type_id = ?1")
        .bind(id)
        .fetch_one(conn)
        .await?;
    u32::try_from(total).map_err(|_| stored_invalid("count"))
}

pub async fn delete_relationship_type(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM relationship_types WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

// ---------------------------------------------------------------- relações

pub struct RelationshipRecord {
    pub id: String,
    pub type_id: String,
    pub source_id: String,
    pub target_id: String,
}

pub async fn find_relationship(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<RelationshipRecord>> {
    let row =
        sqlx::query("SELECT id, type_id, source_id, target_id FROM relationships WHERE id = ?1")
            .bind(id)
            .fetch_optional(conn)
            .await?;
    row.map(|row| {
        Ok(RelationshipRecord {
            id: row.try_get("id")?,
            type_id: row.try_get("type_id")?,
            source_id: row.try_get("source_id")?,
            target_id: row.try_get("target_id")?,
        })
    })
    .transpose()
}

pub struct RelationshipWrite<'a> {
    pub id: &'a str,
    pub type_id: &'a str,
    pub source_id: &'a str,
    pub target_id: &'a str,
    pub state: &'a str,
    pub intensity: Option<u8>,
    pub now: &'a str,
}

pub async fn insert_relationship(
    conn: &mut SqliteConnection,
    new: &RelationshipWrite<'_>,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO relationships (id, type_id, source_id, target_id, state, intensity, ",
        "created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)"
    ))
    .bind(new.id)
    .bind(new.type_id)
    .bind(new.source_id)
    .bind(new.target_id)
    .bind(new.state)
    .bind(new.intensity.map(i64::from))
    .bind(new.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_relationship(
    conn: &mut SqliteConnection,
    id: &str,
    details: &RelationshipDetails,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE relationships SET description = ?2, history = ?3, intensity = ?4, state = ?5, ",
        "updated_at = ?6 WHERE id = ?1"
    ))
    .bind(id)
    .bind(&details.description)
    .bind(&details.history)
    .bind(details.intensity.map(i64::from))
    .bind(&details.state)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn touch_relationship(
    conn: &mut SqliteConnection,
    id: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE relationships SET updated_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_relationship(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM relationships WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Uma relação da ficha, sem os pontos.
pub struct RelationshipRow {
    pub id: String,
    pub type_id: String,
    pub direction: RelationshipDirection,
    pub other: RelatedEntity,
    pub description: String,
    pub history: String,
    pub intensity: Option<u8>,
    pub state: String,
    pub updated_at: String,
}

/// Relações da ficha cuja outra ficha está fora da lixeira, pela ordem dos
/// tipos e pelo nome da outra ficha.
pub async fn relationships_of(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<Vec<RelationshipRow>> {
    let rows = sqlx::query(concat!(
        "SELECT r.id, r.type_id, r.source_id, r.description, r.history, r.intensity, r.state, ",
        "r.updated_at, o.id AS other_id, o.name AS other_name, o.category_id AS other_category ",
        "FROM relationships r JOIN relationship_types t ON t.id = r.type_id ",
        "JOIN entities o ON o.id = CASE WHEN r.source_id = ?1 THEN r.target_id ELSE r.source_id END ",
        "WHERE (r.source_id = ?1 OR r.target_id = ?1) AND o.deleted_at IS NULL ",
        "ORDER BY t.position, o.name COLLATE NOCASE, r.created_at, r.id"
    ))
    .bind(entity_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            let source: String = row.try_get("source_id")?;
            Ok(RelationshipRow {
                id: row.try_get("id")?,
                type_id: row.try_get("type_id")?,
                direction: if source == entity_id {
                    RelationshipDirection::Outgoing
                } else {
                    RelationshipDirection::Incoming
                },
                other: RelatedEntity {
                    id: row.try_get("other_id")?,
                    name: row.try_get("other_name")?,
                    category_id: row.try_get("other_category")?,
                },
                description: row.try_get("description")?,
                history: row.try_get("history")?,
                intensity: intensity(row, "intensity")?,
                state: row.try_get("state")?,
                updated_at: row.try_get("updated_at")?,
            })
        })
        .collect()
}

// ------------------------------------------------------------------ pontos

fn anchor_from_point_row(row: &SqliteRow) -> CoreResult<Option<RelationshipAnchor>> {
    let event_id: Option<String> = row.try_get("event_id")?;
    if let Some(id) = event_id {
        return Ok(Some(RelationshipAnchor {
            kind: AnchorKind::Event,
            id,
            label: row.try_get("event_name")?,
            group: row.try_get("event_group")?,
            node_kind: None,
            book_id: None,
        }));
    }
    let node_id: Option<String> = row.try_get("node_id")?;
    if let Some(id) = node_id {
        let kind: String = row.try_get("node_kind")?;
        return Ok(Some(RelationshipAnchor {
            kind: AnchorKind::Node,
            id,
            label: row.try_get("node_title")?,
            group: row.try_get("book_title")?,
            node_kind: Some(node_kind(&kind)?),
            book_id: row.try_get("book_id")?,
        }));
    }
    Ok(None)
}

/// Pontos de todas as relações da ficha, agrupados pela relação e na ordem.
pub async fn points_of(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<HashMap<String, Vec<RelationshipPoint>>> {
    let rows = sqlx::query(concat!(
        "SELECT p.id, p.relationship_id, p.event_id, p.node_id, p.state, p.intensity, p.note, ",
        "e.name AS event_name, c.name AS event_group, n.title AS node_title, n.kind AS node_kind, ",
        "b.title AS book_title, b.id AS book_id FROM relationship_points p ",
        "LEFT JOIN entities e ON e.id = p.event_id LEFT JOIN categories c ON c.id = e.category_id ",
        "LEFT JOIN manuscript_nodes n ON n.id = p.node_id LEFT JOIN books b ON b.id = n.book_id ",
        "WHERE p.relationship_id IN ",
        "(SELECT id FROM relationships WHERE source_id = ?1 OR target_id = ?1) ",
        "ORDER BY p.relationship_id, p.position, p.id"
    ))
    .bind(entity_id)
    .fetch_all(conn)
    .await?;
    let mut points: HashMap<String, Vec<RelationshipPoint>> = HashMap::new();
    for row in &rows {
        let relationship: String = row.try_get("relationship_id")?;
        points
            .entry(relationship)
            .or_default()
            .push(RelationshipPoint {
                id: row.try_get("id")?,
                anchor: anchor_from_point_row(row)?,
                state: row.try_get("state")?,
                intensity: intensity(row, "intensity")?,
                note: row.try_get("note")?,
            });
    }
    Ok(points)
}

/// Relação a que o ponto pertence.
pub async fn point_relationship(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<String>> {
    Ok(
        sqlx::query_scalar("SELECT relationship_id FROM relationship_points WHERE id = ?1")
            .bind(id)
            .fetch_optional(conn)
            .await?,
    )
}

pub async fn point_ids(
    conn: &mut SqliteConnection,
    relationship_id: &str,
) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(
        "SELECT id FROM relationship_points WHERE relationship_id = ?1 ORDER BY position, id",
    )
    .bind(relationship_id)
    .fetch_all(conn)
    .await?)
}

pub async fn insert_point(
    conn: &mut SqliteConnection,
    id: &str,
    relationship_id: &str,
    position: u32,
    point: &PointDetails,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO relationship_points (id, relationship_id, position, event_id, node_id, ",
        "state, intensity, note, created_at, updated_at) ",
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)"
    ))
    .bind(id)
    .bind(relationship_id)
    .bind(i64::from(position))
    .bind(&point.event_id)
    .bind(&point.node_id)
    .bind(&point.state)
    .bind(point.intensity.map(i64::from))
    .bind(&point.note)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_point(
    conn: &mut SqliteConnection,
    id: &str,
    point: &PointDetails,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE relationship_points SET event_id = ?2, node_id = ?3, state = ?4, ",
        "intensity = ?5, note = ?6, updated_at = ?7 WHERE id = ?1"
    ))
    .bind(id)
    .bind(&point.event_id)
    .bind(&point.node_id)
    .bind(&point.state)
    .bind(point.intensity.map(i64::from))
    .bind(&point.note)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_point_position(
    conn: &mut SqliteConnection,
    id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query("UPDATE relationship_points SET position = ?2 WHERE id = ?1")
        .bind(id)
        .bind(i64::from(position))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_point(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM relationship_points WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

// ------------------------------------------------------------------ marcos

/// Acontecimentos fora da lixeira, pelo nome.
pub async fn event_anchors(conn: &mut SqliteConnection) -> CoreResult<Vec<RelationshipAnchor>> {
    let rows = sqlx::query(concat!(
        "SELECT e.id, e.name, c.name AS category_name FROM entities e ",
        "JOIN categories c ON c.id = e.category_id ",
        "WHERE c.built_in_key = 'event' AND e.deleted_at IS NULL ",
        "ORDER BY e.name COLLATE NOCASE, e.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(RelationshipAnchor {
                kind: AnchorKind::Event,
                id: row.try_get("id")?,
                label: row.try_get("name")?,
                group: row.try_get("category_name")?,
                node_kind: None,
                book_id: None,
            })
        })
        .collect()
}

pub async fn is_live_event(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let found: Option<i64> = sqlx::query_scalar(concat!(
        "SELECT 1 FROM entities e JOIN categories c ON c.id = e.category_id ",
        "WHERE e.id = ?1 AND c.built_in_key = 'event' AND e.deleted_at IS NULL"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    Ok(found.is_some())
}

/// Um capítulo ou cena fora da lixeira, com o livro.
pub struct OutlineNode {
    pub id: String,
    pub kind: NodeKind,
    pub title: String,
    pub book_id: String,
    pub book_title: String,
}

/// Capítulos e cenas fora da lixeira, livro a livro, na ordem da estrutura
/// (as partes ficam de fora).
pub async fn node_outline(conn: &mut SqliteConnection) -> CoreResult<Vec<OutlineNode>> {
    let rows = sqlx::query(concat!(
        "SELECT n.id, n.parent_id, n.kind, n.title, n.book_id, b.title AS book_title ",
        "FROM manuscript_nodes n JOIN books b ON b.id = n.book_id ",
        "WHERE n.deleted_at IS NULL AND b.deleted_at IS NULL ",
        "ORDER BY b.position, b.id, n.position, n.id"
    ))
    .fetch_all(conn)
    .await?;
    let mut books: Vec<String> = Vec::new();
    let mut children: HashMap<(String, Option<String>), Vec<OutlineNode>> = HashMap::new();
    for row in &rows {
        let book: String = row.try_get("book_id")?;
        let parent: Option<String> = row.try_get("parent_id")?;
        let kind: String = row.try_get("kind")?;
        if !books.contains(&book) {
            books.push(book.clone());
        }
        children
            .entry((book.clone(), parent))
            .or_default()
            .push(OutlineNode {
                id: row.try_get("id")?,
                kind: node_kind(&kind)?,
                title: row.try_get("title")?,
                book_id: book,
                book_title: row.try_get("book_title")?,
            });
    }
    let mut outline = Vec::new();
    for book in books {
        let mut stack: Vec<OutlineNode> = children
            .remove(&(book.clone(), None))
            .unwrap_or_default()
            .into_iter()
            .rev()
            .collect();
        while let Some(node) = stack.pop() {
            if let Some(kids) = children.remove(&(book.clone(), Some(node.id.clone()))) {
                stack.extend(kids.into_iter().rev());
            }
            if node.kind != NodeKind::Part {
                outline.push(node);
            }
        }
    }
    Ok(outline)
}

/// Capítulos e cenas fora da lixeira, como marcos, na ordem da estrutura.
pub async fn node_anchors(conn: &mut SqliteConnection) -> CoreResult<Vec<RelationshipAnchor>> {
    Ok(node_outline(conn)
        .await?
        .into_iter()
        .map(|node| RelationshipAnchor {
            kind: AnchorKind::Node,
            id: node.id,
            label: node.title,
            group: node.book_title,
            node_kind: Some(node.kind),
            book_id: Some(node.book_id),
        })
        .collect())
}

pub async fn is_live_node(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let found: Option<i64> = sqlx::query_scalar(concat!(
        "SELECT 1 FROM manuscript_nodes n JOIN books b ON b.id = n.book_id ",
        "WHERE n.id = ?1 AND n.kind <> 'part' AND n.deleted_at IS NULL AND b.deleted_at IS NULL"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    Ok(found.is_some())
}
