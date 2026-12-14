//! SQL do mapa de relações: o que entra no mapa e os mapas salvos.

use std::collections::HashMap;

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::relationship_map::{
    EntityAt, MapEdge, MapPin, MapQuery, PointAt, SavedMapSummary,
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

// --------------------------------------------------------------- o mapa

/// Fichas fora da lixeira, pelo nome.
pub async fn live_entities(conn: &mut SqliteConnection) -> CoreResult<Vec<EntityAt>> {
    let rows = sqlx::query(concat!(
        "SELECT id, name, category_id FROM entities WHERE deleted_at IS NULL ",
        "ORDER BY name COLLATE NOCASE, id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(EntityAt {
                id: row.try_get("id")?,
                name: row.try_get("name")?,
                category_id: row.try_get("category_id")?,
            })
        })
        .collect()
}

/// Relações entre fichas fora da lixeira, na ordem em que foram criadas.
pub async fn live_relationships(conn: &mut SqliteConnection) -> CoreResult<Vec<MapEdge>> {
    let rows = sqlx::query(concat!(
        "SELECT r.id, r.type_id, r.source_id, r.target_id, r.state, r.intensity ",
        "FROM relationships r JOIN entities s ON s.id = r.source_id ",
        "JOIN entities g ON g.id = r.target_id ",
        "WHERE s.deleted_at IS NULL AND g.deleted_at IS NULL ORDER BY r.created_at, r.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(MapEdge {
                id: row.try_get("id")?,
                type_id: row.try_get("type_id")?,
                source_id: row.try_get("source_id")?,
                target_id: row.try_get("target_id")?,
                state: row.try_get("state")?,
                intensity: intensity(row, "intensity")?,
            })
        })
        .collect()
}

/// A evolução de todas as relações, na ordem do autor, com o lugar do marco
/// no manuscrito (`order` dá o índice de cada capítulo ou cena vivo).
pub async fn evolutions(
    conn: &mut SqliteConnection,
    order: &HashMap<String, usize>,
) -> CoreResult<HashMap<String, Vec<PointAt>>> {
    let rows = sqlx::query(concat!(
        "SELECT relationship_id, node_id, state, intensity FROM relationship_points ",
        "ORDER BY relationship_id, position, id"
    ))
    .fetch_all(conn)
    .await?;
    let mut points: HashMap<String, Vec<PointAt>> = HashMap::new();
    for row in &rows {
        let relationship: String = row.try_get("relationship_id")?;
        let node: Option<String> = row.try_get("node_id")?;
        points.entry(relationship).or_default().push(PointAt {
            order: node.and_then(|id| order.get(&id).copied()),
            state: row.try_get("state")?,
            intensity: intensity(row, "intensity")?,
        });
    }
    Ok(points)
}

// ------------------------------------------------------ mapas salvos

pub async fn saved_maps(conn: &mut SqliteConnection) -> CoreResult<Vec<SavedMapSummary>> {
    let rows = sqlx::query(concat!(
        "SELECT id, name, position, updated_at FROM relationship_maps ",
        "ORDER BY position, created_at, id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(SavedMapSummary {
                id: row.try_get("id")?,
                name: row.try_get("name")?,
                position: count(row, "position")?,
                updated_at: row.try_get("updated_at")?,
            })
        })
        .collect()
}

pub struct MapRecord {
    pub id: String,
    pub name: String,
    pub query: MapQuery,
    pub updated_at: String,
}

pub async fn find_map(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<MapRecord>> {
    let Some(row) = sqlx::query(concat!(
        "SELECT id, name, center_entity_id, distance, until_node_id, updated_at ",
        "FROM relationship_maps WHERE id = ?1"
    ))
    .bind(id)
    .fetch_optional(&mut *conn)
    .await?
    else {
        return Ok(None);
    };
    let distance: i64 = row.try_get("distance")?;
    let category_ids: Vec<String> = sqlx::query_scalar(concat!(
        "SELECT m.category_id FROM relationship_map_categories m ",
        "JOIN categories c ON c.id = m.category_id WHERE m.map_id = ?1 ORDER BY c.position, c.id"
    ))
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
    let type_ids: Vec<String> = sqlx::query_scalar(concat!(
        "SELECT m.type_id FROM relationship_map_types m ",
        "JOIN relationship_types t ON t.id = m.type_id WHERE m.map_id = ?1 ORDER BY t.position, t.id"
    ))
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
    Ok(Some(MapRecord {
        id: row.try_get("id")?,
        name: row.try_get("name")?,
        query: MapQuery {
            center_id: row.try_get("center_entity_id")?,
            distance: u8::try_from(distance).map_err(|_| stored_invalid("distance"))?,
            category_ids,
            type_ids,
            until_node_id: row.try_get("until_node_id")?,
        },
        updated_at: row.try_get("updated_at")?,
    }))
}

/// Posições fixadas de fichas fora da lixeira.
pub async fn pins(conn: &mut SqliteConnection, map_id: &str) -> CoreResult<Vec<MapPin>> {
    let rows = sqlx::query(concat!(
        "SELECT p.entity_id, p.x, p.y FROM relationship_map_pins p ",
        "JOIN entities e ON e.id = p.entity_id ",
        "WHERE p.map_id = ?1 AND e.deleted_at IS NULL ORDER BY p.entity_id"
    ))
    .bind(map_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(MapPin {
                entity_id: row.try_get("entity_id")?,
                x: row.try_get("x")?,
                y: row.try_get("y")?,
            })
        })
        .collect()
}

