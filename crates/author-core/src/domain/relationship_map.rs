//! Mapa de relações (FASE 3, etapa 3.5).
//!
//! O mapa é calculado ao ler, a partir das fichas e relações da FASE 2: as
//! fichas viram nós e as relações viram fios. Um mapa salvo guarda só as
//! escolhas do autor (filtros, ficha central, distância, "até o capítulo X")
//! e as posições que ele fixou. As regras de recorte ficam aqui, sem SQL.

use std::collections::{HashMap, HashSet, VecDeque};

use serde::{Deserialize, Serialize};

use crate::domain::sheet::validated_label;
use crate::error::{CoreError, CoreResult};

pub const MAP_NAME_MAX_CHARS: usize = 120;
/// Limite das coordenadas fixadas (em qualquer direção).
pub const PIN_LIMIT: f64 = 100_000.0;
/// Filtros de categoria ou de tipo num mapa salvo.
pub const MAP_FILTERS_MAX: usize = 200;

/// O que o autor escolhe ver.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct MapQuery {
    /// Ficha no centro; sem ela, o mapa geral.
    pub center_id: Option<String>,
    /// Distância a partir da ficha central: 1 ou 2.
    pub distance: u8,
    /// Categorias mostradas; vazio = todas.
    pub category_ids: Vec<String>,
    /// Tipos de relação mostrados; vazio = todos.
    pub type_ids: Vec<String>,
    /// "Como estavam até o capítulo X".
    pub until_node_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct MapNode {
    pub id: String,
    pub name: String,
    pub category_id: String,
    /// Passos até a ficha central (0 = ela mesma); nulo no mapa geral.
    pub distance: Option<u8>,
    /// Fios do nó neste mapa.
    pub degree: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct MapEdge {
    pub id: String,
    pub type_id: String,
    pub source_id: String,
    pub target_id: String,
    /// Estado da relação (no capítulo escolhido, se houver).
    pub state: String,
    pub intensity: Option<u8>,
}

/// O capítulo do recorte "até o capítulo X".
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct MapChapter {
    pub id: String,
    pub title: String,
    pub book_title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct RelationshipGraph {
    /// Nós em ordem estável (distância, depois nome), a mesma do desenho.
    pub nodes: Vec<MapNode>,
    pub edges: Vec<MapEdge>,
    /// A ficha central que valeu (nula se não foi pedida ou está na lixeira).
    pub center_id: Option<String>,
    pub until: Option<MapChapter>,
    /// Relações que ainda não começaram no capítulo escolhido.
    pub not_yet: u32,
    /// Fichas do filtro sem nenhuma relação (só no mapa geral).
    pub unconnected: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct MapPin {
    pub entity_id: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct SavedMapSummary {
    pub id: String,
    pub name: String,
    pub position: u32,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct SavedMap {
    pub id: String,
    pub name: String,
    pub query: MapQuery,
    /// Posições fixadas de fichas fora da lixeira.
    pub pins: Vec<MapPin>,
    pub updated_at: String,
}

fn invalid(field: &'static str, reason: &str) -> CoreError {
    CoreError::Validation {
        field,
        reason: reason.to_owned(),
    }
}

/// Distância 1 ou 2, filtros sem repetição e dentro do limite.
pub fn validated_query(query: &MapQuery) -> CoreResult<MapQuery> {
    if !(1..=2).contains(&query.distance) {
        return Err(invalid("distance", "must be 1 or 2"));
    }
    let unique = |field: &'static str, ids: &[String]| -> CoreResult<Vec<String>> {
        if ids.len() > MAP_FILTERS_MAX {
            return Err(invalid(field, "too many filters"));
        }
        let mut seen = HashSet::new();
        Ok(ids
            .iter()
            .filter(|id| seen.insert(id.as_str()))
            .cloned()
            .collect())
    };
    Ok(MapQuery {
        center_id: query.center_id.clone(),
        distance: query.distance,
        category_ids: unique("categoryIds", &query.category_ids)?,
        type_ids: unique("typeIds", &query.type_ids)?,
        until_node_id: query.until_node_id.clone(),
    })
}

pub fn validated_map_name(name: &str) -> CoreResult<String> {
    validated_label("name", name, MAP_NAME_MAX_CHARS)
}

pub fn validated_pin(x: f64, y: f64) -> CoreResult<(f64, f64)> {
    if !x.is_finite() || !y.is_finite() || x.abs() > PIN_LIMIT || y.abs() > PIN_LIMIT {
        return Err(invalid("position", "out of range"));
    }
    Ok((x, y))
}

/// Um momento da evolução, com o lugar do marco no manuscrito (se for um
/// capítulo ou cena fora da lixeira).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PointAt {
    pub order: Option<usize>,
    pub state: String,
    pub intensity: Option<u8>,
}

/// Como a relação estava até o lugar `cutoff` do manuscrito.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Until {
    /// O primeiro momento da evolução fica depois do capítulo: a relação
    /// ainda não começou.
    NotYet,
    /// Estado e intensidade do último momento até o capítulo (os da relação,
    /// quando nenhum momento vale ou o momento deixou em branco).
    Shown {
        state: String,
        intensity: Option<u8>,
    },
}

/// A evolução é lida na ordem do autor e para no primeiro momento marcado
/// depois do capítulo. Momentos sem marco no manuscrito (sem marco ou com um
/// acontecimento) valem quando chegam na ordem.
pub fn state_until(points: &[PointAt], cutoff: usize, state: &str, intensity: Option<u8>) -> Until {
    if points
        .first()
        .and_then(|first| first.order)
        .is_some_and(|order| order > cutoff)
    {
        return Until::NotYet;
    }
    let mut current: Option<&PointAt> = None;
    for point in points {
        if point.order.is_some_and(|order| order > cutoff) {
            break;
        }
        current = Some(point);
    }
    match current {
        Some(point) => Until::Shown {
            state: if point.state.is_empty() {
                state.to_owned()
            } else {
                point.state.clone()
            },
            intensity: point.intensity.or(intensity),
        },
        None => Until::Shown {
            state: state.to_owned(),
            intensity,
        },
    }
}

/// Uma ficha que pode entrar no mapa.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EntityAt {
    pub id: String,
    pub name: String,
    pub category_id: String,
}

/// Monta o mapa a partir das fichas e fios já filtrados (fios só entre
/// fichas da lista). Com ficha central, fica só o que está a até `distance`
/// passos dela; sem ela, as fichas com pelo menos um fio.
pub fn graph(
    entities: Vec<EntityAt>,
    edges: Vec<MapEdge>,
    center: Option<&str>,
    distance: u8,
) -> (Vec<MapNode>, Vec<MapEdge>, u32) {
    let mut neighbours: HashMap<String, Vec<String>> = HashMap::new();
    for edge in &edges {
        neighbours
            .entry(edge.source_id.clone())
            .or_default()
            .push(edge.target_id.clone());
        neighbours
            .entry(edge.target_id.clone())
            .or_default()
            .push(edge.source_id.clone());
    }
    let mut steps: HashMap<String, u8> = HashMap::new();
    let mut unconnected = 0;
    if let Some(center) = center {
        let mut queue = VecDeque::from([(center.to_owned(), 0_u8)]);
        steps.insert(center.to_owned(), 0);
        while let Some((id, step)) = queue.pop_front() {
            if step == distance {
                continue;
            }
            for next in neighbours.get(&id).map(Vec::as_slice).unwrap_or_default() {
                if !steps.contains_key(next) {
                    steps.insert(next.clone(), step + 1);
                    queue.push_back((next.clone(), step + 1));
                }
            }
        }
    } else {
        unconnected = entities
            .iter()
            .filter(|entity| !neighbours.contains_key(&entity.id))
            .count() as u32;
    }
    let keep = |id: &str| {
        if center.is_some() {
            steps.contains_key(id)
        } else {
            neighbours.contains_key(id)
        }
    };
    let edges: Vec<MapEdge> = edges
        .into_iter()
        .filter(|edge| keep(&edge.source_id) && keep(&edge.target_id))
        .collect();
    let mut degree: HashMap<&str, u32> = HashMap::new();
    for edge in &edges {
        *degree.entry(edge.source_id.as_str()).or_default() += 1;
        *degree.entry(edge.target_id.as_str()).or_default() += 1;
    }
    let mut nodes: Vec<MapNode> = entities
        .into_iter()
        .filter(|entity| keep(&entity.id))
        .map(|entity| MapNode {
            distance: center.map(|_| steps.get(&entity.id).copied().unwrap_or_default()),
            degree: degree.get(entity.id.as_str()).copied().unwrap_or_default(),
            id: entity.id,
            name: entity.name,
            category_id: entity.category_id,
        })
        .collect();
    nodes.sort_by(|a, b| {
        a.distance
            .cmp(&b.distance)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.id.cmp(&b.id))
    });
    (nodes, edges, unconnected)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entity(id: &str) -> EntityAt {
        EntityAt {
            id: id.to_owned(),
            name: id.to_uppercase(),
            category_id: String::from("c"),
        }
    }

    fn edge(id: &str, source: &str, target: &str) -> MapEdge {
        MapEdge {
            id: id.to_owned(),
            type_id: String::from("t"),
            source_id: source.to_owned(),
            target_id: target.to_owned(),
            state: String::new(),
            intensity: None,
        }
    }

    fn point(order: Option<usize>, state: &str) -> PointAt {
        PointAt {
            order,
            state: state.to_owned(),
            intensity: None,
        }
    }

    #[test]
    fn the_centre_keeps_what_is_up_to_two_steps_away() {
        // a - b - c - d, e solta.
        let entities = ["a", "b", "c", "d", "e"].map(entity).to_vec();
        let edges = vec![
            edge("1", "a", "b"),
            edge("2", "b", "c"),
            edge("3", "c", "d"),
        ];

        let (nodes, kept, _) = graph(entities.clone(), edges.clone(), Some("a"), 2);
        let ids: Vec<_> = nodes
            .iter()
            .map(|node| (node.id.as_str(), node.distance))
            .collect();
        assert_eq!(ids, [("a", Some(0)), ("b", Some(1)), ("c", Some(2))]);
        assert_eq!(kept.len(), 2);

        let (nodes, _, _) = graph(entities.clone(), edges.clone(), Some("a"), 1);
        assert_eq!(nodes.len(), 2);

        let (nodes, kept, unconnected) = graph(entities, edges, None, 2);
        assert_eq!(nodes.len(), 4, "a ficha sem fio fica de fora do mapa geral");
        assert_eq!((kept.len(), unconnected), (3, 1));
        assert_eq!(nodes.iter().find(|node| node.id == "b").unwrap().degree, 2);
    }

    #[test]
    fn until_a_chapter_the_relationship_shows_the_last_moment_before_it() {
        let points = [
            point(None, "Desconfiam"),
            point(Some(3), "Fazem as pazes"),
            point(Some(8), "Rompem"),
        ];
        assert_eq!(
            state_until(&points, 5, "Geral", Some(2)),
            Until::Shown {
                state: String::from("Fazem as pazes"),
                intensity: Some(2)
            }
        );
        assert_eq!(
            state_until(&points, 1, "Geral", None),
            Until::Shown {
                state: String::from("Desconfiam"),
                intensity: None
            }
        );
        // O primeiro momento marcado depois do capítulo: ainda não começou.
        assert_eq!(state_until(&points[1..], 1, "Geral", None), Until::NotYet);
        // Sem evolução, vale o estado da relação.
        assert_eq!(
            state_until(&[], 1, "Geral", None),
            Until::Shown {
                state: String::from("Geral"),
                intensity: None
            }
        );
    }

    #[test]
    fn queries_need_a_distance_of_one_or_two_and_pins_stay_in_range() {
        let query = MapQuery {
            center_id: None,
            distance: 3,
            category_ids: vec![],
            type_ids: vec![],
            until_node_id: None,
        };
        assert!(validated_query(&query).is_err());
        let fixed = validated_query(&MapQuery {
            distance: 1,
            type_ids: vec![String::from("t"), String::from("t")],
            ..query
        })
        .unwrap();
        assert_eq!(fixed.type_ids, ["t"]);
        assert!(validated_pin(f64::NAN, 0.0).is_err());
        assert!(validated_pin(0.0, 200_000.0).is_err());
        assert!(validated_pin(-12.5, 40.0).is_ok());
    }
}
