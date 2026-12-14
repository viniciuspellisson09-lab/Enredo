//! Pesquisa interna do projeto (FASE 2, etapa 2.7): tipos do resultado e as
//! regras de texto que não dependem do banco.
//!
//! - [`plain_text`] tira o texto do JSON do editor, um bloco por linha.
//! - [`fts_query`] transforma o que o autor digitou numa consulta FTS5 segura:
//!   só palavras, todas obrigatórias, a última também como começo de palavra.
//! - [`Mentions`] serve às sugestões de "Nesta cena": um nome ou apelido
//!   aparece no texto como palavras inteiras, sem diferença de maiúsculas nem
//!   de acentos. O texto é dobrado e dividido uma vez só, e cada nome é
//!   procurado pelas suas palavras (um projeto grande tem milhares de nomes).

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::domain::manuscript::NodeKind;
use crate::domain::sheet::{CategoryGroup, EntitySummary};

/// Tamanho máximo do que se procura.
pub const QUERY_MAX_CHARS: usize = 200;

/// Resultados devolvidos por busca.
pub const RESULTS_MAX: usize = 50;

/// Marcas do trecho com o termo encontrado (caracteres de controle, que o
/// texto do autor nunca tem: o núcleo recusa controles no texto).
pub const HIT_START: char = '\u{2}';
pub const HIT_END: char = '\u{3}';

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum SearchKind {
    Node,
    Entity,
    Relationship,
    Note,
    Thread,
    Card,
}

impl SearchKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Node => "node",
            Self::Entity => "entity",
            Self::Relationship => "relationship",
            Self::Note => "note",
            Self::Thread => "thread",
            Self::Card => "card",
        }
    }

    pub fn parse(text: &str) -> Option<Self> {
        match text {
            "node" => Some(Self::Node),
            "entity" => Some(Self::Entity),
            "relationship" => Some(Self::Relationship),
            "note" => Some(Self::Note),
            "thread" => Some(Self::Thread),
            "card" => Some(Self::Card),
            _ => None,
        }
    }
}

/// Um pedaço do trecho de contexto; `hit` marca o termo encontrado.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct SnippetPart {
    pub text: String,
    pub hit: bool,
}

/// Para onde um resultado leva.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum SearchTarget {
    /// Capítulo ou cena, no editor do livro.
    #[serde(rename_all = "camelCase")]
    Node {
        book_id: String,
        node_id: String,
        node_kind: NodeKind,
    },
    /// Ficha (também acontecimento), em Personagens ou no Mundo.
    #[serde(rename_all = "camelCase")]
    Entity {
        entity_id: String,
        category_id: String,
        group: CategoryGroup,
    },
    /// Relação: abre a ficha de um dos lados.
    #[serde(rename_all = "camelCase")]
    Relationship {
        entity_id: String,
        category_id: String,
        group: CategoryGroup,
    },
    #[serde(rename_all = "camelCase")]
    Note { note_id: String },
    #[serde(rename_all = "camelCase")]
    Thread { thread_id: String },
    #[serde(rename_all = "camelCase")]
    Card { board_id: String, card_id: String },
}

/// Um resultado da busca.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct SearchHit {
    pub kind: SearchKind,
    /// Título do item (nome da ficha; numa relação, "Inês · Bento").
    pub title: String,
    /// Onde fica: livro, categoria, tipo da relação, categoria da nota.
    pub context: String,
    pub snippet: Vec<SnippetPart>,
    pub target: SearchTarget,
}

/// Fichas ligadas, sugestões do texto e cartões que apontam para a cena.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct SceneCast {
    pub node_id: String,
    pub linked: Vec<EntitySummary>,
    /// Fichas cujo nome ou apelido aparece no texto salvo e que ainda não
    /// estão ligadas. Nada é ligado sozinho.
    pub suggested: Vec<EntitySummary>,
    // Cartões que apontam para esta cena, por quadro e posição.
    pub cards: Vec<crate::domain::plot::ThreadCard>,
}

