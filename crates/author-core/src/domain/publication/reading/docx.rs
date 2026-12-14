//! DOCX de revisão, com parágrafos, estilos e listas editáveis. A entrada é
//! sempre o instantâneo validado do livro, sem passar pelo PDF ou por HTML.
mod package;
mod styles;
use super::{
    CoreError, CoreResult, DocxStyle, Edition, Kind, LIMIT, NodeKind, Origin, ReadingSection,
    children, xml,
};
use crate::domain::publication::{ChapterBreak, PublicationLayout};
use serde_json::Value;

const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const BREAK: &str = "<w:pageBreakBefore/>";

fn run(text: &str, props: &str) -> CoreResult<String> {
    let mut s = String::from("<w:r>");
    if !props.is_empty() {
        s.push_str(&format!("<w:rPr>{props}</w:rPr>"));
    }
    let text = xml(text)?.replace("\r\n", "\n").replace('\r', "\n");
    let text = text
        .replace('\n', r#"</w:t><w:br/><w:t xml:space="preserve">"#)
        .replace('\t', r#"</w:t><w:tab/><w:t xml:space="preserve">"#);
    s.push_str(&format!(r#"<w:t xml:space="preserve">{text}</w:t></w:r>"#));
    Ok(s)
}

fn para(style: &str, props: &str, content: &str) -> String {
    format!(r#"<w:p><w:pPr><w:pStyle w:val="{style}"/>{props}</w:pPr>{content}</w:p>"#)
}

fn inline(v: &Value) -> CoreResult<String> {
    let mut runs = String::new();
    for child in children(v) {
        match child["type"].as_str() {
            Some("hardBreak") => runs.push_str("<w:r><w:br/></w:r>"),
            Some("text") => {
                let (mut bold, mut italic, mut underline) = (false, false, false);
                for mark in child["marks"].as_array().into_iter().flatten() {
                    match mark["type"].as_str() {
                        Some("bold") => bold = true,
                        Some("italic") => italic = true,
                        Some("underline") => underline = true,
                        _ => return Err(CoreError::PublicationContent),
                    }
                }
                let mut props = String::new();
                if bold {
                    props.push_str("<w:b/>");
                }
                if italic {
                    props.push_str("<w:i/>");
                }
                if underline {
                    props.push_str(r#"<w:u w:val="single"/>"#);
                }
                runs.push_str(&run(
                    child["text"]
                        .as_str()
                        .ok_or(CoreError::PublicationContent)?,
                    &props,
                )?);
            }
            _ => return Err(CoreError::PublicationContent),
        }
        if runs.len() > LIMIT {
            return Err(CoreError::PublicationContent);
        }
    }
    Ok(runs)
}

#[derive(Default)]
struct Word {
    body: String,
    lists: styles::Lists,
}

impl Word {
    fn block(
        &mut self,
        v: &Value,
        depth: usize,
        number: Option<usize>,
        quote: bool,
    ) -> CoreResult<()> {
        if self.body.len() > LIMIT {
            return Err(CoreError::PublicationContent);
        }
        match v["type"].as_str() {
            Some("doc" | "blockquote") => {
                for child in children(v) {
                    self.block(child, depth, None, quote || v["type"] == "blockquote")?;
                }
            }
            Some("orderedList" | "bulletList") => {
                let id = self.lists.register(v, depth)?;
                for item in children(v) {
                    for (i, child) in children(item).iter().enumerate() {
                        self.block(child, depth + 1, (i == 0).then_some(id), quote)?;
                    }
                }
            }
            Some("sceneBreak") => self.separator()?,
            Some("heading" | "paragraph") => {
                let style = if v["type"] == "heading" {
                    match v["attrs"]["level"].as_u64() {
                        Some(1) => "Heading4",
                        Some(2) => "Heading5",
                        Some(3) => "Heading6",
                        _ => return Err(CoreError::PublicationContent),
                    }
                } else if quote {
                    "Quote"
                } else if depth > 0 {
                    "ListParagraph"
                } else {
                    "BodyText"
                };
                let props = if let Some(id) = number {
                    format!(
                        r#"<w:numPr><w:ilvl w:val="{}"/><w:numId w:val="{id}"/></w:numPr>"#,
                        depth - 1
                    )
                } else if depth > 0 {
                    format!(r#"<w:ind w:left="{}"/>"#, depth * 360)
                } else {
                    String::new()
                };
                self.body.push_str(&para(style, &props, &inline(v)?));
            }
            _ => return Err(CoreError::PublicationContent),
        }
        Ok(())
    }

    fn separator(&mut self) -> CoreResult<()> {
        self.all_text("SceneBreak", "", "* * *")
    }
    fn all_text(&mut self, style: &str, props: &str, text: &str) -> CoreResult<()> {
        self.body.push_str(&para(style, props, &run(text, "")?));
        Ok(())
    }

    fn manuscript(
        &mut self,
        book: &Edition,
        index: usize,
        section: &ReadingSection,
        bookmark: usize,
        br: &str,
        titles: bool,
    ) -> CoreResult<()> {
        let heading = if section.level == 0 {
            "Heading1"
        } else {
            "Heading2"
        };
        let text = run(&section.title, "")?;
        let marked = format!(
            r#"<w:bookmarkStart w:id="{bookmark}" w:name="Enredo{bookmark}"/>{text}<w:bookmarkEnd w:id="{bookmark}"/>"#
        );
        self.body.push_str(&para(heading, br, &marked));
        let mut has_scene = false;
        for (i, s) in book.sections[index..].iter().enumerate() {
            if i > 0 {
                if s.item.kind != NodeKind::Scene {
                    break;
                }
                if titles && !s.item.title.trim().is_empty() {
                    self.all_text("Heading3", "", &s.item.title)?;
                } else if has_scene && !s.item.empty {
                    self.separator()?;
                }
                has_scene |= !s.item.empty;
            }
            if let Some(doc) = &s.document {
                self.block(doc, 0, None, false)?;
            }
        }
        Ok(())
    }

    fn toc(&mut self, items: &[TocItem], br: &str) -> CoreResult<String> {
        self.all_text("TOCHeading", br, "Sumário")?;
        let mut preview = String::from("<nav><h1>Sumário</h1><ol>");
        for (pos, item) in items.iter().enumerate() {
            let mut field = String::new();
            if pos == 0 {
                field.push_str(r#"<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \o "1-2" \h \z </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>"#);
            }
            let target = item.index;
            let text = run(&item.title, "")?;
            field.push_str(&format!(
                r#"<w:hyperlink w:anchor="Enredo{target}">{text}</w:hyperlink>"#
            ));
            if pos + 1 == items.len() {
                field.push_str(r#"<w:r><w:fldChar w:fldCharType="end"/></w:r>"#);
            }
            self.body.push_str(&para(
                if item.level == 0 { "TOC1" } else { "TOC2" },
                "",
                &field,
            ));
            preview.push_str(&format!(
                r#"<li><a href="{}">{}</a></li>"#,
                item.file,
                xml(&item.title)?
            ));
        }
        preview.push_str("</ol></nav>");
        Ok(preview)
    }
}

struct TocItem {
    index: usize,
    title: String,
    level: u8,
    file: String,
}

fn cover_paragraph(layout: &PublicationLayout, alt: &str) -> CoreResult<String> {
    let (w, h) = layout.dimensions_mm();
    let m = &layout.margins;
    let scale = ((w - m.inner_mm - m.outer_mm) as f64 / f64::from(w))
        .min((h - m.top_mm - m.bottom_mm - 6) as f64 / f64::from(h));
    let cx = (f64::from(w) * scale * 36000.).round() as u32;
    let cy = (f64::from(h) * scale * 36000.).round() as u32;
    let alt = xml(alt)?;
    let drawing = format!(
        r#"<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
<wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="1" name="Capa" descr="{alt}"/>
<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
<pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="Capa" descr="{alt}"/><pic:cNvPicPr/></pic:nvPicPr>
<pic:blipFill><a:blip r:embed="rCover"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>
</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"#
    );
    Ok(para("Cover", "", &drawing))
}

pub(super) fn build(
    book: &Edition,
    spine: &mut [ReadingSection],
    language: &str,
    titles: bool,
    cover: Option<&(Vec<u8>, String)>,
) -> CoreResult<Vec<u8>> {
    let toc: Vec<_> = spine
        .iter()
        .enumerate()
        .filter(|(_, s)| matches!(s.origin, Origin::Manuscript(_)))
        .map(|(index, s)| TocItem {
            index,
            level: s.level,
            title: s.title.clone(),
            file: s.file.clone(),
        })
        .collect();
    let mut word = Word::default();
    let mut previous_body = false;
    for (i, s) in spine.iter_mut().enumerate() {
        let continuous = previous_body
            && book.layout.chapter_break == ChapterBreak::Continuous
            && matches!(s.origin,Origin::Manuscript(n) if book.sections[n].item.kind==NodeKind::Chapter);
        let page_break = i > 0 && !continuous;
        let br = if page_break { BREAK } else { "" };
        let name = match s.origin {
            Origin::Cover => {
                let (_, alt) = cover.ok_or(CoreError::PublicationContent)?;
                word.body.push_str(&cover_paragraph(&book.layout, alt)?);
                "Capa"
            }
            Origin::Element(Kind::TitlePage) => {
                word.all_text("Title", br, &book.book_title)?;
                for line in [&book.book_subtitle, &book.author] {
                    if !line.trim().is_empty() {
                        word.all_text("Subtitle", "", line.trim())?;
                    }
                }
                "Título"
            }
            Origin::Element(Kind::Toc) => {
                s.body = word.toc(&toc, br)?;
                "Sumário"
            }
            Origin::Element(kind) => {
                word.all_text("EditorialTitle", br, &s.title)?;
                for line in book
                    .texts
                    .get_text(kind)
                    .ok_or(CoreError::PublicationContent)?
                    .trim()
                    .lines()
                {
                    word.all_text("BodyText", "", line)?;
                }
                "Título editorial"
            }
            Origin::Manuscript(n) => {
                word.manuscript(book, n, s, i, br, titles)?;
                if s.level == 0 {
                    "Título 1"
                } else {
                    "Título 2"
                }
            }
        };
        previous_body = matches!(s.origin, Origin::Manuscript(_));
        s.word = Some(DocxStyle {
            name: name.into(),
            page_break,
        });
        if word.body.len() > LIMIT * 2 {
            return Err(CoreError::PublicationContent);
        }
    }
    package::write(
        book,
        word,
        language,
        cover.map(|(bytes, _)| bytes.as_slice()),
    )
}
