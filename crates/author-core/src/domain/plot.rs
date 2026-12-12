//! Planejamento narrativo (FASE 3): linhas de enredo, planejamento das
//! cenas, quadros, cartões e arcos.
//!
//! Uma linha de enredo é a trama principal, uma subtrama ou o arco de um
//! personagem. O planejamento de uma cena fica na própria cena; um cartão
//! pertence a um quadro e pode apontar para uma cena. Nenhuma estrutura
//! narrativa é imposta: colunas e faixas são do autor.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::domain::sheet::validated_label;
use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};

pub const THREAD_NAME_MAX_CHARS: usize = 120;
pub const THREAD_DESCRIPTION_MAX_CHARS: usize = 4_000;
/// Tons das linhas (0 a 7), sempre mostrados ao lado do nome.
pub const THREAD_TONES: u8 = 8;
pub const PLAN_TEXT_MAX_CHARS: usize = 2_000;
pub const BOARD_NAME_MAX_CHARS: usize = 120;
pub const BOARD_DESCRIPTION_MAX_CHARS: usize = 2_000;
pub const COLUMN_NAME_MAX_CHARS: usize = 80;
/// Colunas de um quadro.
pub const COLUMNS_MAX: usize = 200;
pub const CARD_TITLE_MAX_CHARS: usize = 200;
pub const CARD_SUMMARY_MAX_CHARS: usize = 4_000;
/// Fichas citadas por um cartão, e linhas por cena ou cartão.
pub const LINKS_MAX: usize = 50;
pub const ARC_NAME_MAX_CHARS: usize = 120;
pub const ARC_DESCRIPTION_MAX_CHARS: usize = 4_000;
pub const POINT_STATE_MAX_CHARS: usize = 200;
pub const POINT_NOTE_MAX_CHARS: usize = 2_000;
/// Pontos de um arco.
pub const ARC_POINTS_MAX: usize = 200;
/// Tensão de um ponto do arco: de 1 (calma) a 5 (máxima).
pub const TENSION_MIN: u8 = 1;
pub const TENSION_MAX: u8 = 5;

macro_rules! db_enum {
    ($(#[$meta:meta])* $name:ident { $($variant:ident => $db:literal),+ $(,)? }) => {
        $(#[$meta])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
        #[serde(rename_all = "camelCase")]
        #[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
        pub enum $name { $($variant),+ }

        impl $name {
            pub fn as_db(self) -> &'static str {
                match self { $(Self::$variant => $db),+ }
            }

            pub fn from_db(text: &str) -> Option<Self> {
                match text { $($db => Some(Self::$variant),)+ _ => None }
            }
        }
    };
}

db_enum!(
    /// Que tipo de linha de enredo.
    ThreadKind { Main => "main", Subplot => "subplot", Character => "character" }
);

db_enum!(
    /// Em que pé está a linha na história.
    ThreadStatus { Open => "open", Resolved => "resolved", Dropped => "dropped" }
);

db_enum!(
    /// Situação de desenvolvimento de uma cena ou de um cartão.
    PlanStatus { Idea => "idea", Draft => "draft", Revision => "revision", Done => "done" }
);

db_enum!(
    /// O que um cartão representa.
    CardKind {
        Scene => "scene",
        Conflict => "conflict",
        Twist => "twist",
        Goal => "goal",
        Reveal => "reveal",
        Other => "other",
    }
);

db_enum!(
    /// O que tem histórico no planejamento.
    PlotTarget {
        Thread => "thread",
        Card => "card",
        Scene => "scene",
        Arc => "arc",
        ArcPoint => "arcPoint",
    }
);

db_enum!(
    /// O que está na lixeira do planejamento.
    PlotTrashKind { Thread => "thread", Board => "board", Card => "card", Arc => "arc" }
);

db_enum!(
    /// O que marca um ponto do arco.
    ArcMarkKind { Scene => "scene", Card => "card", Event => "event" }
);

db_enum!(
    /// Como um quadro novo começa. Só pontos de partida: tudo muda depois.
    BoardStarter {
        Blank => "blank",
        ThreeActs => "threeActs",
        FourParts => "fourParts",
        Chapters => "chapters",
    }
);

/// Uma ficha citada pelo planejamento.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PlotEntity {
    pub id: String,
    pub name: String,
    pub category_id: String,
}

