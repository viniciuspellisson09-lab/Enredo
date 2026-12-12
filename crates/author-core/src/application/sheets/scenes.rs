//! Participação das fichas nos capítulos e cenas (FASE 2, etapa 2.7).
//!
//! A ligação é manual e mora em `node_entities`, a mesma tabela que liga
//! acontecimentos a capítulos e cenas desde a etapa 2.5: um acontecimento
//! ligado a uma cena aparece em "Nesta cena", e vice-versa. As sugestões são
//! as fichas cujo nome ou apelido aparece no texto salvo da cena, como
//! palavra inteira, sem diferença de maiúsculas nem de acentos; nada é ligado
//! sozinho.

use std::collections::HashSet;

use sqlx::SqliteConnection;

use super::{Sheets, live_entity, now};
use crate::domain::project_search::{Appearance, Mentions, SceneCast, plain_text};
use crate::domain::sheet::EntitySummary;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::relationship_store;
use crate::infrastructure::sheet_store::{self, EntityRecord};
use crate::infrastructure::timeline_store;

async fn live_node(conn: &mut SqliteConnection, node_id: &str) -> CoreResult<()> {
    if relationship_store::is_live_node(conn, node_id).await? {
        Ok(())
    } else {
        Err(CoreError::not_found("node", node_id))
    }
}

async fn scene_text(conn: &mut SqliteConnection, node_id: &str) -> CoreResult<String> {
    let content: Option<String> =
        sqlx::query_scalar("SELECT content FROM documents WHERE node_id = ?1")
            .bind(node_id)
            .fetch_optional(conn)
            .await?;
    let Some(content) = content else {
        return Ok(String::new());
    };
    let value = serde_json::from_str(&content).map_err(|_| {
        CoreError::Database(sqlx::Error::Decode("stored document is invalid".into()))
    })?;
    Ok(plain_text(&value))
}

async fn cast(conn: &mut SqliteConnection, node_id: &str) -> CoreResult<SceneCast> {
    let linked_ids: HashSet<String> =
        sqlx::query_scalar("SELECT entity_id FROM node_entities WHERE node_id = ?1")
            .bind(node_id)
            .fetch_all(&mut *conn)
            .await?
            .into_iter()
            .collect();
    let text = Mentions::new(&scene_text(conn, node_id).await?);
    let entities: Vec<EntitySummary> = sheet_store::all_live_entities(conn)
        .await?
        .into_iter()
        .map(EntityRecord::summary)
        .collect();
    let (linked, others): (Vec<EntitySummary>, Vec<EntitySummary>) = entities
        .into_iter()
        .partition(|entity| linked_ids.contains(&entity.id));
    let suggested = others
        .into_iter()
        .filter(|entity| {
            std::iter::once(&entity.name)
                .chain(&entity.aliases)
                .any(|name| text.contains(name))
        })
        .collect();
    Ok(SceneCast {
        node_id: node_id.to_owned(),
        linked,
        suggested,
        cards: crate::infrastructure::plot_store::scene_cards(conn, node_id).await?,
    })
}

impl Sheets {
    /// Fichas ligadas ao capítulo ou cena e as sugeridas pelo texto salvo.
    pub async fn scene_cast(&self, node_id: &str) -> CoreResult<SceneCast> {
        let mut tx = self.read().await?;
        live_node(&mut tx, node_id).await?;
        cast(&mut tx, node_id).await
    }

    /// Liga uma ficha ao capítulo ou cena (ligar de novo não muda nada).
    pub async fn link_scene(&self, node_id: &str, entity_id: &str) -> CoreResult<SceneCast> {
        let mut tx = self.write().await?;
        live_node(&mut tx, node_id).await?;
        live_entity(&mut tx, entity_id).await?;
        timeline_store::link_node(&mut tx, entity_id, node_id, &now()).await?;
        let cast = cast(&mut tx, node_id).await?;
        tx.commit().await?;
        Ok(cast)
    }

    pub async fn unlink_scene(&self, node_id: &str, entity_id: &str) -> CoreResult<SceneCast> {
        let mut tx = self.write().await?;
        live_node(&mut tx, node_id).await?;
        timeline_store::unlink_node(&mut tx, entity_id, node_id).await?;
        let cast = cast(&mut tx, node_id).await?;
        tx.commit().await?;
        Ok(cast)
    }

    /// Capítulos e cenas em que a ficha aparece, na ordem do manuscrito (os
    /// que estão na lixeira ficam de fora e voltam com a restauração).
    pub async fn appearances(&self, entity_id: &str) -> CoreResult<Vec<Appearance>> {
        let mut tx = self.read().await?;
        live_entity(&mut tx, entity_id).await?;
        let linked: HashSet<String> = timeline_store::linked_nodes(&mut tx, entity_id)
            .await?
            .into_iter()
            .collect();
        Ok(relationship_store::node_outline(&mut tx)
            .await?
            .into_iter()
            .filter(|node| linked.contains(&node.id))
            .map(|node| Appearance {
                node_id: node.id,
                node_kind: node.kind,
                title: node.title,
                book_id: node.book_id,
                book_title: node.book_title,
            })
            .collect())
    }
}
