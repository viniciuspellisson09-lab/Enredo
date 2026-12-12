//! SQL da cronologia: calendários, datas e participantes dos acontecimentos,
//! ligações com o manuscrito e períodos.

use std::collections::HashMap;

use serde_json::Value;
use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::calendar::{
    Calendar, CalendarDraft, CalendarEra, CalendarMonth, DateParts, LeapRule,
};
use crate::domain::relationship::RelatedEntity;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::manuscript_store::count;

fn stored_invalid(what: &str) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(
        format!("stored {what} is invalid").into(),
    ))
}

fn small(row: &SqliteRow, column: &str) -> CoreResult<u32> {
    let value: i64 = row.try_get(column)?;
    u32::try_from(value).map_err(|_| stored_invalid(column))
}

/// Uma data guardada em JSON. Datas ilegíveis contam como ausentes.
pub fn parse_date(text: Option<String>) -> Option<DateParts> {
    let value: Value = serde_json::from_str(&text?).ok()?;
    DateParts::from_value(&value)
}

fn date_text(date: Option<&DateParts>) -> Option<String> {
    date.map(|date| date.to_value().to_string())
}

// ------------------------------------------------------------ calendários

pub async fn calendars(conn: &mut SqliteConnection) -> CoreResult<Vec<Calendar>> {
    let rows = sqlx::query(concat!(
        "SELECT id, name, built_in_key, is_default, week_days, week_offset, hours_per_day, ",
        "leap_rule, leap_years, leap_month, leap_days, epoch_day, position ",
        "FROM calendars ORDER BY position, id"
    ))
    .fetch_all(&mut *conn)
    .await?;
    let month_rows = sqlx::query(
        "SELECT calendar_id, name, days FROM calendar_months ORDER BY calendar_id, position",
    )
    .fetch_all(&mut *conn)
    .await?;
    let era_rows = sqlx::query(concat!(
        "SELECT id, calendar_id, name, abbreviation, backward, length_years ",
        "FROM calendar_eras ORDER BY calendar_id, position"
    ))
    .fetch_all(&mut *conn)
    .await?;
    let mut calendars = Vec::with_capacity(rows.len());
    for row in &rows {
        let id: String = row.try_get("id")?;
        let mut months = Vec::new();
        for month in &month_rows {
            let calendar: String = month.try_get("calendar_id")?;
            if calendar == id {
                months.push(CalendarMonth {
                    name: month.try_get("name")?,
                    days: small(month, "days")?,
                });
            }
        }
        let mut eras = Vec::new();
        for era in &era_rows {
            let calendar: String = era.try_get("calendar_id")?;
            if calendar == id {
                let backward: i64 = era.try_get("backward")?;
                let length: Option<i64> = era.try_get("length_years")?;
                eras.push(CalendarEra {
                    id: era.try_get("id")?,
                    name: era.try_get("name")?,
                    abbreviation: era.try_get("abbreviation")?,
                    backward: backward == 1,
                    length_years: length
                        .map(|length| {
                            u32::try_from(length).map_err(|_| stored_invalid("era length"))
                        })
                        .transpose()?,
                });
            }
        }
        let week_days: String = row.try_get("week_days")?;
        let week_days: Vec<String> =
            serde_json::from_str(&week_days).map_err(|_| stored_invalid("week days"))?;
        let leap_rule: String = row.try_get("leap_rule")?;
        let leap = match leap_rule.as_str() {
            "none" => LeapRule::None,
            "gregorian" => LeapRule::Gregorian,
            "every" => LeapRule::Every {
                years: small(row, "leap_years")?,
                month: small(row, "leap_month")?,
                days: small(row, "leap_days")?,
            },
            _ => return Err(stored_invalid("leap rule")),
        };
        let is_default: i64 = row.try_get("is_default")?;
        calendars.push(Calendar {
            id,
            name: row.try_get("name")?,
            built_in_key: row.try_get("built_in_key")?,
            is_default: is_default == 1,
            months,
            eras,
            week_days,
            week_offset: small(row, "week_offset")?,
            hours_per_day: small(row, "hours_per_day")?,
            leap,
            epoch_day: row.try_get("epoch_day")?,
            starts_on: DateParts {
                calendar_id: None,
                era: None,
                year: 1,
                month: Some(1),
                day: Some(1),
                hour: None,
                minute: None,
            },
            position: count(row, "position")?,
            date_count: 0,
        });
    }
    Ok(calendars)
}

