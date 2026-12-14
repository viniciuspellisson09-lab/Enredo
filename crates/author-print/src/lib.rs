//! Capas para o Enredo. Medidas físicas em mm, tamanho de letra em pontos.
//! Sem acesso ao sistema de arquivos. O chamador fornece só imagens autorizadas.
mod art;
mod book;
pub use book::{BookFonts, Family, Fragment, Sheet};
mod pdf;

use serde::{Deserialize, Serialize};
use thiserror::Error;

pub use art::{render, render_front};
pub const MM: f32 = 72.0 / 25.4;

#[derive(Debug, Error, PartialEq)]
pub enum PrintError {
    #[error("Confira a largura, a altura e as medidas de impressão.")]
    Size,
    #[error("A paginação mudou. Confirme a lombada com a gráfica e atualize a prova.")]
    Pages,
    #[error("A imagem está ausente, danificada ou é grande demais.")]
    Image,
    #[error("O texto ultrapassa a área segura ou se sobrepõe. Ajuste a posição ou o tamanho.")]
    Overflow,
    #[error("A fonte não contém todos os caracteres do texto.")]
    Glyph,
    #[error("A cor, o recorte ou o tamanho do texto é inválido.")]
    Style,
    #[error("O PDF excedeu os limites da prévia.")]
    Limit,
}

type Result<T> = std::result::Result<T, PrintError>;

macro_rules! contract {
    ($name:ident { $($field:ident : $ty:ty,)* }) => {
        #[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        #[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
        pub struct $name { $(pub $field: $ty,)* }
    }
}

contract!(CoverCrop {
    asset_id: String,
    zoom: f32,
    x: f32,
    y: f32,
    dim: f32,
});

contract!(CoverLabel {
    text: String,
    points: f32,
    top: f32,
    centered: bool,
    bold: bool,
});

contract!(CoverPanel {
    background: String,
    ink: String,
    crop: Option<CoverCrop>,
    labels: Vec<CoverLabel>,
});

contract!(PrintMeasures {
    bleed: f32,
    spine: f32,
    confirmed_pages: u32,
});

contract!(CoverSpec {
    width: f32,
    height: f32,
    front: CoverPanel,
    back: Option<CoverPanel>,
    measures: Option<PrintMeasures>,
});

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Dimensions {
    pub width: f32,
    pub height: f32,
    pub bleed: f32,
    pub spine: f32,
}

impl CoverSpec {
    /// Frente avulsa sem sangria ou capa aberta, com lombada horizontalmente
    /// entre a contracapa (à esquerda) e a frente (à direita).
    pub fn dimensions(&self, pages: u32) -> Result<Dimensions> {
        if !(70.0..=400.0).contains(&self.width) || !(90.0..=500.0).contains(&self.height) {
            return Err(PrintError::Size);
        }
        match (&self.back, &self.measures) {
            (None, None) => Ok(Dimensions {
                width: self.width,
                height: self.height,
                bleed: 0.,
                spine: 0.,
            }),
            (Some(_), Some(m)) => {
                if !(0.0..=25.0).contains(&m.bleed) || !(0.1..=100.0).contains(&m.spine) {
                    return Err(PrintError::Size);
                }
                if pages == 0 || pages != m.confirmed_pages {
                    return Err(PrintError::Pages);
                }
                Ok(Dimensions {
                    width: self.width * 2.0 + m.spine + 2.0 * m.bleed,
                    height: self.height + 2.0 * m.bleed,
                    bleed: m.bleed,
                    spine: m.spine,
                })
            }
            _ => Err(PrintError::Size),
        }
    }

    pub fn assets(&self) -> impl Iterator<Item = &str> {
        std::iter::once(&self.front)
            .chain(self.back.iter())
            .filter_map(|panel| panel.crop.as_ref().map(|crop| crop.asset_id.as_str()))
    }
}

/// `bytes` é a única fonte para a prévia e para a gravação.
pub struct Proof {
    pub bytes: Vec<u8>,
    pub size: Dimensions,
    pub low_resolution: bool,
}
