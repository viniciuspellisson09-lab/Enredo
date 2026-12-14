//! Posicionamento em pontos tipográficos a partir do canto superior esquerdo.
use crate::{
    MM, PrintError, Result,
    pdf::{Font, compress},
};
use pdf_writer::{Content, Filter, Finish, Pdf, Rect, Ref};

#[derive(Clone, Copy)]
pub enum Family {
    Literata,
    IBMPlexSans,
    LiberationMono,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Fragment {
    pub text: String,
    pub x: f32,
    pub baseline: f32,
    pub size: f32,
    pub style: usize,
    pub underline: bool,
    pub strike: bool,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Sheet {
    pub fragments: Vec<Fragment>,
}

pub struct BookFonts([Font; 4]);
impl BookFonts {
    pub fn new(family: Family) -> Result<Self> {
        let font = |i| Font::book(Ref::new(i as i32 + 1), family, i);
        Ok(Self([font(0)?, font(1)?, font(2)?, font(3)?]))
    }
    pub fn width(&self, text: &str, size: f32, style: usize) -> Result<f32> {
        self.0
            .get(style)
            .ok_or(PrintError::Style)?
            .width(text, size)
    }

    pub fn write(mut self, w_mm: u16, h_mm: u16, sheets: &[Sheet]) -> Result<Vec<u8>> {
        if sheets.is_empty() || sheets.len() > 5000 {
            return Err(PrintError::Limit);
        }
        let w = f32::from(w_mm) * MM;
        let h = f32::from(h_mm) * MM;
        let mut pdf = Pdf::new();
        let mut ids = Ref::new(5);
        let (root, tree) = (ids.bump(), ids.bump());
        pdf.catalog(root).pages(tree);
        let pages: Vec<_> = sheets.iter().map(|_| ids.bump()).collect();
        pdf.pages(tree)
            .kids(pages.iter().copied())
            .count(pages.len() as i32);
        for (sheet, id) in sheets.iter().zip(pages) {
            let mut stream = Content::new();
            let mut used = [false; 4];
            for part in &sheet.fragments {
                if part.text.is_empty() {
                    continue;
                }
                let font = self.0.get_mut(part.style).ok_or(PrintError::Style)?;
                let len = font.width(&part.text, part.size)?;
                let x = part.x;
                let y = h - part.baseline;
                if !x.is_finite()
                    || !y.is_finite()
                    || !(1.0..=100.).contains(&part.size)
                    || x < -0.01
                    || x + len > w + 0.01
                    || y < 0.
                    || y + part.size > h
                {
                    return Err(PrintError::Overflow);
                }
                font.draw(&mut stream, &part.text, part.size, x, y)?;
                used[part.style] = true;
                for (draw, offset) in [(part.underline, -0.13), (part.strike, 0.29)] {
                    if draw {
                        stream
                            .rect(x, y + offset * part.size, len, part.size * 0.047)
                            .fill_nonzero();
                    }
                }
            }
            let body = ids.bump();
            let mut page = pdf.page(id);
            page.parent(tree)
                .media_box(Rect::new(0., 0., w, h))
                .contents(body);
            if used.iter().any(|v| *v) {
                let mut resources = page.resources();
                let mut dict = resources.fonts();
                for (font, needed) in self.0.iter().zip(used) {
                    if needed {
                        let (key, id) = font.resource();
                        dict.pair(key, id);
                    }
                }
            } else {
                page.resources().finish();
            }
            page.finish();
            pdf.stream(body, &compress(&stream.finish())?)
                .filter(Filter::FlateDecode);
            if pdf.len() > 64 * 1024 * 1024 {
                return Err(PrintError::Limit);
            }
        }
        for font in self.0.iter().filter(|font| font.used()) {
            font.embed(&mut pdf, &mut ids)?;
        }
        Ok(pdf.finish())
    }
}