pub async fn next_calendar_position(conn: &mut SqliteConnection) -> CoreResult<i64> {
    let next: i64 = sqlx::query_scalar("SELECT coalesce(max(position) + 1, 0) FROM calendars")
        .fetch_one(conn)
        .await?;
    Ok(next)
}

fn leap_columns(leap: &LeapRule) -> (&'static str, Option<i64>, Option<i64>, Option<i64>) {
    match leap {
        LeapRule::None => ("none", None, None, None),
        LeapRule::Gregorian => ("gregorian", None, None, None),
        LeapRule::Every { years, month, days } => (
            "every",
            Some(i64::from(*years)),
            Some(i64::from(*month)),
            Some(i64::from(*days)),
        ),
    }
}

/// Grava os campos do calendário, os meses e as eras (as eras já com id).
pub async fn write_calendar(
    conn: &mut SqliteConnection,
    id: &str,
    draft: &CalendarDraft,
    position: Option<i64>,
    now: &str,
) -> CoreResult<()> {
    let (rule, years, month, days) = leap_columns(&draft.leap);
    let week_days = serde_json::to_string(&draft.week_days).unwrap_or_else(|_| String::from("[]"));
    match position {
        Some(position) => {
            sqlx::query(concat!(
                "INSERT INTO calendars (id, name, week_days, week_offset, hours_per_day, leap_rule, ",
                "leap_years, leap_month, leap_days, epoch_day, position, created_at, updated_at) ",
                "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)"
            ))
            .bind(id)
            .bind(&draft.name)
            .bind(&week_days)
            .bind(i64::from(draft.week_offset))
            .bind(i64::from(draft.hours_per_day))
            .bind(rule)
            .bind(years)
            .bind(month)
            .bind(days)
            .bind(draft.epoch_day)
            .bind(position)
            .bind(now)
            .execute(&mut *conn)
            .await?;
        }
        None => {
            sqlx::query(concat!(
                "UPDATE calendars SET name = ?2, week_days = ?3, week_offset = ?4, ",
                "hours_per_day = ?5, leap_rule = ?6, leap_years = ?7, leap_month = ?8, ",
                "leap_days = ?9, epoch_day = ?10, updated_at = ?11 WHERE id = ?1"
            ))
            .bind(id)
            .bind(&draft.name)
            .bind(&week_days)
            .bind(i64::from(draft.week_offset))
            .bind(i64::from(draft.hours_per_day))
            .bind(rule)
            .bind(years)
            .bind(month)
            .bind(days)
            .bind(draft.epoch_day)
            .bind(now)
            .execute(&mut *conn)
            .await?;
        }
    }
    sqlx::query("DELETE FROM calendar_months WHERE calendar_id = ?1")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    for (position, month) in draft.months.iter().enumerate() {
        sqlx::query(
            "INSERT INTO calendar_months (calendar_id, position, name, days) VALUES (?1, ?2, ?3, ?4)",
        )
        .bind(id)
        .bind(i64::try_from(position).unwrap_or(i64::MAX))
        .bind(&month.name)
        .bind(i64::from(month.days))
        .execute(&mut *conn)
        .await?;
    }
    sqlx::query("DELETE FROM calendar_eras WHERE calendar_id = ?1")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    for (position, era) in draft.eras.iter().enumerate() {
        sqlx::query(concat!(
            "INSERT INTO calendar_eras (id, calendar_id, position, name, abbreviation, backward, ",
            "length_years) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"
        ))
        .bind(&era.id)
        .bind(id)
        .bind(i64::try_from(position).unwrap_or(i64::MAX))
        .bind(&era.name)
        .bind(&era.abbreviation)
        .bind(i64::from(era.backward))
        .bind(era.length_years.map(i64::from))
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

pub async fn set_default_calendar(
    conn: &mut SqliteConnection,
    id: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(
        "UPDATE calendars SET is_default = 0, updated_at = ?1 WHERE is_default = 1 AND id <> ?2",
    )
    .bind(now)
    .bind(id)
    .execute(&mut *conn)
    .await?;
    sqlx::query("UPDATE calendars SET is_default = 1, updated_at = ?1 WHERE id = ?2")
        .bind(now)
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_calendar(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM calendars WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Toda data guardada no projeto (campos de fichas, lixeira inclusive,
/// acontecimentos e períodos), para contar e conferir o uso dos calendários.
pub async fn all_dates(conn: &mut SqliteConnection) -> CoreResult<Vec<DateParts>> {
    let texts: Vec<String> = sqlx::query_scalar(concat!(
        "SELECT v.value FROM entity_values v JOIN template_fields f ON f.id = v.field_id ",
        "WHERE f.field_type = 'date' ",
        "UNION ALL SELECT start_value FROM event_dates WHERE start_value IS NOT NULL ",
        "UNION ALL SELECT end_value FROM event_dates WHERE end_value IS NOT NULL ",
        "UNION ALL SELECT start_value FROM periods ",
        "UNION ALL SELECT end_value FROM periods WHERE end_value IS NOT NULL"
    ))
    .fetch_all(conn)
    .await?;
    Ok(texts
        .into_iter()
        .filter_map(|text| parse_date(Some(text)))
        .collect())
}

// ------------------------------------------------------- acontecimentos

pub async fn event_dates(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<(Option<DateParts>, Option<DateParts>)> {
    let row = sqlx::query("SELECT start_value, end_value FROM event_dates WHERE entity_id = ?1")
        .bind(entity_id)
        .fetch_optional(conn)
        .await?;
    match row {
        Some(row) => Ok((
            parse_date(row.try_get("start_value")?),
            parse_date(row.try_get("end_value")?),
        )),
        None => Ok((None, None)),
    }
}

pub async fn set_event_dates(
    conn: &mut SqliteConnection,
    entity_id: &str,
    start: Option<&DateParts>,
    end: Option<&DateParts>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO event_dates (entity_id, start_value, end_value, updated_at) ",
        "VALUES (?1, ?2, ?3, ?4) ON CONFLICT (entity_id) DO UPDATE SET ",
        "start_value = excluded.start_value, end_value = excluded.end_value, ",
        "updated_at = excluded.updated_at"
    ))
    .bind(entity_id)
    .bind(date_text(start))
    .bind(date_text(end))
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_event_sequence(
    conn: &mut SqliteConnection,
    entity_id: &str,
    sequence: i64,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO event_dates (entity_id, sequence, updated_at) VALUES (?1, ?2, ?3) ",
        "ON CONFLICT (entity_id) DO UPDATE SET sequence = excluded.sequence, ",
        "updated_at = excluded.updated_at"
    ))
    .bind(entity_id)
    .bind(sequence)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

/// Participante de um acontecimento, com a categoria dele.
pub struct ParticipantRecord {
    pub event_id: String,
    pub entity: RelatedEntity,
    pub role: String,
    pub category_key: Option<String>,
    pub group_key: String,
}

macro_rules! participant_query {
    ($filter:literal) => {
        concat!(
            "SELECT p.event_id, p.role, x.id, x.name, x.category_id, c.built_in_key, c.group_key ",
            "FROM event_participants p JOIN entities x ON x.id = p.entity_id ",
            "JOIN categories c ON c.id = x.category_id ",
            "WHERE x.deleted_at IS NULL ",
            $filter,
            " ORDER BY p.event_id, p.position, p.entity_id"
        )
    };
}

fn participant_from_row(row: &SqliteRow) -> CoreResult<ParticipantRecord> {
    Ok(ParticipantRecord {
        event_id: row.try_get("event_id")?,
        entity: RelatedEntity {
            id: row.try_get("id")?,
            name: row.try_get("name")?,
            category_id: row.try_get("category_id")?,
        },
        role: row.try_get("role")?,
        category_key: row.try_get("built_in_key")?,
        group_key: row.try_get("group_key")?,
    })
}

pub async fn participants_of(
    conn: &mut SqliteConnection,
    event_id: &str,
) -> CoreResult<Vec<ParticipantRecord>> {
    let rows = sqlx::query(participant_query!("AND p.event_id = ?1"))
        .bind(event_id)
        .fetch_all(conn)
        .await?;
    rows.iter().map(participant_from_row).collect()
}

pub async fn all_participants(conn: &mut SqliteConnection) -> CoreResult<Vec<ParticipantRecord>> {
    let rows = sqlx::query(participant_query!("")).fetch_all(conn).await?;
    rows.iter().map(participant_from_row).collect()
}

/// Ids de todos os participantes do acontecimento, também os que estão na
/// lixeira, na ordem.
pub async fn participant_ids(
    conn: &mut SqliteConnection,
    event_id: &str,
) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(
        "SELECT entity_id FROM event_participants WHERE event_id = ?1 ORDER BY position, entity_id",
    )
    .bind(event_id)
    .fetch_all(conn)
    .await?)
}

pub async fn insert_participant(
    conn: &mut SqliteConnection,
    event_id: &str,
    entity_id: &str,
    role: &str,
    position: i64,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO event_participants (event_id, entity_id, role, position, created_at) ",
        "VALUES (?1, ?2, ?3, ?4, ?5)"
    ))
    .bind(event_id)
    .bind(entity_id)
    .bind(role)
    .bind(position)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_participant(
    conn: &mut SqliteConnection,
    event_id: &str,
    entity_id: &str,
    role: &str,
) -> CoreResult<bool> {
    let done = sqlx::query(
        "UPDATE event_participants SET role = ?3 WHERE event_id = ?1 AND entity_id = ?2",
    )
    .bind(event_id)
    .bind(entity_id)
    .bind(role)
    .execute(conn)
    .await?;
    Ok(done.rows_affected() > 0)
}

pub async fn delete_participant(
    conn: &mut SqliteConnection,
    event_id: &str,
    entity_id: &str,
) -> CoreResult<bool> {
    let done = sqlx::query("DELETE FROM event_participants WHERE event_id = ?1 AND entity_id = ?2")
        .bind(event_id)
        .bind(entity_id)
        .execute(conn)
        .await?;
    Ok(done.rows_affected() > 0)
}

pub async fn linked_nodes(conn: &mut SqliteConnection, entity_id: &str) -> CoreResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT node_id FROM node_entities WHERE entity_id = ?1")
            .bind(entity_id)
            .fetch_all(conn)
            .await?,
    )
}

