//! Escopo e prévia local das fontes. Texto de uma fonte nunca vira uma consulta.
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::domain::project_search::{QUERY_MAX_CHARS, SearchHit, SearchKind};
use crate::error::{CoreError, CoreResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ContextRequest {
    pub node_id: Option<String>,
    pub selection: Option<String>,
    pub include_current: bool,
    #[serde(default)]
    pub include_drafts: bool,
    pub kinds: Vec<SearchKind>,
    pub query: String,
    pub excluded: Vec<String>,
    pub budget: u32,
}

impl ContextRequest {
    pub fn validate(&self) -> CoreResult<()> {
        if !(256..=3072).contains(&self.budget)
            || self.query.chars().count() > QUERY_MAX_CHARS
            || self.kinds.len() > 5
            || self.kinds.contains(&SearchKind::Relationship)
            || self.excluded.len() > 200
            || self.excluded.iter().any(|id| id.len() > 100)
            || self.node_id.as_ref().is_some_and(|id| id.len() > 80)
            || (self.include_current && self.node_id.is_none())
            || self
                .selection
                .as_ref()
                .is_some_and(|s| !self.include_current || s.trim().is_empty())
        {
            return Err(CoreError::Validation {
                field: "context",
                reason: "invalid scope or budget".into(),
            });
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum SourceReason {
    Selection,
    Current,
    Linked,
    Mention,
    Search,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ContextSource {
    #[serde(default)]
    pub facts: Vec<super::canon::CanonFact>,
    pub key: String,
    pub version: String,
    pub reason: SourceReason,
    pub hit: SearchHit,
    pub excerpt: String,
    pub truncated: bool,
    pub tokens: u32,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ContextReview {
    pub review_id: String,
    pub sources: Vec<ContextSource>,
    pub tokens: u32,
    pub limited: bool,
}

// Estimativa de três bytes por token, com folga para separar as referências.
// A janela de 4096 reserva ao menos 1024 para a pergunta, instruções e resposta.
const HEADER_TOKENS: usize = 24;
const MIN_BODY: usize = 48;

impl ContextReview {
    pub fn add(
        &mut self,
        budget: u32,
        key: String,
        reason: SourceReason,
        hit: SearchHit,
        body: &str,
        focus: Option<&str>,
    ) {
        let remaining = (budget - self.tokens) as usize;
        let header = HEADER_TOKENS + (hit.title.len() + hit.context.len()).div_ceil(3);
        if remaining < header + MIN_BODY {
            self.limited = true;
            return;
        }
        let cap = match reason {
            SourceReason::Selection | SourceReason::Current => 1536,
            _ => 480,
        };
        let bytes = (remaining - header).min(cap) * 3;
        let excerpt = excerpt_around(body, focus, bytes);
        let tokens = (header + excerpt.len().div_ceil(3)) as u32;
        let mut hash = Sha256::new();
        for part in [key.as_str(), &hit.title, &hit.context, body] {
            hash.update((part.len() as u64).to_be_bytes());
            hash.update(part.as_bytes());
        }
        self.sources.push(ContextSource {
            facts: vec![],
            key,
            reason,
            hit,
            tokens,
            version: format!("{:x}", hash.finalize()),
            truncated: excerpt.len() < body.len(),
            excerpt: excerpt.into(),
        });
        self.tokens += tokens;
    }
}

fn excerpt_around<'a>(body: &'a str, focus: Option<&str>, bytes: usize) -> &'a str {
    if body.len() <= bytes {
        return body;
    }
    let at = focus.and_then(|word| body.find(word)).unwrap_or_default();
    let start = at.saturating_sub(bytes / 3).min(body.len() - bytes);
    let mut start = start;
    while !body.is_char_boundary(start) {
        start += 1;
    }
    let mut end = (start + bytes).min(body.len());
    while !body.is_char_boundary(end) {
        end -= 1;
    }
    &body[start..end]
}
