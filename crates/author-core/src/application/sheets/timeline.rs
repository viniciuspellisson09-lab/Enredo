//! Cronologia e calendários (FASE 2, etapa 2.5).
//!
//! Toda data gravada diz o calendário dela (sem calendário, ganha o padrão
//! na hora de gravar) e precisa caber nele. Um calendário só muda se nenhuma
//! data que cabia nele deixar de caber, e só é excluído sem datas. A posição
//! de cada data no tempo é calculada na hora de montar a linha do tempo.
//! Os avisos de conflito nunca bloqueiam nada.

use std::collections::{HashMap, HashSet};

use serde_json::Value;
use sqlx::SqliteConnection;

use super::{Sheets, live_entity, now, position_after};
use crate::domain::calendar::{
    Calendar, CalendarDraft, DateParts, DatePrecision, Span, validated_draft,
};
use crate::domain::id::new_id;
use crate::domain::relationship::{RelatedEntity, RelationshipAnchor};
use crate::domain::sheet::{FieldOptions, FieldType, validated_label, validated_value};
use crate::domain::text::validated_text;
use crate::domain::timeline::{
    EventDatesInput, EventDetails, EventParticipant, PERIOD_DESCRIPTION_MAX_CHARS,
    PERIOD_NAME_MAX_CHARS, PLACE_CATEGORY_KEYS, Period, PeriodInput, ROLE_MAX_CHARS, Timeline,
    TimelineEvent, TimelineWarning, WarningKind,
};
use crate::domain::timeline_check::{day_of, ruler_marks};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::relationship_store;
use crate::infrastructure::timeline_store::{self as store, EventRecord, ParticipantRecord};

fn invalid(field: &'static str, reason: &str) -> CoreError {
    CoreError::Validation {
        field,
        reason: reason.to_owned(),
    }
}

fn default_calendar(calendars: &[Calendar]) -> CoreResult<&Calendar> {
    calendars
        .iter()
        .find(|calendar| calendar.is_default)
        .or_else(|| calendars.first())
        .ok_or_else(|| CoreError::not_found("calendar", "default"))
}

/// O calendário de uma data: o dela, ou o padrão se ela não diz.
pub(super) fn calendar_of<'a>(calendars: &'a [Calendar], date: &DateParts) -> Option<&'a Calendar> {
    match &date.calendar_id {
        Some(id) => calendars.iter().find(|calendar| &calendar.id == id),
        None => calendars.iter().find(|calendar| calendar.is_default),
    }
}

/// Confere a forma e o calendário de uma data e grava o calendário nela.
fn normalized_date(calendars: &[Calendar], date: &DateParts) -> CoreResult<DateParts> {
    validated_value(FieldType::Date, &FieldOptions::default(), &date.to_value())?;
    let calendar = match &date.calendar_id {
        Some(id) => calendars
            .iter()
            .find(|calendar| &calendar.id == id)
            .ok_or_else(|| invalid("value", "the calendar does not exist"))?,
        None => default_calendar(calendars)?,
    };
    calendar.check(date)?;
    let mut date = date.clone();
    date.calendar_id = Some(calendar.id.clone());
    Ok(date)
}

/// Valor de um campo de data, já conferido no calendário (usado pelas fichas).
pub(super) async fn checked_date_value(
    conn: &mut SqliteConnection,
    value: &Value,
) -> CoreResult<Value> {
    let date = DateParts::from_value(value).ok_or_else(|| invalid("value", "not a date"))?;
    let calendars = store::calendars(conn).await?;
    Ok(normalized_date(&calendars, &date)?.to_value())
}

/// Onde uma data fica na linha comum; `None` se o calendário dela sumiu.
fn placed(calendars: &[Calendar], date: &DateParts) -> Option<(Span, bool)> {
    let calendar = calendar_of(calendars, date)?;
    let placed = calendar.place(date);
    Some((placed.span, placed.fits))
}

/// A data no calendário mostrado, na mesma precisão. No próprio calendário,
/// fica como foi escrita.
fn shown(calendars: &[Calendar], display: &Calendar, date: &DateParts) -> DateParts {
    match calendar_of(calendars, date) {
        Some(calendar) if calendar.id == display.id => {
            let mut date = date.clone();
            date.calendar_id = Some(calendar.id.clone());
            date
        }
        Some(calendar) => display.convert(calendar.place(date).span.start, date.precision()),
        None => date.clone(),
    }
}

