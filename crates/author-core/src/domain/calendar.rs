//! Calendários e datas (FASE 2, etapa 2.5).
//!
//! Uma data é guardada pelas partes (calendário, era, ano, mês, dia, hora,
//! minuto), como o autor escreveu. A posição dela no tempo é calculada a
//! partir das partes sempre que preciso: se o calendário muda, a data escrita
//! continua a mesma e só a ordem é refeita.
//!
//! Contagem: o "ano base" é zero no primeiro ano da primeira era que conta
//! para a frente. Uma era que conta para trás (como "a.C.") só pode ser a
//! primeira, e o ano 1 dela é o ano base −1. Sem era, o ano é contado como
//! na astronomia: o ano 1 é o ano base 0 e o ano 0 é o ano base −1. Os dias
//! de todos os calendários têm a mesma duração; `epoch_day` diz em que dia da
//! linha comum do projeto começa o ano base de cada calendário, e é isso que
//! permite ordenar e converter datas de calendários diferentes.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::domain::sheet::{DATE_PART_MAX, YEAR_LIMIT, validated_label};
use crate::error::{CoreError, CoreResult};

pub const CALENDAR_NAME_MAX_CHARS: usize = 80;
pub const MONTH_NAME_MAX_CHARS: usize = 80;
pub const ERA_NAME_MAX_CHARS: usize = 80;
pub const ERA_ABBREVIATION_MAX_CHARS: usize = 20;
pub const WEEK_DAY_MAX_CHARS: usize = 40;
pub const MAX_MONTHS: usize = 100;
pub const MAX_ERAS: usize = 50;
pub const MAX_WEEK_DAYS: usize = 30;
pub const MAX_HOURS_PER_DAY: u32 = 1_000;
/// Chave do calendário gregoriano que vem pronto.
pub const GREGORIAN_KEY: &str = "gregorian";
/// Minutos de um dia na linha comum (as horas de cada calendário são
/// convertidas para esta escala na hora de ordenar).
const DAY_MINUTES: i128 = 1_440;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct CalendarMonth {
    pub name: String,
    pub days: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct CalendarEra {
    /// Vazio numa era nova: o núcleo cria o id. As datas guardam a era pelo id.
    pub id: String,
    pub name: String,
    pub abbreviation: String,
    /// Conta os anos para trás ("500 a.C." vem antes de "400 a.C."). Só a primeira era.
    pub backward: bool,
    /// Anos que a era dura; obrigatório nas eras para a frente que não são a última.
    pub length_years: Option<u32>,
}

/// Regra de ano bissexto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum LeapRule {
    None,
    /// A regra do calendário gregoriano (só no calendário pronto).
    Gregorian,
    /// Nos anos múltiplos de `years` (contados do ano base), o mês `month`
    /// (posição, a partir de 0) ganha `days` dias.
    Every {
        years: u32,
        month: u32,
        days: u32,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Calendar {
    pub id: String,
    pub name: String,
    /// `gregorian` no calendário pronto, que não pode ser mudado nem excluído.
    pub built_in_key: Option<String>,
    /// Calendário das datas que não dizem qual é o delas.
    pub is_default: bool,
    pub months: Vec<CalendarMonth>,
    pub eras: Vec<CalendarEra>,
    /// Nomes dos dias da semana; vazio quando o calendário não tem semana.
    pub week_days: Vec<String>,
    /// Dia da semana (posição em `week_days`) do primeiro dia do ano base.
    pub week_offset: u32,
    pub hours_per_day: u32,
    pub leap: LeapRule,
    /// Dia da linha comum em que começa o ano base deste calendário.
    #[cfg_attr(feature = "ts-export", ts(type = "number"))]
    pub epoch_day: i64,
    /// Dia do calendário gregoriano em que cai o 1º dia do ano 1 deste calendário.
    pub starts_on: DateParts,
    pub position: u32,
    /// Datas que usam este calendário (fichas, acontecimentos e períodos).
    pub date_count: u32,
}

/// O que o autor define num calendário.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct CalendarDraft {
    pub name: String,
    pub months: Vec<CalendarMonth>,
    pub eras: Vec<CalendarEra>,
    pub week_days: Vec<String>,
    pub week_offset: u32,
    pub hours_per_day: u32,
    pub leap: LeapRule,
    /// Em que dia (de outro calendário) cai o 1º dia do ano 1 deste.
    pub starts_on: DateParts,
    /// Calculado pelo núcleo a partir de `starts_on`.
    #[serde(skip)]
    #[cfg_attr(feature = "ts-export", ts(skip))]
    pub epoch_day: i64,
}

/// Até onde a data foi escrita.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum DatePrecision {
    Year,
    Month,
    Day,
    Hour,
    Minute,
}

