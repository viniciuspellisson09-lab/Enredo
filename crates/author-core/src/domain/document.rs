//! O texto de um item do manuscrito.
//!
//! O conteúdo é o JSON estruturado do editor (ProseMirror/Tiptap), nunca HTML.
//! Ele chega da interface e é tratado como dado não confiável: o núcleo só
//! aceita uma lista fixa de tipos de bloco e de marca, com limites de tamanho
//! e de profundidade, e calcula ele mesmo as contagens.
//!
//! Esquema aceito (versão [`SCHEMA_VERSION`]):
//!
//! - `doc`: um ou mais blocos;
//! - blocos: `paragraph`, `heading` (níveis 1 a 3), `blockquote`,
//!   `bulletList`, `orderedList`;
//! - `sceneBreak` (separador de cena, sem conteúdo), só no nível de cima;
//! - `listItem`: um parágrafo seguido de outros blocos;
//! - dentro de parágrafos e cabeçalhos: `text` e `hardBreak`;
//! - marcas de texto: `bold`, `italic`, `underline` e `comment` (com o id do
//!   comentário em `attrs.id`; vários comentários podem cobrir o mesmo trecho).

use std::collections::HashSet;

use serde::Serialize;
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use unicode_segmentation::UnicodeSegmentation;

use crate::error::{CoreError, CoreResult};

/// Versão do esquema de conteúdo. Muda só quando um texto já gravado
/// precisar ser convertido; a conversão é sempre uma etapa explícita.
pub const SCHEMA_VERSION: u32 = 1;

/// Tamanho máximo do JSON de um texto.
pub const MAX_CONTENT_BYTES: usize = 5 * 1024 * 1024;

/// Profundidade máxima de blocos aninhados (listas dentro de listas etc.).
pub const MAX_DEPTH: usize = 64;

const MAX_HEADING_LEVEL: u64 = 3;
const TEXT_MARKS: [&str; 3] = ["bold", "italic", "underline"];

/// Marca que ancora um comentário no texto (guarda o id do comentário).
pub const COMMENT_MARK: &str = "comment";
const ORDERED_LIST_TYPES: [&str; 5] = ["1", "a", "A", "i", "I"];

/// O texto de um item, como a interface o recebe para editar.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TextDocument {
    pub node_id: String,
    /// JSON do editor.
    #[cfg_attr(feature = "ts-export", ts(type = "unknown"))]
    pub content: Value,
    pub schema_version: u32,
    /// Sobe a cada salvamento. Zero significa que o texto nunca foi salvo.
    pub revision: u32,
    pub word_count: u32,
    pub char_count: u32,
    /// Nulo enquanto o texto nunca foi salvo.
    pub updated_at: Option<String>,
    /// Falso quando o conteúdo gravado não confere com o hash guardado junto
    /// com ele, sinal de que o arquivo foi alterado fora do aplicativo.
    pub intact: bool,
}

/// Resultado de um salvamento aceito.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct DocumentSaved {
    pub node_id: String,
    pub revision: u32,
    pub word_count: u32,
    pub char_count: u32,
    pub updated_at: String,
    /// Palavras escritas hoje no projeto, já contando este salvamento.
    pub words_today: i32,
}

/// Conteúdo conferido, pronto para gravar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidContent {
    /// O JSON, como será gravado.
    pub json: String,
    pub word_count: u32,
    pub char_count: u32,
    /// SHA-256 de `json`, em hexadecimal.
    pub hash: String,
}

/// O conteúdo de um texto vazio: um parágrafo sem nada.
pub fn empty_content() -> Value {
    serde_json::json!({ "type": "doc", "content": [{ "type": "paragraph" }] })
}

/// SHA-256 do conteúdo gravado, em hexadecimal.
pub fn content_hash(json: &str) -> String {
    let digest = Sha256::digest(json.as_bytes());
    let mut hex = String::with_capacity(digest.len() * 2);
    for byte in digest {
        hex.push(char::from_digit(u32::from(byte >> 4), 16).unwrap_or('0'));
        hex.push(char::from_digit(u32::from(byte & 0x0f), 16).unwrap_or('0'));
    }
    hex
}

