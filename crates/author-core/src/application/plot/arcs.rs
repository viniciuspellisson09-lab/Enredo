//! Arcos narrativos (etapa 3.4): a trajetória de uma ficha ou de uma linha,
//! ponto a ponto, com estado, tensão de 1 a 5 e nota.
//!
//! Os pontos marcados por uma cena (direto ou por um cartão que aponta para
//! uma) seguem a ordem do livro; os outros ficam onde o autor os pôs. A ordem
//! é calculada a cada leitura, então mover cenas no manuscrito ou no
//! Storyboard reordena os arcos sem gravar nada neles.

use std::collections::HashMap;

use sqlx::SqliteConnection;

use super::{
    Plot, check_entity, insert_at, invalid, live_card, live_scene, live_thread, now, position_of,
    record_text,
};
use crate::domain::id::new_id;
use crate::domain::plot::{
    ARC_POINTS_MAX, ArcFields, ArcMark, ArcMarkKind, ArcPoint, ArcPointFields, ArcSummary, PlotArc,
    PlotTarget, in_book_order, validated_arc, validated_point,
};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::arc_store::{self as arcs, ArcRecord, ArcWrite, PointWrite};

impl Plot {
    /// Arcos à vista, na ordem do autor.
    pub async fn arcs(&self) -> CoreResult<Vec<ArcSummary>> {
        let mut tx = self.read().await?;
        arcs::live_arcs(&mut tx).await
    }

    pub async fn arc(&self, id: &str) -> CoreResult<PlotArc> {
        let mut tx = self.read().await?;
        full_arc(&mut tx, id).await
    }

    /// Arcos de uma ficha: os dela e os das linhas que contam o arco dela.
    pub async fn entity_arcs(&self, entity_id: &str) -> CoreResult<Vec<ArcSummary>> {
        let mut tx = self.read().await?;
        arcs::entity_arcs(&mut tx, entity_id).await
    }

