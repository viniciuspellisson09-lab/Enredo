//! Imagens de capa: formatos aceitos, limites e conferência.
//!
//! Uma capa é guardada na pasta `assets` do projeto com o nome formado pelo
//! SHA-256 do conteúdo e a extensão do formato (`<64 hex>.png`). O nome
//! nunca vem do arquivo original. O núcleo confere os bytes (assinatura do
//! formato e dimensões no cabeçalho), não a extensão.

use sha2::{Digest, Sha256};

use crate::error::{CoreError, CoreResult};

/// Tamanho máximo de uma imagem de capa.
pub const COVER_MAX_BYTES: u64 = 10 * 1024 * 1024;

/// Lado máximo, em pixels. Uma capa de livro impressa em alta resolução
/// fica bem abaixo disso.
pub const COVER_MAX_SIDE: usize = 12_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CoverFormat {
    Png,
    Jpeg,
    Webp,
}

impl CoverFormat {
    pub fn extension(self) -> &'static str {
        match self {
            Self::Png => "png",
            Self::Jpeg => "jpg",
            Self::Webp => "webp",
        }
    }

    pub fn mime(self) -> &'static str {
        match self {
            Self::Png => "image/png",
            Self::Jpeg => "image/jpeg",
            Self::Webp => "image/webp",
        }
    }

    pub fn from_extension(extension: &str) -> Option<Self> {
        match extension {
            "png" => Some(Self::Png),
            "jpg" => Some(Self::Jpeg),
            "webp" => Some(Self::Webp),
            _ => None,
        }
    }

    /// Reconhece o formato pela assinatura dos primeiros bytes.
    pub fn sniff(bytes: &[u8]) -> Option<Self> {
        if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            Some(Self::Png)
        } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
            Some(Self::Jpeg)
        } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
            Some(Self::Webp)
        } else {
            None
        }
    }
}

/// Uma imagem conferida, pronta para ser guardada.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CoverImage {
    pub format: CoverFormat,
    pub width: u32,
    pub height: u32,
    pub sha256: String,
    pub byte_size: u64,
}

impl CoverImage {
    /// Nome do arquivo na pasta `assets`.
    pub fn file_name(&self) -> String {
        format!("{}.{}", self.sha256, self.format.extension())
    }
}

fn refused(reason: &str) -> CoreError {
    CoreError::Validation {
        field: "cover",
        reason: reason.to_owned(),
    }
}

/// Confere uma imagem de capa: tamanho, formato e dimensões.
pub fn inspect(bytes: &[u8]) -> CoreResult<CoverImage> {
    let byte_size = u64::try_from(bytes.len()).unwrap_or(u64::MAX);
    if byte_size > COVER_MAX_BYTES {
        return Err(refused("the image is larger than 10 MB"));
    }
    let format = CoverFormat::sniff(bytes)
        .ok_or_else(|| refused("the file is not a PNG, JPEG or WebP image"))?;
    let size =
        imagesize::blob_size(bytes).map_err(|_| refused("the image header could not be read"))?;
    if size.width == 0 || size.height == 0 {
        return Err(refused("the image has no pixels"));
    }
    if size.width > COVER_MAX_SIDE || size.height > COVER_MAX_SIDE {
        return Err(refused("the image is larger than 12000 pixels on a side"));
    }
    let digest = Sha256::digest(bytes);
    Ok(CoverImage {
        format,
        width: u32::try_from(size.width).unwrap_or(u32::MAX),
        height: u32::try_from(size.height).unwrap_or(u32::MAX),
        sha256: digest.iter().map(|byte| format!("{byte:02x}")).collect(),
        byte_size,
    })
}

/// Nome de arquivo de capa válido: 64 dígitos hexadecimais minúsculos, um
/// ponto e uma extensão aceita. Nunca é um caminho.
pub fn parse_cover_file_name(name: &str) -> Option<CoverFormat> {
    let (hash, extension) = name.split_once('.')?;
    let valid_hash = hash.len() == 64
        && hash
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte));
    if valid_hash {
        CoverFormat::from_extension(extension)
    } else {
        None
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::error::ErrorCode;

    /// PNG mínimo válido de `width` x `height` (só o cabeçalho importa aqui).
    pub fn png(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
        bytes.extend_from_slice(&13u32.to_be_bytes());
        bytes.extend_from_slice(b"IHDR");
        bytes.extend_from_slice(&width.to_be_bytes());
        bytes.extend_from_slice(&height.to_be_bytes());
        bytes.extend_from_slice(&[8, 6, 0, 0, 0]);
        bytes.extend_from_slice(&[0, 0, 0, 0]);
        bytes
    }

    /// Cabeçalho de JPEG com um marcador SOF0 de `width` x `height`.
    pub fn jpeg(width: u16, height: u16) -> Vec<u8> {
        let mut bytes = vec![0xFF, 0xD8, 0xFF, 0xC0, 0x00, 0x11, 0x08];
        bytes.extend_from_slice(&height.to_be_bytes());
        bytes.extend_from_slice(&width.to_be_bytes());
        bytes.extend_from_slice(&[0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
        bytes.extend_from_slice(&[0xFF, 0xD9]);
        bytes
    }

    #[test]
    fn accepts_png_and_jpeg_with_their_dimensions() {
        let cover = inspect(&png(1600, 2400)).unwrap();
        assert_eq!(cover.format, CoverFormat::Png);
        assert_eq!((cover.width, cover.height), (1600, 2400));
        assert_eq!(cover.sha256.len(), 64);
        assert_eq!(cover.file_name(), format!("{}.png", cover.sha256));
        assert_eq!(
            parse_cover_file_name(&cover.file_name()),
            Some(CoverFormat::Png)
        );

        let photo = inspect(&jpeg(800, 1200)).unwrap();
        assert_eq!(photo.format, CoverFormat::Jpeg);
        assert_eq!((photo.width, photo.height), (800, 1200));
    }

    #[test]
    fn refuses_other_files_and_absurd_images() {
        let huge = vec![0u8; usize::try_from(COVER_MAX_BYTES).unwrap() + 1];
        for bytes in [
            b"GIF89a....".to_vec(),
            b"%PDF-1.7".to_vec(),
            Vec::new(),
            png(0, 100),
            png(20_000, 100),
            b"\x89PNG\r\n\x1a\n".to_vec(),
            huge,
        ] {
            assert_eq!(inspect(&bytes).unwrap_err().code(), ErrorCode::Validation);
        }
    }

    #[test]
    fn cover_file_names_are_never_paths() {
        let hash = "a".repeat(64);
        assert_eq!(
            parse_cover_file_name(&format!("{hash}.webp")),
            Some(CoverFormat::Webp)
        );
        for name in [
            format!("../{hash}.png"),
            format!("{hash}.gif"),
            format!("{}.png", "A".repeat(64)),
            format!("{hash}.png.exe"),
            "x.png".to_owned(),
            String::new(),
        ] {
            assert_eq!(parse_cover_file_name(&name), None, "{name}");
        }
    }
}
