//! Verificação temporal e régua (FASE 3, etapa 3.6): as regras puras que não
//! dependem do banco. Cenas fora da ordem dos acontecimentos (aviso), momentos
//! de uma relação fora de ordem (conflito), a junção com as marcas de
//! intencional e as marcas do eixo da régua.

use std::collections::HashMap;

use crate::domain::calendar::{Calendar, DateParts, DatePrecision};
use crate::domain::relationship::{RelatedEntity, RelationshipAnchor};
use crate::domain::text::validated_text;
use crate::domain::timeline::{
    CheckSeverity, IGNORE_REASON_MAX_CHARS, IgnoredCheck, MarkLevel, RulerMark, TimelineCheck,
    TimelineChecks, TimelineWarning, WarningKind,
};
use crate::error::{CoreError, CoreResult};

pub const DAY_MINUTES: i64 = 1_440;

/// Capítulo ou cena na ordem do livro, com o começo do acontecimento mais
/// antigo ligado a ela (em minutos da linha comum), se houver.
#[derive(Debug, Clone)]
pub struct TimedNode {
    pub anchor: RelationshipAnchor,
    pub book_id: String,
    pub time: Option<i64>,
}

/// Uma cena cujos acontecimentos são anteriores aos de uma cena que vem
/// antes no mesmo livro. A outra cena é a que, antes dela, chegou mais longe
/// no tempo. Cada livro conta à parte.
pub fn scenes_out_of_order(nodes: &[TimedNode]) -> Vec<TimelineWarning> {
    let mut warnings = Vec::new();
    let mut furthest: Option<(&str, i64, &RelationshipAnchor)> = None;
    for node in nodes {
        if furthest.is_some_and(|(book, _, _)| book != node.book_id) {
            furthest = None;
        }
        let Some(time) = node.time else { continue };
        match furthest {
            Some((_, max, anchor)) if time < max => {
                let mut warning = TimelineWarning::new(
                    WarningKind::SceneOutOfOrder,
                    &[&node.anchor.id, &anchor.id],
                );
                warning.scenes = vec![node.anchor.clone(), anchor.clone()];
                warnings.push(warning);
            }
            Some((_, max, _)) if time <= max => {}
            _ => furthest = Some((node.book_id.as_str(), time, &node.anchor)),
        }
    }
    warnings
}

/// Marco de um momento da evolução, já posto no tempo ou no livro.
#[derive(Debug, Clone)]
pub enum PointMark {
    /// Acontecimento datado e o começo dele.
    Event(RelatedEntity, i64),
    /// Item do livro e a posição dele na ordem do manuscrito.
    Node(RelationshipAnchor, usize),
    /// Sem marco, ou marco sem data ou na lixeira.
    None,
}

#[derive(Debug, Clone)]
pub struct RelationshipPoints {
    pub id: String,
    pub source: RelatedEntity,
    pub target: RelatedEntity,
    /// Na ordem do autor: (id do momento, marco).
    pub points: Vec<(String, PointMark)>,
}

/// Momentos que voltam no tempo (ou no livro) em relação a um anterior da
/// mesma relação. Acontecimentos se comparam entre si, itens do livro entre
/// si.
pub fn relationship_out_of_order(relationship: &RelationshipPoints) -> Vec<TimelineWarning> {
    let mut warnings = Vec::new();
    let mut latest_event: Option<(&RelatedEntity, i64)> = None;
    let mut latest_node: Option<(&RelationshipAnchor, usize)> = None;
    let base = |point: &str| {
        let mut warning = TimelineWarning::new(
            WarningKind::RelationshipOutOfOrder,
            &[&relationship.id, point],
        );
        warning.relationship_id = Some(relationship.id.clone());
        warning.entity = Some(relationship.source.clone());
        warning.other_entity = Some(relationship.target.clone());
        warning
    };
    for (point, mark) in &relationship.points {
        match mark {
            PointMark::Event(event, time) => match latest_event {
                Some((other, max)) if *time < max => {
                    let mut warning = base(point);
                    warning.event = Some(event.clone());
                    warning.other_event = Some(other.clone());
                    warnings.push(warning);
                }
                Some((_, max)) if *time <= max => {}
                _ => latest_event = Some((event, *time)),
            },
            PointMark::Node(anchor, order) => match latest_node {
                Some((other, max)) if *order < max => {
                    let mut warning = base(point);
                    warning.scenes = vec![anchor.clone(), other.clone()];
                    warnings.push(warning);
                }
                Some((_, max)) if *order <= max => {}
                _ => latest_node = Some((anchor, *order)),
            },
            PointMark::None => {}
        }
    }
    warnings
}

/// Junta os avisos às marcas de intencional e ordena: conflitos em aberto,
/// avisos em aberto, depois os marcados.
pub fn with_marks(
    warnings: Vec<TimelineWarning>,
    ignored: &HashMap<String, IgnoredCheck>,
) -> TimelineChecks {
    let mut checks: Vec<TimelineCheck> = warnings
        .into_iter()
        .map(|warning| TimelineCheck {
            severity: warning.kind.severity(),
            ignored: ignored.get(&warning.key).cloned(),
            warning,
        })
        .collect();
    let rank = |check: &TimelineCheck| match (check.ignored.is_some(), check.severity) {
        (false, CheckSeverity::Conflict) => 0,
        (false, CheckSeverity::Notice) => 1,
        (true, _) => 2,
    };
    checks.sort_by_key(rank);
    let open = |severity| {
        let count = checks
            .iter()
            .filter(|check| check.ignored.is_none() && check.severity == severity)
            .count();
        u32::try_from(count).unwrap_or(u32::MAX)
    };
    TimelineChecks {
        open_conflicts: open(CheckSeverity::Conflict),
        open_notices: open(CheckSeverity::Notice),
        checks,
    }
}

