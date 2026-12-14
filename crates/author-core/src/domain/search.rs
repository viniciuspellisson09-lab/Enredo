//! Localizar e substituir no texto estruturado do editor.
//!
//! A busca olha cada bloco de texto (parágrafo ou título) inteiro, mesmo
//! quando partes dele têm negrito ou comentário; uma quebra de linha separa
//! trechos. Ao substituir, o texto novo fica com as marcas do primeiro
//! caractere encontrado. A interface (`src/modules/writing/search.ts`) segue
//! as mesmas regras para a busca no texto aberto.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};

/// Tamanho máximo do que se procura e do que entra no lugar.
pub const SEARCH_MAX_CHARS: usize = 500;

/// Trechos de exemplo devolvidos por texto.
pub const SNIPPETS_PER_TEXT: usize = 3;

const SNIPPET_CONTEXT_CHARS: usize = 40;

/// O que procurar.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct SearchQuery {
    pub text: String,
    /// Diferencia maiúsculas de minúsculas.
    #[serde(default)]
    pub match_case: bool,
    /// Só palavras inteiras.
    #[serde(default)]
    pub whole_word: bool,
}

/// Um trecho em que o termo aparece, com um pouco de contexto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct SearchSnippet {
    pub before: String,
    pub matched: String,
    pub after: String,
}

/// As ocorrências num texto do livro.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TextMatches {
    pub node_id: String,
    pub count: u32,
    /// Até [`SNIPPETS_PER_TEXT`] trechos.
    pub snippets: Vec<SearchSnippet>,
}

/// Resultado da busca num livro: os textos na ordem de leitura.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BookSearch {
    pub texts: Vec<TextMatches>,
    pub total: u32,
}

/// Um texto alterado por uma substituição no livro.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ReplacedText {
    pub node_id: String,
    /// Revisão nova do texto.
    pub revision: u32,
    pub replaced: u32,
    pub word_count: u32,
    pub char_count: u32,
}

/// Resultado de uma substituição no livro.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BookReplace {
    pub texts: Vec<ReplacedText>,
    pub total: u32,
}

/// Busca pronta para usar, já conferida.
#[derive(Debug, Clone)]
pub struct Matcher {
    needle: Vec<char>,
    match_case: bool,
    whole_word: bool,
}

fn fold(character: char, match_case: bool) -> char {
    if match_case {
        return character;
    }
    // Só quando a minúscula é um caractere só: as posições não mudam.
    let mut lower = character.to_lowercase();
    match (lower.next(), lower.next()) {
        (Some(single), None) => single,
        _ => character,
    }
}

fn is_word(character: char) -> bool {
    character.is_alphanumeric() || character == '_'
}

impl Matcher {
    pub fn new(query: &SearchQuery) -> CoreResult<Self> {
        // Espaços nas pontas fazem parte da busca: não se usa `trim`.
        if query.text.is_empty() {
            return Err(CoreError::Validation {
                field: "text",
                reason: String::from("there is nothing to look for"),
            });
        }
        validated_text("text", &query.text, SEARCH_MAX_CHARS, false)?;
        Ok(Self {
            needle: query
                .text
                .chars()
                .map(|character| fold(character, query.match_case))
                .collect(),
            match_case: query.match_case,
            whole_word: query.whole_word,
        })
    }

    /// Ocorrências, sem sobreposição, em índices de caractere `[início, fim)`.
    pub fn find(&self, haystack: &[char]) -> Vec<(usize, usize)> {
        let size = self.needle.len();
        let mut found = Vec::new();
        let mut start = 0;
        while start + size <= haystack.len() {
            let end = start + size;
            let same = haystack[start..end]
                .iter()
                .zip(&self.needle)
                .all(|(&have, &want)| fold(have, self.match_case) == want);
            let bounded = !self.whole_word
                || ((start == 0 || !is_word(haystack[start - 1]))
                    && (end == haystack.len() || !is_word(haystack[end])));
            if same && bounded {
                found.push((start, end));
                start = end;
            } else {
                start += 1;
            }
        }
        found
    }
}

/// O que entra no lugar do termo.
pub fn validated_replacement(replacement: &str) -> CoreResult<String> {
    validated_text("replacement", replacement, SEARCH_MAX_CHARS, false)?;
    Ok(replacement.to_owned())
}

/// Blocos com texto (parágrafos e títulos), na ordem do documento.
fn text_blocks<'a>(node: &'a Value, blocks: &mut Vec<&'a Value>) {
    let Some(children) = node.get("content").and_then(Value::as_array) else {
        return;
    };
    if matches!(
        node.get("type").and_then(Value::as_str),
        Some("paragraph" | "heading")
    ) {
        blocks.push(node);
        return;
    }
    for child in children {
        text_blocks(child, blocks);
    }
}

