//! As mesmas linhas medidas aqui dão origem à prova e ao arquivo de saída.
use super::*;
use author_print::{BookFonts, Family, Fragment, MM, PrintError, Sheet};
use unicode_normalization::UnicodeNormalization;
use unicode_segmentation::UnicodeSegmentation;

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Row {
    pub runs: Vec<PrintRun>,
    pub top: f32,
    pub height: f32,
    pub before: f32,
    pub size: f32,
    pub x: f32,
    pub extra: f32,
    pub toc: Option<String>,
}

impl PublicationFont {
    pub(super) fn fonts(self) -> Result<BookFonts, PrintError> {
        BookFonts::new(match self {
            Self::Literata => Family::Literata,
            Self::IbmPlexSans => Family::IBMPlexSans,
            Self::Mono => Family::LiberationMono,
        })
    }
}

impl PrintRun {
    fn style(&self) -> usize {
        usize::from(self.bold) + 2 * usize::from(self.italic)
    }
}

struct LineBuilder<'a> {
    fonts: &'a BookFonts,
    rows: Vec<Row>,
    width: f32,
    size: f32,
    leading: f32,
    left: f32,
    inset: f32,
    center: bool,
    justify: bool,
}

impl LineBuilder<'_> {
    fn paragraph(&mut self, runs: &[PrintRun]) {
        let mut line = Vec::<PrintRun>::new();
        let mut used = 0.;
        let mut spaces = 0;
        let mut indent = self.inset;
        let mut emit =
            |line: &mut Vec<PrintRun>, used: f32, spaces: usize, indent: f32, last: bool| {
                let free = (self.width - used - indent).max(0.);
                self.rows.push(Row {
                    runs: std::mem::take(line),
                    top: 0.,
                    height: self.leading,
                    before: 0.,
                    size: self.size,
                    x: self.left + indent + if self.center { free / 2. } else { 0. },
                    extra: if self.justify && !last && spaces > 0 {
                        free / spaces as f32
                    } else {
                        0.
                    },
                    toc: None,
                });
            };
        for run in runs {
            let text: String = run
                .text
                .replace("\r\n", "\n")
                .replace('\r', "\n")
                .replace('\t', "    ")
                .nfc()
                .collect();
            for token in text.split_word_bounds() {
                let measure = |s: &str| {
                    self.fonts
                        .width(s, self.size, run.style())
                        .unwrap_or(self.size * s.chars().count() as f32)
                };
                let mut pieces = Vec::new();
                if measure(token) > self.width && token != "\n" {
                    pieces.extend(token.graphemes(true));
                } else {
                    pieces.push(token);
                }
                for part in pieces {
                    let delta = measure(part);
                    if part == "\n" || (used > 0. && used + delta + indent > self.width) {
                        emit(&mut line, used, spaces, indent, part == "\n");
                        indent = 0.;
                        used = 0.;
                        spaces = 0;
                        if part == "\n" || part.trim().is_empty() {
                            continue;
                        }
                    }
                    if part.is_empty() {
                        continue;
                    }
                    if used == 0. && delta + indent > self.width {
                        indent = 0.;
                    }
                    spaces += part.matches(' ').count();
                    used += delta;
                    if let Some(last) = line.last_mut()
                        && last.style() == run.style()
                        && last.underline == run.underline
                        && last.strike == run.strike
                    {
                        last.text.push_str(part);
                    } else {
                        line.push(PrintRun {
                            text: part.to_owned(),
                            bold: run.bold,
                            italic: run.italic,
                            underline: run.underline,
                            strike: run.strike,
                        });
                    }
                }
            }
        }
        emit(&mut line, used, spaces, indent, true);
    }

    fn heading(&mut self, text: &str, size: f32, center: bool, gap: f32) {
        if text.is_empty() {
            return;
        }
        self.center = center;
        self.size = size;
        self.leading = size * 1.32;
        self.paragraph(&[PrintRun {
            bold: true,
            ..plain_run(text)
        }]);
        if let Some(last) = self.rows.last_mut() {
            last.height += gap;
        }
    }
}

