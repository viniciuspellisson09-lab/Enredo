use super::{CoreError, CoreResult, PublicationLayout, Value, W};
use crate::domain::publication::{ChapterStyle, PublicationFont, TextAlignment};

fn twips(mm: u16) -> u32 {
    (f64::from(mm) * 1440. / 25.4).round() as u32
}

pub(super) fn section(layout: &PublicationLayout) -> String {
    let (w, h) = layout.dimensions_mm();
    let m = &layout.margins;
    let footer = if layout.page_numbering.enabled {
        r#"<w:footerReference w:type="default" r:id="rFooter"/>"#
    } else {
        ""
    };
    format!(
        r#"<w:sectPr>{footer}<w:pgSz w:w="{}" w:h="{}"/><w:pgMar w:top="{}" w:right="{}" w:bottom="{}" w:left="{}" w:header="240" w:footer="{}" w:gutter="0"/></w:sectPr>"#,
        twips(w),
        twips(h),
        twips(m.top_mm),
        twips(m.outer_mm),
        twips(m.bottom_mm),
        twips(m.inner_mm),
        twips(m.bottom_mm) / 3
    )
}

fn style(id: &str, name: &str, p: &str, r: &str) -> String {
    format!(
        r#"<w:style w:type="paragraph" w:styleId="{id}"><w:name w:val="{name}"/><w:basedOn w:val="Normal"/><w:next w:val="BodyText"/><w:qFormat/><w:pPr>{p}</w:pPr><w:rPr>{r}</w:rPr></w:style>"#
    )
}