/// Confere o conteúdo enviado pela interface e calcula as contagens.
///
/// Palavras: sequências separadas por espaço que tenham ao menos uma letra
/// ou um número. Assim "guarda-chuva" é uma palavra e um travessão sozinho
/// não conta. Caracteres: o que se vê na tela, com espaços, sem contar as
/// quebras entre blocos.
pub fn validate_content(content: &Value) -> CoreResult<ValidContent> {
    let json = serde_json::to_string(content).map_err(|_| invalid("could not be serialized"))?;
    if json.len() > MAX_CONTENT_BYTES {
        return Err(invalid(&format!(
            "is larger than the limit of {MAX_CONTENT_BYTES} bytes"
        )));
    }

    let mut counter = Counter::default();
    let doc = object(content)?;
    expect_type(doc, "doc")?;
    allow_keys(doc, &["type", "content"])?;
    let blocks = children(doc)?;
    if blocks.is_empty() {
        return Err(invalid("a document needs at least one block"));
    }
    for block in blocks {
        check_block(block, 1, &mut counter)?;
    }

    Ok(ValidContent {
        hash: content_hash(&json),
        json,
        word_count: counter.words,
        char_count: counter.chars,
    })
}

#[derive(Default)]
struct Counter {
    words: u32,
    chars: u32,
}

impl Counter {
    /// Conta o texto de um bloco de texto inteiro (um parágrafo ou cabeçalho).
    fn add_text_block(&mut self, text: &str) {
        let words = text
            .split_whitespace()
            .filter(|token| token.chars().any(char::is_alphanumeric))
            .count();
        let chars = text
            .graphemes(true)
            .filter(|grapheme| *grapheme != "\n")
            .count();
        self.words = self
            .words
            .saturating_add(u32::try_from(words).unwrap_or(u32::MAX));
        self.chars = self
            .chars
            .saturating_add(u32::try_from(chars).unwrap_or(u32::MAX));
    }
}

fn invalid(reason: &str) -> CoreError {
    CoreError::Validation {
        field: "content",
        reason: reason.to_owned(),
    }
}

fn object(value: &Value) -> CoreResult<&Map<String, Value>> {
    value
        .as_object()
        .ok_or_else(|| invalid("every node must be an object"))
}

fn node_type(node: &Map<String, Value>) -> CoreResult<&str> {
    node.get("type")
        .and_then(Value::as_str)
        .ok_or_else(|| invalid("every node needs a `type`"))
}

fn expect_type(node: &Map<String, Value>, expected: &str) -> CoreResult<()> {
    if node_type(node)? == expected {
        Ok(())
    } else {
        Err(invalid(&format!("expected a `{expected}` node")))
    }
}

fn allow_keys(node: &Map<String, Value>, allowed: &[&str]) -> CoreResult<()> {
    match node.keys().find(|key| !allowed.contains(&key.as_str())) {
        None => Ok(()),
        Some(key) => Err(invalid(&format!("unexpected field `{key}`"))),
    }
}

/// Os filhos de um nó; ausente equivale a vazio.
fn children(node: &Map<String, Value>) -> CoreResult<&[Value]> {
    match node.get("content") {
        None => Ok(&[]),
        Some(Value::Array(items)) => Ok(items),
        Some(_) => Err(invalid("`content` must be a list")),
    }
}

/// Os atributos de um nó; ausente equivale a nenhum.
fn attrs(node: &Map<String, Value>) -> CoreResult<Option<&Map<String, Value>>> {
    match node.get("attrs") {
        None => Ok(None),
        Some(Value::Object(attrs)) => Ok(Some(attrs)),
        Some(_) => Err(invalid("`attrs` must be an object")),
    }
}

