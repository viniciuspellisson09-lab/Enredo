//! Histórico de versões de um texto: tipos, nome das versões e poda.
//!
//! Versões automáticas: no máximo uma a cada [`AUTO_VERSION_INTERVAL`] de
//! edição, e ao fechar um texto alterado. Manuais, com nome, quando o autor
//! pede. Antes de restaurar uma versão, o texto atual vira uma versão
//! própria, que nunca é podada: restaurar nunca é um caminho sem volta.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use time::{Duration, OffsetDateTime};

use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};

/// Intervalo mínimo entre duas versões automáticas de um texto.
pub const AUTO_VERSION_INTERVAL: Duration = Duration::minutes(10);

/// Tamanho máximo do nome de uma versão manual.
pub const LABEL_MAX_CHARS: usize = 120;

const KEEP_ALL_FOR: Duration = Duration::hours(24);
const KEEP_HOURLY_FOR: Duration = Duration::days(7);
const KEEP_DAILY_FOR: Duration = Duration::days(90);

/// Por que a versão existe.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum VersionKind {
    /// Criada sozinha durante a edição ou ao fechar o texto.
    Auto,
    /// Pedida pelo autor, com nome.
    Manual,
    /// O texto como estava antes de uma restauração.
    BeforeRestore,
    /// O texto como estava antes de uma substituição em massa.
    BeforeReplace,
}

impl VersionKind {
    pub fn as_db(self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Manual => "manual",
            Self::BeforeRestore => "before_restore",
            Self::BeforeReplace => "before_replace",
        }
    }

    pub fn from_db(value: &str) -> Option<Self> {
        match value {
            "auto" => Some(Self::Auto),
            "manual" => Some(Self::Manual),
            "before_restore" => Some(Self::BeforeRestore),
            "before_replace" => Some(Self::BeforeReplace),
            _ => None,
        }
    }

    /// Versões manuais e as criadas antes de restaurar nunca são podadas.
    pub fn is_pruned(self) -> bool {
        matches!(self, Self::Auto | Self::BeforeReplace)
    }
}

/// Uma versão do histórico, sem o conteúdo.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct DocumentVersion {
    pub id: String,
    /// Revisão do texto que a versão guarda.
    pub revision: u32,
    pub kind: VersionKind,
    /// Nome dado pelo autor (só nas versões manuais).
    pub label: String,
    pub word_count: u32,
    pub char_count: u32,
    pub created_at: String,
}

/// Uma versão com o conteúdo, para visualizar.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct VersionContent {
    pub version: DocumentVersion,
    /// JSON do editor.
    #[cfg_attr(feature = "ts-export", ts(type = "unknown"))]
    pub content: Value,
}

/// Confere e apara o nome de uma versão manual.
pub fn validated_label(label: &str) -> CoreResult<String> {
    let label = validated_text("label", label, LABEL_MAX_CHARS, false)?;
    if label.is_empty() {
        return Err(CoreError::Validation {
            field: "label",
            reason: String::from("a manual version needs a name"),
        });
    }
    Ok(label)
}

/// Uma versão vista pela poda.
#[derive(Debug, Clone)]
pub struct VersionStamp {
    pub id: String,
    pub kind: VersionKind,
    pub created_at: OffsetDateTime,
}

/// Versões a apagar de um texto.
///
/// Automáticas (e as de antes de substituir) ficam todas por 24 horas;
/// depois, a mais recente de cada hora até 7 dias; depois, a mais recente de
/// cada dia até 90 dias; depois disso, saem. As demais nunca saem.
pub fn versions_to_prune(versions: &[VersionStamp], now: OffsetDateTime) -> Vec<String> {
    let mut prunable: Vec<&VersionStamp> = versions.iter().filter(|v| v.kind.is_pruned()).collect();
    // Da mais recente para a mais antiga: a primeira de cada faixa fica.
    prunable.sort_by_key(|stamp| std::cmp::Reverse(stamp.created_at));

    let mut hours = HashSet::new();
    let mut days = HashSet::new();
    let mut doomed = Vec::new();
    for version in prunable {
        let age = now - version.created_at;
        let seconds = version.created_at.unix_timestamp();
        let keep = if age < KEEP_ALL_FOR {
            true
        } else if age < KEEP_HOURLY_FOR {
            hours.insert(seconds.div_euclid(3600))
        } else if age < KEEP_DAILY_FOR {
            days.insert(seconds.div_euclid(86_400))
        } else {
            false
        };
        if !keep {
            doomed.push(version.id.clone());
        }
    }
    doomed
}