/// Uma linha de enredo como aparece numa cena, num cartão ou numa faixa.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ThreadRef {
    pub id: String,
    pub name: String,
    pub kind: ThreadKind,
    pub tone: u8,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PlotThread {
    pub id: String,
    pub name: String,
    pub description: String,
    pub kind: ThreadKind,
    pub status: ThreadStatus,
    pub tone: u8,
    /// A ficha de quem a linha conta o arco (fora da lixeira).
    pub entity: Option<PlotEntity>,
    pub position: u32,
    /// Cenas fora da lixeira que passam pela linha.
    pub scene_count: u32,
    /// Cartões fora da lixeira com a linha (na faixa ou marcada).
    pub card_count: u32,
    pub created_at: String,
    pub updated_at: String,
}

/// Tudo o que o autor edita numa linha.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ThreadFields {
    pub name: String,
    pub description: String,
    pub kind: ThreadKind,
    pub status: ThreadStatus,
    pub tone: u8,
    pub entity_id: Option<String>,
}

/// O planejamento de uma cena.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ScenePlan {
    pub node_id: String,
    pub status: Option<PlanStatus>,
    /// Ponto de vista (fora da lixeira).
    pub pov: Option<PlotEntity>,
    pub goal: String,
    pub conflict: String,
    pub outcome: String,
    pub threads: Vec<ThreadRef>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ScenePlanFields {
    pub status: Option<PlanStatus>,
    pub pov_entity_id: Option<String>,
    pub goal: String,
    pub conflict: String,
    pub outcome: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BoardSummary {
    pub id: String,
    pub name: String,
    pub description: String,
    pub position: u32,
    /// Cartões fora da lixeira.
    pub card_count: u32,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BoardColumn {
    pub id: String,
    pub name: String,
    pub position: u32,
}

/// Uma faixa do quadro: uma linha de enredo fora da lixeira.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BoardLane {
    pub id: String,
    pub thread: ThreadRef,
    pub position: u32,
}

/// A cena para onde um cartão aponta.
/// Um cartão que passa por uma linha, com o quadro dele.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ThreadCard {
    pub id: String,
    pub title: String,
    pub board_id: String,
    pub board_name: String,
}

/// Onde a linha aparece: cenas na ordem do manuscrito e cartões por quadro.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ThreadUses {
    pub scenes: Vec<PlotScene>,
    pub cards: Vec<ThreadCard>,
    /// Arcos da linha (fora da lixeira), na ordem do autor.
    pub arcs: Vec<ArcRef>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PlotScene {
    pub id: String,
    pub title: String,
    pub book_id: String,
    pub book_title: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PlotCard {
    pub id: String,
    pub board_id: String,
    pub column_id: String,
    /// Nula = "sem linha" (ou a faixa saiu do quadro).
    pub lane_id: Option<String>,
    /// Ordem dentro da casa (coluna e faixa).
    pub position: u32,
    pub title: String,
    pub summary: String,
    pub kind: CardKind,
    /// A do cartão; quando ele aponta para uma cena, a da cena.
    pub status: Option<PlanStatus>,
    /// A cena (fora da lixeira) para onde o cartão aponta.
    pub scene: Option<PlotScene>,
    pub entities: Vec<PlotEntity>,
    pub threads: Vec<ThreadRef>,
    pub created_at: String,
    pub updated_at: String,
}

/// Um quadro aberto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Board {
    #[serde(flatten)]
    pub summary: BoardSummary,
    pub columns: Vec<BoardColumn>,
    pub lanes: Vec<BoardLane>,
    /// Cartões fora da lixeira, por coluna, faixa e posição.
    pub cards: Vec<PlotCard>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BoardFields {
    pub name: String,
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NewBoard {
    pub name: String,
    pub description: String,
    pub starter: BoardStarter,
    /// Só com `chapters`: o livro de onde vêm as colunas.
    pub book_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct CardFields {
    pub title: String,
    pub summary: String,
    pub kind: CardKind,
    /// Ignorada enquanto o cartão aponta para uma cena.
    pub status: Option<PlanStatus>,
}

/// Onde um cartão fica: coluna, faixa (nula = "sem linha") e posição na casa.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct CardPlace {
    pub column_id: String,
    pub lane_id: Option<String>,
    pub index: u32,
}

/// Um arco citado em outra tela (a ficha da linha, a ficha).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ArcRef {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ArcSummary {
    pub id: String,
    pub name: String,
    pub description: String,
    /// A ficha de quem o arco conta a trajetória (fora da lixeira)...
    pub entity: Option<PlotEntity>,
    /// ...ou a linha de enredo. Os dois nulos: o assunto foi apagado de vez.
    pub thread: Option<ThreadRef>,
    pub position: u32,
    /// Pontos à vista (a marca deles fora da lixeira).
    pub point_count: u32,
    pub created_at: String,
    pub updated_at: String,
}

/// O cartão que marca um ponto, com o quadro e a cena para onde ele aponta.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ArcCard {
    pub id: String,
    pub title: String,
    pub board_id: String,
    pub board_name: String,
    pub scene: Option<PlotScene>,
}

