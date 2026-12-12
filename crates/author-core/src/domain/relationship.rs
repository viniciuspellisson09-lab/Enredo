//! Relações entre fichas (FASE 2, etapa 2.4).
//!
//! Uma relação liga duas fichas por um tipo. Tipos com direção se leem de
//! um jeito a partir da primeira ficha ("orienta") e de outro a partir da
//! segunda ("aprende com"); sem direção, os dois lados leem a mesma frase.
//! A evolução é uma lista ordenada de pontos, marcados por um acontecimento
//! ou por um capítulo ou cena.

use serde::{Deserialize, Serialize};

use crate::domain::manuscript::NodeKind;
use crate::domain::sheet::validated_label;
use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};

pub const TYPE_NAME_MAX_CHARS: usize = 80;
pub const TYPE_LABEL_MAX_CHARS: usize = 80;
pub const DESCRIPTION_MAX_CHARS: usize = 2_000;
pub const HISTORY_MAX_CHARS: usize = 20_000;
pub const STATE_MAX_CHARS: usize = 200;
pub const NOTE_MAX_CHARS: usize = 2_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct RelationshipType {
    pub id: String,
    pub name: String,
    /// Chave dos tipos prontos (`friendship`, `mentorship`…); nula nos do autor.
    pub built_in_key: Option<String>,
    /// Tipos com direção se leem diferente de cada lado. Não muda depois de criado.
    pub directed: bool,
    /// Como a relação se lê a partir da primeira ficha.
    pub forward_label: String,
    /// Como se lê a partir da segunda; só nos tipos com direção.
    pub reverse_label: Option<String>,
    pub position: u32,
    /// Oculto na hora de criar relações; as que já existem continuam.
    pub hidden: bool,
    /// Relações entre fichas fora da lixeira.
    pub relationship_count: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NewRelationshipType {
    pub name: String,
    pub directed: bool,
    pub forward_label: String,
    /// Obrigatório nos tipos com direção; ignorado nos outros.
    pub reverse_label: Option<String>,
}

/// Nome e frases de um tipo. A direção não muda.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct RelationshipTypeLabels {
    pub name: String,
    pub forward_label: String,
    pub reverse_label: Option<String>,
}

/// De que lado da relação está a ficha aberta.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum RelationshipDirection {
    /// A ficha aberta é a primeira (lê `forwardLabel`).
    Outgoing,
    /// A ficha aberta é a segunda (lê `reverseLabel`, ou `forwardLabel` sem direção).
    Incoming,
}

/// A outra ficha de uma relação.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct RelatedEntity {
    pub id: String,
    pub name: String,
    pub category_id: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum AnchorKind {
    /// Uma ficha de acontecimento.
    Event,
    /// Um capítulo ou uma cena do manuscrito.
    Node,
}

/// Um marco possível para um ponto da evolução.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct RelationshipAnchor {
    pub kind: AnchorKind,
    pub id: String,
    /// Nome do acontecimento ou título do item (pode ser vazio).
    pub label: String,
    /// Onde o marco está: o nome da categoria ou o título do livro.
    pub group: String,
    /// Só nos itens do manuscrito.
    pub node_kind: Option<NodeKind>,
    /// Livro do item do manuscrito, para abrir o texto.
    pub book_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct RelationshipPoint {
    pub id: String,
    /// Nulo quando o ponto não tem marco ou o marco foi apagado de vez.
    pub anchor: Option<RelationshipAnchor>,
    pub state: String,
    pub intensity: Option<u8>,
    pub note: String,
}

