//! O XHTML é produzido diretamente da árvore validada. A prévia usa os mesmos
//! fragmentos do livro. Nunca interpretamos HTML fornecido pelo manuscrito.
mod package;
use super::{Edition, EditorialElementKind as Kind, NodeKind, PublicationSection, children};
use crate::error::{CoreError, CoreResult};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use serde_json::Value;

const LIMIT: usize = 32 * 1024 * 1024;
const SEPARATOR: &str = r#"<div class="break" role="separator">* * *</div>"#;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EpubOptions {
    pub language: String,
    // Nulo exclui a frente. A descrição complementa o texto impresso na capa.
    pub cover_description: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EpubSection {
    pub file: String,
    pub title: String,
    pub level: u8,
    pub body: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EpubPreview {
    pub review_id: String,
    pub sections: Vec<PublicationSection>,
    pub empty_elements: Vec<Kind>,
    pub omitted_chapters: u32,
    pub words: u32,
    pub can_export: bool,
    pub language: String,
    pub spine: Vec<EpubSection>,
    pub cover_png: Option<String>,
}

fn xml(s: &str) -> CoreResult<String> {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            '\t'
            | '\r'
            | '\n'
            | ' '..='\u{d7ff}'
            | '\u{e000}'..='\u{fffd}'
            | '\u{10000}'..='\u{10ffff}' => out.push(ch),
            _ => return Err(CoreError::PublicationContent),
        }
    }
    Ok(out)
}

fn lines(s: &str) -> CoreResult<String> {
    Ok(xml(s)?
        .replace("\r\n", "\n")
        .replace('\r', "\n")
        .replace('\n', "<br/>"))
}