pub fn validated_reason(reason: &str) -> CoreResult<String> {
    let reason = validated_text("reason", reason, IGNORE_REASON_MAX_CHARS, true)?;
    if reason.is_empty() {
        return Err(CoreError::Validation {
            field: "reason",
            reason: String::from("is empty"),
        });
    }
    Ok(reason)
}

// ------------------------------------------------------------ régua

/// Minutos da linha comum em dias, para a régua.
#[allow(clippy::cast_precision_loss)]
pub fn day_of(minute: i64) -> f64 {
    minute as f64 / DAY_MINUTES as f64
}

const MAX_MARKS: i64 = 600;
const YEAR_STEPS: [i64; 10] = [1, 2, 5, 10, 20, 25, 50, 100, 250, 500];

fn year_step(years: i64) -> i64 {
    for step in YEAR_STEPS {
        if years / step <= MAX_MARKS {
            return step;
        }
    }
    let mut step = 1_000;
    while years / step > MAX_MARKS {
        step = step.saturating_mul(10);
    }
    step
}

fn year_label(calendar: &Calendar, parts: &DateParts) -> String {
    let current = calendar.eras.last().map(|era| era.id.as_str());
    match calendar
        .eras
        .iter()
        .find(|era| Some(era.id.as_str()) == parts.era.as_deref())
    {
        Some(era) if Some(era.id.as_str()) != current => {
            let suffix = if era.abbreviation.is_empty() {
                &era.name
            } else {
                &era.abbreviation
            };
            format!("{} {suffix}", parts.year)
        }
        _ => parts.year.to_string(),
    }
}

fn month_name(calendar: &Calendar, parts: &DateParts) -> String {
    parts
        .month
        .and_then(|month| calendar.months.get((month as usize).saturating_sub(1)))
        .map(|month| month.name.clone())
        .unwrap_or_default()
}

/// Marcas do eixo entre dois minutos da linha comum, no calendário mostrado:
/// anos (de 1 em 1 ou num passo redondo) se a linha cobre três anos ou mais,
/// meses se cobre mais de 45 dias, senão dias. Nunca mais de 600.
pub fn ruler_marks(calendar: &Calendar, start: i64, end: i64) -> Vec<RulerMark> {
    let mut marks = Vec::new();
    if end < start {
        return marks;
    }
    let first_year = calendar
        .place(&calendar.convert(start, DatePrecision::Year))
        .span;
    let year_minutes = (first_year.end - first_year.start + 1).max(DAY_MINUTES);
    let years = (end - start) / year_minutes;
    if years >= 3 {
        let step = year_step(years);
        let mut parts = calendar.convert(start, DatePrecision::Year);
        let mut at = calendar.place(&parts).span.start;
        let backward = |parts: &DateParts| {
            calendar
                .eras
                .iter()
                .any(|era| era.backward && Some(era.id.as_str()) == parts.era.as_deref())
        };
        let rest = parts.year.rem_euclid(step);
        if step > 1 && rest != 0 {
            // A primeira marca redonda depois do começo: numa era que conta
            // para trás, o número diminui.
            if backward(&parts) {
                parts.year -= rest;
            } else {
                parts.year += step - rest;
            }
            at = calendar.place(&parts).span.start;
        } else if at < start {
            at = calendar.place(&parts).span.end + 1;
            parts = calendar.convert(at, DatePrecision::Year);
        }
        while at <= end && (marks.len() as i64) < MAX_MARKS {
            marks.push(RulerMark {
                day: day_of(at),
                label: year_label(calendar, &parts),
                level: MarkLevel::Year,
            });
            let mut next = if step == 1 {
                calendar.convert(calendar.place(&parts).span.end + 1, DatePrecision::Year)
            } else {
                calendar.convert(
                    at + step * year_minutes + year_minutes / 2,
                    DatePrecision::Year,
                )
            };
            let rest = next.year.rem_euclid(step);
            if step > 1 && rest != 0 {
                let rounded = next.year + if rest * 2 >= step { step - rest } else { -rest };
                // Não existe ano zero: na virada da era fica o ano de verdade.
                if rounded >= 1 {
                    next.year = rounded;
                }
            }
            let next_at = calendar.place(&next).span.start;
            if next_at <= at {
                break;
            }
            parts = next;
            at = next_at;
        }
        return marks;
    }
    let days = (end - start) / DAY_MINUTES;
    let precision = if days > 45 {
        DatePrecision::Month
    } else {
        DatePrecision::Day
    };
    let mut parts = calendar.convert(start, precision);
    let mut at = calendar.place(&parts).span.start;
    if at < start {
        at = calendar.place(&parts).span.end + 1;
        parts = calendar.convert(at, precision);
    }
    while at <= end && (marks.len() as i64) < MAX_MARKS {
        let (label, level) = match precision {
            DatePrecision::Month if parts.month == Some(1) => (
                format!(
                    "{} {}",
                    month_name(calendar, &parts),
                    year_label(calendar, &parts)
                ),
                MarkLevel::Year,
            ),
            DatePrecision::Month => (month_name(calendar, &parts), MarkLevel::Month),
            _ if parts.day == Some(1) => (
                format!("1 {}", month_name(calendar, &parts)),
                MarkLevel::Month,
            ),
            _ => (
                parts.day.map(|day| day.to_string()).unwrap_or_default(),
                MarkLevel::Day,
            ),
        };
        marks.push(RulerMark {
            day: day_of(at),
            label,
            level,
        });
        let next_at = calendar.place(&parts).span.end + 1;
        if next_at <= at {
            break;
        }
        at = next_at;
        parts = calendar.convert(at, precision);
    }
    marks
}

#[cfg(test)]
mod tests;
