//! Cronologia (FASE 2, etapa 2.5): acontecimentos datados, períodos e avisos
//! de conflito. Acontecimentos são fichas da categoria Acontecimento; as
//! datas, os participantes e os capítulos e cenas ligados ficam ao lado da
//! ficha.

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

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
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
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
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
}

/// Um aviso: nada é bloqueado, o autor decide.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TimelineWarning {
    pub kind: WarningKind,
    /// O acontecimento do aviso.
    pub event: Option<RelatedEntity>,
    /// O outro acontecimento (em `twoPlacesAtOnce`).
    pub other_event: Option<RelatedEntity>,
    /// A ficha envolvida (personagem que participa).
    pub entity: Option<RelatedEntity>,
    /// O período do aviso (em `endBeforeStart` e `outsideCalendar`).
    pub period_id: Option<String>,
    pub period_name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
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
    pub warnings: Vec<TimelineWarning>,
}