async fn live_event(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    live_entity(conn, id).await?;
    if !relationship_store::is_live_event(conn, id).await? {
        return Err(invalid("entityId", "the sheet is not an event"));
    }
    Ok(())
}

async fn event_details(conn: &mut SqliteConnection, id: &str) -> CoreResult<EventDetails> {
    let (start, end) = store::event_dates(conn, id).await?;
    let participants = store::participants_of(conn, id)
        .await?
        .into_iter()
        .map(|record| EventParticipant {
            entity: record.entity,
            role: record.role,
        })
        .collect();
    let linked: HashSet<String> = store::linked_nodes(conn, id).await?.into_iter().collect();
    let nodes = relationship_store::node_anchors(conn)
        .await?
        .into_iter()
        .filter(|anchor| linked.contains(&anchor.id))
        .collect::<Vec<RelationshipAnchor>>();
    Ok(EventDetails {
        entity_id: id.to_owned(),
        start,
        end,
        participants,
        nodes,
    })
}

/// O trecho de tempo de um acontecimento: do começo do início ao fim do fim.
struct Placement {
    span: Span,
    start: Span,
    end: Option<Span>,
    fits: bool,
}

fn placement(calendars: &[Calendar], start: &DateParts, end: Option<&DateParts>) -> Placement {
    let (start_span, start_fits) =
        placed(calendars, start).unwrap_or((Span { start: 0, end: 0 }, false));
    let end_placed = end.map(|end| placed(calendars, end));
    let (end_span, end_fits) = match end_placed {
        Some(Some((span, fits))) => (Some(span), fits),
        Some(None) => (None, false),
        None => (None, true),
    };
    let finish = end_span.map_or(start_span.end, |span| span.end.max(start_span.end));
    Placement {
        span: Span {
            start: start_span.start,
            end: finish,
        },
        start: start_span,
        end: end_span,
        fits: start_fits && end_fits,
    }
}

impl Sheets {
    // -------------------------------------------------------- calendários

    /// Calendários na ordem, com quantas datas usam cada um.
    pub async fn calendars(&self) -> CoreResult<Vec<Calendar>> {
        let mut tx = self.read().await?;
        calendars_with_counts(&mut tx).await
    }

