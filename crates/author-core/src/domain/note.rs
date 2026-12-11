//! Notas do projeto (FASE 2, etapa 2.6): material de referência, fora das
//! fichas. Texto com o editor do manuscrito, categoria, tags, links
//! externos, anexos do acervo e ligações com fichas, capítulos e cenas.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::domain::asset::AssetSummary;
use crate::domain::manuscript::NodeKind;
use crate::domain::sheet::validated_label;
use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};

pub const TITLE_MAX_CHARS: usize = 200;
pub const CATEGORY_MAX_CHARS: usize = 80;
pub const URL_TITLE_MAX_CHARS: usize = 200;
pub const URL_MAX_CHARS: usize = 2_000;
pub const TAG_MAX_CHARS: usize = 40;
pub const TAGS_MAX: usize = 30;

/// Uma nota na lista.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NoteSummary {
    pub id: String,
    pub title: String,
    /// Vazia quando a nota não tem categoria.
    pub category: String,
    pub tags: Vec<String>,
    pub word_count: u32,
    pub created_at: String,
    pub updated_at: String,
}

/// O que uma nota liga: uma ficha ou um capítulo/cena.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum LinkedKind {
    Entity,
    Node,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct LinkedItem {
    pub kind: LinkedKind,
    pub id: String,
    /// Nome da ficha ou título do capítulo/cena (pode ser vazio).
    pub label: String,
    /// Categoria da ficha ou título do livro.
    pub group: String,
    /// Só nas fichas: a categoria, para abrir no lugar certo.
    pub category_id: Option<String>,
    /// Só nos capítulos e cenas.
    pub node_kind: Option<NodeKind>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NoteUrl {
    pub id: String,
    pub title: String,
    pub url: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NoteUrlInput {
    pub title: String,
    pub url: String,
}

/// Uma nota aberta.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Note {
    #[serde(flatten)]
    pub summary: NoteSummary,
    /// Texto no formato do editor (o mesmo do manuscrito).
    #[cfg_attr(feature = "ts-export", ts(type = "unknown"))]
    pub content: Value,
    pub links: Vec<LinkedItem>,
    pub urls: Vec<NoteUrl>,
    pub attachments: Vec<AssetSummary>,
}

/// Título e categoria de uma nota.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NoteFields {
    pub title: String,
    pub category: String,
}

/// O alvo de uma ligação: exatamente um dos dois.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct LinkTarget {
    pub entity_id: Option<String>,
    pub node_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NoteTrashItem {
    pub id: String,
    pub title: String,
    pub deleted_at: String,
}

fn invalid(field: &'static str, reason: &str) -> CoreError {
    CoreError::Validation {
        field,
        reason: reason.to_owned(),
    }
}

pub fn validated_fields(fields: &NoteFields) -> CoreResult<NoteFields> {
    Ok(NoteFields {
        title: validated_label("title", &fields.title, TITLE_MAX_CHARS)?,
        category: validated_text("category", &fields.category, CATEGORY_MAX_CHARS, false)?,
    })
}

/// Um link externo: só `http://` ou `https://`, sem espaços nem caracteres
/// de controle. O título é opcional.
pub fn validated_url(input: &NoteUrlInput) -> CoreResult<NoteUrlInput> {
    let title = validated_text("title", &input.title, URL_TITLE_MAX_CHARS, false)?;
    let url = input.url.trim();
    if url.chars().count() > URL_MAX_CHARS {
        return Err(invalid("url", "is too long"));
    }
    if url.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(invalid("url", "contains spaces or control characters"));
    }
    let lower = url.to_ascii_lowercase();
    let rest = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"))
        .ok_or_else(|| invalid("url", "must start with http:// or https://"))?;
    if rest.is_empty() || rest.starts_with('/') {
        return Err(invalid("url", "has no host"));
    }
    Ok(NoteUrlInput {
        title,
        url: url.to_owned(),
    })
}

/// Tags aparadas, sem vazias nem repetidas (sem diferenciar maiúsculas).
pub fn validated_tags(tags: &[String]) -> CoreResult<Vec<String>> {
    let mut seen = std::collections::HashSet::new();
    let mut result = Vec::new();
    for tag in tags {
        let tag = validated_text("tags", tag, TAG_MAX_CHARS, false)?;
        if !tag.is_empty() && seen.insert(tag.to_lowercase()) {
            result.push(tag);
        }
    }
    if result.len() > TAGS_MAX {
        return Err(invalid("tags", "has more than 30 tags"));
    }
    Ok(result)
}

impl LinkTarget {
    /// O alvo, conferindo que veio exatamente um.
    pub fn resolved(&self) -> CoreResult<(LinkedKind, &str)> {
        match (self.entity_id.as_deref(), self.node_id.as_deref()) {
            (Some(id), None) => Ok((LinkedKind::Entity, id)),
            (None, Some(id)) => Ok((LinkedKind::Node, id)),
            _ => Err(invalid("target", "needs exactly one of entityId or nodeId")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(text: &str) -> CoreResult<NoteUrlInput> {
        validated_url(&NoteUrlInput {
            title: String::from("  Fonte  "),
            url: String::from(text),
        })
    }

    #[test]
    fn urls_need_http_and_a_host() {
        let ok = url("  https://pt.wikipedia.org/wiki/Farol ").expect("valid");
        assert_eq!(ok.url, "https://pt.wikipedia.org/wiki/Farol");
        assert_eq!(ok.title, "Fonte");
        assert!(url("HTTP://exemplo.com").is_ok());
        assert!(url("javascript:alert(1)").is_err());
        assert!(url("file:///C:/Windows/system32/calc.exe").is_err());
        assert!(url("https://").is_err());
        assert!(url("https:///caminho").is_err());
        assert!(url("https://exemplo.com/a b").is_err());
    }

    #[test]
    fn tags_are_trimmed_and_unique() {
        let tags = validated_tags(&[
            String::from(" Mar "),
            String::from("mar"),
            String::new(),
            String::from("Farol"),
        ])
        .expect("valid");
        assert_eq!(tags, vec!["Mar", "Farol"]);
        assert!(validated_tags(&["x".repeat(41)]).is_err());
        let many: Vec<String> = (0..31).map(|i| format!("t{i}")).collect();
        assert!(validated_tags(&many).is_err());
    }

    #[test]
    fn link_targets_need_exactly_one() {
        let both = LinkTarget {
            entity_id: Some(String::from("a")),
            node_id: Some(String::from("b")),
        };
        assert!(both.resolved().is_err());
        let node = LinkTarget {
            entity_id: None,
            node_id: Some(String::from("b")),
        };
        assert_eq!(node.resolved().expect("one"), (LinkedKind::Node, "b"));
    }
}