/// O texto de um bloco; uma quebra de linha vira `\n`, que nunca casa.
fn block_chars(block: &Value) -> Vec<char> {
    let mut chars = Vec::new();
    for inline in block
        .get("content")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        match inline.get("text").and_then(Value::as_str) {
            Some(text) => chars.extend(text.chars()),
            None => chars.push('\n'),
        }
    }
    chars
}

fn snippet(chars: &[char], start: usize, end: usize) -> SearchSnippet {
    let from = start.saturating_sub(SNIPPET_CONTEXT_CHARS);
    let to = (end + SNIPPET_CONTEXT_CHARS).min(chars.len());
    let text = |range: &[char]| -> String {
        range
            .iter()
            .map(|&character| if character == '\n' { ' ' } else { character })
            .collect()
    };
    let mut before = text(&chars[from..start]);
    let mut after = text(&chars[end..to]);
    if from > 0 {
        before.insert(0, '…');
    }
    if to < chars.len() {
        after.push('…');
    }
    SearchSnippet {
        before,
        matched: text(&chars[start..end]),
        after,
    }
}

/// Quantas vezes o termo aparece no conteúdo, com alguns trechos de exemplo.
pub fn find_in_content(content: &Value, matcher: &Matcher) -> (u32, Vec<SearchSnippet>) {
    let mut blocks = Vec::new();
    text_blocks(content, &mut blocks);
    let mut count: u32 = 0;
    let mut snippets = Vec::new();
    for block in blocks {
        let chars = block_chars(block);
        for (start, end) in matcher.find(&chars) {
            count = count.saturating_add(1);
            if snippets.len() < SNIPPETS_PER_TEXT {
                snippets.push(snippet(&chars, start, end));
            }
        }
    }
    (count, snippets)
}

fn text_node(text: String, marks: Option<&Value>) -> Value {
    let mut node = Map::new();
    node.insert("type".to_owned(), json!("text"));
    if let Some(marks) = marks {
        node.insert("marks".to_owned(), marks.clone());
    }
    node.insert("text".to_owned(), Value::String(text));
    Value::Object(node)
}

/// Junta textos vizinhos com as mesmas marcas, como o editor faria.
fn push_text(out: &mut Vec<Value>, text: String, marks: Option<&Value>) {
    if text.is_empty() {
        return;
    }
    if let Some(Value::Object(last)) = out.last_mut()
        && last.get("type").and_then(Value::as_str) == Some("text")
        && last.get("marks") == marks
        && let Some(Value::String(previous)) = last.get_mut("text")
    {
        previous.push_str(&text);
        return;
    }
    out.push(text_node(text, marks));
}

/// Substitui as ocorrências num bloco. Devolve quantas trocou.
fn replace_in_block(block: &mut Value, matcher: &Matcher, replacement: &str) -> u32 {
    let chars = block_chars(block);
    let found = matcher.find(&chars);
    if found.is_empty() {
        return 0;
    }
    let Some(inlines) = block.get("content").and_then(Value::as_array) else {
        return 0;
    };
    let mut out: Vec<Value> = Vec::with_capacity(inlines.len());
    let mut position = 0; // índice de caractere do início do nó atual
    let mut next = 0; // próxima ocorrência a tratar
    for inline in inlines {
        let Some(text) = inline.get("text").and_then(Value::as_str) else {
            out.push(inline.clone());
            position += 1;
            continue;
        };
        let marks = inline.get("marks");
        let node_chars: Vec<char> = text.chars().collect();
        let node_end = position + node_chars.len();
        let mut kept = String::new();
        for (offset, &character) in node_chars.iter().enumerate() {
            let at = position + offset;
            while next < found.len() && found[next].1 <= at {
                next += 1;
            }
            match found.get(next) {
                Some(&(start, _)) if start == at => {
                    push_text(&mut out, std::mem::take(&mut kept), marks);
                    push_text(&mut out, replacement.to_owned(), marks);
                }
                Some(&(start, end)) if start < at && at < end => {}
                _ => kept.push(character),
            }
        }
        push_text(&mut out, kept, marks);
        position = node_end;
    }
    let replaced = u32::try_from(found.len()).unwrap_or(u32::MAX);
    if let Some(object) = block.as_object_mut() {
        if out.is_empty() {
            object.remove("content");
        } else {
            object.insert("content".to_owned(), Value::Array(out));
        }
    }
    replaced
}

fn replace_in_node(node: &mut Value, matcher: &Matcher, replacement: &str) -> u32 {
    if matches!(
        node.get("type").and_then(Value::as_str),
        Some("paragraph" | "heading")
    ) {
        return replace_in_block(node, matcher, replacement);
    }
    let mut total: u32 = 0;
    if let Some(children) = node.get_mut("content").and_then(Value::as_array_mut) {
        for child in children {
            total = total.saturating_add(replace_in_node(child, matcher, replacement));
        }
    }
    total
}