/// Um capítulo ou cena em que uma ficha aparece.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Appearance {
    pub node_id: String,
    pub node_kind: NodeKind,
    pub title: String,
    pub book_id: String,
    pub book_title: String,
}

fn is_block(node_type: &str) -> bool {
    matches!(
        node_type,
        "paragraph" | "heading" | "blockquote" | "listItem" | "codeBlock" | "horizontalRule"
    )
}

fn collect_text(node: &Value, out: &mut String) {
    let Some(object) = node.as_object() else {
        return;
    };
    let node_type = object.get("type").and_then(Value::as_str).unwrap_or("");
    match node_type {
        "text" => {
            if let Some(text) = object.get("text").and_then(Value::as_str) {
                out.push_str(text);
            }
            return;
        }
        "hardBreak" => {
            out.push('\n');
            return;
        }
        _ => {}
    }
    if let Some(children) = object.get("content").and_then(Value::as_array) {
        for child in children {
            collect_text(child, out);
        }
    }
    if is_block(node_type) && !out.ends_with('\n') {
        out.push('\n');
    }
}

/// O texto de um documento do editor, um bloco por linha.
pub fn plain_text(content: &Value) -> String {
    let mut out = String::new();
    collect_text(content, &mut out);
    out.trim_end().to_owned()
}

fn is_word_char(character: char) -> bool {
    character.is_alphanumeric()
}

/// A consulta FTS5 para o que o autor digitou, ou `None` sem nenhuma
/// palavra. Cada palavra vira um termo entre aspas (nada do que foi digitado
/// é lido como operador); a última vale também como começo de palavra, para
/// a busca já achar enquanto se digita.
pub fn fts_query(input: &str) -> Option<String> {
    let input: String = input.chars().take(QUERY_MAX_CHARS).collect();
    let words: Vec<String> = input
        .split(|character: char| !is_word_char(character))
        .filter(|word| !word.is_empty())
        .map(str::to_owned)
        .collect();
    let last = words.len().checked_sub(1)?;
    Some(
        words
            .iter()
            .enumerate()
            .map(|(index, word)| {
                if index == last {
                    format!("\"{word}\"*")
                } else {
                    format!("\"{word}\"")
                }
            })
            .collect::<Vec<_>>()
            .join(" "),
    )
}

/// Divide o trecho devolvido pelo FTS5 (com [`HIT_START`] e [`HIT_END`]) em
/// pedaços, e troca quebras de linha por espaço.
pub fn snippet_parts(marked: &str) -> Vec<SnippetPart> {
    let mut parts: Vec<SnippetPart> = Vec::new();
    let mut current = String::new();
    let mut hit = false;
    let flush = |text: &mut String, hit: bool, parts: &mut Vec<SnippetPart>| {
        if text.is_empty() {
            return;
        }
        match parts.last_mut() {
            Some(last) if last.hit == hit => last.text.push_str(text),
            _ => parts.push(SnippetPart {
                text: text.clone(),
                hit,
            }),
        }
        text.clear();
    };
    for character in marked.chars() {
        match character {
            HIT_START => {
                flush(&mut current, hit, &mut parts);
                hit = true;
            }
            HIT_END => {
                flush(&mut current, hit, &mut parts);
                hit = false;
            }
            '\n' | '\r' | '\t' => current.push(' '),
            other => current.push(other),
        }
    }
    flush(&mut current, hit, &mut parts);
    parts
}

/// Letra sem acento e em minúscula (as letras do português e as mais comuns
/// das línguas latinas; o resto fica como está, em minúscula).
fn fold_char(character: char) -> char {
    let lower = character.to_lowercase().next().unwrap_or(character);
    match lower {
        'á' | 'à' | 'â' | 'ã' | 'ä' | 'å' => 'a',
        'é' | 'è' | 'ê' | 'ë' => 'e',
        'í' | 'ì' | 'î' | 'ï' => 'i',
        'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
        'ú' | 'ù' | 'û' | 'ü' => 'u',
        'ç' => 'c',
        'ñ' => 'n',
        'ý' | 'ÿ' => 'y',
        other => other,
    }
}