pub(super) fn styles(layout: &PublicationLayout, language: &str) -> String {
    let font = match layout.font_family {
        PublicationFont::Literata => "Literata",
        PublicationFont::IbmPlexSans => "IBM Plex Sans",
        PublicationFont::Mono => "Liberation Mono",
    };
    let size = (layout.font_size_pt * 2.).round() as u32;
    let line = (layout.line_height * 240.).round() as u32;
    let after = layout.paragraph_spacing_pt * 20;
    let indent = twips(layout.first_line_indent_mm);
    let alignment = match layout.alignment {
        TextAlignment::Justify => "both",
        TextAlignment::Left => "left",
    };
    let mut result = format!(
        r#"<w:styles xmlns:w="{W}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal">
<w:name w:val="Normal"/><w:qFormat/><w:pPr><w:widowControl/><w:spacing w:after="{after}" w:line="{line}" w:lineRule="auto"/></w:pPr>
<w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:eastAsia="{font}" w:cs="{font}"/><w:sz w:val="{size}"/><w:szCs w:val="{size}"/><w:lang w:val="{language}"/></w:rPr></w:style>"#
    );
    result.push_str(&style(
        "BodyText",
        "Body Text",
        &format!(r#"<w:ind w:firstLine="{indent}"/><w:jc w:val="{alignment}"/>"#),
        "",
    ));
    let center = r#"<w:jc w:val="center"/>"#;
    let title = r#"<w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="200" w:line="280" w:lineRule="auto"/>"#;
    result.push_str(&style(
        "Title",
        "Title",
        &format!(r#"<w:spacing w:before="840" w:after="200"/>{center}"#),
        r#"<w:b/><w:sz w:val="40"/>"#,
    ));
    result.push_str(&style(
        "Subtitle",
        "Subtitle",
        center,
        r#"<w:sz w:val="26"/>"#,
    ));
    for (id, name) in [
        ("EditorialTitle", "Título editorial"),
        ("TOCHeading", "TOC Heading"),
    ] {
        result.push_str(&style(id, name, title, r#"<w:b/><w:sz w:val="32"/>"#));
    }
    for i in 1..=6 {
        let align = if i <= 2 && layout.chapter_style == ChapterStyle::Classic {
            center
        } else {
            ""
        };
        let offset = if layout.chapter_style == ChapterStyle::Minimal {
            2
        } else {
            (14 - i * 2).max(2)
        };
        let n = size + offset;
        let props = format!(r#"{title}{align}<w:outlineLvl w:val="{}"/>"#, i - 1);
        result.push_str(&style(
            &format!("Heading{i}"),
            &format!("heading {i}"),
            &props,
            &format!(r#"<w:b/><w:sz w:val="{n}"/>"#),
        ));
    }
    result.push_str(&style(
        "Quote",
        "Quote",
        r#"<w:spacing w:before="100" w:after="100"/><w:ind w:left="360" w:right="360"/>"#,
        "",
    ));
    result.push_str(&style(
        "ListParagraph",
        "List Paragraph",
        r#"<w:spacing w:after="60"/>"#,
        "",
    ));
    result.push_str(&style(
        "SceneBreak",
        "Separador de cena",
        &format!(r#"<w:keepNext/><w:spacing w:before="160" w:after="160"/>{center}"#),
        "",
    ));
    result.push_str(&style(
        "Cover",
        "Capa",
        &format!(r#"<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>{center}"#),
        r#"<w:sz w:val="2"/>"#,
    ));
    result.push_str(&style("TOC1", "toc 1", r#"<w:spacing w:after="90"/>"#, ""));
    result.push_str(&style(
        "TOC2",
        "toc 2",
        r#"<w:spacing w:after="90"/><w:ind w:left="360"/>"#,
        "",
    ));
    result.push_str("</w:styles>");
    result
}

// Cada lista tem uma instância. A sublista usa outro nível e não avança o
// contador dos itens seguintes da lista mãe.
#[derive(Default)]
pub(super) struct Lists {
    definitions: Vec<(&'static str, usize)>,
    instances: String,
    count: usize,
}

impl Lists {
    pub(super) fn register(&mut self, v: &Value, depth: usize) -> CoreResult<usize> {
        if depth >= 9 || self.count >= 32767 {
            return Err(CoreError::PublicationContent);
        }
        let kind = if v["type"] == "bulletList" {
            "bullet"
        } else {
            match v["attrs"]["type"].as_str().unwrap_or("1") {
                "a" => "lowerLetter",
                "A" => "upperLetter",
                "i" => "lowerRoman",
                "I" => "upperRoman",
                "1" => "decimal",
                _ => return Err(CoreError::PublicationContent),
            }
        };
        let start = v["attrs"]["start"].as_u64().unwrap_or(1);
        let index = if let Some(i) = self.definitions.iter().position(|&d| d == (kind, depth)) {
            i
        } else {
            self.definitions.push((kind, depth));
            self.definitions.len() - 1
        };
        self.count += 1;
        self.instances.push_str(&format!(r#"<w:num w:numId="{}"><w:abstractNumId w:val="{index}"/><w:lvlOverride w:ilvl="{depth}"><w:startOverride w:val="{start}"/></w:lvlOverride></w:num>"#,self.count));
        Ok(self.count)
    }
    pub(super) fn xml(self) -> String {
        let mut xml = format!(r#"<w:numbering xmlns:w="{W}">"#);
        for (id, (kind, depth)) in self.definitions.into_iter().enumerate() {
            xml.push_str(&format!(
                r#"<w:abstractNum w:abstractNumId="{id}"><w:multiLevelType w:val="multilevel"/>"#
            ));
            for level in 0..=depth {
                let n = level + 1;
                let left = n * 360;
                let marker = if kind == "bullet" {
                    "•".into()
                } else {
                    format!("%{n}.")
                };
                xml.push_str(&format!(r#"<w:lvl w:ilvl="{level}"><w:start w:val="1"/><w:numFmt w:val="{kind}"/><w:lvlText w:val="{marker}"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="{left}"/></w:tabs><w:ind w:left="{left}" w:hanging="360"/></w:pPr></w:lvl>"#));
            }
            xml.push_str("</w:abstractNum>");
        }
        xml.push_str(&self.instances);
        xml.push_str("</w:numbering>");
        xml
    }
}
