//! Cronologia (FASE 2, etapa 2.5): acontecimentos datados, períodos e avisos
//! de conflito. Acontecimentos são fichas da categoria Acontecimento; as
//! datas, os participantes e os capítulos e cenas ligados ficam ao lado da
//! ficha. Na etapa 3.6: a verificação temporal (com marcas de intencional) e
//! os dados da régua proporcional (posição no tempo, faixas, marcas do eixo).

use serde::{Deserialize, Serialize};

use crate::domain::calendar::DateParts;
use crate::domain::relationship::{RelatedEntity, RelationshipAnchor};

pub const PERIOD_NAME_MAX_CHARS: usize = 120;
pub const PERIOD_DESCRIPTION_MAX_CHARS: usize = 2_000;
pub const ROLE_MAX_CHARS: usize = 200;

/// Categorias prontas que contam como lugar nos avisos de conflito.
pub const PLACE_CATEGORY_KEYS: [&str; 5] = ["place", "city", "country", "continent", "planet"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EventParticipant {
    pub entity: RelatedEntity,
    pub role: String,
}

/// O que fica ao lado da ficha de um acontecimento.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EventDetails {
    pub entity_id: String,
    pub start: Option<DateParts>,
    pub end: Option<DateParts>,
    pub participants: Vec<EventParticipant>,
    /// Capítulos e cenas ligados, na ordem do manuscrito.
    pub nodes: Vec<RelationshipAnchor>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EventDatesInput {
    pub start: Option<DateParts>,
    pub end: Option<DateParts>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TimelineEvent {
    pub id: String,
    pub name: String,
    pub summary: String,
    /// As datas como foram escritas.
    pub start: Option<DateParts>,
    pub end: Option<DateParts>,
    /// As mesmas datas no calendário pedido, na mesma precisão.
    pub start_shown: Option<DateParts>,
    pub end_shown: Option<DateParts>,
    /// Dia da semana do início, no calendário pedido (se ele tem semana e a data tem dia).
    pub start_week_day: Option<String>,
    /// Acontecimentos com o mesmo começo têm o mesmo número (simultâneos).
    pub slot: u32,
    pub participants: Vec<RelatedEntity>,
    /// Períodos que cobrem o acontecimento.
    pub period_ids: Vec<String>,
    /// Começo e fim (inclusive) em dias da linha comum, para a régua; zero
    /// nos acontecimentos sem data.
    pub start_day: f64,
    pub end_day: f64,
    /// Lugares do acontecimento e os lugares que os contêm ("fica em").
    pub place_ids: Vec<String>,
    /// Linhas de enredo das cenas ligadas ao acontecimento (e das cenas de um
    /// capítulo ligado).
    pub thread_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Period {
    pub id: String,
    pub name: String,
    pub description: String,
    pub start: DateParts,
    /// Sem fim, o período segue até hoje na história.
    pub end: Option<DateParts>,
    pub start_shown: DateParts,
    pub end_shown: Option<DateParts>,
    /// Em dias da linha comum, para a régua; sem fim, nulo.
    pub start_day: f64,
    pub end_day: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PeriodInput {
    pub name: String,
    pub description: String,
    pub start: DateParts,
    pub end: Option<DateParts>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum WarningKind {
    /// O fim vem antes do começo (acontecimento ou período).
    EndBeforeStart,
    /// A mesma ficha está em dois acontecimentos ao mesmo tempo, em lugares
    /// que não ficam um no outro.
    TwoPlacesAtOnce,
    /// Participa antes da própria data de nascimento.
    BeforeBirth,
    /// Participa depois da própria data de morte.
    AfterDeath,
    /// A data não cabe no calendário dela.
    OutsideCalendar,
    /// Uma cena vem depois de outra no livro, mas os acontecimentos dela são
    /// anteriores (um flashback, talvez de propósito). Aviso, não conflito.
    SceneOutOfOrder,
    /// Um momento da evolução de uma relação vem depois de outro, mas o marco
    /// dele (acontecimento ou item do livro) é anterior.
    RelationshipOutOfOrder,
}

impl WarningKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::EndBeforeStart => "endBeforeStart",
            Self::TwoPlacesAtOnce => "twoPlacesAtOnce",
            Self::BeforeBirth => "beforeBirth",
            Self::AfterDeath => "afterDeath",
            Self::OutsideCalendar => "outsideCalendar",
            Self::SceneOutOfOrder => "sceneOutOfOrder",
            Self::RelationshipOutOfOrder => "relationshipOutOfOrder",
        }
    }

    /// Só a cena fora da ordem é aviso; o resto é conflito.
    pub fn severity(self) -> CheckSeverity {
        if self == Self::SceneOutOfOrder {
            CheckSeverity::Notice
        } else {
            CheckSeverity::Conflict
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum CheckSeverity {
    Conflict,
    Notice,
}

/// Um conflito ou aviso: nada é bloqueado, o autor decide.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TimelineWarning {
    /// A regra e os itens envolvidos; é por ela que se marca como intencional.
    pub key: String,
    pub kind: WarningKind,
    /// O acontecimento do aviso.
    pub event: Option<RelatedEntity>,
    /// O outro acontecimento (em `twoPlacesAtOnce` e na relação fora de ordem).
    pub other_event: Option<RelatedEntity>,
    /// A ficha envolvida (quem participa, ou uma ponta da relação).
    pub entity: Option<RelatedEntity>,
    /// A outra ponta da relação.
    pub other_entity: Option<RelatedEntity>,
    pub relationship_id: Option<String>,
    /// Capítulos ou cenas: a que está fora da ordem primeiro, depois a outra.
    pub scenes: Vec<RelationshipAnchor>,
    /// O período do aviso (em `endBeforeStart` e `outsideCalendar`).
    pub period_id: Option<String>,
    pub period_name: Option<String>,
}

impl TimelineWarning {
    pub fn new(kind: WarningKind, ids: &[&str]) -> Self {
        let mut key = String::from(kind.as_str());
        for id in ids {
            key.push(':');
            key.push_str(id);
        }
        Self {
            key,
            kind,
            event: None,
            other_event: None,
            entity: None,
            other_entity: None,
            relationship_id: None,
            scenes: Vec::new(),
            period_id: None,
            period_name: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct IgnoredCheck {
    pub reason: String,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TimelineCheck {
    pub warning: TimelineWarning,
    pub severity: CheckSeverity,
    /// Marcado como intencional, com o motivo.
    pub ignored: Option<IgnoredCheck>,
}

/// A verificação inteira: os em aberto primeiro (conflitos, depois avisos),
/// os marcados como intencionais no fim.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TimelineChecks {
    pub checks: Vec<TimelineCheck>,
    pub open_conflicts: u32,
    pub open_notices: u32,
}

pub const IGNORE_REASON_MAX_CHARS: usize = 500;

/// Marca do eixo da régua, no calendário mostrado.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct RulerMark {
    pub day: f64,
    pub label: String,
    pub level: MarkLevel,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum MarkLevel {
    Year,
    Month,
    Day,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum LaneKind {
    Character,
    Place,
    Thread,
}

impl LaneKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Character => "character",
            Self::Place => "place",
            Self::Thread => "thread",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "character" => Some(Self::Character),
            "place" => Some(Self::Place),
            "thread" => Some(Self::Thread),
            _ => None,
        }
    }
}

pub const VIEW_NAME_MAX_CHARS: usize = 120;
pub const VIEW_LANES_MAX: usize = 40;

/// Vista salva da régua: o tipo de faixa e quais faixas, na ordem.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TimelineView {
    pub id: String,
    pub name: String,
    pub lane_kind: LaneKind,
    /// Fichas ou linhas fora da lixeira, na ordem do autor.
    pub lane_ids: Vec<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TimelineViewInput {
    pub name: String,
    pub lane_kind: LaneKind,
    pub lane_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Timeline {
    /// Calendário em que `startShown` e `endShown` estão escritos.
    pub calendar_id: String,
    /// Acontecimentos datados, em ordem.
    pub events: Vec<TimelineEvent>,
    /// Acontecimentos sem data, na ordem do autor.
    pub undated: Vec<TimelineEvent>,
    /// Períodos, pelo começo.
    pub periods: Vec<Period>,
    /// Marcas do eixo da régua, do começo ao fim da linha do tempo.
    pub marks: Vec<RulerMark>,
}
