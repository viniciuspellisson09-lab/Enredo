//! Mapa de relações (FASE 3, etapa 3.5).
//!
//! O mapa é calculado a cada pedido a partir das fichas e relações vivas; os
//! mapas salvos guardam só filtros e posições fixadas. Fichas na lixeira somem
//! do mapa e voltam com elas.

use std::collections::{HashMap, HashSet};

use sqlx::SqliteConnection;

use super::{Sheets, live_entity, now};
use crate::domain::id::new_id;
use crate::domain::manuscript::NodeKind;
use crate::domain::relationship_map::{
    MapChapter, MapPin, MapQuery, RelationshipGraph, SavedMap, SavedMapSummary, Until, graph,
    state_until, validated_map_name, validated_pin, validated_query,
};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::map_store::{self as store, MapRecord, MapWrite};
use crate::infrastructure::relationship_store::node_outline;

impl Sheets {
    /// O mapa pedido. Ficha central na lixeira ou inexistente vale como mapa
    /// geral; capítulo inexistente vale como "sem recorte".
    pub async fn relationship_graph(&self, query: MapQuery) -> CoreResult<RelationshipGraph> {
        let query = validated_query(&query)?;
        let mut tx = self.read().await?;
        let all = store::live_entities(&mut tx).await?;
        let center = query
            .center_id
            .as_deref()
            .filter(|id| all.iter().any(|entity| entity.id == *id))
            .map(str::to_owned);
        let categories: HashSet<&str> = query.category_ids.iter().map(String::as_str).collect();
        let entities: Vec<_> = all
            .into_iter()
            .filter(|entity| {
                categories.is_empty()
                    || categories.contains(entity.category_id.as_str())
                    || center.as_deref() == Some(entity.id.as_str())
            })
            .collect();
        let ids: HashSet<&str> = entities.iter().map(|entity| entity.id.as_str()).collect();
        let types: HashSet<&str> = query.type_ids.iter().map(String::as_str).collect();
        let mut edges: Vec<_> = store::live_relationships(&mut tx)
            .await?
            .into_iter()
            .filter(|edge| {
                (types.is_empty() || types.contains(edge.type_id.as_str()))
                    && ids.contains(edge.source_id.as_str())
                    && ids.contains(edge.target_id.as_str())
            })
            .collect();

        let mut not_yet = 0;
        let until = match query.until_node_id.as_deref() {
            Some(id) => chapter_cutoff(&mut tx, id).await?,
            None => None,
        };
        if let Some((_, cutoff, order)) = &until {
            let evolutions = store::evolutions(&mut tx, order).await?;
            edges.retain_mut(|edge| {
                let points = evolutions
                    .get(&edge.id)
                    .map(Vec::as_slice)
                    .unwrap_or_default();
                match state_until(points, *cutoff, &edge.state, edge.intensity) {
                    Until::NotYet => {
                        not_yet += 1;
                        false
                    }
                    Until::Shown { state, intensity } => {
                        edge.state = state;
                        edge.intensity = intensity;
                        true
                    }
                }
            });
        }
        let (nodes, edges, unconnected) = graph(entities, edges, center.as_deref(), query.distance);
        Ok(RelationshipGraph {
            nodes,
            edges,
            center_id: center,
            until: until.map(|(chapter, _, _)| chapter),
            not_yet,
            unconnected,
        })
    }

    // ---------------------------------------------------- mapas salvos

    pub async fn saved_maps(&self) -> CoreResult<Vec<SavedMapSummary>> {
        let mut tx = self.read().await?;
        store::saved_maps(&mut tx).await
    }

    pub async fn saved_map(&self, id: &str) -> CoreResult<SavedMap> {
        let mut tx = self.read().await?;
        full_map(&mut tx, id).await
    }