fn check_block(value: &Value, depth: usize, counter: &mut Counter) -> CoreResult<()> {
    if depth > MAX_DEPTH {
        return Err(invalid("blocks are nested too deeply"));
    }
    let node = object(value)?;
    match node_type(node)? {
        "paragraph" => {
            allow_keys(node, &["type", "content"])?;
            check_inline(node, counter)
        }
        "heading" => {
            allow_keys(node, &["type", "attrs", "content"])?;
            let attrs = attrs(node)?.ok_or_else(|| invalid("a heading needs a level"))?;
            allow_keys(attrs, &["level"])?;
            match attrs.get("level").and_then(Value::as_u64) {
                Some(level) if (1..=MAX_HEADING_LEVEL).contains(&level) => {}
                _ => return Err(invalid("heading level must be 1, 2 or 3")),
            }
            check_inline(node, counter)
        }
        "blockquote" => {
            allow_keys(node, &["type", "content"])?;
            let blocks = children(node)?;
            if blocks.is_empty() {
                return Err(invalid("a quote needs at least one block"));
            }
            blocks
                .iter()
                .try_for_each(|block| check_block(block, depth + 1, counter))
        }
        kind @ ("bulletList" | "orderedList") => {
            if kind == "orderedList" {
                allow_keys(node, &["type", "attrs", "content"])?;
                check_ordered_list_attrs(attrs(node)?)?;
            } else {
                allow_keys(node, &["type", "content"])?;
            }
            let items = children(node)?;
            if items.is_empty() {
                return Err(invalid("a list needs at least one item"));
            }
            items
                .iter()
                .try_for_each(|item| check_list_item(item, depth + 1, counter))
        }
        // O separador divide o texto em trechos: só faz sentido entre blocos
        // do nível de cima, nunca dentro de citações ou listas.
        "sceneBreak" if depth == 1 => allow_keys(node, &["type"]),
        "sceneBreak" => Err(invalid(
            "a scene break is only allowed between top-level blocks",
        )),
        other => Err(invalid(&format!("block type `{other}` is not allowed"))),
    }
}

fn check_ordered_list_attrs(attrs: Option<&Map<String, Value>>) -> CoreResult<()> {
    let Some(attrs) = attrs else { return Ok(()) };
    allow_keys(attrs, &["start", "type"])?;
    match attrs.get("start") {
        None => {}
        Some(start) if start.as_u64().is_some_and(|start| start >= 1) => {}
        Some(_) => return Err(invalid("list start must be a positive whole number")),
    }
    match attrs.get("type") {
        None | Some(Value::Null) => Ok(()),
        Some(Value::String(kind)) if ORDERED_LIST_TYPES.contains(&kind.as_str()) => Ok(()),
        Some(_) => Err(invalid("unknown numbering type for a list")),
    }
}

fn check_list_item(value: &Value, depth: usize, counter: &mut Counter) -> CoreResult<()> {
    if depth > MAX_DEPTH {
        return Err(invalid("blocks are nested too deeply"));
    }
    let node = object(value)?;
    expect_type(node, "listItem")?;
    allow_keys(node, &["type", "content"])?;
    let blocks = children(node)?;
    let first = blocks
        .first()
        .ok_or_else(|| invalid("a list item needs a paragraph"))?;
    expect_type(object(first)?, "paragraph")?;
    blocks
        .iter()
        .try_for_each(|block| check_block(block, depth + 1, counter))
}

/// Confere o que há dentro de um parágrafo ou cabeçalho e conta o texto.
fn check_inline(block: &Map<String, Value>, counter: &mut Counter) -> CoreResult<()> {
    let mut text = String::new();
    for value in children(block)? {
        let node = object(value)?;
        match node_type(node)? {
            "text" => {
                allow_keys(node, &["type", "text", "marks"])?;
                match node.get("text").and_then(Value::as_str) {
                    Some(piece) if !piece.is_empty() => text.push_str(piece),
                    _ => return Err(invalid("a text node needs non-empty text")),
                }
                check_marks(node)?;
            }
            "hardBreak" => {
                allow_keys(node, &["type"])?;
                text.push('\n');
            }
            other => {
                return Err(invalid(&format!(
                    "`{other}` is not allowed inside a line of text"
                )));
            }
        }
    }
    counter.add_text_block(&text);
    Ok(())
}

fn check_marks(text: &Map<String, Value>) -> CoreResult<()> {
    let marks = match text.get("marks") {
        None => return Ok(()),
        Some(Value::Array(marks)) => marks,
        Some(_) => return Err(invalid("`marks` must be a list")),
    };
    let mut seen: Vec<&str> = Vec::with_capacity(marks.len());
    let mut comments: Vec<&str> = Vec::new();
    for value in marks {
        let mark = object(value)?;
        let kind = node_type(mark)?;
        if kind == COMMENT_MARK {
            let id = comment_id(mark)?;
            if comments.contains(&id) {
                return Err(invalid(&format!("comment `{id}` is repeated")));
            }
            comments.push(id);
            continue;
        }
        allow_keys(mark, &["type"])?;
        if !TEXT_MARKS.contains(&kind) {
            return Err(invalid(&format!("mark `{kind}` is not allowed")));
        }
        if seen.contains(&kind) {
            return Err(invalid(&format!("mark `{kind}` is repeated")));
        }
        seen.push(kind);
    }
    Ok(())
}

