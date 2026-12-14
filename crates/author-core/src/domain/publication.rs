//! Edição de publicação. Apenas os campos públicos do livro e os elementos
//! editoriais ativados chegam aos formatos de saída.
use super::manuscript::NodeKind;
pub use super::publication_layout::{
    ChapterBreak, ChapterStyle, PageMargins, PageNumberStart, PageNumbering, PageSide,
    PageSizePreset, PrintBlock, PrintPage, PrintPreview, PrintRun, PrintSectionKind,
    PublicationFont, PublicationLayout, RunningFooter, RunningHeader, TextAlignment,
};
use super::publication_layout::{PrintInput, paginate};
use crate::error::{CoreError, CoreResult};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;

pub use author_print::{CoverCrop, CoverLabel, CoverPanel, CoverSpec, PrintMeasures};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum PdfOutput {
    Interior,
    Front,
    Spread,
}

pub const EDITION_SCHEMA_VERSION: u32 = 1;
const MAX_AUTHOR_CHARS: usize = 200;
const MAX_EDITORIAL_TEXT_CHARS: usize = 20_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum PublicationTemplate {
    #[default]
    Novel,
    Critique,
}

impl PublicationTemplate {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Novel => "novel",
            Self::Critique => "critique",
        }
    }

    pub fn parse(value: &str) -> CoreResult<Self> {
        match value {
            "novel" => Ok(Self::Novel),
            "critique" => Ok(Self::Critique),
            _ => Err(CoreError::PublicationContent),
        }
    }

    pub fn default_scene_titles(self) -> bool {
        match self {
            Self::Novel => false,
            Self::Critique => true,
        }
    }

    pub fn default_opening(self) -> Vec<EditorialElement> {
        match self {
            Self::Novel => vec![
                EditorialElement::new(EditorialElementKind::TitlePage, true),
                EditorialElement::new(EditorialElementKind::Credits, false),
                EditorialElement::new(EditorialElementKind::Dedication, false),
                EditorialElement::new(EditorialElementKind::Epigraph, false),
                EditorialElement::new(EditorialElementKind::Preface, false),
                EditorialElement::new(EditorialElementKind::Toc, false),
            ],
            Self::Critique => vec![
                EditorialElement::new(EditorialElementKind::TitlePage, true),
                EditorialElement::new(EditorialElementKind::Toc, true),
                EditorialElement::new(EditorialElementKind::Credits, false),
                EditorialElement::new(EditorialElementKind::Dedication, false),
                EditorialElement::new(EditorialElementKind::Epigraph, false),
                EditorialElement::new(EditorialElementKind::Preface, false),
            ],
        }
    }

    pub fn default_closing(self) -> Vec<EditorialElement> {
        vec![
            EditorialElement::new(EditorialElementKind::Acknowledgments, false),
            EditorialElement::new(EditorialElementKind::Biography, false),
        ]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum EditorialElementKind {
    TitlePage,
    Credits,
    Dedication,
    Epigraph,
    Preface,
    Toc,
    Acknowledgments,
    Biography,
}

impl EditorialElementKind {
    pub const OPENING: [Self; 6] = [
        Self::TitlePage,
        Self::Credits,
        Self::Dedication,
        Self::Epigraph,
        Self::Preface,
        Self::Toc,
    ];

    pub const CLOSING: [Self; 2] = [Self::Acknowledgments, Self::Biography];

    pub fn is_opening(self) -> bool {
        Self::OPENING.contains(&self)
    }

    pub fn is_closing(self) -> bool {
        Self::CLOSING.contains(&self)
    }

    pub(crate) fn heading_label(self) -> Option<&'static str> {
        match self {
            Self::TitlePage => None,
            Self::Credits => Some("Créditos"),
            Self::Dedication => Some("Dedicatória"),
            Self::Epigraph => Some("Epígrafe"),
            Self::Preface => Some("Prefácio"),
            Self::Toc => Some("Sumário"),
            Self::Acknowledgments => Some("Agradecimentos"),
            Self::Biography => Some("Biografia"),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EditorialElement {
    pub kind: EditorialElementKind,
    pub enabled: bool,
}

impl EditorialElement {
    pub const fn new(kind: EditorialElementKind, enabled: bool) -> Self {
        Self { kind, enabled }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EditorialTexts {
    #[serde(default)]
    pub credits: String,
    #[serde(default)]
    pub dedication: String,
    #[serde(default)]
    pub epigraph: String,
    #[serde(default)]
    pub preface: String,
    #[serde(default)]
    pub acknowledgments: String,
    #[serde(default)]
    pub biography: String,
}

impl EditorialTexts {
    pub(crate) fn get_text(&self, kind: EditorialElementKind) -> Option<&str> {
        match kind {
            EditorialElementKind::Credits => Some(&self.credits),
            EditorialElementKind::Dedication => Some(&self.dedication),
            EditorialElementKind::Epigraph => Some(&self.epigraph),
            EditorialElementKind::Preface => Some(&self.preface),
            EditorialElementKind::Acknowledgments => Some(&self.acknowledgments),
            EditorialElementKind::Biography => Some(&self.biography),
            EditorialElementKind::TitlePage | EditorialElementKind::Toc => None,
        }
    }

    fn validate(&self) -> CoreResult<()> {
        for text in [
            &self.credits,
            &self.dedication,
            &self.epigraph,
            &self.preface,
            &self.acknowledgments,
            &self.biography,
        ] {
            if text.chars().count() > MAX_EDITORIAL_TEXT_CHARS {
                return Err(CoreError::Validation {
                    field: "texts",
                    reason: "editorial text exceeds maximum length".into(),
                });
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PublicationEdition {
    pub book_id: String,
    pub schema_version: u32,
    pub template: PublicationTemplate,
    pub author: String,
    pub scene_titles: bool,
    pub cover_asset_id: Option<String>,
    #[serde(default)]
    pub cover: Option<CoverSpec>,
    pub opening: Vec<EditorialElement>,
    pub closing: Vec<EditorialElement>,
    pub texts: EditorialTexts,
    pub layout: PublicationLayout,
}

impl PublicationEdition {
    pub fn default_for(book_id: String) -> Self {
        let template = PublicationTemplate::Novel;
        Self {
            book_id,
            schema_version: EDITION_SCHEMA_VERSION,
            template,
            author: String::new(),
            scene_titles: template.default_scene_titles(),
            cover_asset_id: None,
            cover: None,
            opening: template.default_opening(),
            closing: template.default_closing(),
            texts: EditorialTexts::default(),
            layout: PublicationLayout::for_template(template),
        }
    }

    /// Aplica um modelo preservando autoria, capa e todos os textos editoriais.
    pub fn apply_template(&mut self, template: PublicationTemplate) {
        self.template = template;
        self.scene_titles = template.default_scene_titles();
        self.opening = template.default_opening();
        self.closing = template.default_closing();
        self.layout = PublicationLayout::for_template(template);
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PublicationEditionInput {
    pub template: PublicationTemplate,
    pub author: String,
    pub scene_titles: bool,
    pub cover_asset_id: Option<String>,
    #[serde(default)]
    pub cover: Option<CoverSpec>,
    pub opening: Vec<EditorialElement>,
    pub closing: Vec<EditorialElement>,
    pub texts: EditorialTexts,
    #[serde(default)]
    pub layout: PublicationLayout,
}

impl PublicationEditionInput {
    pub fn validate(&self) -> CoreResult<()> {
        if self.author.chars().count() > MAX_AUTHOR_CHARS {
            return Err(CoreError::Validation {
                field: "author",
                reason: "author name exceeds maximum length".into(),
            });
        }
        validate_element_list(&self.opening, true)?;
        validate_element_list(&self.closing, false)?;
        self.texts.validate()?;
        self.layout.validate()?;
        if let Some(cover) = &self.cover {
            let (w, h) = self.layout.dimensions_mm();
            if cover.width != f32::from(w)
                || cover.height != f32::from(h)
                || cover.front.crop.as_ref().map(|c| &c.asset_id) != self.cover_asset_id.as_ref()
                || std::iter::once(&cover.front)
                    .chain(cover.back.iter())
                    .any(|p| {
                        p.labels.len() > 4
                            || p.labels.iter().any(|l| l.text.len() > 16384)
                            || p.ink.len() != 7
                            || p.background.len() != 7
                    })
            {
                return Err(CoreError::Print(author_print::PrintError::Style));
            }
        }
        Ok(())
    }

    pub fn normalized(mut self) -> Self {
        self.author = self.author.trim().to_owned();
        normalize_elements(&mut self.opening, &EditorialElementKind::OPENING);
        normalize_elements(&mut self.closing, &EditorialElementKind::CLOSING);
        self
    }
}

pub(crate) fn validate_element_list(list: &[EditorialElement], opening: bool) -> CoreResult<()> {
    let mut seen = HashSet::with_capacity(list.len());
    for item in list {
        let valid_group = if opening {
            item.kind.is_opening()
        } else {
            item.kind.is_closing()
        };
        if !valid_group || !seen.insert(item.kind) {
            return Err(CoreError::Validation {
                field: if opening { "opening" } else { "closing" },
                reason: "invalid or duplicate editorial element".into(),
            });
        }
    }
    Ok(())
}

pub(crate) fn normalize_elements(
    list: &mut Vec<EditorialElement>,
    expected: &[EditorialElementKind],
) {
    let present: HashSet<_> = list.iter().map(|e| e.kind).collect();
    for &kind in expected {
        if !present.contains(&kind) {
            list.push(EditorialElement::new(kind, false));
        }
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ChapterRange {
    pub first: String,
    pub last: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PublicationOptions {
    pub book_id: String,
    pub chapters: Option<ChapterRange>,
    pub scene_titles: bool,
    #[serde(default)]
    pub opening: Option<Vec<EditorialElement>>,
    #[serde(default)]
    pub closing: Option<Vec<EditorialElement>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PublicationSection {
    pub id: String,
    pub kind: NodeKind,
    pub title: String,
    pub empty: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TocEntry {
    pub id: String,
    pub kind: NodeKind,
    pub title: String,
    pub number: Option<u32>,
    pub level: u8,
    pub page_number: Option<u32>,
    pub page_index: Option<u32>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PublicationPreview {
    pub review_id: String,
    pub text: String,
    pub sections: Vec<PublicationSection>,
    pub toc: Vec<TocEntry>,
    pub empty_elements: Vec<EditorialElementKind>,
    pub omitted_chapters: u32,
    pub words: u32,
    pub can_export: bool,
    pub print: PrintPreview,
}

/// Texto validado do editor, com sua estrutura. O contexto de pesquisa, os
/// comentários e as informações de planejamento não fazem parte da edição.
pub(crate) struct Section {
    pub in_part: bool,
    pub item: PublicationSection,
    pub document: Option<Value>,
}

pub(crate) struct Edition {
    pub book_title: String,
    pub book_subtitle: String,
    pub author: String,
    pub texts: EditorialTexts,
    pub opening: Vec<EditorialElement>,
    pub closing: Vec<EditorialElement>,
    pub layout: PublicationLayout,
    pub sections: Vec<Section>,
    pub omitted: u32,
    pub words: u32,
    pub review_id: String,
}

impl Edition {
    pub(crate) fn txt(self, scene_titles: bool) -> CoreResult<PublicationPreview> {
        let mut body_blocks = Vec::new();
        let mut sections: Vec<PublicationSection> = Vec::new();
        let mut toc: Vec<TocEntry> = Vec::new();
        let mut chapter = None;
        let mut has_scene = false;
        let mut can_export = false;
        let mut chapter_number = 0_u32;

        for section in &self.sections {
            let mut item = PublicationSection {
                id: section.item.id.clone(),
                kind: section.item.kind,
                title: section.item.title.clone(),
                empty: section.item.empty,
            };
            match item.kind {
                NodeKind::Part => {
                    chapter = None;
                    if !item.title.is_empty() {
                        toc.push(TocEntry {
                            id: item.id.clone(),
                            kind: NodeKind::Part,
                            title: item.title.clone(),
                            number: None,
                            level: 0,
                            page_number: None,
                            page_index: None,
                        });
                        body_blocks.push(item.title.clone());
                    }
                }
                NodeKind::Chapter => {
                    chapter = Some(sections.len());
                    chapter_number += 1;
                    has_scene = false;
                    let display_title = if item.title.is_empty() {
                        format!("Capítulo {chapter_number}")
                    } else {
                        item.title.clone()
                    };
                    toc.push(TocEntry {
                        id: item.id.clone(),
                        kind: NodeKind::Chapter,
                        title: display_title.clone(),
                        number: Some(chapter_number),
                        level: u8::from(section.in_part),
                        page_number: None,
                        page_index: None,
                    });
                    body_blocks.push(display_title);
                }
                NodeKind::Scene => {
                    if !item.empty
                        && let Some(index) = chapter
                    {
                        sections[index].empty = false;
                    }
                    if scene_titles && !item.title.is_empty() {
                        body_blocks.push(item.title.clone());
                    } else if has_scene && !item.empty {
                        body_blocks.push("* * *".to_owned());
                    }
                    has_scene |= !item.empty;
                }
            }
            if let Some(doc) = &section.document {
                can_export |= !item.empty;
                let body = render(doc)?;
                if !body.is_empty() {
                    body_blocks.push(body);
                }
            }
            // Uma parte é apenas um cabeçalho. Os avisos referem-se ao texto.
            if item.kind == NodeKind::Part {
                item.empty = false;
            }
            sections.push(item);
        }

        let print = paginate(PrintInput {
            book_title: &self.book_title,
            book_subtitle: &self.book_subtitle,
            author: &self.author,
            texts: &self.texts,
            opening: &self.opening,
            closing: &self.closing,
            sections: &self.sections,
            toc: &mut toc,
            layout: &self.layout,
            scene_titles,
        })?;

        let mut blocks = Vec::new();
        let mut empty_elements = Vec::new();
        let mut toc_rendered = false;

        for element in self.opening.into_iter().filter(|e| e.enabled) {
            match element.kind {
                EditorialElementKind::TitlePage => {
                    let mut lines = Vec::new();
                    if !self.book_title.trim().is_empty() {
                        lines.push(self.book_title.trim().to_owned());
                    }
                    if !self.book_subtitle.trim().is_empty() {
                        lines.push(self.book_subtitle.trim().to_owned());
                    }
                    if !self.author.trim().is_empty() {
                        lines.push(self.author.trim().to_owned());
                    }
                    if lines.is_empty() {
                        empty_elements.push(EditorialElementKind::TitlePage);
                    } else {
                        blocks.push(lines.join("\n"));
                    }
                }
                EditorialElementKind::Toc => {
                    if toc_rendered {
                        continue;
                    }
                    toc_rendered = true;
                    if toc.is_empty() {
                        empty_elements.push(EditorialElementKind::Toc);
                    } else {
                        blocks.push(render_toc(&toc));
                    }
                }
                kind => {
                    push_text_element(&mut blocks, &mut empty_elements, kind, &self.texts);
                }
            }
        }

        blocks.extend(body_blocks);

        for element in self.closing.into_iter().filter(|e| e.enabled) {
            push_text_element(&mut blocks, &mut empty_elements, element.kind, &self.texts);
        }

        let mut text = blocks.join("\n\n");
        if !text.is_empty() {
            text.push('\n');
        }
        Ok(PublicationPreview {
            review_id: self.review_id,
            text,
            sections,
            toc,
            empty_elements,
            omitted_chapters: self.omitted,
            words: self.words,
            can_export,
            print,
        })
    }
}

fn push_text_element(
    blocks: &mut Vec<String>,
    empty_elements: &mut Vec<EditorialElementKind>,
    kind: EditorialElementKind,
    texts: &EditorialTexts,
) {
    let content = texts.get_text(kind).map(str::trim).unwrap_or("");
    if content.is_empty() {
        empty_elements.push(kind);
    } else if let Some(heading) = kind.heading_label() {
        blocks.push(format!("{heading}\n{content}"));
    } else {
        blocks.push(content.to_owned());
    }
}

fn render_toc(entries: &[TocEntry]) -> String {
    let mut lines = Vec::with_capacity(entries.len() + 1);
    lines.push("Sumário".to_owned());
    for entry in entries {
        match entry.kind {
            NodeKind::Part => lines.push(entry.title.clone()),
            NodeKind::Chapter => {
                let indent = if entry.level > 0 { "  " } else { "" };
                let number = entry.number.unwrap_or(0);
                lines.push(format!("{indent}{number}. {}", entry.title));
            }
            NodeKind::Scene => {}
        }
    }
    lines.join("\n")
}

fn children(value: &Value) -> &[Value] {
    value["content"].as_array().map_or(&[], Vec::as_slice)
}

pub(crate) fn has_prose(value: &Value) -> bool {
    value["text"].as_str().is_some_and(|s| !s.trim().is_empty())
        || children(value).iter().any(has_prose)
}

// O documento já foi validado pelo mesmo esquema usado no salvamento.
// Falhar explicitamente se o editor passar a admitir outro tipo de bloco.
fn render(value: &Value) -> CoreResult<String> {
    let kind = value["type"]
        .as_str()
        .ok_or(CoreError::PublicationContent)?;
    let content = children(value);
    match kind {
        "text" => Ok(value["text"]
            .as_str()
            .ok_or(CoreError::PublicationContent)?
            .to_owned()),
        "hardBreak" => Ok("\n".into()),
        "sceneBreak" => Ok("* * *".into()),
        "paragraph" | "heading" => content.iter().map(render).collect(),
        "doc" | "listItem" | "blockquote" => {
            let body = content
                .iter()
                .map(render)
                .collect::<CoreResult<Vec<_>>>()?
                .join(if kind == "listItem" { "\n" } else { "\n\n" });
            if kind == "blockquote" {
                Ok(body
                    .split('\n')
                    .map(|s| format!("> {s}"))
                    .collect::<Vec<_>>()
                    .join("\n"))
            } else {
                Ok(body)
            }
        }
        "bulletList" | "orderedList" => {
            let start = value["attrs"]["start"].as_u64().unwrap_or(1);
            let mut lines = Vec::new();
            for (i, child) in content.iter().enumerate() {
                let bullet = if kind == "orderedList" {
                    let ordinal = start
                        .checked_add(i as u64)
                        .ok_or(CoreError::PublicationContent)?;
                    format!("{ordinal}. ")
                } else {
                    "• ".to_owned()
                };
                let indent = " ".repeat(bullet.chars().count());
                let body = render(child)?.replace('\n', &format!("\n{indent}"));
                lines.push(format!("{bullet}{body}"));
            }
            Ok(lines.join("\n"))
        }
        _ => Err(CoreError::PublicationContent),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_editor_blocks_keep_their_text_without_comment_metadata() {
        let source: Value = serde_json::from_str(include_str!(
            "../../tests/fixtures/editor-all-features.json"
        ))
        .unwrap();
        crate::domain::document::validate_content(&source).unwrap();
        let output = render(&source).unwrap();
        assert!(output.contains("Capítulo um\n\nUma parte"));
        assert!(output.contains("Texto com negrito"));
        assert!(output.contains("• ") && output.contains("> "));
        assert!(!output.contains("comment"));
        let nested = serde_json::json!({"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"água"}]}]});
        let list = serde_json::json!({"type":"bulletList","content":[nested]});
        let para = serde_json::json!({"type":"paragraph","content":[{"type":"text","text":"Pão"},{"type":"hardBreak"},{"type":"text","text":"café"}]});
        let item = serde_json::json!({"type":"listItem","content":[para,list]});
        let special = serde_json::json!({"type":"doc","content":[{"type":"orderedList","attrs":{"start":3},"content":[item]},{"type":"sceneBreak"}]});
        assert_eq!(
            render(&special).unwrap(),
            "3. Pão\n   café\n   • água\n\n* * *"
        );
        assert!(render(&serde_json::json!({"type":"unsupported"})).is_err());
    }

    #[test]
    fn switching_template_preserves_editorial_texts_and_author() {
        let mut edition = PublicationEdition::default_for("livro-1".into());
        edition.author = "Marina Campos".into();
        edition.texts.dedication = "Para quem lê à noite.".into();
        edition.texts.credits = "Primeira edição, 2026.".into();

        edition.apply_template(PublicationTemplate::Critique);
        assert_eq!(edition.template, PublicationTemplate::Critique);
        assert!(edition.scene_titles);
        assert_eq!(edition.author, "Marina Campos");
        assert_eq!(edition.texts.dedication, "Para quem lê à noite.");
        assert_eq!(edition.texts.credits, "Primeira edição, 2026.");
        assert!(
            edition
                .opening
                .iter()
                .any(|e| e.kind == EditorialElementKind::Toc && e.enabled)
        );

        edition.apply_template(PublicationTemplate::Novel);
        assert_eq!(edition.template, PublicationTemplate::Novel);
        assert!(!edition.scene_titles);
        assert_eq!(edition.texts.dedication, "Para quem lê à noite.");
        assert_eq!(edition.texts.credits, "Primeira edição, 2026.");
    }

    #[test]
    fn toc_is_rendered_once_and_keeps_duplicate_titles_distinct() {
        let doc = serde_json::json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Prosa."}]}]});
        let edition = Edition {
            book_title: "O sino da ilha".into(),
            book_subtitle: String::new(),
            author: "Lia".into(),
            texts: EditorialTexts::default(),
            opening: vec![
                EditorialElement::new(EditorialElementKind::TitlePage, true),
                EditorialElement::new(EditorialElementKind::Toc, true),
                EditorialElement::new(EditorialElementKind::Dedication, true),
            ],
            closing: vec![EditorialElement::new(EditorialElementKind::Biography, true)],
            layout: PublicationLayout::default(),
            sections: vec![
                Section {
                    in_part: false,
                    item: PublicationSection {
                        id: "c1".into(),
                        kind: NodeKind::Chapter,
                        title: "O retorno".into(),
                        empty: false,
                    },
                    document: Some(doc.clone()),
                },
                Section {
                    in_part: false,
                    item: PublicationSection {
                        id: "c2".into(),
                        kind: NodeKind::Chapter,
                        title: "O retorno".into(),
                        empty: false,
                    },
                    document: Some(doc),
                },
            ],
            omitted: 0,
            words: 2,
            review_id: "rev".into(),
        };
        let preview = edition.txt(false).unwrap();
        assert_eq!(preview.text.matches("Sumário").count(), 1);
        assert_eq!(preview.toc.len(), 2);
        assert_eq!(preview.toc[0].id, "c1");
        assert_eq!(preview.toc[0].number, Some(1));
        assert_eq!(preview.toc[1].id, "c2");
        assert_eq!(preview.toc[1].number, Some(2));
        assert!(preview.text.contains("Sumário\n1. O retorno\n2. O retorno"));
        assert_eq!(
            preview.empty_elements,
            vec![
                EditorialElementKind::Dedication,
                EditorialElementKind::Biography
            ]
        );
    }
}
