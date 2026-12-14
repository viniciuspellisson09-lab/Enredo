//! A frente para o leitor digital é uma única imagem RGB sem metadados.
//! Somente os contornos da tipografia local são rasterizados.
use super::{CoverSpec, Font, MM, PrintError, Ref, Result, color, crop, labels};
use ab_glyph_rasterizer::{Point, Rasterizer, point};
use image::{Rgb, RgbImage, imageops};
use ttf_parser::OutlineBuilder;

struct Pen {
    raster: Rasterizer,
    scale: f32,
    origin: Point,
    first: Point,
    last: Point,
}

impl Pen {
    fn at(&self, x: f32, y: f32) -> Point {
        point(
            self.origin.x + x * self.scale,
            self.origin.y - y * self.scale,
        )
    }

    fn line(&mut self, end: Point) {
        self.raster.draw_line(self.last, end);
        self.last = end;
    }

    fn draw(
        &mut self,
        font: &Font,
        text: &str,
        points: f32,
        x: f32,
        y: f32,
        ratio: f32,
    ) -> Result<()> {
        self.scale = points * ratio / f32::from(font.face.units_per_em());
        self.origin = point(x * ratio, y * ratio);
        for ch in text.chars() {
            let id = font.face.glyph_index(ch).ok_or(PrintError::Glyph)?;
            font.face.outline_glyph(id, self);
            let advance = font.face.glyph_hor_advance(id).ok_or(PrintError::Glyph)?;
            self.origin.x += f32::from(advance) * self.scale;
        }
        Ok(())
    }
}

impl OutlineBuilder for Pen {
    fn move_to(&mut self, x: f32, y: f32) {
        self.first = self.at(x, y);
        self.last = self.first;
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.line(self.at(x, y));
    }
    fn quad_to(&mut self, x1: f32, y1: f32, x: f32, y: f32) {
        let end = self.at(x, y);
        self.raster.draw_quad(self.last, self.at(x1, y1), end);
        self.last = end;
    }
    fn curve_to(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, x: f32, y: f32) {
        let end = self.at(x, y);
        self.raster
            .draw_cubic(self.last, self.at(x1, y1), self.at(x2, y2), end);
        self.last = end;
    }
    fn close(&mut self) {
        self.line(self.first);
    }
}

/// Recebe a frente avulsa, sem verso, sangria ou lombada.
pub fn render_front(spec: &CoverSpec, image: Option<&[u8]>) -> Result<Vec<u8>> {
    if spec.back.is_some() || spec.measures.is_some() {
        return Err(PrintError::Size);
    }
    let size = spec.dimensions(0)?;
    let pixels = 1920. / size.width.max(size.height);
    let width = (size.width * pixels).round() as u32;
    let height = (size.height * pixels).round() as u32;
    let panel = &spec.front;
    let bg = color(&panel.background)?;
    let ink = color(&panel.ink)?;
    let mut out = if let Some(opt) = &panel.crop {
        let photo = crop(
            image.ok_or(PrintError::Image)?,
            opt,
            bg,
            size.width,
            size.height,
        )?;
        let rgb =
            RgbImage::from_raw(photo.width, photo.height, photo.data).ok_or(PrintError::Image)?;
        imageops::resize(&rgb, width, height, imageops::FilterType::Triangle)
    } else {
        RgbImage::from_pixel(width, height, Rgb(bg))
    };
    let mut fonts = [
        Font::new(Ref::new(1), false)?,
        Font::new(Ref::new(2), true)?,
    ];
    let mut pen = Pen {
        raster: Rasterizer::new(width as usize, height as usize),
        scale: 0.,
        origin: point(0., 0.),
        first: point(0., 0.),
        last: point(0., 0.),
    };
    labels(
        &mut fonts,
        panel,
        size.width,
        size.height,
        |font, text, pt, x, y| pen.draw(font, text, pt, x, y, pixels / MM),
    )?;
    pen.raster.for_each_pixel_2d(|x, y, alpha| {
        let a = alpha.min(1.);
        if a > 0. {
            let px = out.get_pixel_mut(x, y);
            for (dst, src) in px.0.iter_mut().zip(ink) {
                *dst = (f32::from(*dst) * (1. - a) + f32::from(src) * a).round() as u8;
            }
        }
    });
    let mut bytes = std::io::Cursor::new(Vec::new());
    out.write_to(&mut bytes, image::ImageFormat::Png)
        .map_err(|_| PrintError::Image)?;
    Ok(bytes.into_inner())
}
