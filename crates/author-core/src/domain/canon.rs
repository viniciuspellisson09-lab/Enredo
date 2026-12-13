//! As referências do modelo são números locais à revisão. Nunca aceitar
//! IDs de banco, destinos ou valores anteriores fornecidos pelo modelo.
use crate::ErrorCode;
use crate::domain::ai_context::ContextSource;
use crate::domain::sheet::{SHORT_TEXT_MAX_CHARS, SUMMARY_MAX_CHARS};
use crate::domain::text::validated_text;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum CanonStatus {
    #[default]
    Unclassified,
    Canon,
    Provisional,
    Proposal,
    Deprecated,
}

impl CanonStatus {
    pub fn permitted(self, drafts: bool) -> bool {
        match self {
            Self::Unclassified | Self::Canon => true,
            Self::Provisional | Self::Proposal => drafts,
            Self::Deprecated => false,
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Unclassified => "A classificar",
            Self::Canon => "Canônico",
            Self::Provisional => "Provisório",
            Self::Proposal => "Proposta",
            Self::Deprecated => "Substituído",
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct CanonLabel {
    pub target: String,
    pub status: CanonStatus,
}

pub fn status(labels: &[CanonLabel], target: &str) -> CanonStatus {
    let find = |key| {
        labels
            .iter()
            .find(|item| item.target == key)
            .map(|item| item.status)
    };
    find(target).or_else(|| find("")).unwrap_or_default()
}

/// Apenas campos inteiros, de texto simples, presentes na prévia.
#[derive(Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct CanonFact {
    pub document: bool,
    pub target: String,
    pub label: String,
    pub value: String,
    pub status: CanonStatus,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Evidence {
    pub source: u32,
    pub quote: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Proposal {
    pub source: u32,
    pub field: u32,
    pub value: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Finding {
    pub first: Evidence,
    pub second: Evidence,
    pub reason: String,
    pub proposal: Option<Proposal>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ContinuityIssue {
    pub finding: Finding,
    pub accepted: Option<bool>,
    pub decided_at: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Report {
    conflicts: Vec<Finding>,
}

fn source(sources: &[ContextSource], number: u32) -> Option<&ContextSource> {
    sources.get(number.checked_sub(1)? as usize)
}

impl Proposal {
    pub fn target<'a>(
        &self,
        sources: &'a [ContextSource],
    ) -> Option<(&'a ContextSource, &'a CanonFact)> {
        let item = source(sources, self.source)?;
        Some((item, item.facts.get(self.field.checked_sub(1)? as usize)?))
    }
}

impl Finding {
    pub fn valid(&self, sources: &[ContextSource]) -> bool {
        if self.reason.trim().is_empty()
            || self.reason.chars().count() > 600
            || self.first.quote.trim() == self.second.quote.trim()
        {
            return false;
        }
        let evidence = [&self.first, &self.second];
        for side in evidence {
            let Some(item) = source(sources, side.source) else {
                return false;
            };
            if side.quote.trim().is_empty()
                || side.quote.chars().count() > 500
                || !item.excerpt.contains(&side.quote)
            {
                return false;
            }
        }
        if let Some(change) = &self.proposal {
            let Some((item, fact)) = change.target(sources) else {
                return false;
            };
            let multiline = fact.target == "summary" || fact.document;
            let limit = if multiline {
                SUMMARY_MAX_CHARS
            } else {
                SHORT_TEXT_MAX_CHARS
            };
            if change.value.trim().is_empty()
                || change.value == fact.value
                || validated_text("value", &change.value, limit, multiline)
                    .as_ref()
                    .ok()
                    != Some(&change.value)
                || !item.excerpt.contains(&fact.value)
                || !evidence.iter().any(|side| {
                    side.source == change.source
                        && (side.quote.contains(&fact.value)
                            || (side.quote.trim().chars().count() >= 8
                                && fact.value.contains(&side.quote)))
                })
            {
                return false;
            }
        }
        true
    }
}

pub fn parse_report(
    raw: &str,
    sources: &[ContextSource],
) -> Result<Vec<ContinuityIssue>, ErrorCode> {
    let text = raw.trim();
    let json = text
        .strip_prefix("```json")
        .or_else(|| text.strip_prefix("```"))
        .and_then(|s| s.strip_suffix("```"))
        .unwrap_or(text);
    let report: Report = serde_json::from_str(json).map_err(|_| ErrorCode::AiResponse)?;
    if report.conflicts.len() > 5 || report.conflicts.iter().any(|f| !f.valid(sources)) {
        return Err(ErrorCode::AiResponse);
    }
    Ok(report
        .conflicts
        .into_iter()
        .map(|finding| ContinuityIssue {
            finding,
            accepted: None,
            decided_at: None,
        })
        .collect())
}
