//! PDF com fonte local incorporada e mapa Unicode. Não aceita código PDF do usuário.
use crate::{Family, PrintError, Result};
use flate2::{Compression, write::ZlibEncoder};
use pdf_writer::{
    Content, Filter, Finish, Name, Pdf, Rect, Ref, Str,
    types::{CidFontType, FontFlags, SystemInfo, UnicodeCmap},
};
use std::collections::BTreeMap;
use std::io::Write;
use ttf_parser::Face;
use unicode_segmentation::UnicodeSegmentation;

pub(crate) struct Font {
    pub(crate) face: Face<'static>,
    bytes: &'static [u8],
    used: BTreeMap<u16, char>,
    id: Ref,
    name: Name<'static>,
    key: Name<'static>,
}

pub(crate) fn compress(data: &[u8]) -> Result<Vec<u8>> {
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::fast());
    encoder.write_all(data).map_err(|_| PrintError::Limit)?;
    encoder.finish().map_err(|_| PrintError::Limit)
}

impl Font {
    pub fn new(id: Ref, bold: bool) -> Result<Self> {
        Self::book(id, Family::Literata, usize::from(bold))
    }

    pub fn book(id: Ref, family: Family, style: usize) -> Result<Self> {
        let (bytes, name, key): (&[u8], &[u8], &[u8]) = match (family, style) {
            (Family::Literata, 0) => (
                include_bytes!("../fonts/Literata-Regular.ttf"),
                b"Literata-Regular",
                b"F0",
            ),
            (Family::Literata, 1) => (
                include_bytes!("../fonts/Literata-Bold.ttf"),
                b"Literata-Bold",
                b"F1",
            ),
            (Family::Literata, 2) => (
                include_bytes!("../fonts/Literata-Italic.ttf"),
                b"Literata-Italic",
                b"F2",
            ),
            (Family::Literata, 3) => (
                include_bytes!("../fonts/Literata-BoldItalic.ttf"),
                b"Literata-BoldItalic",
                b"F3",
            ),
            (Family::IBMPlexSans, 0) => (
                include_bytes!("../fonts/IBMPlexSans-Regular.ttf"),
                b"IBMPlexSans-Regular",
                b"F0",
            ),
            (Family::IBMPlexSans, 1) => (
                include_bytes!("../fonts/IBMPlexSans-Bold.ttf"),
                b"IBMPlexSans-Bold",
                b"F1",
            ),
            (Family::IBMPlexSans, 2) => (
                include_bytes!("../fonts/IBMPlexSans-Italic.ttf"),
                b"IBMPlexSans-Italic",
                b"F2",
            ),
            (Family::IBMPlexSans, 3) => (
                include_bytes!("../fonts/IBMPlexSans-BoldItalic.ttf"),
                b"IBMPlexSans-BoldItalic",
                b"F3",
            ),
            (Family::LiberationMono, 0) => (
                include_bytes!("../fonts/LiberationMono-Regular.ttf"),
                b"LiberationMono",
                b"F0",
            ),
            (Family::LiberationMono, 1) => (
                include_bytes!("../fonts/LiberationMono-Bold.ttf"),
                b"LiberationMono-Bold",
                b"F1",
            ),
            (Family::LiberationMono, 2) => (
                include_bytes!("../fonts/LiberationMono-Italic.ttf"),
                b"LiberationMono-Italic",
                b"F2",
            ),
            (Family::LiberationMono, 3) => (
                include_bytes!("../fonts/LiberationMono-BoldItalic.ttf"),
                b"LiberationMono-BoldItalic",
                b"F3",
            ),
            _ => return Err(PrintError::Style),
        };
        let face = Face::parse(bytes, 0).map_err(|_| PrintError::Glyph)?;
        Ok(Self {
            face,
            bytes,
            id,
            name: Name(name),
            key: Name(key),
            used: BTreeMap::new(),
        })
    }

    pub fn width(&self, text: &str, size: f32) -> Result<f32> {
        let mut width = 0.;
        for ch in text.chars() {
            let glyph = self.face.glyph_index(ch).ok_or(PrintError::Glyph)?;
            width += f32::from(
                self.face
                    .glyph_hor_advance(glyph)
                    .ok_or(PrintError::Glyph)?,
            );
        }
        Ok(width * size / f32::from(self.face.units_per_em()))
    }