/// Um ponto do arco. No máximo uma marca (cena, cartão ou acontecimento).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ArcPoint {
    pub id: String,
    pub state: String,
    pub tension: u8,
    pub note: String,
    pub scene: Option<PlotScene>,
    pub card: Option<ArcCard>,
    pub event: Option<PlotEntity>,
    /// Segue a ordem do livro (marcado por uma cena, direto ou pelo cartão).
    pub in_book_order: bool,
    pub created_at: String,
    pub updated_at: String,
}

/// Um arco aberto: os pontos na ordem do livro.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PlotArc {
    #[serde(flatten)]
    pub summary: ArcSummary,
    pub points: Vec<ArcPoint>,
}

/// Tudo o que o autor edita num arco. Uma ficha ou uma linha, nunca as duas.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ArcFields {
    pub name: String,
    pub description: String,
    pub entity_id: Option<String>,
    pub thread_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ArcMark {
    pub kind: ArcMarkKind,
    pub id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ArcPointFields {
    pub state: String,
    pub tension: u8,
    pub note: String,
    pub mark: Option<ArcMark>,
}

/// Uma alteração de um campo de texto do planejamento.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PlotChange {
    pub id: String,
    pub target: PlotTarget,
    pub target_id: String,
    pub field: String,
    #[cfg_attr(feature = "ts-export", ts(type = "unknown"))]
    pub old_value: Option<Value>,
    #[cfg_attr(feature = "ts-export", ts(type = "unknown"))]
    pub new_value: Option<Value>,
    pub changed_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PlotTrashItem {
    pub kind: PlotTrashKind,
    pub id: String,
    pub title: String,
    /// Só nos cartões: o quadro onde eles estavam.
    pub board_name: Option<String>,
    pub deleted_at: String,
}

fn invalid(field: &'static str, reason: &str) -> CoreError {
    CoreError::Validation {
        field,
        reason: reason.to_owned(),
    }
}

pub fn validated_thread(fields: &ThreadFields) -> CoreResult<ThreadFields> {
    if fields.tone >= THREAD_TONES {
        return Err(invalid("tone", "must be between 0 and 7"));
    }
    Ok(ThreadFields {
        name: validated_label("name", &fields.name, THREAD_NAME_MAX_CHARS)?,
        description: validated_text(
            "description",
            &fields.description,
            THREAD_DESCRIPTION_MAX_CHARS,
            true,
        )?,
        kind: fields.kind,
        status: fields.status,
        tone: fields.tone,
        entity_id: fields.entity_id.clone(),
    })
}

pub fn validated_plan(fields: &ScenePlanFields) -> CoreResult<ScenePlanFields> {
    Ok(ScenePlanFields {
        status: fields.status,
        pov_entity_id: fields.pov_entity_id.clone(),
        goal: validated_text("goal", &fields.goal, PLAN_TEXT_MAX_CHARS, true)?,
        conflict: validated_text("conflict", &fields.conflict, PLAN_TEXT_MAX_CHARS, true)?,
        outcome: validated_text("outcome", &fields.outcome, PLAN_TEXT_MAX_CHARS, true)?,
    })
}

pub fn validated_board(fields: &BoardFields) -> CoreResult<BoardFields> {
    Ok(BoardFields {
        name: validated_label("name", &fields.name, BOARD_NAME_MAX_CHARS)?,
        description: validated_text(
            "description",
            &fields.description,
            BOARD_DESCRIPTION_MAX_CHARS,
            true,
        )?,
    })
}

pub fn validated_column_name(name: &str) -> CoreResult<String> {
    validated_label("name", name, COLUMN_NAME_MAX_CHARS)
}

pub fn validated_card(fields: &CardFields) -> CoreResult<CardFields> {
    Ok(CardFields {
        title: validated_label("title", &fields.title, CARD_TITLE_MAX_CHARS)?,
        summary: validated_text("summary", &fields.summary, CARD_SUMMARY_MAX_CHARS, true)?,
        kind: fields.kind,
        status: fields.status,
    })
}

pub fn validated_arc(fields: &ArcFields) -> CoreResult<ArcFields> {
    match (&fields.entity_id, &fields.thread_id) {
        (Some(_), Some(_)) => {
            return Err(invalid(
                "subject",
                "must be an entity or a thread, not both",
            ));
        }
        (None, None) => return Err(invalid("subject", "is required")),
        _ => {}
    }
    Ok(ArcFields {
        name: validated_label("name", &fields.name, ARC_NAME_MAX_CHARS)?,
        description: validated_text(
            "description",
            &fields.description,
            ARC_DESCRIPTION_MAX_CHARS,
            true,
        )?,
        entity_id: fields.entity_id.clone(),
        thread_id: fields.thread_id.clone(),
    })
}

pub fn validated_point(fields: &ArcPointFields) -> CoreResult<ArcPointFields> {
    if !(TENSION_MIN..=TENSION_MAX).contains(&fields.tension) {
        return Err(invalid("tension", "must be between 1 and 5"));
    }
    Ok(ArcPointFields {
        state: validated_label("state", &fields.state, POINT_STATE_MAX_CHARS)?,
        tension: fields.tension,
        note: validated_text("note", &fields.note, POINT_NOTE_MAX_CHARS, true)?,
        mark: fields.mark.clone(),
    })
}

/// Põe na ordem do livro os itens que têm lugar nele (`book` devolve a
/// posição no manuscrito), sem tirar os outros de onde o autor os deixou: os
/// itens do livro trocam de lugar só entre si, nas mesmas casas.
pub fn in_book_order<T>(items: Vec<T>, book: impl Fn(&T) -> Option<usize>) -> Vec<T> {
    let mut placed: Vec<(usize, usize)> = Vec::new();
    for (index, item) in items.iter().enumerate() {
        if let Some(order) = book(item) {
            placed.push((order, index));
        }
    }
    let slots: Vec<usize> = placed.iter().map(|(_, index)| *index).collect();
    placed.sort();
    let mut target: Vec<usize> = (0..items.len()).collect();
    for (slot, (_, from)) in slots.iter().zip(&placed) {
        target[*slot] = *from;
    }
    let mut taken: Vec<Option<T>> = items.into_iter().map(Some).collect();
    target
        .into_iter()
        .filter_map(|from| taken.get_mut(from).and_then(Option::take))
        .collect()
}

/// Ids sem repetição, na ordem em que vieram, até [`LINKS_MAX`].
pub fn validated_ids(field: &'static str, ids: &[String]) -> CoreResult<Vec<String>> {
    let mut result: Vec<String> = Vec::new();
    for id in ids {
        if !result.contains(id) {
            result.push(id.clone());
        }
    }
    if result.len() > LINKS_MAX {
        return Err(invalid(field, "has more than 50 items"));
    }
    Ok(result)
}

/// Nomes das colunas de um quadro novo (menos o "a partir dos capítulos",
/// que vêm do livro).
pub fn starter_columns(starter: BoardStarter) -> &'static [&'static str] {
    match starter {
        BoardStarter::Blank => &["Ideias"],
        BoardStarter::ThreeActs => &["Ato I", "Ato II", "Ato III"],
        BoardStarter::FourParts => &["Começo", "Desenvolvimento", "Virada", "Desfecho"],
        BoardStarter::Chapters => &[],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn thread(tone: u8) -> ThreadFields {
        ThreadFields {
            name: String::from("  A herança  "),
            description: String::from("Quem fica com a casa.\nE por quê."),
            kind: ThreadKind::Main,
            status: ThreadStatus::Open,
            tone,
            entity_id: None,
        }
    }

    #[test]
    fn threads_need_a_name_and_a_known_tone() {
        let ok = validated_thread(&thread(7)).expect("valid");
        assert_eq!(ok.name, "A herança");
        assert!(validated_thread(&thread(8)).is_err());
        let mut empty = thread(0);
        empty.name = String::from("   ");
        assert!(validated_thread(&empty).is_err());
    }

    #[test]
    fn enums_round_trip_through_the_database_text() {
        for kind in [CardKind::Scene, CardKind::Twist, CardKind::Other] {
            assert_eq!(CardKind::from_db(kind.as_db()), Some(kind));
        }
        assert_eq!(
            BoardStarter::from_db("threeActs"),
            Some(BoardStarter::ThreeActs)
        );
        assert_eq!(PlanStatus::from_db("x"), None);
    }

    #[test]
    fn book_order_moves_only_the_items_in_the_book() {
        // Manual: a(livro 2), x, b(livro 0), y, c(livro 1).
        let items = vec![
            ("a", Some(2)),
            ("x", None),
            ("b", Some(0)),
            ("y", None),
            ("c", Some(1)),
        ];
        let ordered: Vec<&str> = in_book_order(items, |item| item.1)
            .into_iter()
            .map(|item| item.0)
            .collect();
        assert_eq!(ordered, ["b", "x", "c", "y", "a"]);
        let empty: Vec<(&str, Option<usize>)> = Vec::new();
        assert!(in_book_order(empty, |item| item.1).is_empty());
    }

    #[test]
    fn arcs_need_one_subject_and_points_a_tension_from_1_to_5() {
        let arc = |entity: Option<&str>, thread: Option<&str>| ArcFields {
            name: String::from(" Inês "),
            description: String::new(),
            entity_id: entity.map(str::to_owned),
            thread_id: thread.map(str::to_owned),
        };
        assert_eq!(validated_arc(&arc(Some("e"), None)).unwrap().name, "Inês");
        assert!(validated_arc(&arc(None, None)).is_err());
        assert!(validated_arc(&arc(Some("e"), Some("t"))).is_err());
        let point = |tension: u8| ArcPointFields {
            state: String::from("Desconfia"),
            tension,
            note: String::new(),
            mark: None,
        };
        assert!(validated_point(&point(1)).is_ok());
        assert!(validated_point(&point(5)).is_ok());
        assert!(validated_point(&point(0)).is_err());
        assert!(validated_point(&point(6)).is_err());
    }

    #[test]
    fn ids_lose_repeats_and_have_a_limit() {
        let ids = validated_ids(
            "threads",
            &[String::from("a"), String::from("b"), String::from("a")],
        )
        .expect("valid");
        assert_eq!(ids, ["a", "b"]);
        let many: Vec<String> = (0..51).map(|i| format!("id{i}")).collect();
        assert!(validated_ids("threads", &many).is_err());
    }
}