/// Uma data pelas partes, como é guardada (JSON com `calendarId`, `era`,
/// `year`, `month`, `day`, `hour`, `minute`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct DateParts {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub calendar_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub era: Option<String>,
    #[cfg_attr(feature = "ts-export", ts(type = "number"))]
    pub year: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub month: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub day: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hour: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub minute: Option<u32>,
}

impl DateParts {
    /// Lê uma data guardada. `None` se o valor não tem a forma de uma data.
    pub fn from_value(value: &Value) -> Option<Self> {
        serde_json::from_value(value.clone()).ok()
    }

    pub fn to_value(&self) -> Value {
        serde_json::to_value(self).unwrap_or(Value::Null)
    }

    pub fn precision(&self) -> DatePrecision {
        match (self.month, self.day, self.hour, self.minute) {
            (_, _, _, Some(_)) => DatePrecision::Minute,
            (_, _, Some(_), None) => DatePrecision::Hour,
            (_, Some(_), None, None) => DatePrecision::Day,
            (Some(_), None, None, None) => DatePrecision::Month,
            _ => DatePrecision::Year,
        }
    }
}

/// Começo e fim (inclusive) do trecho de tempo que uma data cobre, em minutos
/// da linha comum: "302" cobre o ano inteiro; "5 de março de 302", o dia.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Span {
    pub start: i64,
    pub end: i64,
}

impl Span {
    pub fn overlaps(&self, other: &Span) -> bool {
        self.start <= other.end && other.start <= self.end
    }
}

/// Uma data que não cabe no calendário dela (por exemplo, depois de o mês
/// ser removido). A ordem usa a parte mais próxima que existe.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Placed {
    pub span: Span,
    pub fits: bool,
}

fn invalid(field: &'static str, reason: impl Into<String>) -> CoreError {
    CoreError::Validation {
        field,
        reason: reason.into(),
    }
}

fn saturate(value: i128) -> i64 {
    i64::try_from(value).unwrap_or(if value < 0 { i64::MIN } else { i64::MAX })
}

impl Calendar {
    fn base_year_length(&self) -> i128 {
        self.months.iter().map(|month| i128::from(month.days)).sum()
    }

    fn is_leap(&self, base_year: i128) -> bool {
        match self.leap {
            LeapRule::None => false,
            LeapRule::Gregorian => {
                let year = base_year + 1;
                year.rem_euclid(4) == 0 && (year.rem_euclid(100) != 0 || year.rem_euclid(400) == 0)
            }
            LeapRule::Every { years, .. } => {
                (base_year + 1).rem_euclid(i128::from(years.max(1))) == 0
            }
        }
    }

    fn leap_extra(&self, month: usize) -> i128 {
        match self.leap {
            LeapRule::None => 0,
            LeapRule::Gregorian => i128::from(month == 1),
            LeapRule::Every {
                month: leap_month,
                days,
                ..
            } => {
                if usize::try_from(leap_month).is_ok_and(|leap_month| leap_month == month) {
                    i128::from(days)
                } else {
                    0
                }
            }
        }
    }

    fn leap_days_per_leap_year(&self) -> i128 {
        match self.leap {
            LeapRule::None => 0,
            LeapRule::Gregorian => 1,
            LeapRule::Every { month, days, .. } => {
                if (month as usize) < self.months.len() {
                    i128::from(days)
                } else {
                    0
                }
            }
        }
    }

