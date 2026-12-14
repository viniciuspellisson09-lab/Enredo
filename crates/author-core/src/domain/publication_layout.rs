//! Diagramação e motor determinístico de paginação para prévia de impressão.
mod compose;
use super::manuscript::NodeKind;
use super::publication::{
    EditorialElement, EditorialElementKind, EditorialTexts, PublicationTemplate, Section, TocEntry,
};
use crate::error::{CoreError, CoreResult};
use author_print::{BookFonts, MM};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

const MIN_PAGE_WIDTH_MM: u16 = 90;
const MAX_PAGE_WIDTH_MM: u16 = 350;
const MIN_PAGE_HEIGHT_MM: u16 = 120;
const MAX_PAGE_HEIGHT_MM: u16 = 450;
const MIN_MARGIN_MM: u16 = 8;
const MAX_MARGIN_MM: u16 = 60;
const MIN_TEXT_WIDTH_MM: u16 = 40;
const MIN_TEXT_HEIGHT_MM: u16 = 60;
const MIN_FONT_SIZE_PT: f32 = 8.0;
const MAX_FONT_SIZE_PT: f32 = 18.0;
const MIN_LINE_HEIGHT: f32 = 1.1;
const MAX_LINE_HEIGHT: f32 = 2.4;
const MAX_INDENT_MM: u16 = 25;
const MAX_PARAGRAPH_SPACING_PT: u16 = 24;
const PT_TO_MM: f32 = 25.4 / 72.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum PageSizePreset {
    #[default]
    A5,
    Trade14x21,
    Trade16x23,
    A4,
    Custom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PageMargins {
    pub inner_mm: u16,
    pub outer_mm: u16,
    pub top_mm: u16,
    pub bottom_mm: u16,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum PublicationFont {
    #[default]
    Literata,
    IbmPlexSans,
    Mono,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum TextAlignment {
    #[default]
    Justify,
    Left,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum ChapterStyle {
    #[default]
    Classic,
    LeftAligned,
    Minimal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum ChapterBreak {
    NewPage,
    #[default]
    OddPage,
    Continuous,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum RunningHeader {
    None,
    #[default]
    BookAndChapter,
    AuthorAndBook,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum RunningFooter {
    None,
    PageNumberCenter,
    #[default]
    PageNumberOuter,
    BookTitleAndPage,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum PageNumberStart {
    #[default]
    Content,
    FirstPage,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PageNumbering {
    pub enabled: bool,
    pub start_at: PageNumberStart,
    pub suppress_on_chapter_first_page: bool,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PublicationLayout {
    pub page_size: PageSizePreset,
    pub custom_width_mm: u16,
    pub custom_height_mm: u16,
    pub margins: PageMargins,
    pub font_family: PublicationFont,
    pub font_size_pt: f32,
    pub line_height: f32,
    pub first_line_indent_mm: u16,
    pub paragraph_spacing_pt: u16,
    pub alignment: TextAlignment,
    pub chapter_style: ChapterStyle,
    pub chapter_break: ChapterBreak,
    pub running_header: RunningHeader,
    pub running_footer: RunningFooter,
    pub page_numbering: PageNumbering,
}

impl Default for PublicationLayout {
    fn default() -> Self {
        Self::for_template(PublicationTemplate::Novel)
    }
}

impl PublicationLayout {
    pub fn for_template(template: PublicationTemplate) -> Self {
        match template {
            PublicationTemplate::Novel => Self {
                page_size: PageSizePreset::A5,
                custom_width_mm: 148,
                custom_height_mm: 210,
                margins: PageMargins {
                    inner_mm: 22,
                    outer_mm: 16,
                    top_mm: 18,
                    bottom_mm: 20,
                },
                font_family: PublicationFont::Literata,
                font_size_pt: 11.0,
                line_height: 1.45,
                first_line_indent_mm: 6,
                paragraph_spacing_pt: 0,
                alignment: TextAlignment::Justify,
                chapter_style: ChapterStyle::Classic,
                chapter_break: ChapterBreak::OddPage,
                running_header: RunningHeader::BookAndChapter,
                running_footer: RunningFooter::PageNumberOuter,
                page_numbering: PageNumbering {
                    enabled: true,
                    start_at: PageNumberStart::Content,
                    suppress_on_chapter_first_page: true,
                },
            },
            PublicationTemplate::Critique => Self {
                page_size: PageSizePreset::A4,
                custom_width_mm: 210,
                custom_height_mm: 297,
                margins: PageMargins {
                    inner_mm: 25,
                    outer_mm: 25,
                    top_mm: 25,
                    bottom_mm: 25,
                },
                font_family: PublicationFont::IbmPlexSans,
                font_size_pt: 12.0,
                line_height: 1.8,
                first_line_indent_mm: 0,
                paragraph_spacing_pt: 8,
                alignment: TextAlignment::Left,
                chapter_style: ChapterStyle::Minimal,
                chapter_break: ChapterBreak::NewPage,
                running_header: RunningHeader::AuthorAndBook,
                running_footer: RunningFooter::PageNumberCenter,
                page_numbering: PageNumbering {
                    enabled: true,
                    start_at: PageNumberStart::FirstPage,
                    suppress_on_chapter_first_page: false,
                },
            },
        }
    }

    pub fn dimensions_mm(&self) -> (u16, u16) {
        match self.page_size {
            PageSizePreset::A5 => (148, 210),
            PageSizePreset::Trade14x21 => (140, 210),
            PageSizePreset::Trade16x23 => (160, 230),
            PageSizePreset::A4 => (210, 297),
            PageSizePreset::Custom => (self.custom_width_mm, self.custom_height_mm),
        }
    }

    pub fn validate(&self) -> CoreResult<()> {
        let (width, height) = self.dimensions_mm();
        if !(MIN_PAGE_WIDTH_MM..=MAX_PAGE_WIDTH_MM).contains(&width) {
            return Err(CoreError::Validation {
                field: "layout.customWidthMm",
                reason: "page width out of allowed range".into(),
            });
        }
        if !(MIN_PAGE_HEIGHT_MM..=MAX_PAGE_HEIGHT_MM).contains(&height) {
            return Err(CoreError::Validation {
                field: "layout.customHeightMm",
                reason: "page height out of allowed range".into(),
            });
        }
        for (field, value) in [
            ("layout.margins.innerMm", self.margins.inner_mm),
            ("layout.margins.outerMm", self.margins.outer_mm),
            ("layout.margins.topMm", self.margins.top_mm),
            ("layout.margins.bottomMm", self.margins.bottom_mm),
        ] {
            if !(MIN_MARGIN_MM..=MAX_MARGIN_MM).contains(&value) {
                return Err(CoreError::Validation {
                    field,
                    reason: "margin out of allowed range".into(),
                });
            }
        }
        if self.margins.inner_mm.saturating_add(self.margins.outer_mm)
            > width.saturating_sub(MIN_TEXT_WIDTH_MM)
        {
            return Err(CoreError::Validation {
                field: "layout.margins",
                reason: "horizontal margins leave too little printable width".into(),
            });
        }
        if self.margins.top_mm.saturating_add(self.margins.bottom_mm)
            > height.saturating_sub(MIN_TEXT_HEIGHT_MM)
        {
            return Err(CoreError::Validation {
                field: "layout.margins",
                reason: "vertical margins leave too little printable height".into(),
            });
        }
        if !self.font_size_pt.is_finite()
            || !(MIN_FONT_SIZE_PT..=MAX_FONT_SIZE_PT).contains(&self.font_size_pt)
        {
            return Err(CoreError::Validation {
                field: "layout.fontSizePt",
                reason: "font size out of allowed range".into(),
            });
        }
        if !self.line_height.is_finite()
            || !(MIN_LINE_HEIGHT..=MAX_LINE_HEIGHT).contains(&self.line_height)
        {
            return Err(CoreError::Validation {
                field: "layout.lineHeight",
                reason: "line height out of allowed range".into(),
            });
        }
        if self.first_line_indent_mm > MAX_INDENT_MM {
            return Err(CoreError::Validation {
                field: "layout.firstLineIndentMm",
                reason: "first line indent out of allowed range".into(),
            });
        }
        if self.paragraph_spacing_pt > MAX_PARAGRAPH_SPACING_PT {
            return Err(CoreError::Validation {
                field: "layout.paragraphSpacingPt",
                reason: "paragraph spacing out of allowed range".into(),
            });
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum PageSide {
    Odd,
    Even,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum PrintSectionKind {
    Opening,
    Body,
    Closing,
    Blank,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PrintRun {
    pub text: String,
    pub bold: bool,
    pub italic: bool,
    pub underline: bool,
    pub strike: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum PrintBlock {
    TitlePage {
        title: String,
        subtitle: String,
        author: String,
    },
    EditorialHeading {
        text: String,
    },
    PartHeading {
        text: String,
    },
    ChapterHeading {
        number: u32,
        title: String,
    },
    SceneHeading {
        text: String,
    },
    SceneBreak,
    Paragraph {
        runs: Vec<PrintRun>,
        indent: bool,
    },
    Blockquote {
        runs: Vec<PrintRun>,
    },
    ListItem {
        marker: String,
        depth: u8,
        runs: Vec<PrintRun>,
    },
    TocLine {
        id: String,
        title: String,
        number: Option<u32>,
        level: u8,
        page_number: Option<u32>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PrintPage {
    pub index: u32,
    pub page_number: Option<u32>,
    #[serde(skip)]
    #[cfg_attr(feature = "ts-export", ts(skip))]
    logical_number: Option<u32>,
    pub side: PageSide,
    pub is_blank: bool,
    pub is_chapter_first_page: bool,
    pub section_kind: PrintSectionKind,
    pub chapter_title: Option<String>,
    pub node_id: Option<String>,
    pub margin_left_mm: u16,
    pub margin_right_mm: u16,
    pub header_text: Option<String>,
    pub footer_left: Option<String>,
    pub footer_center: Option<String>,
    pub footer_right: Option<String>,
    pub blocks: Vec<PrintBlock>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PrintPreview {
    pub page_width_mm: u16,
    pub page_height_mm: u16,
    pub layout: PublicationLayout,
    pub total_pages: u32,
    pub pages: Vec<PrintPage>,
    #[serde(skip)]
    #[cfg_attr(feature = "ts-export", ts(skip))]
    rows: Vec<Vec<compose::Row>>,
}

pub(crate) struct PrintInput<'a> {
    pub book_title: &'a str,
    pub book_subtitle: &'a str,
    pub author: &'a str,
    pub texts: &'a EditorialTexts,
    pub opening: &'a [EditorialElement],
    pub closing: &'a [EditorialElement],
    pub sections: &'a [Section],
    pub toc: &'a mut [TocEntry],
    pub layout: &'a PublicationLayout,
    pub scene_titles: bool,
}

struct Paginator<'a> {
    layout: &'a PublicationLayout,
    book_title: &'a str,
    author: &'a str,
    text_width_mm: f32,
    text_height_mm: f32,
    line_height_mm: f32,
    fonts: BookFonts,
    rows: Vec<Vec<compose::Row>>,
    current_rows: Vec<compose::Row>,
    pages: Vec<PrintPage>,
    current_blocks: Vec<PrintBlock>,
    current_height_mm: f32,
    current_section: PrintSectionKind,
    current_chapter_title: Option<String>,
    current_node_id: Option<String>,
    current_is_chapter_first: bool,
    body_started: bool,
    next_number: u32,
}

impl<'a> Paginator<'a> {
    fn new(
        layout: &'a PublicationLayout,
        book_title: &'a str,
        author: &'a str,
    ) -> CoreResult<Self> {
        let (width_mm, height_mm) = layout.dimensions_mm();
        let text_width_mm =
            f32::from(width_mm.saturating_sub(layout.margins.inner_mm + layout.margins.outer_mm))
                .max(f32::from(MIN_TEXT_WIDTH_MM));
        let header_reserve = if layout.running_header == RunningHeader::None {
            0.0
        } else {
            7.0
        };
        let footer_reserve = if layout.running_footer == RunningFooter::None {
            0.0
        } else {
            7.0
        };
        let text_height_mm =
            (f32::from(height_mm.saturating_sub(layout.margins.top_mm + layout.margins.bottom_mm))
                - header_reserve
                - footer_reserve)
                .max(f32::from(MIN_TEXT_HEIGHT_MM) - 14.0);
        let line_height_mm = (layout.font_size_pt * layout.line_height * PT_TO_MM).max(3.0);
        Ok(Self {
            fonts: layout
                .font_family
                .fonts()
                .map_err(|_| CoreError::PublicationContent)?,
            rows: Vec::new(),
            current_rows: Vec::new(),
            layout,
            book_title,
            author,
            text_width_mm,
            text_height_mm,
            line_height_mm,
            pages: Vec::new(),
            current_blocks: Vec::new(),
            current_height_mm: 0.0,
            current_section: PrintSectionKind::Opening,
            current_chapter_title: None,
            current_node_id: None,
            current_is_chapter_first: false,
            body_started: false,
            next_number: 1,
        })
    }

    fn next_page_index(&self) -> u32 {
        (self.pages.len() as u32) + 1
    }

    fn flush_page(&mut self) {
        if self.current_rows.is_empty() {
            return;
        }
        self.rows.push(std::mem::take(&mut self.current_rows));
        let blocks = std::mem::take(&mut self.current_blocks);
        let page = self.build_page(
            blocks,
            false,
            self.current_section,
            self.current_chapter_title.clone(),
            self.current_node_id.clone(),
            self.current_is_chapter_first,
        );
        self.pages.push(page);
        self.current_height_mm = 0.0;
        self.current_is_chapter_first = false;
    }

    fn push_blank_page(&mut self) {
        self.rows.push(Vec::new());
        let page = self.build_page(
            Vec::new(),
            true,
            PrintSectionKind::Blank,
            self.current_chapter_title.clone(),
            None,
            false,
        );
        self.pages.push(page);
    }

    fn start_new_page(&mut self, section: PrintSectionKind, odd_only: bool) {
        self.flush_page();
        self.current_section = section;
        if odd_only && self.next_page_index().is_multiple_of(2) {
            self.push_blank_page();
        }
        if section == PrintSectionKind::Body {
            self.body_started = true;
        }
    }

    fn build_page(
        &mut self,
        blocks: Vec<PrintBlock>,
        is_blank: bool,
        section_kind: PrintSectionKind,
        chapter_title: Option<String>,
        node_id: Option<String>,
        is_chapter_first_page: bool,
    ) -> PrintPage {
        let index = self.next_page_index();
        let side = if index % 2 == 1 {
            PageSide::Odd
        } else {
            PageSide::Even
        };
        let (margin_left_mm, margin_right_mm) = match side {
            PageSide::Odd => (self.layout.margins.inner_mm, self.layout.margins.outer_mm),
            PageSide::Even => (self.layout.margins.outer_mm, self.layout.margins.inner_mm),
        };

        let counts_for_numbering = match self.layout.page_numbering.start_at {
            PageNumberStart::FirstPage => true,
            PageNumberStart::Content => {
                self.body_started
                    || matches!(
                        section_kind,
                        PrintSectionKind::Body | PrintSectionKind::Closing
                    )
            }
        };

        let raw_number = if counts_for_numbering {
            let n = self.next_number;
            self.next_number += 1;
            Some(n)
        } else {
            None
        };

        let show_number = self.layout.page_numbering.enabled
            && !is_blank
            && !(is_chapter_first_page
                && self.layout.page_numbering.suppress_on_chapter_first_page)
            && raw_number.is_some();

        let page_number = if show_number { raw_number } else { None };

        let header_allowed =
            !is_blank && !is_chapter_first_page && section_kind != PrintSectionKind::Opening;

        let header_text = if header_allowed {
            match self.layout.running_header {
                RunningHeader::None => None,
                RunningHeader::BookAndChapter => match side {
                    PageSide::Even => non_empty(self.book_title),
                    PageSide::Odd => chapter_title
                        .as_deref()
                        .and_then(non_empty)
                        .or_else(|| non_empty(self.book_title)),
                },
                RunningHeader::AuthorAndBook => match side {
                    PageSide::Even => non_empty(self.author).or_else(|| non_empty(self.book_title)),
                    PageSide::Odd => non_empty(self.book_title),
                },
            }
        } else {
            None
        };

        let mut footer_left = None;
        let mut footer_center = None;
        let mut footer_right = None;
        if !is_blank {
            let num_str = page_number.map(|n| n.to_string());
            match self.layout.running_footer {
                RunningFooter::None => {}
                RunningFooter::PageNumberCenter => {
                    footer_center = num_str;
                }
                RunningFooter::PageNumberOuter => match side {
                    PageSide::Even => footer_left = num_str,
                    PageSide::Odd => footer_right = num_str,
                },
                RunningFooter::BookTitleAndPage => match side {
                    PageSide::Even => {
                        footer_left = num_str;
                        footer_right = non_empty(self.book_title);
                    }
                    PageSide::Odd => {
                        footer_left = non_empty(self.book_title);
                        footer_right = num_str;
                    }
                },
            }
        }

        PrintPage {
            index,
            page_number,
            logical_number: raw_number,
            side,
            is_blank,
            is_chapter_first_page,
            section_kind,
            chapter_title,
            node_id,
            margin_left_mm,
            margin_right_mm,
            header_text,
            footer_left,
            footer_center,
            footer_right,
            blocks,
        }
    }

    // O conteúdo é quebrado por largura dos glifos. A altura de um parágrafo
    // nunca é usada como unidade indivisível se exceder a área de composição.
    fn push_block(&mut self, block: PrintBlock) {
        let rows = compose::rows(&self.fonts, self.layout, &block, self.text_width_mm * MM);
        let mut room = self.text_height_mm * MM - self.current_height_mm * MM;
        let total = rows.iter().map(|r| r.height).sum::<f32>();
        let heading = matches!(
            block,
            PrintBlock::EditorialHeading { .. }
                | PrintBlock::ChapterHeading { .. }
                | PrintBlock::PartHeading { .. }
                | PrintBlock::SceneHeading { .. }
        );
        let keep = if heading {
            2. * self.line_height_mm * MM
        } else {
            0.
        };
        if (heading && total + keep > room)
            || rows.first().is_some_and(|r| r.height > room)
            || (rows.len() >= 2 && room < rows[0].height + rows[1].height)
        {
            self.flush_page();
            room = self.text_height_mm * MM;
        }
        if matches!(block, PrintBlock::TitlePage { .. }) {
            self.current_height_mm = ((room - total).max(0.) / MM) * 0.36;
        }
        let n = rows.len();
        let mut fragment_start = 0;
        let mut from = self.current_rows.len();
        for (i, mut row) in rows.into_iter().enumerate() {
            let rest = (self.text_height_mm - self.current_height_mm) * MM;
            if !self.current_rows.is_empty()
                && (row.height > rest + 0.01
                    || (i > fragment_start + 1
                        && n - i == 2
                        && rest < 2. * self.line_height_mm * MM))
            {
                self.push_slice(&block, from, false);
                self.flush_page();
                fragment_start = i;
                from = 0;
            }
            row.top = self.current_height_mm * MM;
            self.current_height_mm += row.height / MM;
            self.current_rows.push(row);
        }
        if fragment_start == 0 {
            self.current_blocks.push(block);
        } else {
            self.push_slice(&block, from, true);
        }
    }

    // A visualização de texto também precisa receber só o trecho desta página.
    // Listas e títulos já trazem os marcadores nas linhas compostas.
    fn push_slice(&mut self, block: &PrintBlock, from: usize, last: bool) {
        if last && matches!(block, PrintBlock::TocLine { .. }) {
            self.current_blocks.push(block.clone());
            return;
        }
        let mut runs = Vec::new();
        for (index, row) in self.current_rows[from..].iter().enumerate() {
            if index > 0 {
                runs.push(plain_run("\n"));
            }
            runs.extend_from_slice(&row.runs);
        }
        self.current_blocks.push(match block {
            PrintBlock::Blockquote { .. } => PrintBlock::Blockquote { runs },
            _ => PrintBlock::Paragraph {
                runs,
                indent: false,
            },
        });
    }

    fn push_plain_paragraphs(&mut self, text: &str) {
        let mut first = true;
        for chunk in text.split("\n\n") {
            let trimmed = chunk.trim();
            if trimmed.is_empty() {
                continue;
            }
            self.push_block(PrintBlock::Paragraph {
                runs: vec![plain_run(trimmed)],
                indent: !first && self.layout.first_line_indent_mm > 0,
            });
            first = false;
        }
    }
}

pub(crate) fn paginate(input: PrintInput<'_>) -> CoreResult<PrintPreview> {
    let mut paginator = Paginator::new(input.layout, input.book_title, input.author)?;
    let mut toc_rendered = false;

    // 1. Abertura
    for element in input.opening.iter().filter(|e| e.enabled) {
        match element.kind {
            EditorialElementKind::TitlePage => {
                if !input.book_title.trim().is_empty()
                    || !input.book_subtitle.trim().is_empty()
                    || !input.author.trim().is_empty()
                {
                    paginator.start_new_page(PrintSectionKind::Opening, false);
                    paginator.push_block(PrintBlock::TitlePage {
                        title: input.book_title.trim().to_owned(),
                        subtitle: input.book_subtitle.trim().to_owned(),
                        author: input.author.trim().to_owned(),
                    });
                    paginator.flush_page();
                }
            }
            EditorialElementKind::Toc => {
                if !toc_rendered && !input.toc.is_empty() {
                    toc_rendered = true;
                    paginator.start_new_page(PrintSectionKind::Opening, false);
                    paginator.push_block(PrintBlock::EditorialHeading {
                        text: "Sumário".to_owned(),
                    });
                    for entry in input.toc.iter() {
                        paginator.push_block(PrintBlock::TocLine {
                            id: entry.id.clone(),
                            title: entry.title.clone(),
                            number: entry.number,
                            level: entry.level,
                            page_number: None,
                        });
                    }
                    paginator.flush_page();
                }
            }
            kind => {
                let text = input.texts.get_text(kind).unwrap_or("").trim();
                if !text.is_empty() {
                    paginator.start_new_page(PrintSectionKind::Opening, false);
                    if let Some(heading) = kind.heading_label() {
                        paginator.push_block(PrintBlock::EditorialHeading {
                            text: heading.to_owned(),
                        });
                    }
                    paginator.push_plain_paragraphs(text);
                    paginator.flush_page();
                }
            }
        }
    }

    // 2. Miolo (Partes, Capítulos, Cenas)
    let mut chapter_number = 0_u32;
    let mut has_scene = false;
    let mut first_body_item = true;
    let mut node_page_index: HashMap<String, u32> = HashMap::new();

    for section in input.sections {
        let item = &section.item;
        match item.kind {
            NodeKind::Part => {
                let odd = input.layout.chapter_break == ChapterBreak::OddPage;
                if first_body_item || input.layout.chapter_break != ChapterBreak::Continuous {
                    paginator.start_new_page(PrintSectionKind::Body, odd);
                } else {
                    paginator.current_section = PrintSectionKind::Body;
                    paginator.body_started = true;
                }
                first_body_item = false;
                paginator.current_chapter_title = Some(item.title.clone());
                paginator.current_node_id = Some(item.id.clone());
                if !item.title.is_empty() {
                    paginator.push_block(PrintBlock::PartHeading {
                        text: item.title.clone(),
                    });
                    node_page_index.insert(item.id.clone(), paginator.next_page_index());
                }
            }
            NodeKind::Chapter => {
                chapter_number += 1;
                has_scene = false;
                let display_title = if item.title.is_empty() {
                    format!("Capítulo {chapter_number}")
                } else {
                    item.title.clone()
                };
                match input.layout.chapter_break {
                    ChapterBreak::OddPage => {
                        paginator.start_new_page(PrintSectionKind::Body, true);
                        paginator.current_is_chapter_first = true;
                    }
                    ChapterBreak::NewPage => {
                        paginator.start_new_page(PrintSectionKind::Body, false);
                        paginator.current_is_chapter_first = true;
                    }
                    ChapterBreak::Continuous => {
                        if first_body_item {
                            paginator.start_new_page(PrintSectionKind::Body, false);
                            paginator.current_is_chapter_first = true;
                        } else {
                            paginator.current_section = PrintSectionKind::Body;
                            paginator.body_started = true;
                        }
                    }
                }
                first_body_item = false;
                paginator.current_chapter_title = Some(display_title.clone());
                paginator.current_node_id = Some(item.id.clone());
                paginator.push_block(PrintBlock::ChapterHeading {
                    number: chapter_number,
                    title: display_title,
                });
                node_page_index.insert(item.id.clone(), paginator.next_page_index());
            }
            NodeKind::Scene => {
                if input.scene_titles && !item.title.is_empty() {
                    paginator.push_block(PrintBlock::SceneHeading {
                        text: item.title.clone(),
                    });
                } else if has_scene && !item.empty {
                    paginator.push_block(PrintBlock::SceneBreak);
                }
                has_scene |= !item.empty;
            }
        }
        if let Some(doc) = &section.document {
            let mut blocks = Vec::new();
            collect_doc_blocks(
                doc,
                &mut blocks,
                input.layout.first_line_indent_mm > 0,
                &mut true,
            )?;
            for block in blocks {
                paginator.push_block(block);
            }
        }
    }
    paginator.flush_page();

    // 3. Encerramento
    for element in input.closing.iter().filter(|e| e.enabled) {
        let text = input.texts.get_text(element.kind).unwrap_or("").trim();
        if text.is_empty() {
            continue;
        }
        paginator.start_new_page(PrintSectionKind::Closing, false);
        paginator.current_chapter_title = element.kind.heading_label().map(str::to_owned);
        paginator.current_node_id = None;
        if let Some(heading) = element.kind.heading_label() {
            paginator.push_block(PrintBlock::EditorialHeading {
                text: heading.to_owned(),
            });
        }
        paginator.push_plain_paragraphs(text);
        paginator.flush_page();
    }

    // 4. Resolver números de página reais no sumário
    let mut resolved_numbers: HashMap<String, (u32, Option<u32>)> = HashMap::new();
    for (node_id, page_index) in &node_page_index {
        let num = paginator
            .pages
            .get((page_index.saturating_sub(1)) as usize)
            .and_then(|p| p.logical_number.or(Some(p.index)));
        resolved_numbers.insert(node_id.clone(), (*page_index, num));
    }

    for entry in input.toc.iter_mut() {
        if let Some((page_index, page_number)) = resolved_numbers.get(&entry.id) {
            entry.page_index = Some(*page_index);
            entry.page_number = *page_number;
        }
    }

    for page in &mut paginator.pages {
        for block in &mut page.blocks {
            if let PrintBlock::TocLine {
                id, page_number, ..
            } = block
                && let Some((_, num)) = resolved_numbers.get(id)
            {
                *page_number = *num;
            }
        }
    }

    let (page_width_mm, page_height_mm) = input.layout.dimensions_mm();
    let total_pages = paginator.pages.len() as u32;
    Ok(PrintPreview {
        page_width_mm,
        page_height_mm,
        layout: input.layout.clone(),
        total_pages,
        pages: paginator.pages,
        rows: paginator.rows,
    })
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_owned())
    }
}

fn plain_run(text: &str) -> PrintRun {
    PrintRun {
        text: text.to_owned(),
        bold: false,
        italic: false,
        underline: false,
        strike: false,
    }
}

fn collect_doc_blocks(
    doc: &Value,
    out: &mut Vec<PrintBlock>,
    use_indent: bool,
    first_paragraph: &mut bool,
) -> CoreResult<()> {
    let Some(nodes) = doc["content"].as_array() else {
        return Ok(());
    };
    for node in nodes {
        collect_node(node, out, use_indent, first_paragraph, 0)?;
    }
    Ok(())
}

fn collect_node(
    node: &Value,
    out: &mut Vec<PrintBlock>,
    use_indent: bool,
    first_paragraph: &mut bool,
    list_depth: u8,
) -> CoreResult<()> {
    let kind = node["type"].as_str().ok_or(CoreError::PublicationContent)?;
    match kind {
        "paragraph" => {
            let runs = collect_runs(node)?;
            if !runs.is_empty() {
                out.push(PrintBlock::Paragraph {
                    runs,
                    indent: use_indent && !*first_paragraph,
                });
                *first_paragraph = false;
            }
        }
        "heading" => {
            let runs = collect_runs(node)?;
            let text: String = runs.into_iter().map(|r| r.text).collect();
            if !text.trim().is_empty() {
                out.push(PrintBlock::SceneHeading {
                    text: text.trim().to_owned(),
                });
                *first_paragraph = true;
            }
        }
        "blockquote" => {
            if let Some(children) = node["content"].as_array() {
                for child in children {
                    let runs = collect_runs(child)?;
                    if !runs.is_empty() {
                        out.push(PrintBlock::Blockquote { runs });
                    }
                }
            }
            *first_paragraph = true;
        }
        "bulletList" => {
            if let Some(items) = node["content"].as_array() {
                for item in items {
                    collect_list_item(item, "•".to_owned(), list_depth, out)?;
                }
            }
            *first_paragraph = true;
        }
        "orderedList" => {
            let start = node["attrs"]["start"].as_u64().unwrap_or(1);
            if let Some(items) = node["content"].as_array() {
                for (i, item) in items.iter().enumerate() {
                    let marker = format!("{}.", start + i as u64);
                    collect_list_item(item, marker, list_depth, out)?;
                }
            }
            *first_paragraph = true;
        }
        "sceneBreak" | "horizontalRule" => {
            out.push(PrintBlock::SceneBreak);
            *first_paragraph = true;
        }
        _ => return Err(CoreError::PublicationContent),
    }
    Ok(())
}

fn collect_list_item(
    item: &Value,
    marker: String,
    depth: u8,
    out: &mut Vec<PrintBlock>,
) -> CoreResult<()> {
    let Some(children) = item["content"].as_array() else {
        return Ok(());
    };
    let mut marker_opt = Some(marker);
    for child in children {
        match child["type"].as_str() {
            Some("bulletList") => {
                if let Some(nested) = child["content"].as_array() {
                    for sub in nested {
                        collect_list_item(sub, "•".to_owned(), depth.saturating_add(1), out)?;
                    }
                }
            }
            Some("orderedList") => {
                let start = child["attrs"]["start"].as_u64().unwrap_or(1);
                if let Some(nested) = child["content"].as_array() {
                    for (i, sub) in nested.iter().enumerate() {
                        let m = format!("{}.", start + i as u64);
                        collect_list_item(sub, m, depth.saturating_add(1), out)?;
                    }
                }
            }
            _ => {
                let runs = collect_runs(child)?;
                if !runs.is_empty() {
                    out.push(PrintBlock::ListItem {
                        marker: marker_opt.take().unwrap_or_default(),
                        depth,
                        runs,
                    });
                }
            }
        }
    }
    Ok(())
}

fn collect_runs(node: &Value) -> CoreResult<Vec<PrintRun>> {
    let mut runs = Vec::new();
    let Some(children) = node["content"].as_array() else {
        return Ok(runs);
    };
    for child in children {
        match child["type"].as_str() {
            Some("text") => {
                let text = child["text"]
                    .as_str()
                    .ok_or(CoreError::PublicationContent)?;
                let mut bold = false;
                let mut italic = false;
                let mut underline = false;
                let mut strike = false;
                if let Some(marks) = child["marks"].as_array() {
                    for mark in marks {
                        match mark["type"].as_str() {
                            Some("bold") => bold = true,
                            Some("italic") => italic = true,
                            Some("underline") => underline = true,
                            Some("strike") => strike = true,
                            _ => {}
                        }
                    }
                }
                runs.push(PrintRun {
                    text: text.to_owned(),
                    bold,
                    italic,
                    underline,
                    strike,
                });
            }
            Some("hardBreak") => {
                runs.push(plain_run("\n"));
            }
            _ => return Err(CoreError::PublicationContent),
        }
    }
    Ok(runs)
}
