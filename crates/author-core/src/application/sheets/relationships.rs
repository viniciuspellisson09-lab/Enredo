//! Relações entre fichas (FASE 2, etapa 2.4).
//!
//! Toda mudança numa relação é pedida a partir de uma das fichas dela e
//! devolve a lista de relações dessa ficha, já com a mudança. Relações com
//! uma ficha na lixeira ficam escondidas e voltam com ela; apagar a ficha de
//! vez apaga as relações (pelo banco).

use sqlx::SqliteConnection;

use super::{Sheets, live_entity, now, position_after};
use crate::domain::id::new_id;
use crate::domain::relationship::{
    EntityRelationship, NewRelationship, NewRelationshipType, PointDetails, RelationshipAnchor,
    RelationshipDetails, RelationshipType, RelationshipTypeLabels, STATE_MAX_CHARS,
    validated_details, validated_intensity, validated_point, validated_type_labels,
};
use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::relationship_store::{
    self as store, RelationshipRecord, RelationshipWrite, TypeWrite,
};

impl Sheets {
    // ------------------------------------------------------------- tipos

    /// Todos os tipos, ocultos inclusive, na ordem.
    pub async fn relationship_types(&self) -> CoreResult<Vec<RelationshipType>> {
        let mut tx = self.read().await?;
        store::relationship_types(&mut tx).await
    }