    /// Quantos anos bissextos há nos anos base `0..year` (negativo antes do 0).
    fn leap_years_before(&self, base_year: i128) -> i128 {
        match self.leap {
            LeapRule::None => 0,
            LeapRule::Gregorian => {
                let n = base_year;
                n.div_euclid(4) - n.div_euclid(100) + n.div_euclid(400)
            }
            LeapRule::Every { years, .. } => base_year.div_euclid(i128::from(years.max(1))),
        }
    }

    /// Dias da linha do calendário antes do ano base `year`.
    fn days_before_year(&self, base_year: i128) -> i128 {
        self.base_year_length() * base_year
            + self.leap_days_per_leap_year() * self.leap_years_before(base_year)
    }

    fn month_length(&self, base_year: i128, month: usize) -> i128 {
        let extra = if self.is_leap(base_year) {
            self.leap_extra(month)
        } else {
            0
        };
        i128::from(self.months[month].days) + extra
    }

    /// Ano base de um ano escrito numa era (ou sem era).
    pub fn base_year(&self, era: Option<&str>, year: i64) -> Option<i128> {
        let year = i128::from(year);
        let Some(era_id) = era else {
            return Some(year - 1);
        };
        let index = self
            .eras
            .iter()
            .position(|candidate| candidate.id == era_id)?;
        let era = &self.eras[index];
        if era.backward {
            return Some(-year);
        }
        let first_forward = self.eras.iter().position(|candidate| !candidate.backward)?;
        let before: i128 = self.eras[first_forward..index]
            .iter()
            .map(|earlier| i128::from(earlier.length_years.unwrap_or(0)))
            .sum();
        Some(before + year - 1)
    }

    /// Era e ano escritos de um ano base (a conversão inversa de `base_year`).
    fn written_year(&self, base_year: i128) -> (Option<String>, i64) {
        if self.eras.is_empty() {
            return (None, saturate(base_year + 1));
        }
        if base_year < 0
            && let Some(first) = self.eras.first()
            && first.backward
        {
            return (Some(first.id.clone()), saturate(-base_year));
        }
        let mut rest = base_year;
        let forward: Vec<&CalendarEra> = self.eras.iter().filter(|era| !era.backward).collect();
        for (index, era) in forward.iter().enumerate() {
            let last = index + 1 == forward.len();
            match era.length_years {
                Some(length) if !last && rest >= i128::from(length) => rest -= i128::from(length),
                _ => return (Some(era.id.clone()), saturate(rest + 1)),
            }
        }
        (None, saturate(base_year + 1))
    }

    fn normalized_minutes(&self, hour: u32, minute: u32) -> i128 {
        let total = i128::from(self.hours_per_day.max(1)) * 60;
        (i128::from(hour) * 60 + i128::from(minute)) * DAY_MINUTES / total
    }

    /// Dia da linha comum (o primeiro dia do mês ou do ano quando faltam partes)
    /// e se as partes cabem no calendário.
    fn place_day(&self, parts: &DateParts) -> (i128, i128, bool) {
        let mut fits = true;
        let base = match self.base_year(parts.era.as_deref(), parts.year) {
            Some(base) => base,
            None => {
                fits = false;
                i128::from(parts.year) - 1
            }
        };
        let mut day = self.days_before_year(base);
        let mut length = self.year_length(base);
        if let Some(month) = parts.month {
            let count = self.months.len();
            let mut index = usize::try_from(month)
                .unwrap_or(usize::MAX)
                .saturating_sub(1);
            if index >= count {
                fits = false;
                index = count.saturating_sub(1);
            }
            if count > 0 {
                day += (0..index).map(|m| self.month_length(base, m)).sum::<i128>();
                length = self.month_length(base, index);
                if let Some(day_of_month) = parts.day {
                    let mut offset = i128::from(day_of_month) - 1;
                    if offset >= length {
                        fits = false;
                        offset = length - 1;
                    }
                    day += offset.max(0);
                    length = 1;
                }
            }
        }
        (i128::from(self.epoch_day) + day, length, fits)
    }

