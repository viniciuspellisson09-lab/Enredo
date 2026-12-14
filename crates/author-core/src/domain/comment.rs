//! Comentários e notas do autor sobre um texto.
//!
//! Um comentário fica preso a um trecho por uma marca `comment` no próprio
//! texto (ver `domain::document`). Se o trecho for apagado, o comentário
//! continua guardado e aparece como órfão, até ser resolvido ou excluído.
//! Uma nota é uma anotação sobre o texto inteiro, sem trecho.

use serde::{Deserialize, Serialize};

use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};

/// Tamanho máximo do texto de um comentário ou nota.
pub const BODY_MAX_CHARS: usize = 10_000;

/// Tamanho máximo do trecho guardado junto com o comentário.
pub const QUOTE_MAX_CHARS: usize = 300;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum CommentKind {
    /// Preso a um trecho do texto.
    Comment,
    /// Anotação do autor sobre o texto inteiro.
    Note,
}

impl CommentKind {
    pub fn as_db(self) -> &'static str {
        match self {
            Self::Comment => "comment",
            Self::Note => "note",
        }
    }

    pub fn from_db(value: &str) -> Option<Self> {
        match value {
            "comment" => Some(Self::Comment),
            "note" => Some(Self::Note),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Comment {
    pub id: String,
    pub node_id: String,
    pub kind: CommentKind,
    pub body: String,
    /// Trecho comentado quando o comentário foi criado (vazio numa nota).
    pub quote: String,
    pub resolved_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

/// O que a interface envia para criar um comentário ou nota.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NewComment {
    pub kind: CommentKind,
    pub body: String,
    /// Trecho selecionado. Ignorado numa nota; encurtado se for longo.
    #[serde(default)]
    pub quote: String,
}

/// Texto de um comentário: sem espaços nas pontas, não vazio, com limite.
pub fn validated_body(body: &str) -> CoreResult<String> {
    let body = validated_text("body", body, BODY_MAX_CHARS, true)?;
    if body.is_empty() {
        return Err(CoreError::Validation {
            field: "body",
            reason: String::from("a comment needs some text"),
        });
    }
    Ok(body)
}

/// Trecho guardado: uma linha só, encurtado com reticências se passar do
/// limite. Não é conteúdo do autor, só uma lembrança do que foi comentado.
pub fn shortened_quote(quote: &str) -> String {
    let flat: String = quote
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .filter(|character| !character.is_control())
        .collect();
    if flat.chars().count() <= QUOTE_MAX_CHARS {
        return flat;
    }
    let mut short: String = flat.chars().take(QUOTE_MAX_CHARS - 1).collect();
    short.push('…');
    short
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorCode;

    #[test]
    fn a_comment_needs_text_within_the_limit() {
        assert_eq!(
            validated_body("  Rever a data.\n").unwrap(),
            "Rever a data."
        );
        assert_eq!(validated_body("a\nb").unwrap(), "a\nb");
        for body in ["", "   ", &"x".repeat(BODY_MAX_CHARS + 1)] {
            assert_eq!(
                validated_body(body).unwrap_err().code(),
                ErrorCode::Validation
            );
        }
    }

    #[test]
    fn the_quote_is_one_short_line() {
        assert_eq!(shortened_quote("  uma\n  frase\tlonga "), "uma frase longa");
        let long = shortened_quote(&"á".repeat(QUOTE_MAX_CHARS + 10));
        assert_eq!(long.chars().count(), QUOTE_MAX_CHARS);
        assert!(long.ends_with('…'));
    }
}