    pub async fn create_arc(&self, fields: &ArcFields) -> CoreResult<PlotArc> {
        let fields = validated_arc(fields)?;
        let id = new_id();
        let mut tx = self.write().await?;
        check_subject(&mut tx, &fields).await?;
        let position = position_of(arcs::arc_ids(&mut tx).await?.len());
        arcs::insert_arc(&mut tx, &write_of(&id, &fields, &now()), position).await?;
        let arc = full_arc(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(arc)
    }

    pub async fn update_arc(&self, id: &str, fields: &ArcFields) -> CoreResult<PlotArc> {
        let fields = validated_arc(fields)?;
        let now = now();
        let mut tx = self.write().await?;
        let old = live_arc(&mut tx, id).await?.summary;
        check_subject(&mut tx, &fields).await?;
        record_text(
            &mut tx,
            PlotTarget::Arc,
            id,
            "name",
            &old.name,
            &fields.name,
            &now,
        )
        .await?;
        record_text(
            &mut tx,
            PlotTarget::Arc,
            id,
            "description",
            &old.description,
            &fields.description,
            &now,
        )
        .await?;
        let unchanged = old.name == fields.name
            && old.description == fields.description
            && old.entity.as_ref().map(|entity| entity.id.as_str()) == fields.entity_id.as_deref()
            && old.thread.as_ref().map(|thread| thread.id.as_str()) == fields.thread_id.as_deref();
        if !unchanged {
            arcs::update_arc(&mut tx, &write_of(id, &fields, &now)).await?;
        }
        let arc = full_arc(&mut tx, id).await?;
        tx.commit().await?;
        Ok(arc)
    }

    pub async fn move_arc(&self, id: &str, index: u32) -> CoreResult<Vec<ArcSummary>> {
        let mut tx = self.write().await?;
        live_arc(&mut tx, id).await?;
        // A ordem conta só os arcos à vista; os de assunto na lixeira vão para o fim.
        let visible: Vec<String> = arcs::live_arcs(&mut tx)
            .await?
            .into_iter()
            .map(|arc| arc.id)
            .collect();
        let mut order: Vec<String> = visible
            .iter()
            .filter(|other| *other != id)
            .cloned()
            .collect();
        insert_at(&mut order, id, index);
        for hidden in arcs::arc_ids(&mut tx).await? {
            if !order.contains(&hidden) {
                order.push(hidden);
            }
        }
        for (position, arc) in order.iter().enumerate() {
            arcs::set_arc_position(&mut tx, arc, position_of(position)).await?;
        }
        let list = arcs::live_arcs(&mut tx).await?;
        tx.commit().await?;
        Ok(list)
    }

    /// Manda o arco para a lixeira, com os pontos.
    pub async fn delete_arc(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        live_arc(&mut tx, id).await?;
        arcs::set_arc_deleted(&mut tx, id, Some(&now())).await?;
        renumber_arcs(&mut tx).await?;
        tx.commit().await?;
        Ok(())
    }

    pub async fn restore_arc(&self, id: &str) -> CoreResult<PlotArc> {
        let mut tx = self.write().await?;
        trashed_arc(&mut tx, id).await?;
        let position = position_of(arcs::arc_ids(&mut tx).await?.len());
        arcs::set_arc_position(&mut tx, id, position).await?;
        arcs::set_arc_deleted(&mut tx, id, None).await?;
        let arc = full_arc(&mut tx, id).await?;
        tx.commit().await?;
        Ok(arc)
    }

    pub async fn purge_arc(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        trashed_arc(&mut tx, id).await?;
        arcs::delete_arc(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }

    /// Acrescenta um ponto na posição `index` da ordem que o autor vê (no fim
    /// se não vier). Um ponto com cena vai, de todo modo, para o lugar da cena.
    pub async fn add_point(
        &self,
        arc_id: &str,
        fields: &ArcPointFields,
        index: Option<u32>,
    ) -> CoreResult<PlotArc> {
        let fields = validated_point(fields)?;
        let id = new_id();
        let now = now();
        let mut tx = self.write().await?;
        live_arc(&mut tx, arc_id).await?;
        if arcs::point_ids(&mut tx, arc_id).await?.len() >= ARC_POINTS_MAX {
            return Err(invalid("points", "has more than 200 points"));
        }
        check_mark(&mut tx, fields.mark.as_ref()).await?;
        let mut order = shown_order(&mut tx, arc_id).await?;
        arcs::insert_point(&mut tx, arc_id, &point_write(&id, &fields, &now), 0).await?;
        insert_at(&mut order, &id, index.unwrap_or(u32::MAX));
        save_order(&mut tx, arc_id, order).await?;
        arcs::touch_arc(&mut tx, arc_id, &now).await?;
        let arc = full_arc(&mut tx, arc_id).await?;
        tx.commit().await?;
        Ok(arc)
    }

    pub async fn update_point(&self, id: &str, fields: &ArcPointFields) -> CoreResult<PlotArc> {
        let fields = validated_point(fields)?;
        let now = now();
        let mut tx = self.write().await?;
        let (arc_id, state, note) = arcs::find_point(&mut tx, id)
            .await?
            .ok_or_else(|| CoreError::not_found("arc point", id))?;
        live_arc(&mut tx, &arc_id).await?;
        check_mark(&mut tx, fields.mark.as_ref()).await?;
        let target = PlotTarget::ArcPoint;
        record_text(&mut tx, target, id, "state", &state, &fields.state, &now).await?;
        record_text(&mut tx, target, id, "note", &note, &fields.note, &now).await?;
        arcs::update_point(&mut tx, &point_write(id, &fields, &now)).await?;
        arcs::touch_arc(&mut tx, &arc_id, &now).await?;
        let arc = full_arc(&mut tx, &arc_id).await?;
        tx.commit().await?;
        Ok(arc)
    }

    /// Leva o ponto para `index` na ordem que o autor vê. Entre pontos com
    /// cena manda a ordem do livro; mover muda o lugar deles em relação aos
    /// pontos sem cena.
    pub async fn move_point(&self, id: &str, index: u32) -> CoreResult<PlotArc> {
        let mut tx = self.write().await?;
        let (arc_id, _, _) = arcs::find_point(&mut tx, id)
            .await?
            .ok_or_else(|| CoreError::not_found("arc point", id))?;
        live_arc(&mut tx, &arc_id).await?;
        let mut order = shown_order(&mut tx, &arc_id).await?;
        order.retain(|other| other != id);
        insert_at(&mut order, id, index);
        save_order(&mut tx, &arc_id, order).await?;
        arcs::touch_arc(&mut tx, &arc_id, &now()).await?;
        let arc = full_arc(&mut tx, &arc_id).await?;
        tx.commit().await?;
        Ok(arc)
    }

    /// Apaga o ponto (a tela oferece Desfazer, que o acrescenta de novo).
    pub async fn delete_point(&self, id: &str) -> CoreResult<PlotArc> {
        let mut tx = self.write().await?;
        let (arc_id, _, _) = arcs::find_point(&mut tx, id)
            .await?
            .ok_or_else(|| CoreError::not_found("arc point", id))?;
        live_arc(&mut tx, &arc_id).await?;
        arcs::delete_point(&mut tx, id).await?;
        let order = shown_order(&mut tx, &arc_id).await?;
        save_order(&mut tx, &arc_id, order).await?;
        arcs::touch_arc(&mut tx, &arc_id, &now()).await?;
        let arc = full_arc(&mut tx, &arc_id).await?;
        tx.commit().await?;
        Ok(arc)
    }
}

impl Plot {
    /// Um ponto à vista (de um arco à vista).
    pub(super) async fn point(&self, id: &str) -> CoreResult<ArcPoint> {
        let mut tx = self.read().await?;
        let (arc_id, _, _) = arcs::find_point(&mut tx, id)
            .await?
            .ok_or_else(|| CoreError::not_found("arc point", id))?;
        live_arc(&mut tx, &arc_id).await?;
        ordered_points(&mut tx, &arc_id)
            .await?
            .into_iter()
            .find(|point| point.id == id)
            .ok_or_else(|| CoreError::not_found("arc point", id))
    }
}

/// A marca do ponto como o autor a escolheu.
pub(super) fn point_mark(point: &ArcPoint) -> Option<ArcMark> {
    let (kind, id) = if let Some(scene) = &point.scene {
        (ArcMarkKind::Scene, &scene.id)
    } else if let Some(card) = &point.card {
        (ArcMarkKind::Card, &card.id)
    } else if let Some(event) = &point.event {
        (ArcMarkKind::Event, &event.id)
    } else {
        return None;
    };
    Some(ArcMark {
        kind,
        id: id.clone(),
    })
}

fn write_of<'a>(id: &'a str, fields: &'a ArcFields, now: &'a str) -> ArcWrite<'a> {
    ArcWrite {
        id,
        name: &fields.name,
        description: &fields.description,
        entity_id: fields.entity_id.as_deref(),
        thread_id: fields.thread_id.as_deref(),
        now,
    }
}