#[cfg(test)]
mod tests {
    use super::*;
    use time::macros::datetime;

    const NOW: OffsetDateTime = datetime!(2026-12-10 12:00 UTC);

    fn stamp(id: &str, kind: VersionKind, ago: Duration) -> VersionStamp {
        VersionStamp {
            id: id.to_owned(),
            kind,
            created_at: NOW - ago,
        }
    }

    fn pruned(versions: &[VersionStamp]) -> Vec<String> {
        let mut ids = versions_to_prune(versions, NOW);
        ids.sort();
        ids
    }

    #[test]
    fn keeps_every_automatic_version_of_the_last_day() {
        let versions: Vec<_> = (0..20)
            .map(|i| {
                stamp(
                    &format!("v{i}"),
                    VersionKind::Auto,
                    Duration::minutes(i * 10),
                )
            })
            .collect();
        assert!(pruned(&versions).is_empty());
    }

    #[test]
    fn keeps_the_newest_of_each_hour_up_to_a_week() {
        let versions = [
            // Mesma hora, dois dias atrás: fica só a mais recente.
            stamp(
                "antiga",
                VersionKind::Auto,
                Duration::hours(48) + Duration::minutes(40),
            ),
            stamp(
                "recente",
                VersionKind::Auto,
                Duration::hours(48) + Duration::minutes(10),
            ),
            // Hora seguinte: fica.
            stamp(
                "outra-hora",
                VersionKind::Auto,
                Duration::hours(47) + Duration::minutes(30),
            ),
        ];
        assert_eq!(pruned(&versions), ["antiga"]);
    }

    #[test]
    fn keeps_the_newest_of_each_day_up_to_ninety_days_then_drops_them() {
        let versions = [
            stamp(
                "dia-manha",
                VersionKind::Auto,
                Duration::days(10) + Duration::hours(3),
            ),
            stamp(
                "dia-noite",
                VersionKind::Auto,
                Duration::days(10) + Duration::hours(1),
            ),
            stamp("outro-dia", VersionKind::Auto, Duration::days(12)),
            stamp("velha", VersionKind::Auto, Duration::days(91)),
            stamp(
                "substituicao",
                VersionKind::BeforeReplace,
                Duration::days(100),
            ),
        ];
        assert_eq!(pruned(&versions), ["dia-manha", "substituicao", "velha"]);
    }

    #[test]
    fn manual_versions_and_those_before_a_restore_are_never_pruned() {
        let versions = [
            stamp("manual", VersionKind::Manual, Duration::days(400)),
            stamp("antes", VersionKind::BeforeRestore, Duration::days(400)),
            stamp(
                "manual-2",
                VersionKind::Manual,
                Duration::days(10) + Duration::minutes(5),
            ),
            stamp("auto", VersionKind::Auto, Duration::days(10)),
        ];
        assert!(pruned(&versions).is_empty());
    }

    #[test]
    fn names_are_trimmed_and_limited() {
        assert_eq!(
            validated_label("  Antes da revisão  ").unwrap(),
            "Antes da revisão"
        );
        assert!(validated_label("   ").is_err());
        assert!(validated_label(&"á".repeat(LABEL_MAX_CHARS)).is_ok());
        assert!(validated_label(&"á".repeat(LABEL_MAX_CHARS + 1)).is_err());
    }

    #[test]
    fn kinds_round_trip_through_the_database_names() {
        for kind in [
            VersionKind::Auto,
            VersionKind::Manual,
            VersionKind::BeforeRestore,
            VersionKind::BeforeReplace,
        ] {
            assert_eq!(VersionKind::from_db(kind.as_db()), Some(kind));
        }
        assert_eq!(VersionKind::from_db("other"), None);
    }
}
