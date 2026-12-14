//! Verificação temporal e vistas da régua (FASE 3, etapa 3.6).
//!
//! A verificação junta os avisos da linha do tempo (fim antes do começo,
//! fora do calendário, dois lugares ao mesmo tempo, antes de nascer, depois
//! de morrer) às regras que olham o livro: cenas fora da ordem dos
//! acontecimentos (aviso) e momentos de relação fora de ordem (conflito).
//! Marcar como intencional guarda só a chave e o motivo.

use std::collections::{HashMap, HashSet};

use sqlx::SqliteConnection;

use super::timeline::{TimelineInputs, build_timeline};
use super::{Sheets, now};
use crate::domain::id::new_id;
use crate::domain::manuscript::NodeKind;
use crate::domain::relationship::{AnchorKind, RelatedEntity, RelationshipAnchor};
use crate::domain::text::validated_text;
use crate::domain::timeline::{
    LaneKind, PLACE_CATEGORY_KEYS, TimelineChecks, TimelineView, TimelineViewInput, VIEW_LANES_MAX,
    VIEW_NAME_MAX_CHARS,
};
use crate::domain::timeline_check::{
    PointMark, RelationshipPoints, TimedNode, relationship_out_of_order, scenes_out_of_order,
    validated_reason, with_marks,
};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::relationship_store::node_outline;
use crate::infrastructure::timeline_check_store::{self as checks_store, ViewWrite};
use crate::infrastructure::timeline_store as store;

impl Sheets {
    /// Todos os conflitos e avisos, com as marcas de intencional.
    pub async fn timeline_checks(&self) -> CoreResult<TimelineChecks> {
        let mut tx = self.read().await?;
        current_checks(&mut tx).await
    }

    /// Marca um conflito ou aviso que existe agora como intencional.
    pub async fn ignore_timeline_check(
        &self,
        key: &str,
        reason: &str,
    ) -> CoreResult<TimelineChecks> {
        let reason = validated_reason(reason)?;
        let mut tx = self.write().await?;
        let checks = current_checks(&mut tx).await?;
        let kind = checks
            .checks
            .iter()
            .find(|check| check.warning.key == key)
            .map(|check| check.warning.kind)
            .ok_or_else(|| CoreError::not_found("timeline check", key))?;
        checks_store::ignore_check(&mut tx, key, kind, &reason, &now()).await?;
        let checks = current_checks(&mut tx).await?;
        tx.commit().await?;
        Ok(checks)
    }

    /// Volta a avisar.
    pub async fn restore_timeline_check(&self, key: &str) -> CoreResult<TimelineChecks> {
        let mut tx = self.write().await?;
        if !checks_store::restore_check(&mut tx, key).await? {
            return Err(CoreError::not_found("ignored timeline check", key));
        }
        let checks = current_checks(&mut tx).await?;
        tx.commit().await?;
        Ok(checks)
    }

    // ------------------------------------------------- vistas da régua

    pub async fn timeline_views(&self) -> CoreResult<Vec<TimelineView>> {
        let mut tx = self.read().await?;
        checks_store::views(&mut tx).await
    }