    fn year_length(&self, base_year: i128) -> i128 {
        self.base_year_length()
            + if self.is_leap(base_year) {
                self.leap_days_per_leap_year()
            } else {
                0
            }
    }

    /// Onde a data fica na linha comum, e se ela cabe no calendário.
    pub fn place(&self, parts: &DateParts) -> Placed {
        let (day, days, mut fits) = self.place_day(parts);
        let start_of_day = day * DAY_MINUTES;
        let (start, end) = match parts.hour {
            Some(hour) => {
                let mut hour = hour;
                if hour >= self.hours_per_day {
                    fits = false;
                    hour = self.hours_per_day.saturating_sub(1);
                }
                match parts.minute {
                    Some(minute) => {
                        let at = start_of_day + self.normalized_minutes(hour, minute);
                        let next = start_of_day + self.normalized_minutes(hour, minute + 1);
                        (at, (next - 1).max(at))
                    }
                    None => {
                        let at = start_of_day + self.normalized_minutes(hour, 0);
                        let next = start_of_day + self.normalized_minutes(hour + 1, 0);
                        (at, (next - 1).max(at))
                    }
                }
            }
            None => (start_of_day, start_of_day + days.max(1) * DAY_MINUTES - 1),
        };
        Placed {
            span: Span {
                start: saturate(start),
                end: saturate(end),
            },
            fits,
        }
    }

    /// A mesma posição escrita neste calendário, até a precisão pedida.
    pub fn convert(&self, minute: i64, precision: DatePrecision) -> DateParts {
        let minute = i128::from(minute);
        let day = minute.div_euclid(DAY_MINUTES) - i128::from(self.epoch_day);
        let minute_of_day = minute.rem_euclid(DAY_MINUTES);
        let year_length = self.base_year_length().max(1);
        let mut base = day.div_euclid(year_length);
        while self.days_before_year(base) > day {
            base -= 1;
        }
        while self.days_before_year(base + 1) <= day {
            base += 1;
        }
        let (era, year) = self.written_year(base);
        let mut parts = DateParts {
            calendar_id: Some(self.id.clone()),
            era,
            year,
            month: None,
            day: None,
            hour: None,
            minute: None,
        };
        if precision == DatePrecision::Year || self.months.is_empty() {
            return parts;
        }
        let mut rest = day - self.days_before_year(base);
        let mut month = 0;
        while month + 1 < self.months.len() && rest >= self.month_length(base, month) {
            rest -= self.month_length(base, month);
            month += 1;
        }
        parts.month = u32::try_from(month + 1).ok();
        if precision == DatePrecision::Month {
            return parts;
        }
        parts.day = u32::try_from(rest + 1).ok();
        if precision == DatePrecision::Day {
            return parts;
        }
        let local = minute_of_day * i128::from(self.hours_per_day.max(1)) * 60 / DAY_MINUTES;
        parts.hour = u32::try_from(local / 60).ok();
        if precision == DatePrecision::Minute {
            parts.minute = u32::try_from(local % 60).ok();
        }
        parts
    }

    /// Dia da semana (posição em `week_days`) de uma data com dia.
    pub fn week_day(&self, parts: &DateParts) -> Option<u32> {
        if self.week_days.is_empty() || parts.day.is_none() {
            return None;
        }
        let (day, _, _) = self.place_day(parts);
        let local = day - i128::from(self.epoch_day) + i128::from(self.week_offset);
        u32::try_from(local.rem_euclid(self.week_days.len() as i128)).ok()
    }