pub async fn link_node(
    conn: &mut SqliteConnection,
    entity_id: &str,
    node_id: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(
        "INSERT OR IGNORE INTO node_entities (node_id, entity_id, created_at) VALUES (?1, ?2, ?3)",
    )
    .bind(node_id)
    .bind(entity_id)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn unlink_node(
    conn: &mut SqliteConnection,
    entity_id: &str,
    node_id: &str,
) -> CoreResult<()> {
    sqlx::query("DELETE FROM node_entities WHERE node_id = ?1 AND entity_id = ?2")
        .bind(node_id)
        .bind(entity_id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Copia as datas de um acontecimento para a cópia dele.
pub async fn copy_event_dates(
    conn: &mut SqliteConnection,
    from: &str,
    to: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO event_dates (entity_id, start_value, end_value, sequence, updated_at) ",
        "SELECT ?2, start_value, end_value, sequence, ?3 FROM event_dates WHERE entity_id = ?1"
    ))
    .bind(from)
    .bind(to)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

/// Acontecimento fora da lixeira, com as datas.
pub struct EventRecord {
    pub id: String,
    pub category_id: String,
    pub name: String,
    pub summary: String,
    pub start: Option<DateParts>,
    pub end: Option<DateParts>,
    pub sequence: i64,
}

pub async fn live_events(conn: &mut SqliteConnection) -> CoreResult<Vec<EventRecord>> {
    let rows = sqlx::query(concat!(
        "SELECT e.id, e.category_id, e.name, e.summary, d.start_value, d.end_value, coalesce(d.sequence, 0) AS sequence ",
        "FROM entities e JOIN categories c ON c.id = e.category_id ",
        "LEFT JOIN event_dates d ON d.entity_id = e.id ",
        "WHERE c.built_in_key = 'event' AND e.deleted_at IS NULL"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(EventRecord {
                id: row.try_get("id")?,
                category_id: row.try_get("category_id")?,
                name: row.try_get("name")?,
                summary: row.try_get("summary")?,
                start: parse_date(row.try_get("start_value")?),
                end: parse_date(row.try_get("end_value")?),
                sequence: row.try_get("sequence")?,
            })
        })
        .collect()
}

/// Datas de nascimento e de morte das fichas fora da lixeira (campos de data
/// com as chaves `birth_date` e `death_date`).
pub async fn life_dates(
    conn: &mut SqliteConnection,
) -> CoreResult<Vec<(String, String, DateParts)>> {
    let rows = sqlx::query(concat!(
        "SELECT v.entity_id, f.key, v.value FROM entity_values v ",
        "JOIN template_fields f ON f.id = v.field_id JOIN entities e ON e.id = v.entity_id ",
        "WHERE f.field_type = 'date' AND f.key IN ('birth_date', 'death_date') ",
        "AND f.removed_at IS NULL AND e.deleted_at IS NULL AND f.section_id IN ",
        "(SELECT s.id FROM template_sections s WHERE s.template_id = e.template_id)"
    ))
    .fetch_all(conn)
    .await?;
    let mut dates = Vec::new();
    for row in &rows {
        if let Some(date) = parse_date(row.try_get("value")?) {
            dates.push((row.try_get("entity_id")?, row.try_get("key")?, date));
        }
    }
    Ok(dates)
}

/// Pares (lugar, onde ele fica) das relações "fica em".
pub async fn located_in(conn: &mut SqliteConnection) -> CoreResult<Vec<(String, String)>> {
    let rows = sqlx::query(concat!(
        "SELECT r.source_id, r.target_id FROM relationships r ",
        "JOIN relationship_types t ON t.id = r.type_id WHERE t.built_in_key = 'located_in'"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| Ok((row.try_get("source_id")?, row.try_get("target_id")?)))
        .collect()
}

// --------------------------------------------------------------- períodos

pub struct PeriodRecord {
    pub id: String,
    pub name: String,
    pub description: String,
    pub start: Option<DateParts>,
    pub end: Option<DateParts>,
}

pub async fn periods(conn: &mut SqliteConnection) -> CoreResult<Vec<PeriodRecord>> {
    let rows = sqlx::query("SELECT id, name, description, start_value, end_value FROM periods")
        .fetch_all(conn)
        .await?;
    rows.iter()
        .map(|row| {
            Ok(PeriodRecord {
                id: row.try_get("id")?,
                name: row.try_get("name")?,
                description: row.try_get("description")?,
                start: parse_date(row.try_get("start_value")?),
                end: parse_date(row.try_get("end_value")?),
            })
        })
        .collect()
}

pub struct PeriodWrite<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub description: &'a str,
    pub start: &'a DateParts,
    pub end: Option<&'a DateParts>,
    pub now: &'a str,
}

pub async fn insert_period(
    conn: &mut SqliteConnection,
    period: &PeriodWrite<'_>,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO periods (id, name, description, start_value, end_value, created_at, updated_at) ",
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)"
    ))
    .bind(period.id)
    .bind(period.name)
    .bind(period.description)
    .bind(period.start.to_value().to_string())
    .bind(date_text(period.end))
    .bind(period.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_period(
    conn: &mut SqliteConnection,
    period: &PeriodWrite<'_>,
) -> CoreResult<bool> {
    let done = sqlx::query(concat!(
        "UPDATE periods SET name = ?2, description = ?3, start_value = ?4, end_value = ?5, ",
        "updated_at = ?6 WHERE id = ?1"
    ))
    .bind(period.id)
    .bind(period.name)
    .bind(period.description)
    .bind(period.start.to_value().to_string())
    .bind(date_text(period.end))
    .bind(period.now)
    .execute(conn)
    .await?;
    Ok(done.rows_affected() > 0)
}

pub async fn delete_period(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let done = sqlx::query("DELETE FROM periods WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(done.rows_affected() > 0)
}

/// Linhas de enredo de cada acontecimento: as das cenas ligadas a ele e, num
/// capítulo ligado, as das cenas do capítulo. Só cenas e linhas fora da
/// lixeira.
pub async fn event_threads(
    conn: &mut SqliteConnection,
) -> CoreResult<HashMap<String, Vec<String>>> {
    let rows = sqlx::query(concat!(
        "SELECT DISTINCT ne.entity_id, st.thread_id, t.position ",
        "FROM node_entities ne JOIN manuscript_nodes n ON n.id = ne.node_id ",
        "JOIN manuscript_nodes s ON (s.id = n.id OR s.parent_id = n.id) AND s.deleted_at IS NULL ",
        "JOIN scene_threads st ON st.node_id = s.id ",
        "JOIN plot_threads t ON t.id = st.thread_id AND t.deleted_at IS NULL ",
        "WHERE n.deleted_at IS NULL ",
        "ORDER BY ne.entity_id, t.position, st.thread_id"
    ))
    .fetch_all(conn)
    .await?;
    let mut threads: HashMap<String, Vec<String>> = HashMap::new();
    for row in &rows {
        let event: String = row.try_get("entity_id")?;
        let thread: String = row.try_get("thread_id")?;
        let list = threads.entry(event).or_default();
        if !list.contains(&thread) {
            list.push(thread);
        }
    }
    Ok(threads)
}