    pub async fn create_calendar(&self, draft: CalendarDraft) -> CoreResult<Calendar> {
        let mut draft = validated_draft(&draft)?;
        for era in &mut draft.eras {
            era.id = new_id();
        }
        let id = new_id();
        let mut tx = self.write().await?;
        let calendars = store::calendars(&mut tx).await?;
        draft.epoch_day = epoch_from(&calendars, &draft.starts_on, &id)?;
        let position = store::next_calendar_position(&mut tx).await?;
        store::write_calendar(&mut tx, &id, &draft, Some(position), &now()).await?;
        let created = calendar_by_id(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(created)
    }

    /// Muda um calendário do autor. Recusa a mudança se alguma data que
    /// cabia nele deixar de caber (por exemplo, um mês ou uma era em uso).
    pub async fn update_calendar(&self, id: &str, draft: CalendarDraft) -> CoreResult<Calendar> {
        let mut draft = validated_draft(&draft)?;
        let mut tx = self.write().await?;
        let calendars = store::calendars(&mut tx).await?;
        let current = calendars
            .iter()
            .find(|calendar| calendar.id == id)
            .ok_or_else(|| CoreError::not_found("calendar", id))?;
        if current.built_in_key.is_some() {
            return Err(invalid("id", "the built-in calendar cannot change"));
        }
        let own: HashSet<&str> = current.eras.iter().map(|era| era.id.as_str()).collect();
        let mut seen = HashSet::new();
        for era in &mut draft.eras {
            if era.id.is_empty() {
                era.id = new_id();
            } else if !own.contains(era.id.as_str()) {
                return Err(invalid("eras", "the era belongs to another calendar"));
            }
            if !seen.insert(era.id.clone()) {
                return Err(invalid("eras", "an era appears twice"));
            }
        }
        draft.epoch_day = epoch_from(&calendars, &draft.starts_on, id)?;
        let next = Calendar {
            name: draft.name.clone(),
            months: draft.months.clone(),
            eras: draft.eras.clone(),
            week_days: draft.week_days.clone(),
            week_offset: draft.week_offset,
            hours_per_day: draft.hours_per_day,
            leap: draft.leap.clone(),
            epoch_day: draft.epoch_day,
            ..current.clone()
        };
        for date in store::all_dates(&mut tx).await? {
            let mine = calendar_of(&calendars, &date).is_some_and(|calendar| calendar.id == id);
            if mine && current.check(&date).is_ok() && next.check(&date).is_err() {
                return Err(invalid(
                    "months",
                    "a date written in this calendar would no longer fit it",
                ));
            }
        }
        store::write_calendar(&mut tx, id, &draft, None, &now()).await?;
        let updated = calendar_by_id(&mut tx, id).await?;
        tx.commit().await?;
        Ok(updated)
    }

    /// Calendário das datas novas. As datas já escritas guardam o delas.
    pub async fn set_default_calendar(&self, id: &str) -> CoreResult<Vec<Calendar>> {
        let mut tx = self.write().await?;
        calendar_by_id(&mut tx, id).await?;
        store::set_default_calendar(&mut tx, id, &now()).await?;
        let calendars = calendars_with_counts(&mut tx).await?;
        tx.commit().await?;
        Ok(calendars)
    }

    /// Exclui um calendário do autor que não é o padrão e não tem datas.
    pub async fn delete_calendar(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        let calendar = calendar_by_id(&mut tx, id).await?;
        if calendar.built_in_key.is_some() {
            return Err(invalid("id", "the built-in calendar cannot be deleted"));
        }
        if calendar.is_default {
            return Err(invalid("id", "the default calendar cannot be deleted"));
        }
        if calendar.date_count > 0 {
            return Err(invalid("id", "the calendar is in use"));
        }
        store::delete_calendar(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }

    // ----------------------------------------------------- acontecimentos

    /// Datas, participantes e capítulos e cenas de um acontecimento.
    pub async fn event(&self, id: &str) -> CoreResult<EventDetails> {
        let mut tx = self.read().await?;
        live_event(&mut tx, id).await?;
        event_details(&mut tx, id).await
    }

    /// Grava o início e o fim. Sem início, o acontecimento fica sem data (e
    /// sem fim). Um fim antes do início é aceito e vira aviso.
    pub async fn set_event_dates(
        &self,
        id: &str,
        dates: EventDatesInput,
    ) -> CoreResult<EventDetails> {
        let mut tx = self.write().await?;
        live_event(&mut tx, id).await?;
        let calendars = store::calendars(&mut tx).await?;
        if dates.start.is_none() && dates.end.is_some() {
            return Err(invalid("end", "an end needs a start"));
        }
        let start = dates
            .start
            .as_ref()
            .map(|date| normalized_date(&calendars, date))
            .transpose()?;
        let end = dates
            .end
            .as_ref()
            .map(|date| normalized_date(&calendars, date))
            .transpose()?;
        store::set_event_dates(&mut tx, id, start.as_ref(), end.as_ref(), &now()).await?;
        let details = event_details(&mut tx, id).await?;
        tx.commit().await?;
        Ok(details)
    }

    pub async fn add_event_participant(
        &self,
        id: &str,
        entity_id: &str,
        role: &str,
    ) -> CoreResult<EventDetails> {
        let role = validated_text("role", role, ROLE_MAX_CHARS, false)?;
        let mut tx = self.write().await?;
        live_event(&mut tx, id).await?;
        if id == entity_id {
            return Err(invalid("entityId", "an event cannot take part in itself"));
        }
        live_entity(&mut tx, entity_id).await?;
        let current = store::participant_ids(&mut tx, id).await?;
        if current.iter().any(|existing| existing == entity_id) {
            return Err(invalid("entityId", "the sheet already takes part"));
        }
        let position = i64::from(position_after(current.len()));
        store::insert_participant(&mut tx, id, entity_id, &role, position, &now()).await?;
        let details = event_details(&mut tx, id).await?;
        tx.commit().await?;
        Ok(details)
    }

    pub async fn update_event_participant(
        &self,
        id: &str,
        entity_id: &str,
        role: &str,
    ) -> CoreResult<EventDetails> {
        let role = validated_text("role", role, ROLE_MAX_CHARS, false)?;
        let mut tx = self.write().await?;
        live_event(&mut tx, id).await?;
        if !store::update_participant(&mut tx, id, entity_id, &role).await? {
            return Err(CoreError::not_found("participant", entity_id));
        }
        let details = event_details(&mut tx, id).await?;
        tx.commit().await?;
        Ok(details)
    }

    pub async fn remove_event_participant(
        &self,
        id: &str,
        entity_id: &str,
    ) -> CoreResult<EventDetails> {
        let mut tx = self.write().await?;
        live_event(&mut tx, id).await?;
        if !store::delete_participant(&mut tx, id, entity_id).await? {
            return Err(CoreError::not_found("participant", entity_id));
        }
        let details = event_details(&mut tx, id).await?;
        tx.commit().await?;
        Ok(details)
    }

    /// Liga o acontecimento a um capítulo ou cena (ligar de novo não muda nada).
    pub async fn link_event_node(&self, id: &str, node_id: &str) -> CoreResult<EventDetails> {
        let mut tx = self.write().await?;
        live_event(&mut tx, id).await?;
        if !relationship_store::is_live_node(&mut tx, node_id).await? {
            return Err(CoreError::not_found("node", node_id));
        }
        store::link_node(&mut tx, id, node_id, &now()).await?;
        let details = event_details(&mut tx, id).await?;
        tx.commit().await?;
        Ok(details)
    }

    pub async fn unlink_event_node(&self, id: &str, node_id: &str) -> CoreResult<EventDetails> {
        let mut tx = self.write().await?;
        live_event(&mut tx, id).await?;
        store::unlink_node(&mut tx, id, node_id).await?;
        let details = event_details(&mut tx, id).await?;
        tx.commit().await?;
        Ok(details)
    }

    /// Muda a posição de um acontecimento sem data na lista "sem data".
    pub async fn move_undated_event(&self, id: &str, index: u32) -> CoreResult<()> {
        let mut tx = self.write().await?;
        live_event(&mut tx, id).await?;
        let mut undated: Vec<EventRecord> = store::live_events(&mut tx)
            .await?
            .into_iter()
            .filter(|event| event.start.is_none())
            .collect();
        if !undated.iter().any(|event| event.id == id) {
            return Err(invalid("id", "the event has a date"));
        }
        sort_undated(&mut undated);
        let mut order: Vec<String> = undated
            .into_iter()
            .map(|event| event.id)
            .filter(|other| other != id)
            .collect();
        super::insert_at(&mut order, id, index);
        let now = now();
        for (sequence, event) in order.iter().enumerate() {
            store::set_event_sequence(
                &mut tx,
                event,
                i64::try_from(sequence).unwrap_or(i64::MAX),
                &now,
            )
            .await?;
        }
        tx.commit().await?;
        Ok(())
    }

    // ------------------------------------------------------------ períodos

    pub async fn create_period(&self, input: PeriodInput) -> CoreResult<Period> {
        let mut tx = self.write().await?;
        let id = new_id();
        let period = write_period(&mut tx, &id, &input, true).await?;
        tx.commit().await?;
        Ok(period)
    }

    pub async fn update_period(&self, id: &str, input: PeriodInput) -> CoreResult<Period> {
        let mut tx = self.write().await?;
        let period = write_period(&mut tx, id, &input, false).await?;
        tx.commit().await?;
        Ok(period)
    }

    pub async fn delete_period(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        if !store::delete_period(&mut tx, id).await? {
            return Err(CoreError::not_found("period", id));
        }
        tx.commit().await?;
        Ok(())
    }

    // ------------------------------------------------------ linha do tempo

    /// A linha do tempo inteira, com as datas também escritas no calendário
    /// pedido (ou no padrão) e os avisos de conflito.
    pub async fn timeline(&self, calendar_id: Option<&str>) -> CoreResult<Timeline> {
        let mut tx = self.read().await?;
        let calendars = store::calendars(&mut tx).await?;
        let display = match calendar_id {
            Some(id) => calendars
                .iter()
                .find(|calendar| calendar.id == id)
                .ok_or_else(|| CoreError::not_found("calendar", id))?,
            None => default_calendar(&calendars)?,
        };
        let events = store::live_events(&mut tx).await?;
        let participants = store::all_participants(&mut tx).await?;
        let periods = store::periods(&mut tx).await?;
        let life = store::life_dates(&mut tx).await?;
        let located = store::located_in(&mut tx).await?;
        let threads = store::event_threads(&mut tx).await?;
        Ok(build_timeline(
            &calendars,
            display,
            events,
            &TimelineInputs {
                participants: &participants,
                life: &life,
                located: &located,
                threads: &threads,
            },
            periods,
        )
        .timeline)
    }
}

/// Dia da linha comum em que começa um calendário, pela data de outro.
fn epoch_from(calendars: &[Calendar], starts_on: &DateParts, own_id: &str) -> CoreResult<i64> {
    let date = normalized_date(calendars, starts_on)?;
    if date.calendar_id.as_deref() == Some(own_id) {
        return Err(invalid(
            "startsOn",
            "a calendar cannot start on its own date",
        ));
    }
    let calendar = calendar_of(calendars, &date)
        .ok_or_else(|| invalid("startsOn", "the calendar does not exist"))?;
    Ok(calendar.place(&date).span.start.div_euclid(MINUTES_PER_DAY))
}

const MINUTES_PER_DAY: i64 = 1_440;

async fn calendars_with_counts(conn: &mut SqliteConnection) -> CoreResult<Vec<Calendar>> {
    let mut calendars = store::calendars(conn).await?;
    if let Some(gregorian) = calendars
        .iter()
        .find(|calendar| {
            calendar.built_in_key.as_deref() == Some(crate::domain::calendar::GREGORIAN_KEY)
        })
        .cloned()
    {
        for calendar in &mut calendars {
            let minute = calendar.epoch_day.saturating_mul(MINUTES_PER_DAY);
            calendar.starts_on = gregorian.convert(minute, DatePrecision::Day);
        }
    }
    let mut counts: HashMap<String, u32> = HashMap::new();
    for date in store::all_dates(conn).await? {
        if let Some(calendar) = calendar_of(&calendars, &date) {
            *counts.entry(calendar.id.clone()).or_default() += 1;
        }
    }
    for calendar in &mut calendars {
        calendar.date_count = counts.get(&calendar.id).copied().unwrap_or(0);
    }
    Ok(calendars)
}

async fn calendar_by_id(conn: &mut SqliteConnection, id: &str) -> CoreResult<Calendar> {
    calendars_with_counts(conn)
        .await?
        .into_iter()
        .find(|calendar| calendar.id == id)
        .ok_or_else(|| CoreError::not_found("calendar", id))
}

async fn write_period(
    conn: &mut SqliteConnection,
    id: &str,
    input: &PeriodInput,
    create: bool,
) -> CoreResult<Period> {
    let name = validated_label("name", &input.name, PERIOD_NAME_MAX_CHARS)?;
    let description = validated_text(
        "description",
        &input.description,
        PERIOD_DESCRIPTION_MAX_CHARS,
        true,
    )?;
    let calendars = store::calendars(conn).await?;
    let start = normalized_date(&calendars, &input.start)?;
    let end = input
        .end
        .as_ref()
        .map(|date| normalized_date(&calendars, date))
        .transpose()?;
    let write = store::PeriodWrite {
        id,
        name: &name,
        description: &description,
        start: &start,
        end: end.as_ref(),
        now: &now(),
    };
    if create {
        store::insert_period(conn, &write).await?;
    } else if !store::update_period(conn, &write).await? {
        return Err(CoreError::not_found("period", id));
    }
    let place = placement(&calendars, &start, end.as_ref());
    Ok(Period {
        id: id.to_owned(),
        name,
        description,
        start_shown: start.clone(),
        end_shown: end.clone(),
        start_day: day_of(place.span.start),
        end_day: end.as_ref().map(|_| day_of(place.span.end)),
        start,
        end,
    })
}

fn sort_undated(events: &mut [EventRecord]) {
    events.sort_by(|a, b| {
        a.sequence
            .cmp(&b.sequence)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.id.cmp(&b.id))
    });
}

fn related(event: &EventRecord) -> RelatedEntity {
    RelatedEntity {
        id: event.id.clone(),
        name: event.name.clone(),
        category_id: event.category_id.clone(),
    }
}

/// Lugares que contêm cada lugar, pelas relações "fica em" (em cadeia).
fn containers(located: &[(String, String)]) -> HashMap<&str, HashSet<&str>> {
    let mut direct: HashMap<&str, Vec<&str>> = HashMap::new();
    for (place, container) in located {
        direct
            .entry(place.as_str())
            .or_default()
            .push(container.as_str());
    }
    let mut all = HashMap::new();
    for place in direct.keys() {
        let mut seen: HashSet<&str> = HashSet::new();
        let mut stack: Vec<&str> = direct.get(place).cloned().unwrap_or_default();
        while let Some(next) = stack.pop() {
            if seen.insert(next)
                && let Some(more) = direct.get(next)
            {
                stack.extend(more.iter().copied());
            }
        }
        all.insert(*place, seen);
    }
    all
}

/// O que a linha do tempo lê além dos acontecimentos e períodos.
pub(super) struct TimelineInputs<'a> {
    pub participants: &'a [ParticipantRecord],
    pub life: &'a [(String, String, DateParts)],
    pub located: &'a [(String, String)],
    /// Acontecimento → linhas de enredo das cenas ligadas.
    pub threads: &'a HashMap<String, Vec<String>>,
}