fn point_write<'a>(id: &'a str, fields: &'a ArcPointFields, now: &'a str) -> PointWrite<'a> {
    let mark = |kind: ArcMarkKind| {
        fields
            .mark
            .as_ref()
            .filter(|mark| mark.kind == kind)
            .map(|mark| mark.id.as_str())
    };
    PointWrite {
        id,
        state: &fields.state,
        tension: fields.tension,
        note: &fields.note,
        node_id: mark(ArcMarkKind::Scene),
        card_id: mark(ArcMarkKind::Card),
        event_id: mark(ArcMarkKind::Event),
        now,
    }
}

/// A ficha ou a linha do arco existe e está fora da lixeira.
async fn check_subject(conn: &mut SqliteConnection, fields: &ArcFields) -> CoreResult<()> {
    check_entity(conn, fields.entity_id.as_deref()).await?;
    if let Some(thread) = fields.thread_id.as_deref() {
        live_thread(conn, thread).await?;
    }
    Ok(())
}

/// A marca, se vier, existe e está fora da lixeira (o cartão com o quadro;
/// o acontecimento é uma ficha da categoria Acontecimento).
async fn check_mark(conn: &mut SqliteConnection, mark: Option<&ArcMark>) -> CoreResult<()> {
    let Some(mark) = mark else { return Ok(()) };
    match mark.kind {
        ArcMarkKind::Scene => live_scene(conn, &mark.id).await,
        ArcMarkKind::Card => {
            let card = live_card(conn, &mark.id).await?;
            super::live_board(conn, &card.card.board_id)
                .await
                .map(|_| ())
        }
        ArcMarkKind::Event => {
            if arcs::live_event(conn, &mark.id).await? {
                Ok(())
            } else {
                Err(CoreError::not_found("event", &mark.id))
            }
        }
    }
}

