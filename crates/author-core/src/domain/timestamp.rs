//! Datas persistidas: texto ISO 8601 em UTC, com milissegundos fixos.
//!
//! O formato de largura fixa garante que a ordenação textual no SQLite
//! coincide com a ordenação cronológica.

use time::OffsetDateTime;
use time::format_description::FormatItem;
use time::macros::format_description;

const ISO_UTC_MILLIS: &[FormatItem<'static>] =
    format_description!("[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z");

const COMPACT_UTC: &[FormatItem<'static>] =
    format_description!("[year][month][day]T[hour][minute][second]Z");

/// Formata um instante como `2026-12-09T20:25:53.123Z`.
pub fn to_iso_utc(instant: OffsetDateTime) -> String {
    instant
        .to_offset(time::UtcOffset::UTC)
        .format(ISO_UTC_MILLIS)
        .unwrap_or_else(|_| String::from("0000-01-01T00:00:00.000Z"))
}

/// Instante atual no formato persistido.
pub fn now_iso_utc() -> String {
    to_iso_utc(OffsetDateTime::now_utc())
}

/// Formato compacto para nomes de arquivo: `20261209T202553Z`.
pub fn to_compact_utc(instant: OffsetDateTime) -> String {
    instant
        .to_offset(time::UtcOffset::UTC)
        .format(COMPACT_UTC)
        .unwrap_or_else(|_| String::from("00000101T000000Z"))
}

/// Lê uma data no formato persistido (ou outro RFC 3339). `None` se não for válida.
pub fn parse_iso_utc(text: &str) -> Option<OffsetDateTime> {
    OffsetDateTime::parse(text, &time::format_description::well_known::Rfc3339).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use time::macros::datetime;

    #[test]
    fn iso_format_has_fixed_width_and_utc_suffix() {
        let instant = datetime!(2026-12-09 17:25:53.1 -3);
        assert_eq!(to_iso_utc(instant), "2026-12-09T20:25:53.100Z");
    }

    #[test]
    fn textual_order_matches_chronological_order() {
        let earlier = to_iso_utc(datetime!(2026-01-02 03:04:05.009 UTC));
        let later = to_iso_utc(datetime!(2026-01-02 03:04:05.010 UTC));
        assert!(earlier < later);
    }

    #[test]
    fn compact_format_is_safe_for_file_names() {
        let instant = datetime!(2026-12-09 20:25:53 UTC);
        assert_eq!(to_compact_utc(instant), "20261209T202553Z");
    }

    #[test]
    fn persisted_dates_are_read_back() {
        let instant = datetime!(2026-12-09 20:25:53.123 UTC);
        assert_eq!(parse_iso_utc(&to_iso_utc(instant)), Some(instant));
        assert_eq!(parse_iso_utc("ontem"), None);
    }
}