    pub async fn create_timeline_view(&self, input: TimelineViewInput) -> CoreResult<TimelineView> {
        let mut tx = self.write().await?;
        let (name, lanes) = checked_view(&mut tx, &input).await?;
        let id = new_id();
        let position = checks_store::next_view_position(&mut tx).await?;
        let write = ViewWrite {
            id: &id,
            name: &name,
            kind: input.lane_kind,
            lanes: &lanes,
            now: &now(),
        };
        checks_store::insert_view(&mut tx, &write, position).await?;
        let view = view_by_id(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(view)
    }

    pub async fn update_timeline_view(
        &self,
        id: &str,
        input: TimelineViewInput,
    ) -> CoreResult<TimelineView> {
        let mut tx = self.write().await?;
        if !checks_store::view_exists(&mut tx, id).await? {
            return Err(CoreError::not_found("timeline view", id));
        }
        let (name, lanes) = checked_view(&mut tx, &input).await?;
        let write = ViewWrite {
            id,
            name: &name,
            kind: input.lane_kind,
            lanes: &lanes,
            now: &now(),
        };
        checks_store::update_view(&mut tx, &write).await?;
        let view = view_by_id(&mut tx, id).await?;
        tx.commit().await?;
        Ok(view)
    }

    /// Apaga a vista de vez; os acontecimentos continuam.
    pub async fn delete_timeline_view(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        if !checks_store::delete_view(&mut tx, id).await? {
            return Err(CoreError::not_found("timeline view", id));
        }
        tx.commit().await?;
        Ok(())
    }
}

async fn view_by_id(conn: &mut SqliteConnection, id: &str) -> CoreResult<TimelineView> {
    checks_store::views(conn)
        .await?
        .into_iter()
        .find(|view| view.id == id)
        .ok_or_else(|| CoreError::not_found("timeline view", id))
}

fn invalid(field: &'static str, reason: &str) -> CoreError {
    CoreError::Validation {
        field,
        reason: reason.to_owned(),
    }
}

/// Nome e faixas conferidos: sem repetição, até 40, todas do tipo pedido e
/// fora da lixeira.
async fn checked_view(
    conn: &mut SqliteConnection,
    input: &TimelineViewInput,
) -> CoreResult<(String, Vec<String>)> {
    let name = validated_text("name", &input.name, VIEW_NAME_MAX_CHARS, false)?;
    if name.is_empty() {
        return Err(invalid("name", "is empty"));
    }
    let mut lanes: Vec<String> = Vec::new();
    for lane in &input.lane_ids {
        if !lanes.contains(lane) {
            lanes.push(lane.clone());
        }
    }
    if lanes.len() > VIEW_LANES_MAX {
        return Err(invalid("laneIds", "too many lanes"));
    }
    for lane in &lanes {
        let fits = match input.lane_kind {
            LaneKind::Thread => checks_store::is_live_thread(conn, lane).await?,
            LaneKind::Character => checks_store::live_entity_kind(conn, lane)
                .await?
                .is_some_and(|(_, group)| group == "characters"),
            LaneKind::Place => checks_store::live_entity_kind(conn, lane)
                .await?
                .is_some_and(|(key, _)| {
                    key.is_some_and(|key| PLACE_CATEGORY_KEYS.contains(&key.as_str()))
                }),
        };
        if !fits {
            return Err(CoreError::not_found("lane", lane));
        }
    }
    Ok((name, lanes))
}

/// A verificação inteira, lida dentro da transação dada.
async fn current_checks(conn: &mut SqliteConnection) -> CoreResult<TimelineChecks> {
    let calendars = store::calendars(conn).await?;
    let display = calendars
        .iter()
        .find(|calendar| calendar.is_default)
        .or_else(|| calendars.first())
        .ok_or_else(|| CoreError::not_found("calendar", "default"))?;
    let events = store::live_events(conn).await?;
    let names: HashMap<String, RelatedEntity> = events
        .iter()
        .map(|event| {
            (
                event.id.clone(),
                RelatedEntity {
                    id: event.id.clone(),
                    name: event.name.clone(),
                    category_id: event.category_id.clone(),
                },
            )
        })
        .collect();
    let participants = store::all_participants(conn).await?;
    let periods = store::periods(conn).await?;
    let life = store::life_dates(conn).await?;
    let located = store::located_in(conn).await?;
    let built = build_timeline(
        &calendars,
        display,
        events,
        &TimelineInputs {
            participants: &participants,
            life: &life,
            located: &located,
            threads: &HashMap::new(),
        },
        periods,
    );
    let mut warnings = built.warnings;
    let starts = built.starts;

    // Capítulos e cenas na ordem do livro, com o acontecimento mais antigo.
    let outline = node_outline(conn).await?;
    let mut earliest: HashMap<String, i64> = HashMap::new();
    for (node, event) in checks_store::event_nodes(conn).await? {
        if let Some(&start) = starts.get(&event) {
            earliest
                .entry(node)
                .and_modify(|time| *time = (*time).min(start))
                .or_insert(start);
        }
    }
    let anchor = |index: usize| {
        let node = &outline[index];
        RelationshipAnchor {
            kind: AnchorKind::Node,
            id: node.id.clone(),
            label: node.title.clone(),
            group: node.book_title.clone(),
            node_kind: Some(node.kind),
            book_id: Some(node.book_id.clone()),
        }
    };
    let timed: Vec<TimedNode> = (0..outline.len())
        .filter(|&index| matches!(outline[index].kind, NodeKind::Chapter | NodeKind::Scene))
        .map(|index| TimedNode {
            anchor: anchor(index),
            book_id: outline[index].book_id.clone(),
            time: earliest.get(&outline[index].id).copied(),
        })
        .collect();
    warnings.extend(scenes_out_of_order(&timed));

    // Momentos das relações.
    let order: HashMap<&str, usize> = outline
        .iter()
        .enumerate()
        .map(|(index, node)| (node.id.as_str(), index))
        .collect();
    let mut relationships: Vec<RelationshipPoints> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for row in checks_store::relationship_points(conn).await? {
        if seen.insert(row.relationship_id.clone()) {
            relationships.push(RelationshipPoints {
                id: row.relationship_id.clone(),
                source: row.source.clone(),
                target: row.target.clone(),
                points: Vec::new(),
            });
        }
        let mark = if let Some(event) = &row.event_id {
            match (names.get(event), starts.get(event)) {
                (Some(entity), Some(&start)) => PointMark::Event(entity.clone(), start),
                _ => PointMark::None,
            }
        } else if let Some(&index) = row.node_id.as_deref().and_then(|id| order.get(id)) {
            PointMark::Node(anchor(index), index)
        } else {
            PointMark::None
        };
        if let Some(relationship) = relationships
            .iter_mut()
            .rev()
            .find(|relationship| relationship.id == row.relationship_id)
        {
            relationship.points.push((row.point_id, mark));
        }
    }
    for relationship in &relationships {
        warnings.extend(relationship_out_of_order(relationship));
    }

    let ignored = checks_store::ignored_checks(conn).await?;
    Ok(with_marks(warnings, &ignored))
}

#[cfg(test)]
mod tests;