    /// Recusa uma data que não cabe no calendário (mês, dia, hora ou era).
    pub fn check(&self, parts: &DateParts) -> CoreResult<()> {
        let base = self
            .base_year(parts.era.as_deref(), parts.year)
            .ok_or_else(|| invalid("value", "the era does not exist in the calendar"))?;
        if let Some(era) = &parts.era
            && self
                .eras
                .iter()
                .any(|candidate| &candidate.id == era && candidate.backward)
            && parts.year < 1
        {
            return Err(invalid("value", "years of a backward era start at 1"));
        }
        if let Some(month) = parts.month {
            let index = month as usize;
            if index == 0 || index > self.months.len() {
                return Err(invalid("value", "the month does not exist in the calendar"));
            }
            if let Some(day) = parts.day
                && i128::from(day) > self.month_length(base, index - 1)
            {
                return Err(invalid("value", "the day does not exist in that month"));
            }
        }
        if let Some(hour) = parts.hour
            && hour >= self.hours_per_day
        {
            return Err(invalid("value", "the hour does not exist in the calendar"));
        }
        Ok(())
    }
}

/// O calendário gregoriano que todo projeto já tem.
pub fn gregorian_months() -> Vec<CalendarMonth> {
    [
        ("Janeiro", 31),
        ("Fevereiro", 28),
        ("Março", 31),
        ("Abril", 30),
        ("Maio", 31),
        ("Junho", 30),
        ("Julho", 31),
        ("Agosto", 31),
        ("Setembro", 30),
        ("Outubro", 31),
        ("Novembro", 30),
        ("Dezembro", 31),
    ]
    .into_iter()
    .map(|(name, days)| CalendarMonth {
        name: name.to_owned(),
        days,
    })
    .collect()
}