    pub async fn create_relationship_type(
        &self,
        new: NewRelationshipType,
    ) -> CoreResult<RelationshipType> {
        let (name, forward, reverse) = validated_type_labels(
            &new.name,
            new.directed,
            &new.forward_label,
            new.reverse_label.as_deref(),
        )?;
        let mut tx = self.write().await?;
        let id = new_id();
        let position = store::next_type_position(&mut tx).await?;
        store::insert_relationship_type(
            &mut tx,
            &TypeWrite {
                id: &id,
                name: &name,
                directed: new.directed,
                forward_label: &forward,
                reverse_label: reverse.as_deref(),
                position,
                now: &now(),
            },
        )
        .await?;
        let created = existing_type(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(created)
    }

    /// Troca o nome e as frases. A direção do tipo não muda.
    pub async fn update_relationship_type(
        &self,
        id: &str,
        labels: RelationshipTypeLabels,
    ) -> CoreResult<RelationshipType> {
        let mut tx = self.write().await?;
        let current = existing_type(&mut tx, id).await?;
        let (name, forward, reverse) = validated_type_labels(
            &labels.name,
            current.directed,
            &labels.forward_label,
            labels.reverse_label.as_deref(),
        )?;
        store::update_relationship_type(&mut tx, id, &name, &forward, reverse.as_deref(), &now())
            .await?;
        let updated = existing_type(&mut tx, id).await?;
        tx.commit().await?;
        Ok(updated)
    }

    pub async fn set_relationship_type_hidden(
        &self,
        id: &str,
        hidden: bool,
    ) -> CoreResult<RelationshipType> {
        let mut tx = self.write().await?;
        existing_type(&mut tx, id).await?;
        store::set_relationship_type_hidden(&mut tx, id, hidden, &now()).await?;
        let updated = existing_type(&mut tx, id).await?;
        tx.commit().await?;
        Ok(updated)
    }

    /// Exclui um tipo criado pelo autor que nenhuma relação usa (nem de
    /// fichas na lixeira). Os prontos só podem ser ocultados.
    pub async fn delete_relationship_type(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        let current = existing_type(&mut tx, id).await?;
        if current.built_in_key.is_some() {
            return Err(CoreError::Validation {
                field: "relationshipType",
                reason: String::from("a built-in type can be hidden, not deleted"),
            });
        }
        if store::relationship_type_total(&mut tx, id).await? > 0 {
            return Err(CoreError::Validation {
                field: "relationshipType",
                reason: String::from("the type is still in use"),
            });
        }
        store::delete_relationship_type(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }

    // ----------------------------------------------------------- relações

    /// Relações da ficha nos dois sentidos, sem as que dependem de uma
    /// ficha na lixeira.
    pub async fn entity_relationships(
        &self,
        entity_id: &str,
    ) -> CoreResult<Vec<EntityRelationship>> {
        let mut tx = self.read().await?;
        live_entity(&mut tx, entity_id).await?;
        relationships_of(&mut tx, entity_id).await
    }

    /// Cria uma relação entre duas fichas, pedida a partir de uma delas.
    pub async fn create_relationship(
        &self,
        entity_id: &str,
        new: NewRelationship,
    ) -> CoreResult<Vec<EntityRelationship>> {
        if entity_id != new.source_id && entity_id != new.target_id {
            return Err(CoreError::Validation {
                field: "entityId",
                reason: String::from("the sheet must be one side of the relationship"),
            });
        }
        if new.source_id == new.target_id {
            return Err(CoreError::Validation {
                field: "targetId",
                reason: String::from("a sheet cannot relate to itself"),
            });
        }
        let state = validated_text("state", &new.state, STATE_MAX_CHARS, false)?;
        let intensity = validated_intensity(new.intensity)?;
        let mut tx = self.write().await?;
        existing_type(&mut tx, &new.type_id).await?;
        live_entity(&mut tx, &new.source_id).await?;
        live_entity(&mut tx, &new.target_id).await?;
        store::insert_relationship(
            &mut tx,
            &RelationshipWrite {
                id: &new_id(),
                type_id: &new.type_id,
                source_id: &new.source_id,
                target_id: &new.target_id,
                state: &state,
                intensity,
                now: &now(),
            },
        )
        .await?;
        let list = relationships_of(&mut tx, entity_id).await?;
        tx.commit().await?;
        Ok(list)
    }

    pub async fn update_relationship(
        &self,
        entity_id: &str,
        id: &str,
        details: RelationshipDetails,
    ) -> CoreResult<Vec<EntityRelationship>> {
        let details = validated_details(&details)?;
        let mut tx = self.write().await?;
        relationship_seen_from(&mut tx, entity_id, id).await?;
        store::update_relationship(&mut tx, id, &details, &now()).await?;
        let list = relationships_of(&mut tx, entity_id).await?;
        tx.commit().await?;
        Ok(list)
    }

    /// Apaga a relação e a evolução dela. As duas fichas continuam.
    pub async fn delete_relationship(
        &self,
        entity_id: &str,
        id: &str,
    ) -> CoreResult<Vec<EntityRelationship>> {
        let mut tx = self.write().await?;
        relationship_seen_from(&mut tx, entity_id, id).await?;
        store::delete_relationship(&mut tx, id).await?;
        let list = relationships_of(&mut tx, entity_id).await?;
        tx.commit().await?;
        Ok(list)
    }

    // ------------------------------------------------------------ evolução

    /// Acrescenta um ponto no fim da evolução.
    pub async fn add_relationship_point(
        &self,
        entity_id: &str,
        relationship_id: &str,
        point: PointDetails,
    ) -> CoreResult<Vec<EntityRelationship>> {
        let point = validated_point(&point)?;
        let now = now();
        let mut tx = self.write().await?;
        relationship_seen_from(&mut tx, entity_id, relationship_id).await?;
        check_anchor(&mut tx, &point).await?;
        let position = position_after(store::point_ids(&mut tx, relationship_id).await?.len());
        store::insert_point(&mut tx, &new_id(), relationship_id, position, &point, &now).await?;
        store::touch_relationship(&mut tx, relationship_id, &now).await?;
        let list = relationships_of(&mut tx, entity_id).await?;
        tx.commit().await?;
        Ok(list)
    }

    pub async fn update_relationship_point(
        &self,
        entity_id: &str,
        id: &str,
        point: PointDetails,
    ) -> CoreResult<Vec<EntityRelationship>> {
        let point = validated_point(&point)?;
        let now = now();
        let mut tx = self.write().await?;
        let relationship = point_seen_from(&mut tx, entity_id, id).await?;
        check_anchor(&mut tx, &point).await?;
        store::update_point(&mut tx, id, &point, &now).await?;
        store::touch_relationship(&mut tx, &relationship, &now).await?;
        let list = relationships_of(&mut tx, entity_id).await?;
        tx.commit().await?;
        Ok(list)
    }

    pub async fn move_relationship_point(
        &self,
        entity_id: &str,
        id: &str,
        index: u32,
    ) -> CoreResult<Vec<EntityRelationship>> {
        let mut tx = self.write().await?;
        let relationship = point_seen_from(&mut tx, entity_id, id).await?;
        let mut order = store::point_ids(&mut tx, &relationship).await?;
        order.retain(|other| other != id);
        super::insert_at(&mut order, id, index);
        for (position, point) in order.iter().enumerate() {
            store::set_point_position(&mut tx, point, position_after(position)).await?;
        }
        store::touch_relationship(&mut tx, &relationship, &now()).await?;
        let list = relationships_of(&mut tx, entity_id).await?;
        tx.commit().await?;
        Ok(list)
    }

    pub async fn remove_relationship_point(
        &self,
        entity_id: &str,
        id: &str,
    ) -> CoreResult<Vec<EntityRelationship>> {
        let mut tx = self.write().await?;
        let relationship = point_seen_from(&mut tx, entity_id, id).await?;
        store::delete_point(&mut tx, id).await?;
        let order = store::point_ids(&mut tx, &relationship).await?;
        for (position, point) in order.iter().enumerate() {
            store::set_point_position(&mut tx, point, position_after(position)).await?;
        }
        store::touch_relationship(&mut tx, &relationship, &now()).await?;
        let list = relationships_of(&mut tx, entity_id).await?;
        tx.commit().await?;
        Ok(list)
    }

    /// Marcos possíveis para os pontos: acontecimentos, depois capítulos e
    /// cenas de cada livro, na ordem.
    pub async fn relationship_anchors(&self) -> CoreResult<Vec<RelationshipAnchor>> {
        let mut tx = self.read().await?;
        let mut anchors = store::event_anchors(&mut tx).await?;
        anchors.extend(store::node_anchors(&mut tx).await?);
        Ok(anchors)
    }
}

async fn existing_type(conn: &mut SqliteConnection, id: &str) -> CoreResult<RelationshipType> {
    store::find_relationship_type(conn, id)
        .await?
        .ok_or_else(|| CoreError::not_found("relationship type", id))
}

/// A relação, se a ficha for um dos lados e as duas fichas estiverem fora
/// da lixeira.
async fn relationship_seen_from(
    conn: &mut SqliteConnection,
    entity_id: &str,
    id: &str,
) -> CoreResult<RelationshipRecord> {
    let missing = || CoreError::not_found("relationship", id);
    let record = store::find_relationship(conn, id)
        .await?
        .filter(|record| record.source_id == entity_id || record.target_id == entity_id)
        .ok_or_else(missing)?;
    live_entity(conn, &record.source_id)
        .await
        .map_err(|_| missing())?;
    live_entity(conn, &record.target_id)
        .await
        .map_err(|_| missing())?;
    Ok(record)
}

/// A relação do ponto, se ela for vista da ficha.
async fn point_seen_from(
    conn: &mut SqliteConnection,
    entity_id: &str,
    id: &str,
) -> CoreResult<String> {
    let relationship = store::point_relationship(conn, id)
        .await?
        .ok_or_else(|| CoreError::not_found("relationship point", id))?;
    relationship_seen_from(conn, entity_id, &relationship)
        .await
        .map_err(|_| CoreError::not_found("relationship point", id))?;
    Ok(relationship)
}

/// O marco precisa ser um acontecimento ou um capítulo ou cena fora da lixeira.
async fn check_anchor(conn: &mut SqliteConnection, point: &PointDetails) -> CoreResult<()> {
    if let Some(event) = &point.event_id
        && !store::is_live_event(conn, event).await?
    {
        return Err(CoreError::not_found("event", event));
    }
    if let Some(node) = &point.node_id
        && !store::is_live_node(conn, node).await?
    {
        return Err(CoreError::not_found("node", node));
    }
    Ok(())
}

async fn relationships_of(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<Vec<EntityRelationship>> {
    let rows = store::relationships_of(conn, entity_id).await?;
    let mut points = store::points_of(conn, entity_id).await?;
    Ok(rows
        .into_iter()
        .map(|row| EntityRelationship {
            points: points.remove(&row.id).unwrap_or_default(),
            id: row.id,
            type_id: row.type_id,
            direction: row.direction,
            other: row.other,
            description: row.description,
            history: row.history,
            intensity: row.intensity,
            state: row.state,
            updated_at: row.updated_at,
        })
        .collect())
}

#[cfg(test)]
mod tests;