/// Uma relação vista de uma das fichas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EntityRelationship {
    pub id: String,
    pub type_id: String,
    pub direction: RelationshipDirection,
    pub other: RelatedEntity,
    pub description: String,
    pub history: String,
    pub intensity: Option<u8>,
    pub state: String,
    pub points: Vec<RelationshipPoint>,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NewRelationship {
    pub type_id: String,
    /// Primeira ficha (lê a frase de ida).
    pub source_id: String,
    /// Segunda ficha.
    pub target_id: String,
    #[serde(default)]
    pub state: String,
    #[serde(default)]
    pub intensity: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct RelationshipDetails {
    pub description: String,
    pub history: String,
    pub intensity: Option<u8>,
    pub state: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PointDetails {
    /// Um acontecimento ou um item do manuscrito, nunca os dois.
    pub event_id: Option<String>,
    pub node_id: Option<String>,
    pub state: String,
    pub intensity: Option<u8>,
    pub note: String,
}

pub fn validated_intensity(intensity: Option<u8>) -> CoreResult<Option<u8>> {
    match intensity {
        Some(value) if !(1..=5).contains(&value) => Err(CoreError::Validation {
            field: "intensity",
            reason: format!("{value} is outside 1 to 5"),
        }),
        other => Ok(other),
    }
}

/// Nome e frases de um tipo, aparados e conferidos. Devolve a frase de
/// volta só nos tipos com direção.
pub fn validated_type_labels(
    name: &str,
    directed: bool,
    forward: &str,
    reverse: Option<&str>,
) -> CoreResult<(String, String, Option<String>)> {
    let name = validated_label("name", name, TYPE_NAME_MAX_CHARS)?;
    let forward = validated_label("forwardLabel", forward, TYPE_LABEL_MAX_CHARS)?;
    let reverse = if directed {
        Some(validated_label(
            "reverseLabel",
            reverse.unwrap_or_default(),
            TYPE_LABEL_MAX_CHARS,
        )?)
    } else {
        None
    };
    Ok((name, forward, reverse))
}

/// Detalhes de uma relação, aparados e conferidos.
pub fn validated_details(details: &RelationshipDetails) -> CoreResult<RelationshipDetails> {
    Ok(RelationshipDetails {
        description: validated_text(
            "description",
            &details.description,
            DESCRIPTION_MAX_CHARS,
            true,
        )?,
        history: validated_text("history", &details.history, HISTORY_MAX_CHARS, true)?,
        intensity: validated_intensity(details.intensity)?,
        state: validated_text("state", &details.state, STATE_MAX_CHARS, false)?,
    })
}

/// Detalhes de um ponto, aparados e conferidos (o marco é conferido no banco).
pub fn validated_point(point: &PointDetails) -> CoreResult<PointDetails> {
    if point.event_id.is_some() && point.node_id.is_some() {
        return Err(CoreError::Validation {
            field: "anchor",
            reason: String::from("a point is marked by an event or by a manuscript item, not both"),
        });
    }
    Ok(PointDetails {
        event_id: point.event_id.clone(),
        node_id: point.node_id.clone(),
        state: validated_text("state", &point.state, STATE_MAX_CHARS, false)?,
        intensity: validated_intensity(point.intensity)?,
        note: validated_text("note", &point.note, NOTE_MAX_CHARS, true)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn intensity_goes_from_one_to_five() {
        assert_eq!(validated_intensity(None).unwrap(), None);
        assert_eq!(validated_intensity(Some(1)).unwrap(), Some(1));
        assert_eq!(validated_intensity(Some(5)).unwrap(), Some(5));
        assert!(validated_intensity(Some(0)).is_err());
        assert!(validated_intensity(Some(6)).is_err());
    }

    #[test]
    fn directed_types_need_both_labels_and_undirected_drop_the_second() {
        let (name, forward, reverse) =
            validated_type_labels("  Tutela ", true, " protege ", Some(" é protegido por "))
                .unwrap();
        assert_eq!((name.as_str(), forward.as_str()), ("Tutela", "protege"));
        assert_eq!(reverse.as_deref(), Some("é protegido por"));
        assert!(validated_type_labels("Tutela", true, "protege", None).is_err());
        assert!(validated_type_labels("Tutela", true, "protege", Some("  ")).is_err());
        let (_, _, reverse) =
            validated_type_labels("Vizinhança", false, "é vizinho de", Some("ignorado")).unwrap();
        assert_eq!(reverse, None);
        assert!(validated_type_labels(" ", false, "x", None).is_err());
    }

    #[test]
    fn a_point_has_one_anchor_at_most() {
        let point = PointDetails {
            event_id: Some(String::from("e")),
            node_id: Some(String::from("n")),
            state: String::new(),
            intensity: None,
            note: String::new(),
        };
        assert!(validated_point(&point).is_err());
    }

    #[test]
    fn single_line_state_refuses_line_breaks_but_history_keeps_them() {
        let details = RelationshipDetails {
            description: String::from("linha 1\nlinha 2"),
            history: String::from("antes\n\ndepois"),
            intensity: Some(3),
            state: String::from("estremecida\n"),
        };
        let checked = validated_details(&details).unwrap();
        assert_eq!(checked.state, "estremecida");
        assert_eq!(checked.history, "antes\n\ndepois");
        let broken = RelationshipDetails {
            state: String::from("a\nb"),
            ..details
        };
        assert!(validated_details(&broken).is_err());
    }
}