async fn live_arc(conn: &mut SqliteConnection, id: &str) -> CoreResult<ArcRecord> {
    arcs::find_arc(conn, id)
        .await?
        .filter(|arc| arc.deleted_at.is_none() && !arc.subject_hidden)
        .ok_or_else(|| CoreError::not_found("arc", id))
}

async fn trashed_arc(conn: &mut SqliteConnection, id: &str) -> CoreResult<ArcRecord> {
    arcs::find_arc(conn, id)
        .await?
        .filter(|arc| arc.deleted_at.is_some())
        .ok_or_else(|| CoreError::not_found("trashed arc", id))
}

async fn renumber_arcs(conn: &mut SqliteConnection) -> CoreResult<()> {
    let order = arcs::arc_ids(conn).await?;
    for (position, arc) in order.iter().enumerate() {
        arcs::set_arc_position(conn, arc, position_of(position)).await?;
    }
    Ok(())
}

/// Ids dos pontos à vista, na ordem que o autor vê (a do livro).
async fn shown_order(conn: &mut SqliteConnection, arc_id: &str) -> CoreResult<Vec<String>> {
    Ok(ordered_points(conn, arc_id)
        .await?
        .into_iter()
        .map(|point| point.id)
        .collect())
}

/// Grava a ordem: os pontos à vista como vieram, os escondidos no fim.
async fn save_order(
    conn: &mut SqliteConnection,
    arc_id: &str,
    mut order: Vec<String>,
) -> CoreResult<()> {
    for hidden in arcs::point_ids(conn, arc_id).await? {
        if !order.contains(&hidden) {
            order.push(hidden);
        }
    }
    for (position, point) in order.iter().enumerate() {
        arcs::set_point_position(conn, point, position_of(position)).await?;
    }
    Ok(())
}

async fn ordered_points(conn: &mut SqliteConnection, arc_id: &str) -> CoreResult<Vec<ArcPoint>> {
    let points = arcs::points(conn, arc_id).await?;
    let book: HashMap<String, usize> = if points.iter().any(|point| point.book_scene().is_some()) {
        arcs::scene_order(conn)
            .await?
            .into_iter()
            .enumerate()
            .map(|(index, id)| (id, index))
            .collect()
    } else {
        HashMap::new()
    };
    let ordered = in_book_order(points, |point| {
        point
            .book_scene()
            .and_then(|scene| book.get(scene).copied())
    });
    Ok(ordered
        .into_iter()
        .map(|point| ArcPoint {
            in_book_order: point.book_scene().is_some(),
            id: point.id,
            state: point.state,
            tension: point.tension,
            note: point.note,
            scene: point.scene,
            card: point.card,
            event: point.event,
            created_at: point.created_at,
            updated_at: point.updated_at,
        })
        .collect())
}

async fn full_arc(conn: &mut SqliteConnection, id: &str) -> CoreResult<PlotArc> {
    let summary = live_arc(conn, id).await?.summary;
    Ok(PlotArc {
        summary,
        points: ordered_points(conn, id).await?,
    })
}