/// O conteúdo com o termo trocado, e quantas trocas houve.
pub fn replace_in_content(content: &Value, matcher: &Matcher, replacement: &str) -> (Value, u32) {
    let mut changed = content.clone();
    let count = replace_in_node(&mut changed, matcher, replacement);
    (changed, count)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorCode;

    fn query(text: &str, match_case: bool, whole_word: bool) -> Matcher {
        Matcher::new(&SearchQuery {
            text: text.to_owned(),
            match_case,
            whole_word,
        })
        .unwrap()
    }

    fn paragraph(inlines: Value) -> Value {
        json!({ "type": "doc", "content": [{ "type": "paragraph", "content": inlines }] })
    }

    #[test]
    fn finds_ignoring_case_and_respecting_whole_words() {
        let chars: Vec<char> = "Mar, mares e MAR. Amar.".chars().collect();
        assert_eq!(query("mar", false, false).find(&chars).len(), 4);
        assert_eq!(query("mar", true, false).find(&chars).len(), 2);
        assert_eq!(
            query("mar", false, true).find(&chars),
            vec![(0, 3), (13, 16)]
        );
        assert_eq!(
            query("aa", false, false)
                .find(&"aaaa".chars().collect::<Vec<_>>())
                .len(),
            2
        );
        assert_eq!(
            query("ação", false, true)
                .find(&"AÇÃO".chars().collect::<Vec<_>>())
                .len(),
            1
        );
    }

    #[test]
    fn an_empty_or_huge_query_is_refused() {
        for text in [
            "".to_owned(),
            "x".repeat(SEARCH_MAX_CHARS + 1),
            "a\u{0007}".to_owned(),
        ] {
            let error = Matcher::new(&SearchQuery {
                text,
                match_case: false,
                whole_word: false,
            })
            .unwrap_err();
            assert_eq!(error.code(), ErrorCode::Validation);
        }
    }

    #[test]
    fn counts_across_marks_but_not_across_line_breaks() {
        let content = json!({ "type": "doc", "content": [
            { "type": "heading", "attrs": { "level": 1 }, "content": [{ "type": "text", "text": "O farol" }] },
            { "type": "blockquote", "content": [{ "type": "paragraph", "content": [
                { "type": "text", "text": "um fa" },
                { "type": "text", "text": "rol", "marks": [{ "type": "bold" }] },
                { "type": "hardBreak" },
                { "type": "text", "text": "fa" },
            ] }] },
            { "type": "paragraph", "content": [{ "type": "text", "text": "rol" }] },
        ] });
        let (count, snippets) = find_in_content(&content, &query("farol", false, false));
        assert_eq!(count, 2);
        assert_eq!(snippets[1].before, "um ");
        assert_eq!(snippets[1].matched, "farol");
        assert_eq!(snippets[1].after, " fa");
    }

    #[test]
    fn replacing_keeps_the_marks_of_the_first_character() {
        let content = paragraph(json!([
            { "type": "text", "text": "um fa" },
            { "type": "text", "text": "rol", "marks": [{ "type": "bold" }] },
            { "type": "text", "text": " e outro farol." },
        ]));
        let (changed, count) = replace_in_content(&content, &query("farol", false, false), "cais");
        assert_eq!(count, 2);
        assert_eq!(
            changed,
            paragraph(json!([{ "type": "text", "text": "um cais e outro cais." }]))
        );

        let bold_first = paragraph(json!([
            { "type": "text", "text": "Fa", "marks": [{ "type": "bold" }] },
            { "type": "text", "text": "rol!" },
        ]));
        let (changed, _) = replace_in_content(&bold_first, &query("farol", false, false), "Cais");
        assert_eq!(
            changed,
            paragraph(json!([
                { "type": "text", "text": "Cais", "marks": [{ "type": "bold" }] },
                { "type": "text", "text": "!" },
            ]))
        );
    }

    #[test]
    fn replacing_with_nothing_can_empty_a_paragraph() {
        let content = paragraph(json!([{ "type": "text", "text": "apagar" }]));
        let (changed, count) = replace_in_content(&content, &query("apagar", false, false), "");
        assert_eq!(count, 1);
        assert_eq!(
            changed,
            json!({ "type": "doc", "content": [{ "type": "paragraph" }] })
        );
    }

    #[test]
    fn snippets_are_short_and_flat() {
        let long = format!("{}alvo{}", "a ".repeat(40), " b".repeat(40));
        let content = paragraph(json!([{ "type": "text", "text": long }]));
        let (_, snippets) = find_in_content(&content, &query("alvo", false, false));
        assert!(snippets[0].before.starts_with('…'));
        assert!(snippets[0].after.ends_with('…'));
        assert_eq!(
            snippets[0].before.chars().count(),
            SNIPPET_CONTEXT_CHARS + 1
        );
    }
}