    /// Salva o mapa com os filtros e as posições fixadas até agora.
    pub async fn create_saved_map(
        &self,
        name: &str,
        query: MapQuery,
        pins: Vec<MapPin>,
    ) -> CoreResult<SavedMap> {
        let name = validated_map_name(name)?;
        let query = validated_query(&query)?;
        let mut tx = self.write().await?;
        check_query(&mut tx, &query).await?;
        let id = new_id();
        let position = store::next_map_position(&mut tx).await?;
        store::insert_map(
            &mut tx,
            &MapWrite {
                id: &id,
                name: &name,
                query: &query,
                now: &now(),
            },
            position,
        )
        .await?;
        for pin in pins {
            live_entity(&mut tx, &pin.entity_id).await?;
            let (x, y) = validated_pin(pin.x, pin.y)?;
            store::set_pin(&mut tx, &id, &MapPin { x, y, ..pin }).await?;
        }
        let map = full_map(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(map)
    }

    pub async fn update_saved_map(
        &self,
        id: &str,
        name: &str,
        query: MapQuery,
    ) -> CoreResult<SavedMap> {
        let name = validated_map_name(name)?;
        let query = validated_query(&query)?;
        let mut tx = self.write().await?;
        existing_map(&mut tx, id).await?;
        check_query(&mut tx, &query).await?;
        store::update_map(
            &mut tx,
            &MapWrite {
                id,
                name: &name,
                query: &query,
                now: &now(),
            },
        )
        .await?;
        let map = full_map(&mut tx, id).await?;
        tx.commit().await?;
        Ok(map)
    }

    /// Fixa (ou move) a ficha num lugar do desenho.
    pub async fn pin_on_map(&self, id: &str, pin: MapPin) -> CoreResult<SavedMap> {
        let (x, y) = validated_pin(pin.x, pin.y)?;
        let mut tx = self.write().await?;
        existing_map(&mut tx, id).await?;
        live_entity(&mut tx, &pin.entity_id).await?;
        store::set_pin(&mut tx, id, &MapPin { x, y, ..pin }).await?;
        store::touch_map(&mut tx, id, &now()).await?;
        let map = full_map(&mut tx, id).await?;
        tx.commit().await?;
        Ok(map)
    }

    /// Solta a ficha: o desenho volta a decidir o lugar dela.
    pub async fn unpin_on_map(&self, id: &str, entity_id: &str) -> CoreResult<SavedMap> {
        let mut tx = self.write().await?;
        existing_map(&mut tx, id).await?;
        store::remove_pin(&mut tx, id, entity_id).await?;
        store::touch_map(&mut tx, id, &now()).await?;
        let map = full_map(&mut tx, id).await?;
        tx.commit().await?;
        Ok(map)
    }

    /// Apaga o mapa salvo de vez; fichas e relações continuam.
    pub async fn delete_saved_map(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        existing_map(&mut tx, id).await?;
        store::delete_map(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }
}

async fn existing_map(conn: &mut SqliteConnection, id: &str) -> CoreResult<MapRecord> {
    store::find_map(conn, id)
        .await?
        .ok_or_else(|| CoreError::not_found("relationship map", id))
}

async fn full_map(conn: &mut SqliteConnection, id: &str) -> CoreResult<SavedMap> {
    let record = existing_map(conn, id).await?;
    let pins = store::pins(conn, id).await?;
    Ok(SavedMap {
        id: record.id,
        name: record.name,
        query: record.query,
        pins,
        updated_at: record.updated_at,
    })
}

/// O que um mapa salvo cita precisa existir: ficha central viva, categorias,
/// tipos e um capítulo fora da lixeira.
async fn check_query(conn: &mut SqliteConnection, query: &MapQuery) -> CoreResult<()> {
    if let Some(center) = &query.center_id {
        live_entity(conn, center).await?;
    }
    for category in &query.category_ids {
        if !store::category_exists(conn, category).await? {
            return Err(CoreError::not_found("category", category));
        }
    }
    for type_id in &query.type_ids {
        if !store::type_exists(conn, type_id).await? {
            return Err(CoreError::not_found("relationship type", type_id));
        }
    }
    if let Some(node) = &query.until_node_id
        && chapter_cutoff(conn, node).await?.is_none()
    {
        return Err(CoreError::not_found("chapter", node));
    }
    Ok(())
}

/// O capítulo do recorte, o último lugar do manuscrito que ele cobre (o
/// próprio capítulo e as cenas dele) e o lugar de cada capítulo e cena vivos,
/// livro a livro. Nulo se o capítulo não existe, está na lixeira ou não é
/// capítulo.
async fn chapter_cutoff(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(MapChapter, usize, HashMap<String, usize>)>> {
    let outline = node_outline(conn).await?;
    let Some(index) = outline
        .iter()
        .position(|node| node.id == id && node.kind == NodeKind::Chapter)
    else {
        return Ok(None);
    };
    let scenes = outline[index + 1..]
        .iter()
        .take_while(|node| node.kind == NodeKind::Scene)
        .count();
    let chapter = &outline[index];
    let found = MapChapter {
        id: chapter.id.clone(),
        title: chapter.title.clone(),
        book_title: chapter.book_title.clone(),
    };
    let order = outline
        .iter()
        .enumerate()
        .map(|(place, node)| (node.id.clone(), place))
        .collect();
    Ok(Some((found, index + scenes, order)))
}

#[cfg(test)]
mod tests;