    pub fn lines(&self, text: &str, size: f32, max: f32) -> Result<Vec<String>> {
        let mut lines = Vec::new();
        for para in text.lines() {
            let mut line = String::new();
            let mut width = 0.;
            for word in para.split_word_bounds() {
                let advance = self.width(word, size)?;
                if width + advance > max && !line.is_empty() {
                    lines.push(line.trim_end().to_owned());
                    line.clear();
                    width = 0.;
                    if word.trim().is_empty() {
                        continue;
                    }
                }
                if advance > max {
                    return Err(PrintError::Overflow);
                }
                line.push_str(word);
                width += advance;
            }
            lines.push(line.trim_end().to_owned());
        }
        Ok(lines)
    }

    pub fn draw(
        &mut self,
        stream: &mut Content,
        text: &str,
        size: f32,
        x: f32,
        y: f32,
    ) -> Result<()> {
        if text.is_empty() {
            return Ok(());
        }
        let mut bytes = Vec::with_capacity(text.len() * 2);
        for ch in text.chars() {
            let id = self.face.glyph_index(ch).ok_or(PrintError::Glyph)?.0;
            if id == 0 {
                return Err(PrintError::Glyph);
            }
            self.used.insert(id, ch);
            bytes.extend_from_slice(&id.to_be_bytes());
        }
        stream
            .begin_text()
            .set_font(self.key, size)
            .set_text_matrix([1., 0., 0., 1., x, y])
            .show(Str(&bytes))
            .end_text();
        Ok(())
    }

    pub fn used(&self) -> bool {
        !self.used.is_empty()
    }

    pub fn resource(&self) -> (Name<'static>, Ref) {
        (self.key, self.id)
    }

    pub fn embed(&self, pdf: &mut Pdf, next: &mut Ref) -> Result<()> {
        let cid = next.bump();
        let descriptor = next.bump();
        let program = next.bump();
        let map = next.bump();
        let info = SystemInfo {
            registry: Str(b"Adobe"),
            ordering: Str(b"Identity"),
            supplement: 0,
        };
        let unit = 1000. / f32::from(self.face.units_per_em());
        let units = |v: i16| f32::from(v) * unit;
        pdf.type0_font(self.id)
            .base_font(self.name)
            .encoding_predefined(Name(b"Identity-H"))
            .descendant_font(cid)
            .to_unicode(map);
        let mut font = pdf.cid_font(cid);
        font.subtype(CidFontType::Type2)
            .base_font(self.name)
            .system_info(info)
            .font_descriptor(descriptor)
            .cid_to_gid_map_predefined(Name(b"Identity"));
        let mut codes = UnicodeCmap::new(Name(b"EnredoUnicode"), info);
        {
            let mut widths = font.widths();
            for (&id, &ch) in &self.used {
                codes.pair(id, ch);
                let advance = self
                    .face
                    .glyph_hor_advance(ttf_parser::GlyphId(id))
                    .ok_or(PrintError::Glyph)?;
                widths.consecutive(id, [unit * f32::from(advance)]);
            }
        }
        font.finish();
        let bb = self.face.global_bounding_box();
        pdf.font_descriptor(descriptor)
            .name(self.name)
            .flags(
                FontFlags::SYMBOLIC
                    | if self.name.0.starts_with(b"Literata") {
                        FontFlags::SERIF
                    } else {
                        FontFlags::empty()
                    }
                    | if self.face.is_italic() {
                        FontFlags::ITALIC
                    } else {
                        FontFlags::empty()
                    },
            )
            .bbox(Rect::new(
                units(bb.x_min),
                units(bb.y_min),
                units(bb.x_max),
                units(bb.y_max),
            ))
            .italic_angle(self.face.italic_angle())
            .ascent(units(self.face.ascender()))
            .descent(units(self.face.descender()))
            .cap_height(units(
                self.face.capital_height().unwrap_or(self.face.ascender()),
            ))
            .stem_v(90.)
            .font_file2(program);
        pdf.stream(program, &compress(self.bytes)?)
            .filter(Filter::FlateDecode)
            .pair(Name(b"Length1"), self.bytes.len() as i32);
        pdf.stream(map, &codes.finish());
        Ok(())
    }
}