fn node(v: &Value, out: &mut String, base: u64) -> CoreResult<()> {
    if out.len() > LIMIT {
        return Err(CoreError::PublicationContent);
    }
    let invalid = || CoreError::PublicationContent;
    let tag = match v["type"].as_str().ok_or_else(invalid)? {
        "doc" => "",
        "text" => {
            let mut tags = Vec::new();
            for mark in v["marks"].as_array().into_iter().flatten() {
                let tag = match mark["type"].as_str() {
                    Some("bold") => "strong",
                    Some("italic") => "em",
                    Some("underline") => "u",
                    _ => return Err(invalid()),
                };
                out.push_str(&format!("<{tag}>"));
                tags.push(tag);
            }
            out.push_str(&lines(v["text"].as_str().ok_or_else(invalid)?)?);
            for tag in tags.into_iter().rev() {
                out.push_str(&format!("</{tag}>"));
            }
            return Ok(());
        }
        "sceneBreak" => {
            out.push_str(SEPARATOR);
            return Ok(());
        }
        "hardBreak" => {
            out.push_str("<br/>");
            return Ok(());
        }
        "paragraph" => "p",
        "blockquote" => "blockquote",
        "bulletList" => "ul",
        "listItem" => "li",
        "heading" => match v["attrs"]["level"].as_u64().ok_or_else(invalid)? + base {
            2 => "h2",
            3 => "h3",
            4 => "h4",
            5 => "h5",
            _ => return Err(invalid()),
        },
        "orderedList" => {
            let start = v["attrs"]["start"].as_u64().unwrap_or(1);
            let style = v["attrs"]["type"].as_str().unwrap_or("1");
            if start > i32::MAX as u64 || !matches!(style, "1" | "a" | "A" | "i" | "I") {
                return Err(invalid());
            }
            out.push_str(&format!(r#"<ol start="{start}" type="{style}">"#));
            "ol"
        }
        _ => return Err(invalid()),
    };
    if !tag.is_empty() && tag != "ol" {
        out.push_str(&format!("<{tag}>"));
    }
    if tag == "p" && children(v).is_empty() {
        out.push_str("<br/>");
    }
    for child in children(v) {
        node(child, out, base)?;
    }
    if !tag.is_empty() {
        out.push_str(&format!("</{tag}>"));
    }
    Ok(())
}

fn section(index: usize, title: String, level: u8, body: String) -> EpubSection {
    EpubSection {
        file: format!("s{index}.xhtml"),
        title,
        level,
        body,
    }
}

impl Edition {
    fn editorial(&self, kind: Kind, index: usize) -> CoreResult<Option<EpubSection>> {
        if kind == Kind::Toc {
            return Ok(Some(EpubSection {
                file: "nav.xhtml".into(),
                title: "Sumário".into(),
                level: 0,
                body: String::new(),
            }));
        }
        if kind == Kind::TitlePage {
            let mut body = format!("<h1>{}</h1>", xml(&self.book_title)?);
            for line in [&self.book_subtitle, &self.author] {
                if !line.trim().is_empty() {
                    body.push_str(&format!("<p>{}</p>", lines(line.trim())?));
                }
            }
            return Ok(Some(section(index, "Folha de rosto".into(), 0, body)));
        }
        let text = self.texts.get_text(kind).unwrap_or("").trim();
        if text.is_empty() {
            return Ok(None);
        }
        let label = kind.heading_label().ok_or(CoreError::PublicationContent)?;
        Ok(Some(section(
            index,
            label.into(),
            0,
            format!("<h1>{label}</h1><p>{}</p>", lines(text)?),
        )))
    }

    pub(crate) fn epub(
        self,
        scene_titles: bool,
        options: EpubOptions,
        cover: Option<(Vec<u8>, String)>,
    ) -> CoreResult<(EpubPreview, Vec<u8>)> {
        if !matches!(
            options.language.as_str(),
            "pt-BR" | "pt-PT" | "en" | "es" | "fr" | "it" | "de"
        ) || options.cover_description.is_some() != cover.is_some()
        {
            return Err(CoreError::PublicationContent);
        }
        let mut spine = Vec::new();
        let mut empty_elements = Vec::new();
        let mut sections: Vec<PublicationSection> = Vec::new();
        if let Some((_, alt)) = &cover {
            spine.push(EpubSection {
                file: "cover.xhtml".into(),
                title: "Capa".into(),
                level: 0,
                body: format!(
                    r#"<div class="cover"><img src="cover.png" alt="{}"/></div>"#,
                    xml(alt)?
                ),
            });
        }
        for e in self.opening.iter().filter(|e| e.enabled) {
            if let Some(s) = self.editorial(e.kind, spine.len())? {
                spine.push(s);
            } else {
                empty_elements.push(e.kind);
            }
        }
        let mut chapter = None;
        let mut chapter_number = 0;
        let mut has_scene = false;
        let mut has_part = false;
        let mut body_bytes = 0;
        let mut can_export = false;
        for s in &self.sections {
            let mut item = s.item.clone();
            can_export |= !item.empty;
            let mut base = 1;
            let mut prefix = String::new();
            match item.kind {
                NodeKind::Part | NodeKind::Chapter => {
                    let title = if item.kind == NodeKind::Part {
                        chapter = None;
                        item.empty = false;
                        has_part = !item.title.trim().is_empty() || s.document.is_some();
                        if !has_part {
                            sections.push(item);
                            continue;
                        }
                        if item.title.trim().is_empty() {
                            "Parte".into()
                        } else {
                            item.title.clone()
                        }
                    } else {
                        chapter = Some(sections.len());
                        has_scene = false;
                        chapter_number += 1;
                        if item.title.trim().is_empty() {
                            format!("Capítulo {chapter_number}")
                        } else {
                            item.title.clone()
                        }
                    };
                    let level = u8::from(s.in_part && has_part);
                    prefix = format!("<h1>{}</h1>", xml(&title)?);
                    spine.push(section(spine.len(), title, level, String::new()));
                }
                NodeKind::Scene => {
                    let idx: usize = chapter.ok_or(CoreError::PublicationContent)?;
                    if !item.empty {
                        sections[idx].empty = false;
                    }
                    if scene_titles && !item.title.trim().is_empty() {
                        prefix = format!("<h2>{}</h2>", xml(&item.title)?);
                        base = 2;
                    } else if has_scene && !item.empty {
                        prefix = SEPARATOR.into();
                    }
                    has_scene |= !item.empty;
                }
            }
            let body = &mut spine.last_mut().ok_or(CoreError::PublicationContent)?.body;
            let len = body.len();
            body.push_str(&prefix);
            if let Some(doc) = &s.document {
                node(doc, body, base)?;
            }
            body_bytes += body.len() - len;
            if body_bytes > LIMIT || spine.len() > 4096 {
                return Err(CoreError::PublicationContent);
            }
            sections.push(item);
        }
        for e in self.closing.iter().filter(|e| e.enabled) {
            if let Some(s) = self.editorial(e.kind, spine.len())? {
                spine.push(s);
            } else {
                empty_elements.push(e.kind);
            }
        }
        let png = cover.as_ref().map(|(bytes, _)| bytes.as_slice());
        let bytes = if can_export {
            package::build(&self, &mut spine, &options.language, png)?
        } else {
            Vec::new()
        };
        Ok((
            EpubPreview {
                review_id: self.review_id,
                sections,
                empty_elements,
                omitted_chapters: self.omitted,
                words: self.words,
                can_export,
                language: options.language,
                spine,
                cover_png: png.map(|p| STANDARD.encode(p)),
            },
            bytes,
        ))
    }
}
