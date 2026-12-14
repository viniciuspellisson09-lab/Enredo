use author_print::{
    CoverCrop, CoverLabel, CoverPanel, CoverSpec, PrintError, PrintMeasures, render,
};
use image::{DynamicImage, ImageFormat, Rgb, RgbImage};
use std::io::Cursor;

fn spec() -> CoverSpec {
    let label = |text: &str, points, top| CoverLabel {
        text: text.into(),
        points,
        top,
        bold: points > 20.,
        centered: true,
    };
    let front = CoverPanel {
        background: "#1B3543".into(),
        ink: "#FAE9C8".into(),
        crop: None,
        labels: vec![
            label("O sino da ilha", 36., 29.),
            label("Edição de demonstração", 13., 80.),
        ],
    };
    let back = CoverPanel {
        background: "#274C59".into(),
        labels: vec![label(
            "Do outro lado da baía, um segundo sino respondeu.",
            16.,
            31.,
        )],
        ..front.clone()
    };
    CoverSpec {
        width: 148.,
        height: 210.,
        front,
        back: Some(back),
        measures: Some(PrintMeasures {
            bleed: 3.,
            spine: 12.,
            confirmed_pages: 180,
        }),
    }
}

#[test]
fn exact_spread_size_and_reconfirmation() {
    let mut s = spec();
    let proof = render(&s, 180, |_| None).unwrap();
    assert_eq!(proof.size.width, 314.);
    assert_eq!(proof.size.height, 216.);
    assert!(proof.bytes.starts_with(b"%PDF-"));
    assert!(matches!(render(&s, 181, |_| None), Err(PrintError::Pages)));
    s.measures = None;
    assert!(matches!(render(&s, 180, |_| None), Err(PrintError::Size)));
    s.back = None;
    assert_eq!(s.dimensions(180).unwrap().width, 148.);
    s.width = f32::NAN;
    assert_eq!(s.dimensions(180), Err(PrintError::Size));
}

#[test]
fn overflow_and_unsupported_glyphs_are_errors() {
    let mut s = spec();
    s.front.labels[1].top = 29.;
    assert!(matches!(
        render(&s, 180, |_| None),
        Err(PrintError::Overflow)
    ));
    s.front.labels[1].top = 80.;
    s.front.labels[0].text = "🌌".into();
    assert!(matches!(render(&s, 180, |_| None), Err(PrintError::Glyph)));
}

#[test]
fn cropped_images_exclude_hidden_pixels_and_metadata() {
    let mut s = spec();
    s.front.crop = Some(CoverCrop {
        asset_id: "acervo".into(),
        zoom: 2.,
        x: 100.,
        y: 0.,
        dim: 0.,
    });
    assert!(matches!(render(&s, 180, |_| None), Err(PrintError::Image)));
    assert!(matches!(
        render(&s, 180, |_| Some(b"fake.png".to_vec())),
        Err(PrintError::Image)
    ));
    let image = |hidden: u8, format| {
        let pixels = RgbImage::from_fn(100, 80, |x, _| {
            if x < 40 {
                Rgb([hidden, 0, 0])
            } else {
                Rgb([10, 44, 56])
            }
        });
        let mut file = Cursor::new(Vec::new());
        DynamicImage::ImageRgb8(pixels)
            .write_to(&mut file, format)
            .unwrap();
        file.into_inner()
    };
    let sample = |hidden| {
        render(&s, 180, |id| {
            assert_eq!(id, "acervo");
            Some(image(hidden, ImageFormat::Png))
        })
        .unwrap()
    };
    let proof = sample(1);
    assert!(proof.low_resolution);
    assert!(proof.bytes == sample(248).bytes);
    for fmt in [ImageFormat::Jpeg, ImageFormat::WebP] {
        assert!(render(&s, 180, |_| Some(image(33, fmt))).is_ok());
    }
}