pub async fn next_map_position(conn: &mut SqliteConnection) -> CoreResult<u32> {
    let next: i64 =
        sqlx::query_scalar("SELECT COALESCE(MAX(position) + 1, 0) FROM relationship_maps")
            .fetch_one(conn)
            .await?;
    u32::try_from(next).map_err(|_| stored_invalid("position"))
}

pub struct MapWrite<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub query: &'a MapQuery,
    pub now: &'a str,
}

pub async fn insert_map(
    conn: &mut SqliteConnection,
    map: &MapWrite<'_>,
    position: u32,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO relationship_maps (id, name, center_entity_id, distance, until_node_id, ",
        "position, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)"
    ))
    .bind(map.id)
    .bind(map.name)
    .bind(map.query.center_id.as_deref())
    .bind(i64::from(map.query.distance))
    .bind(map.query.until_node_id.as_deref())
    .bind(i64::from(position))
    .bind(map.now)
    .execute(&mut *conn)
    .await?;
    set_filters(conn, map.id, map.query).await
}

pub async fn update_map(conn: &mut SqliteConnection, map: &MapWrite<'_>) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE relationship_maps SET name = ?2, center_entity_id = ?3, distance = ?4, ",
        "until_node_id = ?5, updated_at = ?6 WHERE id = ?1"
    ))
    .bind(map.id)
    .bind(map.name)
    .bind(map.query.center_id.as_deref())
    .bind(i64::from(map.query.distance))
    .bind(map.query.until_node_id.as_deref())
    .bind(map.now)
    .execute(&mut *conn)
    .await?;
    set_filters(conn, map.id, map.query).await
}

async fn set_filters(conn: &mut SqliteConnection, id: &str, query: &MapQuery) -> CoreResult<()> {
    sqlx::query("DELETE FROM relationship_map_categories WHERE map_id = ?1")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    sqlx::query("DELETE FROM relationship_map_types WHERE map_id = ?1")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    for category in &query.category_ids {
        sqlx::query(
            "INSERT INTO relationship_map_categories (map_id, category_id) VALUES (?1, ?2)",
        )
        .bind(id)
        .bind(category)
        .execute(&mut *conn)
        .await?;
    }
    for type_id in &query.type_ids {
        sqlx::query("INSERT INTO relationship_map_types (map_id, type_id) VALUES (?1, ?2)")
            .bind(id)
            .bind(type_id)
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

pub async fn touch_map(conn: &mut SqliteConnection, id: &str, now: &str) -> CoreResult<()> {
    sqlx::query("UPDATE relationship_maps SET updated_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_pin(conn: &mut SqliteConnection, map_id: &str, pin: &MapPin) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO relationship_map_pins (map_id, entity_id, x, y) VALUES (?1, ?2, ?3, ?4) ",
        "ON CONFLICT (map_id, entity_id) DO UPDATE SET x = excluded.x, y = excluded.y"
    ))
    .bind(map_id)
    .bind(&pin.entity_id)
    .bind(pin.x)
    .bind(pin.y)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn remove_pin(
    conn: &mut SqliteConnection,
    map_id: &str,
    entity_id: &str,
) -> CoreResult<()> {
    sqlx::query("DELETE FROM relationship_map_pins WHERE map_id = ?1 AND entity_id = ?2")
        .bind(map_id)
        .bind(entity_id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_map(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM relationship_maps WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn category_exists(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let found: Option<i64> = sqlx::query_scalar("SELECT 1 FROM categories WHERE id = ?1")
        .bind(id)
        .fetch_optional(conn)
        .await?;
    Ok(found.is_some())
}

pub async fn type_exists(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let found: Option<i64> = sqlx::query_scalar("SELECT 1 FROM relationship_types WHERE id = ?1")
        .bind(id)
        .fetch_optional(conn)
        .await?;
    Ok(found.is_some())
}