/// A linha do tempo, os avisos sobre os acontecimentos e períodos, e o começo
/// de cada acontecimento datado (para a verificação das cenas e relações).
pub(super) struct BuiltTimeline {
    pub timeline: Timeline,
    pub warnings: Vec<TimelineWarning>,
    pub starts: HashMap<String, i64>,
}

#[allow(clippy::too_many_lines)]
pub(super) fn build_timeline(
    calendars: &[Calendar],
    display: &Calendar,
    events: Vec<EventRecord>,
    inputs: &TimelineInputs<'_>,
    periods: Vec<store::PeriodRecord>,
) -> BuiltTimeline {
    let TimelineInputs {
        participants,
        life,
        located,
        threads,
    } = *inputs;
    let mut warnings = Vec::new();
    let mut by_event: HashMap<&str, Vec<&ParticipantRecord>> = HashMap::new();
    for participant in participants {
        by_event
            .entry(participant.event_id.as_str())
            .or_default()
            .push(participant);
    }

    // Períodos, pelo começo.
    let mut placed_periods = Vec::new();
    for period in periods {
        let Some(start) = period.start.clone() else {
            continue;
        };
        let place = placement(calendars, &start, period.end.as_ref());
        let open_span = Span {
            start: place.span.start,
            end: if period.end.is_some() {
                place.span.end
            } else {
                i64::MAX
            },
        };
        let about_period = |kind| {
            let mut warning = TimelineWarning::new(kind, &["period", &period.id]);
            warning.period_id = Some(period.id.clone());
            warning.period_name = Some(period.name.clone());
            warning
        };
        if !place.fits {
            warnings.push(about_period(WarningKind::OutsideCalendar));
        }
        if place.end.is_some_and(|end| end.end < place.start.start) {
            warnings.push(about_period(WarningKind::EndBeforeStart));
        }
        let item = Period {
            start_day: day_of(place.span.start),
            end_day: period.end.as_ref().map(|_| day_of(place.span.end)),
            start_shown: shown(calendars, display, &start),
            end_shown: period
                .end
                .as_ref()
                .map(|end| shown(calendars, display, end)),
            id: period.id,
            name: period.name,
            description: period.description,
            start,
            end: period.end,
        };
        placed_periods.push((open_span, item));
    }
    placed_periods
        .sort_by(|(a, x), (b, y)| a.start.cmp(&b.start).then_with(|| x.name.cmp(&y.name)));

    let (mut dated, mut undated): (Vec<EventRecord>, Vec<EventRecord>) =
        events.into_iter().partition(|event| event.start.is_some());
    sort_undated(&mut undated);
    let mut placed_events: Vec<(Placement, EventRecord)> = dated
        .drain(..)
        .filter_map(|event| {
            let start = event.start.clone()?;
            Some((placement(calendars, &start, event.end.as_ref()), event))
        })
        .collect();
    placed_events.sort_by(|(a, x), (b, y)| {
        a.span
            .start
            .cmp(&b.span.start)
            .then_with(|| x.sequence.cmp(&y.sequence))
            .then_with(|| x.name.to_lowercase().cmp(&y.name.to_lowercase()))
            .then_with(|| x.id.cmp(&y.id))
    });

    let participants_of = |id: &str| -> Vec<RelatedEntity> {
        by_event
            .get(id)
            .map(|list| list.iter().map(|record| record.entity.clone()).collect())
            .unwrap_or_default()
    };

    // Avisos de cada acontecimento.
    let mut births: HashMap<&str, Span> = HashMap::new();
    let mut deaths: HashMap<&str, Span> = HashMap::new();
    for (entity, key, date) in life {
        if let Some((span, _)) = placed(calendars, date) {
            match key.as_str() {
                "birth_date" => {
                    births.insert(entity.as_str(), span);
                }
                "death_date" => {
                    deaths.insert(entity.as_str(), span);
                }
                _ => {}
            }
        }
    }
    for (place, event) in &placed_events {
        let this = related(event);
        let about_event = |kind, ids: &[&str]| {
            let mut warning = TimelineWarning::new(kind, ids);
            warning.event = Some(this.clone());
            warning
        };
        if !place.fits {
            warnings.push(about_event(WarningKind::OutsideCalendar, &[&event.id]));
        }
        if place.end.is_some_and(|end| end.end < place.start.start) {
            warnings.push(about_event(WarningKind::EndBeforeStart, &[&event.id]));
        }
        for participant in by_event.get(event.id.as_str()).into_iter().flatten() {
            let id = participant.entity.id.as_str();
            if births
                .get(id)
                .is_some_and(|birth| place.span.end < birth.start)
            {
                let mut warning = about_event(WarningKind::BeforeBirth, &[id, &event.id]);
                warning.entity = Some(participant.entity.clone());
                warnings.push(warning);
            }
            if deaths
                .get(id)
                .is_some_and(|death| place.span.start > death.end)
            {
                let mut warning = about_event(WarningKind::AfterDeath, &[id, &event.id]);
                warning.entity = Some(participant.entity.clone());
                warnings.push(warning);
            }
        }
    }

    // A mesma personagem em dois lugares ao mesmo tempo: só entre
    // acontecimentos datados até o dia, com lugar nos dois.
    let containers = containers(located);
    let compatible = |a: &str, b: &str| {
        a == b
            || containers.get(a).is_some_and(|set| set.contains(b))
            || containers.get(b).is_some_and(|set| set.contains(a))
    };
    let precise = |event: &EventRecord| {
        event
            .start
            .as_ref()
            .is_some_and(|date| date.precision() >= DatePrecision::Day)
            && event
                .end
                .as_ref()
                .is_none_or(|date| date.precision() >= DatePrecision::Day)
    };
    let places_of = |id: &str| -> Vec<&str> {
        by_event
            .get(id)
            .map(|list| {
                list.iter()
                    .filter(|record| {
                        record
                            .category_key
                            .as_deref()
                            .is_some_and(|key| PLACE_CATEGORY_KEYS.contains(&key))
                    })
                    .map(|record| record.entity.id.as_str())
                    .collect()
            })
            .unwrap_or_default()
    };
    let around = |id: &str| -> Vec<String> {
        let mut ids: Vec<String> = Vec::new();
        for place in places_of(id) {
            for found in
                std::iter::once(place).chain(containers.get(place).into_iter().flatten().copied())
            {
                if !ids.iter().any(|known| known == found) {
                    ids.push(found.to_owned());
                }
            }
        }
        ids
    };
    let mut by_character: HashMap<&str, Vec<usize>> = HashMap::new();
    for (index, (_, event)) in placed_events.iter().enumerate() {
        if !precise(event) || places_of(&event.id).is_empty() {
            continue;
        }
        for participant in by_event.get(event.id.as_str()).into_iter().flatten() {
            if participant.group_key == "characters" {
                by_character
                    .entry(participant.entity.id.as_str())
                    .or_default()
                    .push(index);
            }
        }
    }
    let mut characters: Vec<&&str> = by_character.keys().collect();
    characters.sort();
    for character in characters {
        let indexes = &by_character[*character];
        for (position, &a) in indexes.iter().enumerate() {
            for &b in &indexes[position + 1..] {
                let (first, event_a) = &placed_events[a];
                let (second, event_b) = &placed_events[b];
                if !first.span.overlaps(&second.span) {
                    continue;
                }
                let places_a = places_of(&event_a.id);
                let places_b = places_of(&event_b.id);
                let together = places_a
                    .iter()
                    .any(|pa| places_b.iter().any(|pb| compatible(pa, pb)));
                if together {
                    continue;
                }
                let entity = by_event[event_a.id.as_str()]
                    .iter()
                    .find(|record| record.entity.id == **character)
                    .map(|record| record.entity.clone());
                let mut warning = TimelineWarning::new(
                    WarningKind::TwoPlacesAtOnce,
                    &[character, &event_a.id, &event_b.id],
                );
                warning.event = Some(related(event_a));
                warning.other_event = Some(related(event_b));
                warning.entity = entity;
                warnings.push(warning);
            }
        }
    }

    let mut slot = 0_u32;
    let mut last_start: Option<i64> = None;
    let timeline_events = placed_events
        .iter()
        .map(|(place, event)| {
            if last_start.is_some_and(|start| start != place.span.start) {
                slot += 1;
            }
            last_start = Some(place.span.start);
            TimelineEvent {
                id: event.id.clone(),
                name: event.name.clone(),
                summary: event.summary.clone(),
                start_week_day: event
                    .start
                    .as_ref()
                    .map(|date| shown(calendars, display, date))
                    .and_then(|date| display.week_day(&date))
                    .and_then(|day| display.week_days.get(day as usize).cloned()),
                start_shown: event
                    .start
                    .as_ref()
                    .map(|date| shown(calendars, display, date)),
                end_shown: event
                    .end
                    .as_ref()
                    .map(|date| shown(calendars, display, date)),
                start: event.start.clone(),
                end: event.end.clone(),
                slot,
                participants: participants_of(&event.id),
                period_ids: placed_periods
                    .iter()
                    .filter(|(span, _)| span.overlaps(&place.span))
                    .map(|(_, period)| period.id.clone())
                    .collect(),
                start_day: day_of(place.span.start),
                end_day: day_of(place.span.end),
                place_ids: around(&event.id),
                thread_ids: threads.get(&event.id).cloned().unwrap_or_default(),
            }
        })
        .collect();
    let undated = undated
        .iter()
        .map(|event| TimelineEvent {
            id: event.id.clone(),
            name: event.name.clone(),
            summary: event.summary.clone(),
            start: None,
            end: None,
            start_shown: None,
            start_week_day: None,
            end_shown: None,
            slot: 0,
            participants: participants_of(&event.id),
            period_ids: Vec::new(),
            start_day: 0.0,
            end_day: 0.0,
            place_ids: around(&event.id),
            thread_ids: threads.get(&event.id).cloned().unwrap_or_default(),
        })
        .collect();
    let first = placed_events
        .iter()
        .map(|(place, _)| place.span.start)
        .chain(placed_periods.iter().map(|(span, _)| span.start))
        .min();
    let last = placed_events
        .iter()
        .map(|(place, _)| place.span.end)
        .chain(
            placed_periods
                .iter()
                .filter(|(span, _)| span.end != i64::MAX)
                .map(|(span, _)| span.end),
        )
        .max();
    let marks = match (first, last) {
        (Some(first), Some(last)) => ruler_marks(display, first, last),
        _ => Vec::new(),
    };
    let starts = placed_events
        .iter()
        .map(|(place, event)| (event.id.clone(), place.span.start))
        .collect();
    BuiltTimeline {
        timeline: Timeline {
            calendar_id: display.id.clone(),
            events: timeline_events,
            undated,
            periods: placed_periods
                .into_iter()
                .map(|(_, period)| period)
                .collect(),
            marks,
        },
        warnings,
        starts,
    }
}

#[cfg(test)]
mod tests;