pub(super) fn rows(
    fonts: &BookFonts,
    layout: &PublicationLayout,
    block: &PrintBlock,
    width: f32,
) -> Vec<Row> {
    let pt = layout.font_size_pt;
    let leading = pt * layout.line_height;
    let mut b = LineBuilder {
        fonts,
        rows: vec![],
        width,
        size: pt,
        leading,
        left: 0.,
        inset: 0.,
        center: false,
        justify: false,
    };
    let mut gap = 0.;
    let mut before = 0.;
    match block {
        PrintBlock::TitlePage {
            title,
            subtitle,
            author,
        } => {
            b.heading(title, pt * 2., true, leading);
            b.heading(subtitle, pt * 1.2, true, leading * 2.);
            b.heading(author, pt, true, leading);
        }
        PrintBlock::EditorialHeading { text } => b.heading(text, pt * 1.4, false, leading),
        PrintBlock::PartHeading { text } => b.heading(text, pt * 1.8, true, leading),
        PrintBlock::ChapterHeading { number, title } => {
            let classic = layout.chapter_style == ChapterStyle::Classic;
            let minimal = layout.chapter_style == ChapterStyle::Minimal;
            if !minimal && *title != format!("Capítulo {number}") {
                b.heading(&format!("Capítulo {number}"), pt * 0.85, classic, pt * 0.5);
            }
            b.heading(
                title,
                pt * if minimal { 1.2 } else { 1.6 },
                classic,
                leading,
            );
        }
        PrintBlock::SceneHeading { text } => b.heading(text, pt * 1.1, false, leading * 0.6),
        PrintBlock::SceneBreak => b.heading("* * *", pt, true, leading * 0.5),
        PrintBlock::Paragraph { runs, indent } => {
            if *indent {
                b.inset = f32::from(layout.first_line_indent_mm) * MM;
            }
            b.justify = layout.alignment == TextAlignment::Justify;
            b.paragraph(runs);
            gap = f32::from(layout.paragraph_spacing_pt);
        }
        PrintBlock::Blockquote { runs } => {
            b.left = 6. * MM;
            b.width -= 12. * MM;
            b.paragraph(runs);
            before = pt * 0.35;
            gap = pt * 0.5;
        }
        PrintBlock::ListItem {
            marker,
            depth,
            runs,
        } => {
            b.left = ((3. + 4. * f32::from(*depth)) * MM).min(width / 2.);
            b.width -= b.left;
            let mut list = vec![plain_run(&format!("{marker} "))];
            list.extend_from_slice(runs);
            b.paragraph(&list);
            gap = f32::from(layout.paragraph_spacing_pt) * 0.5;
        }
        PrintBlock::TocLine {
            id,
            number,
            level,
            title,
            ..
        } => {
            let text = number.map_or_else(|| title.clone(), |n| format!("{n}. {title}"));
            b.left = f32::from(*level) * 5. * MM;
            b.width -= b.left + pt * 3.5;
            b.paragraph(&[plain_run(&text)]);
            if let Some(last) = b.rows.last_mut() {
                last.toc = Some(id.clone());
            }
            gap = pt * 0.25;
        }
    }
    if let Some(first) = b.rows.first_mut() {
        first.before = before;
        first.height += before;
    }
    if let Some(last) = b.rows.last_mut() {
        last.height += gap;
    }
    b.rows
}

impl PrintPreview {
    pub fn pdf(&self) -> Result<Vec<u8>, PrintError> {
        let fonts = self.layout.font_family.fonts()?;
        let width = f32::from(self.page_width_mm) * MM;
        let height = f32::from(self.page_height_mm) * MM;
        let top = f32::from(self.layout.margins.top_mm) * MM;
        let bottom = height - f32::from(self.layout.margins.bottom_mm) * MM;
        let mut sheets = Vec::with_capacity(self.pages.len());
        let numbers: HashMap<_, _> = self
            .pages
            .iter()
            .flat_map(|p| p.blocks.iter())
            .filter_map(|b| match b {
                PrintBlock::TocLine {
                    id,
                    page_number: Some(n),
                    ..
                } => Some((id, n)),
                _ => None,
            })
            .collect();
        for (page, rows) in self.pages.iter().zip(&self.rows) {
            let left = f32::from(page.margin_left_mm) * MM;
            let right = width - f32::from(page.margin_right_mm) * MM;
            let mut parts = vec![];
            let mut label = |text: &str,
                             baseline: f32,
                             align: f32,
                             size: f32,
                             max: f32|
             -> Result<(), PrintError> {
                let text: String = text.nfc().collect();
                let len = fonts.width(&text, size, 0)?;
                if len > max {
                    return Err(PrintError::Overflow);
                }
                parts.push(Fragment {
                    text,
                    baseline,
                    size,
                    x: left + (right - left - len) * align,
                    style: 0,
                    underline: false,
                    strike: false,
                });
                Ok(())
            };
            if let Some(text) = &page.header_text {
                label(text, top + 8., 0.5, 8., right - left)?;
            }
            let split = page.footer_left.is_some() && page.footer_right.is_some();
            for (value, align) in [
                (&page.footer_left, 0.),
                (&page.footer_center, 0.5),
                (&page.footer_right, 1.),
            ] {
                if let Some(text) = value {
                    label(
                        text,
                        bottom - 3.,
                        align,
                        9.,
                        right - left - if split { 30. } else { 0. },
                    )?;
                }
            }
            let start = top
                + if self.layout.running_header != RunningHeader::None {
                    7. * MM
                } else {
                    0.
                };
            for row in rows {
                let mut x = left + row.x;
                let baseline = start + row.top + row.before + row.size;
                if baseline > bottom {
                    return Err(PrintError::Overflow);
                }
                for run in &row.runs {
                    let mut draw = |text: &str| -> Result<(), PrintError> {
                        let len = fonts.width(text, row.size, run.style())?;
                        if x + len > right + 0.05 {
                            return Err(PrintError::Overflow);
                        }
                        parts.push(Fragment {
                            text: text.into(),
                            x,
                            baseline,
                            size: row.size,
                            style: run.style(),
                            underline: run.underline,
                            strike: run.strike,
                        });
                        x += len;
                        if text.ends_with(' ') {
                            x += row.extra;
                        }
                        Ok(())
                    };
                    if row.extra > 0. {
                        for word in run.text.split_inclusive(' ') {
                            draw(word)?;
                        }
                    } else {
                        draw(&run.text)?;
                    }
                }
                if let Some(id) = &row.toc {
                    let text = numbers.get(id).ok_or(PrintError::Pages)?.to_string();
                    let pos = right - fonts.width(&text, row.size, 0)?;
                    if x > pos {
                        return Err(PrintError::Overflow);
                    }
                    parts.push(Fragment {
                        text,
                        x: pos,
                        baseline,
                        size: row.size,
                        style: 0,
                        underline: false,
                        strike: false,
                    });
                }
            }
            sheets.push(Sheet { fragments: parts });
        }
        fonts.write(self.page_width_mm, self.page_height_mm, &sheets)
    }
}