/// Palavras do texto, em minúsculas e sem acentos.
fn folded_words(text: &str) -> Vec<String> {
    text.split(|character: char| !is_word_char(character))
        .filter(|word| !word.is_empty())
        .map(|word| word.chars().map(fold_char).collect())
        .collect()
}

/// As palavras de um texto, prontas para procurar muitos nomes nele.
pub struct Mentions {
    words: Vec<String>,
    /// Onde cada palavra aparece.
    positions: HashMap<String, Vec<usize>>,
}

impl Mentions {
    pub fn new(text: &str) -> Self {
        let words = folded_words(text);
        let mut positions: HashMap<String, Vec<usize>> = HashMap::new();
        for (index, word) in words.iter().enumerate() {
            positions.entry(word.clone()).or_default().push(index);
        }
        Self { words, positions }
    }

    /// O nome aparece como palavras inteiras e seguidas? Os separadores entre
    /// as palavras do nome não contam ("Porto Velho" acha "porto, velho").
    pub fn contains(&self, name: &str) -> bool {
        let wanted = folded_words(name);
        let Some((first, rest)) = wanted.split_first() else {
            return false;
        };
        self.positions.get(first).is_some_and(|starts| {
            starts.iter().any(|&start| {
                rest.iter()
                    .enumerate()
                    .all(|(offset, word)| self.words.get(start + 1 + offset) == Some(word))
            })
        })
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn plain_text_puts_one_block_per_line_and_keeps_marked_words_whole() {
        let content = json!({
            "type": "doc",
            "content": [
                { "type": "heading", "content": [{ "type": "text", "text": "Título" }] },
                { "type": "paragraph", "content": [
                    { "type": "text", "text": "pala" },
                    { "type": "text", "text": "vra", "marks": [{ "type": "bold" }] },
                    { "type": "hardBreak" },
                    { "type": "text", "text": "fim" }
                ]},
                { "type": "paragraph" }
            ]
        });
        assert_eq!(plain_text(&content), "Título\npalavra\nfim");
    }

    #[test]
    fn queries_are_quoted_words_and_the_last_one_is_a_prefix() {
        assert_eq!(fts_query("  "), None);
        assert_eq!(fts_query("-*\"()"), None);
        assert_eq!(fts_query("Inês"), Some(String::from("\"Inês\"*")));
        assert_eq!(
            fts_query("farol NEAR(\"ilha\") OR x"),
            Some(String::from("\"farol\" \"NEAR\" \"ilha\" \"OR\" \"x\"*"))
        );
        assert_eq!(fts_query(&"a".repeat(500)).unwrap().len(), 200 + 3);
    }

    #[test]
    fn snippets_become_parts_without_line_breaks() {
        let marked = format!("…a {HIT_START}Inês{HIT_END} subiu\nao {HIT_START}farol{HIT_END}");
        assert_eq!(
            snippet_parts(&marked),
            vec![
                SnippetPart {
                    text: String::from("…a "),
                    hit: false
                },
                SnippetPart {
                    text: String::from("Inês"),
                    hit: true
                },
                SnippetPart {
                    text: String::from(" subiu ao "),
                    hit: false
                },
                SnippetPart {
                    text: String::from("farol"),
                    hit: true
                },
            ]
        );
    }

    #[test]
    fn mentions_are_whole_words_without_case_or_accents() {
        let text = Mentions::new("Quando INES chegou a Porto Velho, o portão rangeu.");
        assert!(text.contains("Inês"));
        assert!(text.contains("porto velho"));
        assert!(text.contains("  Porto   Velho "));
        assert!(!text.contains("Porto Vel"));
        assert!(!text.contains("port"));
        assert!(!text.contains("velho porto"));
        assert!(!text.contains(""));
        assert!(!text.contains("--"));
        assert!(Mentions::new("Bento").contains("bento"));
    }
}