/// Confere e limpa o que o autor definiu. Ids de eras novas ficam vazios
/// aqui; quem grava cria os ids.
pub fn validated_draft(draft: &CalendarDraft) -> CoreResult<CalendarDraft> {
    let name = validated_label("name", &draft.name, CALENDAR_NAME_MAX_CHARS)?;
    if draft.months.is_empty() || draft.months.len() > MAX_MONTHS {
        return Err(invalid(
            "months",
            format!("a calendar has 1 to {MAX_MONTHS} months"),
        ));
    }
    let mut months = Vec::with_capacity(draft.months.len());
    for month in &draft.months {
        if !(1..=u32::try_from(DATE_PART_MAX).unwrap_or(1_000)).contains(&month.days) {
            return Err(invalid("months", "a month has 1 to 1000 days"));
        }
        months.push(CalendarMonth {
            name: validated_label("months", &month.name, MONTH_NAME_MAX_CHARS)?,
            days: month.days,
        });
    }
    if draft.eras.len() > MAX_ERAS {
        return Err(invalid(
            "eras",
            format!("a calendar has up to {MAX_ERAS} eras"),
        ));
    }
    let mut eras = Vec::with_capacity(draft.eras.len());
    let last_forward = draft.eras.iter().rposition(|era| !era.backward);
    for (index, era) in draft.eras.iter().enumerate() {
        if era.backward && index != 0 {
            return Err(invalid("eras", "only the first era can count backward"));
        }
        let length_years = if era.backward || Some(index) == last_forward {
            None
        } else {
            match era.length_years {
                Some(length) if length >= 1 && i64::from(length) <= YEAR_LIMIT => Some(length),
                _ => return Err(invalid("eras", "an era before the last needs its length")),
            }
        };
        let abbreviation = era.abbreviation.trim();
        if abbreviation.chars().count() > ERA_ABBREVIATION_MAX_CHARS
            || abbreviation.chars().any(char::is_control)
        {
            return Err(invalid("eras", "the abbreviation is too long"));
        }
        eras.push(CalendarEra {
            id: era.id.trim().to_owned(),
            name: validated_label("eras", &era.name, ERA_NAME_MAX_CHARS)?,
            abbreviation: abbreviation.to_owned(),
            backward: era.backward,
            length_years,
        });
    }
    if !eras.is_empty() && last_forward.is_none() {
        return Err(invalid(
            "eras",
            "a calendar needs an era that counts forward",
        ));
    }
    if draft.week_days.len() > MAX_WEEK_DAYS {
        return Err(invalid(
            "weekDays",
            format!("a week has up to {MAX_WEEK_DAYS} days"),
        ));
    }
    let week_days = draft
        .week_days
        .iter()
        .map(|day| validated_label("weekDays", day, WEEK_DAY_MAX_CHARS))
        .collect::<CoreResult<Vec<_>>>()?;
    let week_offset = if week_days.is_empty() {
        0
    } else {
        draft.week_offset % u32::try_from(week_days.len()).unwrap_or(1)
    };
    if !(1..=MAX_HOURS_PER_DAY).contains(&draft.hours_per_day) {
        return Err(invalid("hoursPerDay", "a day has 1 to 1000 hours"));
    }
    let leap = match draft.leap {
        LeapRule::None => LeapRule::None,
        LeapRule::Gregorian => {
            return Err(invalid(
                "leap",
                "the Gregorian rule belongs to the built-in calendar",
            ));
        }
        LeapRule::Every { years, month, days } => {
            if !(1..=10_000).contains(&years) || !(1..=1_000).contains(&days) {
                return Err(invalid("leap", "the leap rule is out of range"));
            }
            if month as usize >= months.len() {
                return Err(invalid("leap", "the leap month does not exist"));
            }
            LeapRule::Every { years, month, days }
        }
    };
    Ok(CalendarDraft {
        name,
        months,
        eras,
        week_days,
        week_offset,
        hours_per_day: draft.hours_per_day,
        leap,
        starts_on: draft.starts_on.clone(),
        epoch_day: 0,
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::fixtures::{gregorian, invented};
    use super::*;

    fn first_day() -> DateParts {
        DateParts::from_value(&json!({ "year": 1, "month": 1, "day": 1 })).unwrap()
    }

    fn date(value: Value) -> DateParts {
        DateParts::from_value(&value).unwrap()
    }

    fn start(calendar: &Calendar, value: Value) -> i64 {
        calendar.place(&date(value)).span.start
    }

    #[test]
    fn gregorian_days_match_the_real_calendar() {
        let calendar = gregorian();
        let day = |value| start(&calendar, value) / 1_440;
        // 1º de janeiro de 1970 está 719.162 dias depois de 1º/1/1 (gregoriano proléptico).
        assert_eq!(day(json!({ "year": 1970, "month": 1, "day": 1 })), 719_162);
        assert_eq!(
            day(json!({ "era": "ad", "year": 1970, "month": 1, "day": 1 })),
            719_162
        );
        // 2000 é bissexto, 1900 não.
        let feb = |year| {
            day(json!({ "year": year, "month": 3, "day": 1 }))
                - day(json!({ "year": year, "month": 2, "day": 1 }))
        };
        assert_eq!(feb(2000), 29);
        assert_eq!(feb(1900), 28);
        assert_eq!(feb(2024), 29);
        // 1 a.C. é o ano 0 astronômico, bissexto, e vem logo antes de 1 d.C.
        assert_eq!(
            day(json!({ "era": "bc", "year": 1, "month": 1, "day": 1 })),
            -366
        );
        assert_eq!(day(json!({ "year": 0, "month": 1, "day": 1 })), -366);
        // 11 de dezembro de 2026 é uma sexta-feira.
        let friday = date(json!({ "year": 2026, "month": 12, "day": 11 }));
        assert_eq!(calendar.week_day(&friday), Some(5));
    }

    #[test]
    fn eras_order_and_convert_back() {
        let calendar = gregorian();
        let earlier = start(&calendar, json!({ "era": "bc", "year": 500 }));
        let later = start(&calendar, json!({ "era": "bc", "year": 400 }));
        let after = start(&calendar, json!({ "era": "ad", "year": 1 }));
        assert!(earlier < later && later < after);

        let invented = invented();
        let end_of_sun = start(&invented, json!({ "era": "sol", "year": 100 }));
        let first_ash = start(&invented, json!({ "era": "cinza", "year": 1 }));
        assert!(end_of_sun < first_ash);
        let back = invented.convert(first_ash, DatePrecision::Year);
        assert_eq!((back.era.as_deref(), back.year), (Some("cinza"), 1));
        let back = invented.convert(end_of_sun, DatePrecision::Year);
        assert_eq!((back.era.as_deref(), back.year), (Some("sol"), 100));
    }

    #[test]
    fn invented_leap_years_and_hours() {
        let calendar = invented();
        let month_two = |year| {
            let first = start(&calendar, json!({ "year": year, "month": 2, "day": 1 }));
            let next = start(&calendar, json!({ "year": year, "month": 3, "day": 1 }));
            (next - first) / 1_440
        };
        // Anos múltiplos de 4 (contados do ano base) são bissextos: o ano escrito 4 tem base 3.
        assert_eq!(month_two(3), 30);
        assert_eq!(month_two(4), 31);
        assert!(
            calendar
                .check(&date(json!({ "year": 4, "month": 2, "day": 31 })))
                .is_ok()
        );
        assert!(
            calendar
                .check(&date(json!({ "year": 3, "month": 2, "day": 31 })))
                .is_err()
        );
        // Meio-dia de um dia de 20 horas é a metade do dia na linha comum.
        let midnight = start(&calendar, json!({ "year": 1, "month": 1, "day": 1 }));
        let noon = start(
            &calendar,
            json!({ "year": 1, "month": 1, "day": 1, "hour": 10 }),
        );
        assert_eq!(noon - midnight, 720);
        assert!(
            calendar
                .check(&date(
                    json!({ "year": 1, "month": 1, "day": 1, "hour": 20 })
                ))
                .is_err()
        );
        // O ano base deste calendário começa no dia 1.000 da linha comum.
        assert_eq!(midnight / 1_440, 1_000);
    }

    #[test]
    fn conversion_between_calendars_keeps_the_day() {
        let gregorian = gregorian();
        let invented = invented();
        let minute = start(
            &gregorian,
            json!({ "year": 3, "month": 9, "day": 27, "hour": 12 }),
        );
        let there = invented.convert(minute, DatePrecision::Hour);
        // Meio-dia lá também: a hora 10 de um dia de 20 horas.
        assert_eq!(there.hour, Some(10));
        let back = gregorian.convert(invented.place(&there).span.start, DatePrecision::Hour);
        assert_eq!(
            (back.year, back.month, back.day, back.hour),
            (3, Some(9), Some(27), Some(12))
        );
        // Converter e voltar dá a mesma data em todos os dias de vários anos.
        for day in -800..2_000_i64 {
            let minute = day * 1_440;
            let parts = gregorian.convert(minute, DatePrecision::Day);
            assert_eq!(gregorian.place(&parts).span.start, minute, "dia {day}");
            let parts = invented.convert(minute, DatePrecision::Day);
            assert_eq!(invented.place(&parts).span.start, minute, "dia {day}");
        }
    }

    #[test]
    fn spans_cover_the_written_precision() {
        let calendar = gregorian();
        let year = calendar.place(&date(json!({ "year": 2024 }))).span;
        let day = calendar
            .place(&date(json!({ "year": 2024, "month": 2, "day": 29 })))
            .span;
        assert_eq!((year.end - year.start + 1) / 1_440, 366);
        assert_eq!(day.end - day.start + 1, 1_440);
        assert!(year.overlaps(&day));
    }

    #[test]
    fn dates_outside_the_calendar_still_get_a_place() {
        let calendar = invented();
        let placed = calendar.place(&date(json!({ "year": 1, "month": 9, "day": 40 })));
        assert!(!placed.fits);
        let last = calendar.place(&date(json!({ "year": 1, "month": 3, "day": 30 })));
        assert_eq!(placed.span.start, last.span.start);
        assert!(
            !calendar
                .place(&date(json!({ "era": "nenhuma", "year": 1 })))
                .fits
        );
        assert!(
            calendar
                .check(&date(json!({ "era": "nenhuma", "year": 1 })))
                .is_err()
        );
    }

    #[test]
    fn drafts_are_checked() {
        let good = CalendarDraft {
            name: String::from("  Aurora "),
            months: invented().months,
            eras: invented().eras,
            week_days: vec![String::from("Lua")],
            week_offset: 3,
            hours_per_day: 20,
            leap: LeapRule::Every {
                years: 4,
                month: 1,
                days: 1,
            },
            starts_on: first_day(),
            epoch_day: 0,
        };
        let checked = validated_draft(&good).unwrap();
        assert_eq!(checked.name, "Aurora");
        assert_eq!(checked.week_offset, 0);
        // A última era não guarda duração.
        assert_eq!(checked.eras[1].length_years, None);

        let mut bad = good.clone();
        bad.months.clear();
        assert!(validated_draft(&bad).is_err());
        let mut bad = good.clone();
        bad.eras[0].length_years = None;
        assert!(validated_draft(&bad).is_err());
        let mut bad = good.clone();
        bad.eras[1].backward = true;
        assert!(validated_draft(&bad).is_err());
        let mut bad = good.clone();
        bad.leap = LeapRule::Every {
            years: 4,
            month: 7,
            days: 1,
        };
        assert!(validated_draft(&bad).is_err());
        let mut bad = good.clone();
        bad.leap = LeapRule::Gregorian;
        assert!(validated_draft(&bad).is_err());
        let mut bad = good;
        bad.hours_per_day = 0;
        assert!(validated_draft(&bad).is_err());
    }
}

/// Calendários de exemplo para os testes do núcleo.
#[cfg(test)]
pub(crate) mod fixtures {
    use super::*;

    pub fn gregorian() -> Calendar {
        Calendar {
            id: String::from("calendar-gregorian"),
            name: String::from("Gregoriano"),
            built_in_key: Some(GREGORIAN_KEY.to_owned()),
            is_default: true,
            months: gregorian_months(),
            eras: vec![
                CalendarEra {
                    id: String::from("bc"),
                    name: String::from("antes de Cristo"),
                    abbreviation: String::from("a.C."),
                    backward: true,
                    length_years: None,
                },
                CalendarEra {
                    id: String::from("ad"),
                    name: String::from("depois de Cristo"),
                    abbreviation: String::from("d.C."),
                    backward: false,
                    length_years: None,
                },
            ],
            week_days: [
                "Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado",
            ]
            .map(String::from)
            .to_vec(),
            week_offset: 1,
            hours_per_day: 24,
            leap: LeapRule::Gregorian,
            epoch_day: 0,
            starts_on: first_day(),
            position: 0,
            date_count: 0,
        }
    }

    /// Um calendário inventado: 3 meses de 30 dias, o 2º ganha 1 dia a cada
    /// 4 anos, dias de 20 horas, duas eras para a frente.
    pub fn invented() -> Calendar {
        Calendar {
            id: String::from("aurora"),
            name: String::from("Aurora"),
            built_in_key: None,
            is_default: false,
            months: vec![
                CalendarMonth {
                    name: String::from("Geada"),
                    days: 30,
                },
                CalendarMonth {
                    name: String::from("Broto"),
                    days: 30,
                },
                CalendarMonth {
                    name: String::from("Colheita"),
                    days: 30,
                },
            ],
            eras: vec![
                CalendarEra {
                    id: String::from("sol"),
                    name: String::from("Era do Sol"),
                    abbreviation: String::from("ES"),
                    backward: false,
                    length_years: Some(100),
                },
                CalendarEra {
                    id: String::from("cinza"),
                    name: String::from("Era das Cinzas"),
                    abbreviation: String::from("EC"),
                    backward: false,
                    length_years: None,
                },
            ],
            week_days: vec![
                String::from("Lua"),
                String::from("Fogo"),
                String::from("Água"),
            ],
            week_offset: 0,
            hours_per_day: 20,
            leap: LeapRule::Every {
                years: 4,
                month: 1,
                days: 1,
            },
            epoch_day: 1_000,
            starts_on: first_day(),
            position: 1,
            date_count: 0,
        }
    }

    fn first_day() -> DateParts {
        DateParts {
            calendar_id: None,
            era: None,
            year: 1,
            month: Some(1),
            day: Some(1),
            hour: None,
            minute: None,
        }
    }
}
