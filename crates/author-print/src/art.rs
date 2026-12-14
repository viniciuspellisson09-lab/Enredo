use crate::{
    CoverCrop, CoverPanel, CoverSpec, MM, PrintError, Proof, Result,
    pdf::{Font, compress},
};
use image::{ImageFormat, ImageReader, imageops::FilterType};
use pdf_writer::{Content, Filter, Finish, Name, Pdf, Rect, Ref};
use std::io::Cursor;

type Color = [u8; 3];

fn color(hex: &str) -> Result<Color> {
    let n = hex
        .strip_prefix('#')
        .filter(|s| s.len() == 6 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .and_then(|s| u32::from_str_radix(s, 16).ok())
        .ok_or(PrintError::Style)?;
    let [_, r, g, b] = n.to_be_bytes();
    Ok([r, g, b])
}

fn ink(stream: &mut Content, c: Color) {
    let [r, g, b] = c.map(|v| f32::from(v) / 255.);
    stream.set_fill_rgb(r, g, b);
}

struct Photo {
    data: Vec<u8>,
    width: u32,
    height: u32,
    warn: bool,
}

/// Recortar e recodificar elimina metadados e pixels que o autor deixou de fora.
fn crop(data: &[u8], opt: &CoverCrop, bg: Color, w: f32, h: f32) -> Result<Photo> {
    if !(1.0..=5.0).contains(&opt.zoom)
        || ![opt.x, opt.y, opt.dim]
            .iter()
            .all(|p| (0.0..=100.0).contains(p))
    {
        return Err(PrintError::Style);
    }
    if data.len() > 50 * 1024 * 1024 {
        return Err(PrintError::Image);
    }
    let format = image::guess_format(data).map_err(|_| PrintError::Image)?;
    if !matches!(
        format,
        ImageFormat::Jpeg | ImageFormat::Png | ImageFormat::WebP
    ) {
        return Err(PrintError::Image);
    }
    let reader = || ImageReader::with_format(Cursor::new(data), format);
    let (width, height) = reader().into_dimensions().map_err(|_| PrintError::Image)?;
    if width == 0
        || height == 0
        || width > 16_384
        || height > 16_384
        || u64::from(width) * u64::from(height) > 32_000_000
    {
        return Err(PrintError::Image);
    }
    let mut img = reader().decode().map_err(|_| PrintError::Image)?;
    let scale = (width as f32 / w).min(height as f32 / h) / opt.zoom;
    let cw = (w * scale).round().clamp(1., width as f32) as u32;
    let ch = (h * scale).round().clamp(1., height as f32) as u32;
    let left = ((width - cw) as f32 * opt.x / 100.).round() as u32;
    let top = ((height - ch) as f32 * opt.y / 100.).round() as u32;
    let cut = img.crop(left, top, cw, ch);
    drop(img);
    let limit = 300. / 25.4;
    let img = if scale > limit {
        cut.resize_exact(
            (w * limit).round() as u32,
            (h * limit).round() as u32,
            FilterType::Triangle,
        )
    } else {
        cut
    };
    let (width, height) = (img.width(), img.height());
    let mut pixels = Vec::with_capacity(width as usize * height as usize * 3);
    for px in img.into_rgba8().pixels() {
        let alpha = u32::from(px.0[3]);
        for (i, &c) in bg.iter().enumerate() {
            let value = (u32::from(px.0[i]) * alpha + u32::from(c) * (255 - alpha) + 127) / 255;
            pixels.push((value as f32 * (1. - opt.dim / 100.)).round() as u8);
        }
    }
    Ok(Photo {
        data: pixels,
        width,
        height,
        warn: scale * 25.4 < 300.,
    })
}

mod ebook;
pub use ebook::render_front;

// Uma composição para os dois formatos, com coordenadas a partir do topo.
fn labels(
    fonts: &mut [Font; 2],
    panel: &CoverPanel,
    w: f32,
    h: f32,
    mut draw: impl FnMut(&mut Font, &str, f32, f32, f32) -> Result<()>,
) -> Result<()> {
    if panel.labels.len() > 4 {
        return Err(PrintError::Limit);
    }
    let safe = 8.0 * MM;
    let width = w * MM - 2. * safe;
    let height = h * MM - 2. * safe;

    let mut occupied: Vec<(f32, f32)> = Vec::new();
    for label in &panel.labels {
        let size = label.points;
        if label.text.trim().is_empty() {
            continue;
        }
        if !(6.0..=96.0).contains(&size)
            || !(0.0..=100.0).contains(&label.top)
            || label.text.len() > 16_384
        {
            return Err(PrintError::Style);
        }
        let font = &mut fonts[usize::from(label.bold)];
        let lines = font.lines(&label.text, size, width)?;
        let top = height * label.top / 100.;
        let bottom = top + lines.len() as f32 * 1.22 * size;
        if bottom > height || occupied.iter().any(|&(a, b)| a < bottom && b > top) {
            return Err(PrintError::Overflow);
        }
        occupied.push((top, bottom));
        for (i, text) in lines.iter().enumerate() {
            let offset = if label.centered {
                (width - font.width(text, size)?) / 2.
            } else {
                0.
            };
            draw(
                font,
                text,
                size,
                safe + offset,
                safe + top + size * (0.93 + i as f32 * 1.22),
            )?;
        }
    }
    Ok(())
}

pub fn render(
    spec: &CoverSpec,
    pages: u32,
    mut load: impl FnMut(&str) -> Option<Vec<u8>>,
) -> Result<Proof> {
    let size = spec.dimensions(pages)?;
    let bleed = size.bleed;
    let mut pdf = Pdf::new();
    let mut ids = Ref::new(1);
    let (root, tree, page_id, body) = (ids.bump(), ids.bump(), ids.bump(), ids.bump());
    let mut fonts = [Font::new(ids.bump(), false)?, Font::new(ids.bump(), true)?];
    let mut images = Vec::new();
    let mut stream = Content::new();
    let mut warn = false;
    let width = spec.width + bleed;
    let mut panels = Vec::new();
    if let Some(back) = &spec.back {
        panels.push((back, 0., bleed, Name(b"Back")));
        ink(&mut stream, color(&spec.front.background)?);
        stream
            .rect(width * MM, 0., size.spine * MM, size.height * MM)
            .fill_nonzero();
    }
    let start = size.width - width;
    panels.push((&spec.front, start, start, Name(b"Front")));
    for (panel, left, trim, key) in panels {
        let bg = color(&panel.background)?;
        if let Some(opt) = &panel.crop {
            let bytes = load(&opt.asset_id).ok_or(PrintError::Image)?;
            let photo = crop(&bytes, opt, bg, width, size.height)?;
            warn |= photo.warn;
            let id = ids.bump();
            let compressed = compress(&photo.data)?;
            let mut object = pdf.image_xobject(id, &compressed);
            object
                .width(photo.width as i32)
                .height(photo.height as i32)
                .bits_per_component(8);
            object.color_space().device_rgb();
            object.filter(Filter::FlateDecode);
            images.push((key, id));
            stream
                .save_state()
                .transform([width * MM, 0., 0., size.height * MM, left * MM, 0.])
                .x_object(key)
                .restore_state();
        } else {
            ink(&mut stream, bg);
            stream
                .rect(left * MM, 0., width * MM, size.height * MM)
                .fill_nonzero();
        }
        ink(&mut stream, color(&panel.ink)?);
        labels(
            &mut fonts,
            panel,
            spec.width,
            spec.height,
            |font, text, size, x, y| {
                font.draw(
                    &mut stream,
                    text,
                    size,
                    trim * MM + x,
                    (spec.height + bleed) * MM - y,
                )
            },
        )?;
    }
    pdf.catalog(root).pages(tree);
    pdf.pages(tree).kids([page_id]).count(1);
    let mut page = pdf.page(page_id);
    let media = Rect::new(0., 0., size.width * MM, size.height * MM);
    page.parent(tree)
        .media_box(media)
        .bleed_box(media)
        .trim_box(Rect::new(
            bleed * MM,
            bleed * MM,
            (size.width - bleed) * MM,
            (size.height - bleed) * MM,
        ))
        .contents(body);
    {
        let mut resources = page.resources();
        let mut font_dict = resources.fonts();
        for font in &fonts {
            let (name, id) = font.resource();
            font_dict.pair(name, id);
        }
        font_dict.finish();
        if !images.is_empty() {
            let mut objects = resources.x_objects();
            for (key, id) in images {
                objects.pair(key, id);
            }
        }
    }
    page.finish();
    pdf.stream(body, &stream.finish());
    for font in &fonts {
        font.embed(&mut pdf, &mut ids)?;
    }
    let bytes = pdf.finish();
    if bytes.len() > 64 * 1024 * 1024 {
        return Err(PrintError::Limit);
    }
    Ok(Proof {
        bytes,
        size,
        low_resolution: warn,
    })
}