/// O id guardado na marca de comentário: `{ "type": "comment", "attrs": { "id": "…" } }`.
fn comment_id(mark: &Map<String, Value>) -> CoreResult<&str> {
    allow_keys(mark, &["type", "attrs"])?;
    let attrs = mark
        .get("attrs")
        .and_then(Value::as_object)
        .ok_or_else(|| invalid("a comment mark needs `attrs`"))?;
    allow_keys(attrs, &["id"])?;
    attrs
        .get("id")
        .and_then(Value::as_str)
        .filter(|id| uuid::Uuid::try_parse(id).is_ok())
        .ok_or_else(|| invalid("a comment mark needs the comment id"))
}

/// Ids dos comentários ancorados num conteúdo já conferido.
pub fn comment_ids(content: &Value) -> HashSet<String> {
    let mut found = HashSet::new();
    let mut stack = vec![content];
    while let Some(node) = stack.pop() {
        if let Some(marks) = node.get("marks").and_then(Value::as_array) {
            for mark in marks {
                if mark.get("type").and_then(Value::as_str) == Some(COMMENT_MARK)
                    && let Some(id) = mark.pointer("/attrs/id").and_then(Value::as_str)
                {
                    found.insert(id.to_owned());
                }
            }
        }
        if let Some(children) = node.get("content").and_then(Value::as_array) {
            stack.extend(children);
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::error::ErrorCode;

    fn paragraph(text: &str) -> Value {
        json!({ "type": "paragraph", "content": [{ "type": "text", "text": text }] })
    }

    fn doc(blocks: Vec<Value>) -> Value {
        json!({ "type": "doc", "content": blocks })
    }

    fn rejected(content: &Value) -> String {
        let error = validate_content(content).expect_err("content should be rejected");
        assert_eq!(error.code(), ErrorCode::Validation);
        error.to_string()
    }

    #[test]
    fn accepts_the_empty_document_with_zero_counts() {
        let valid = validate_content(&empty_content()).unwrap();
        assert_eq!((valid.word_count, valid.char_count), (0, 0));
        assert_eq!(valid.hash.len(), 64);
        assert_eq!(valid.hash, content_hash(&valid.json));
    }

    #[test]
    fn accepts_every_block_and_mark_of_the_schema() {
        let content = doc(vec![
            json!({ "type": "heading", "attrs": { "level": 1 },
                    "content": [{ "type": "text", "text": "Capítulo um" }] }),
            json!({ "type": "paragraph", "content": [
                { "type": "text", "text": "Era " },
                { "type": "text", "text": "uma vez", "marks": [{ "type": "bold" }, { "type": "italic" }] },
                { "type": "hardBreak" },
                { "type": "text", "text": "outra linha", "marks": [{ "type": "underline" }] },
            ] }),
            json!({ "type": "blockquote", "content": [paragraph("Citação.")] }),
            json!({ "type": "sceneBreak" }),
            json!({ "type": "bulletList", "content": [
                { "type": "listItem", "content": [
                    paragraph("um"),
                    { "type": "orderedList", "attrs": { "start": 3, "type": null }, "content": [
                        { "type": "listItem", "content": [paragraph("dois")] },
                    ] },
                ] },
            ] }),
            json!({ "type": "paragraph" }),
        ]);

        let valid = validate_content(&content).unwrap();
        // "Capítulo um" (2) + "Era uma vez" e "outra linha" (5) + "Citação." (1) + "um" + "dois".
        assert_eq!(valid.word_count, 10);
    }

    #[test]
    fn counts_words_the_way_a_writer_expects() {
        let count = |text: &str| validate_content(&doc(vec![paragraph(text)])).unwrap();

        // Palavras compostas e contrações contam uma vez.
        assert_eq!(count("guarda-chuva d'água").word_count, 2);
        // Travessão de diálogo e reticências sozinhos não são palavras.
        assert_eq!(count("— Olá — disse ela ...").word_count, 3);
        // Números contam.
        assert_eq!(count("Em 1984 havia 2 casas").word_count, 5);
        // Espaços repetidos e nas pontas não criam palavras.
        assert_eq!(count("  a   b  ").word_count, 2);
    }

    #[test]
    fn counts_characters_as_seen_on_screen() {
        let count = |text: &str| {
            validate_content(&doc(vec![paragraph(text)]))
                .unwrap()
                .char_count
        };

        assert_eq!(count("ação"), 4);
        // Com espaços.
        assert_eq!(count("a b"), 3);
        // Letra com acento combinado e emoji composto contam uma vez cada.
        assert_eq!(count("e\u{301}"), 1);
        assert_eq!(count("👩‍👧"), 1);
    }

    #[test]
    fn words_do_not_join_across_blocks_or_line_breaks() {
        let content = doc(vec![
            paragraph("fim"),
            paragraph("começo"),
            json!({ "type": "paragraph", "content": [
                { "type": "text", "text": "uma" },
                { "type": "hardBreak" },
                { "type": "text", "text": "duas" },
            ] }),
        ]);
        let valid = validate_content(&content).unwrap();
        assert_eq!(valid.word_count, 4);
        // A quebra de linha não conta como caractere.
        assert_eq!(valid.char_count, 3 + 6 + 3 + 4);
    }

    #[test]
    fn a_word_split_by_formatting_is_still_one_word() {
        let content = doc(vec![json!({ "type": "paragraph", "content": [
            { "type": "text", "text": "in" },
            { "type": "text", "text": "crível", "marks": [{ "type": "italic" }] },
        ] })]);
        assert_eq!(validate_content(&content).unwrap().word_count, 1);
    }

    #[test]
    fn rejects_node_types_outside_the_schema() {
        for kind in [
            "image",
            "codeBlock",
            "horizontalRule",
            "table",
            "iframe",
            "script",
        ] {
            let message = rejected(&doc(vec![json!({ "type": kind })]));
            assert!(message.contains("is not allowed"), "{message}");
        }
        // Inclusive dentro de uma linha de texto.
        let inline = doc(vec![
            json!({ "type": "paragraph", "content": [{ "type": "image" }] }),
        ]);
        assert!(rejected(&inline).contains("not allowed inside a line of text"));
    }

    #[test]
    fn comment_marks_carry_a_comment_id_and_may_overlap() {
        let a = "0193a5b0-0000-7000-8000-00000000000a";
        let b = "0193a5b0-0000-7000-8000-00000000000b";
        let text = |marks: Value| {
            doc(vec![json!({ "type": "paragraph", "content": [
                { "type": "text", "text": "x", "marks": marks },
            ] })])
        };
        let ok = text(json!([
            { "type": "comment", "attrs": { "id": a } },
            { "type": "comment", "attrs": { "id": b } },
            { "type": "bold" },
        ]));
        validate_content(&ok).expect("two comments on the same text");
        assert_eq!(
            comment_ids(&ok),
            HashSet::from([a.to_owned(), b.to_owned()])
        );

        for marks in [
            json!([{ "type": "comment" }]),
            json!([{ "type": "comment", "attrs": { "id": "nope" } }]),
            json!([{ "type": "comment", "attrs": { "id": a, "color": "red" } }]),
            json!([{ "type": "comment", "attrs": { "id": a } }, { "type": "comment", "attrs": { "id": a } }]),
        ] {
            rejected(&text(marks));
        }
    }

    #[test]
    fn rejects_marks_outside_the_schema_and_marks_with_attributes() {
        let with_mark = |mark: Value| {
            doc(vec![json!({ "type": "paragraph", "content": [
                { "type": "text", "text": "x", "marks": [mark] },
            ] })])
        };
        assert!(
            rejected(&with_mark(
                json!({ "type": "link", "attrs": { "href": "https://example.com" } })
            ))
            .contains("unexpected field")
        );
        assert!(rejected(&with_mark(json!({ "type": "code" }))).contains("is not allowed"));
        assert!(
            rejected(&with_mark(
                json!({ "type": "bold", "attrs": { "style": "x" } })
            ))
            .contains("unexpected field")
        );
    }

    #[test]
    fn rejects_unknown_fields_and_attributes() {
        let style = json!({ "type": "paragraph", "attrs": { "style": "color:red" } });
        assert!(rejected(&doc(vec![style])).contains("unexpected field `attrs`"));

        let extra = json!({ "type": "heading", "attrs": { "level": 2, "id": "x" } });
        assert!(rejected(&doc(vec![extra])).contains("unexpected field `id`"));

        let html = json!({ "type": "doc", "content": [paragraph("x")], "html": "<p>x</p>" });
        assert!(rejected(&html).contains("unexpected field `html`"));
    }

    #[test]
    fn rejects_malformed_structure() {
        assert!(rejected(&json!("texto solto")).contains("must be an object"));
        assert!(rejected(&json!({ "type": "paragraph" })).contains("expected a `doc`"));
        assert!(rejected(&doc(vec![])).contains("at least one block"));
        assert!(rejected(&json!({ "type": "doc", "content": "x" })).contains("must be a list"));

        let level = json!({ "type": "heading", "attrs": { "level": 4 } });
        assert!(rejected(&doc(vec![level])).contains("heading level"));
        let no_level = json!({ "type": "heading" });
        assert!(rejected(&doc(vec![no_level])).contains("needs a level"));

        let empty_text =
            json!({ "type": "paragraph", "content": [{ "type": "text", "text": "" }] });
        assert!(rejected(&doc(vec![empty_text])).contains("non-empty text"));

        let empty_list = json!({ "type": "bulletList", "content": [] });
        assert!(rejected(&doc(vec![empty_list])).contains("at least one item"));
        let bare_item = json!({ "type": "bulletList", "content": [paragraph("x")] });
        assert!(rejected(&doc(vec![bare_item])).contains("expected a `listItem`"));
        let item_without_paragraph = json!({ "type": "bulletList", "content": [
            { "type": "listItem", "content": [{ "type": "blockquote", "content": [paragraph("x")] }] },
        ] });
        assert!(rejected(&doc(vec![item_without_paragraph])).contains("expected a `paragraph`"));

        let repeated = json!({ "type": "paragraph", "content": [
            { "type": "text", "text": "x", "marks": [{ "type": "bold" }, { "type": "bold" }] },
        ] });
        assert!(rejected(&doc(vec![repeated])).contains("is repeated"));

        let start = json!({ "type": "orderedList", "attrs": { "start": 0 }, "content": [
            { "type": "listItem", "content": [paragraph("x")] },
        ] });
        assert!(rejected(&doc(vec![start])).contains("list start"));
    }

    #[test]
    fn rejects_blocks_nested_beyond_the_limit() {
        let mut block = paragraph("fundo");
        for _ in 0..MAX_DEPTH {
            block = json!({ "type": "blockquote", "content": [block] });
        }
        assert!(rejected(&doc(vec![block])).contains("nested too deeply"));

        // Um nível a menos é aceito.
        let mut block = paragraph("fundo");
        for _ in 0..MAX_DEPTH - 1 {
            block = json!({ "type": "blockquote", "content": [block] });
        }
        validate_content(&doc(vec![block])).unwrap();
    }

    #[test]
    fn rejects_content_larger_than_the_limit() {
        let big = "a".repeat(MAX_CONTENT_BYTES);
        assert!(rejected(&doc(vec![paragraph(&big)])).contains("larger than the limit"));
    }

    #[test]
    fn the_hash_follows_the_content() {
        let one = validate_content(&doc(vec![paragraph("um")])).unwrap();
        let same = validate_content(&doc(vec![paragraph("um")])).unwrap();
        let other = validate_content(&doc(vec![paragraph("dois")])).unwrap();
        assert_eq!(one.hash, same.hash);
        assert_ne!(one.hash, other.hash);
        // SHA-256 conhecido de um texto fixo.
        assert_eq!(
            content_hash("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn a_scene_break_is_only_accepted_between_top_level_blocks() {
        let inside_quote = json!({ "type": "blockquote", "content": [{ "type": "sceneBreak" }] });
        assert!(rejected(&doc(vec![inside_quote])).contains("scene break"));
        let with_text = json!({ "type": "sceneBreak", "content": [paragraph("x")] });
        assert!(rejected(&doc(vec![with_text])).contains("unexpected field"));
    }
}
