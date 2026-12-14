//! Acervo de arquivos do projeto (FASE 2, etapa 2.6).
//!
//! Só entram os tipos da lista fechada (imagens, documentos, áudio), até
//! 50 MB. A extensão escolhe o tipo e o conteúdo precisa conferir com ele:
//! um programa renomeado para `.pdf` é recusado. O arquivo fica em `assets/`
//! com o nome pelo SHA-256, então o mesmo conteúdo é guardado uma vez só.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::domain::relationship::RelatedEntity;
use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};

pub const ASSET_MAX_BYTES: u64 = 50 * 1024 * 1024;
pub const ASSET_NAME_MAX_CHARS: usize = 255;
pub const ASSET_SOURCE_MAX_CHARS: usize = 500;
pub const ASSET_DESCRIPTION_MAX_CHARS: usize = 2_000;
pub const FOLDER_NAME_MAX_CHARS: usize = 80;
/// Arquivos por importação.
pub const IMPORT_MAX_FILES: usize = 100;
/// Lado máximo de uma imagem, em pixels.
pub const IMAGE_MAX_SIDE: usize = 20_000;

/// Os tipos aceitos no acervo.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FileType {
    Png,
    Jpeg,
    Webp,
    Pdf,
    Text,
    Markdown,
    Docx,
    Odt,
    Mp3,
    Ogg,
    Wav,
    M4a,
}

/// Como o arquivo se abre: imagens e áudio no Enredo; documentos no
/// programa padrão do sistema.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum AssetGroup {
    Image,
    Document,
    Audio,
}

impl FileType {
    pub const ALL: [Self; 12] = [
        Self::Png,
        Self::Jpeg,
        Self::Webp,
        Self::Pdf,
        Self::Text,
        Self::Markdown,
        Self::Docx,
        Self::Odt,
        Self::Mp3,
        Self::Ogg,
        Self::Wav,
        Self::M4a,
    ];

    pub fn extension(self) -> &'static str {
        match self {
            Self::Png => "png",
            Self::Jpeg => "jpg",
            Self::Webp => "webp",
            Self::Pdf => "pdf",
            Self::Text => "txt",
            Self::Markdown => "md",
            Self::Docx => "docx",
            Self::Odt => "odt",
            Self::Mp3 => "mp3",
            Self::Ogg => "ogg",
            Self::Wav => "wav",
            Self::M4a => "m4a",
        }
    }

    /// Extensões aceitas no seletor de arquivos (inclui `jpeg`).
    pub fn picker_extensions() -> Vec<&'static str> {
        let mut extensions: Vec<&'static str> =
            Self::ALL.iter().map(|kind| kind.extension()).collect();
        extensions.push("jpeg");
        extensions
    }

    pub fn mime(self) -> &'static str {
        match self {
            Self::Png => "image/png",
            Self::Jpeg => "image/jpeg",
            Self::Webp => "image/webp",
            Self::Pdf => "application/pdf",
            Self::Text => "text/plain",
            Self::Markdown => "text/markdown",
            Self::Docx => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            Self::Odt => "application/vnd.oasis.opendocument.text",
            Self::Mp3 => "audio/mpeg",
            Self::Ogg => "audio/ogg",
            Self::Wav => "audio/wav",
            Self::M4a => "audio/mp4",
        }
    }

    pub fn from_mime(mime: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.mime() == mime)
    }

    pub fn group(self) -> AssetGroup {
        match self {
            Self::Png | Self::Jpeg | Self::Webp => AssetGroup::Image,
            Self::Pdf | Self::Text | Self::Markdown | Self::Docx | Self::Odt => {
                AssetGroup::Document
            }
            Self::Mp3 | Self::Ogg | Self::Wav | Self::M4a => AssetGroup::Audio,
        }
    }

    /// O tipo pela extensão do nome, sem diferenciar maiúsculas.
    pub fn from_file_name(name: &str) -> Option<Self> {
        let (_, extension) = name.rsplit_once('.')?;
        match extension.to_ascii_lowercase().as_str() {
            "png" => Some(Self::Png),
            "jpg" | "jpeg" => Some(Self::Jpeg),
            "webp" => Some(Self::Webp),
            "pdf" => Some(Self::Pdf),
            "txt" => Some(Self::Text),
            "md" | "markdown" => Some(Self::Markdown),
            "docx" => Some(Self::Docx),
            "odt" => Some(Self::Odt),
            "mp3" => Some(Self::Mp3),
            "ogg" | "oga" => Some(Self::Ogg),
            "wav" => Some(Self::Wav),
            "m4a" => Some(Self::M4a),
            _ => None,
        }
    }

    /// O conteúdo confere com o tipo? Confere pela assinatura dos primeiros
    /// bytes; textos precisam ser UTF-8 sem bytes nulos.
    fn matches(self, bytes: &[u8]) -> bool {
        // Um executável do Windows nunca entra, com qualquer extensão.
        if bytes.starts_with(b"MZ") {
            return false;
        }
        let zip = bytes.starts_with(b"PK\x03\x04");
        let odt_mime = b"mimetypeapplication/vnd.oasis.opendocument.text";
        let head = &bytes[..bytes.len().min(128)];
        match self {
            Self::Png => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
            Self::Jpeg => bytes.starts_with(&[0xFF, 0xD8, 0xFF]),
            Self::Webp => bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
            Self::Pdf => bytes.starts_with(b"%PDF-"),
            Self::Text | Self::Markdown => {
                !bytes.contains(&0) && std::str::from_utf8(bytes).is_ok()
            }
            Self::Docx => zip && !contains(head, odt_mime),
            Self::Odt => zip && contains(head, odt_mime),
            Self::Mp3 => {
                bytes.starts_with(b"ID3")
                    || (bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] & 0xE0 == 0xE0)
            }
            Self::Ogg => bytes.starts_with(b"OggS"),
            Self::Wav => bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WAVE",
            Self::M4a => bytes.len() >= 8 && &bytes[4..8] == b"ftyp",
        }
    }
}

fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    haystack
        .windows(needle.len())
        .any(|window| window == needle)
}

/// Por que um arquivo não entrou no acervo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum RejectReason {
    /// Tipo fora da lista.
    Unsupported,
    /// Passa de 50 MB.
    TooLarge,
    /// O conteúdo não é do tipo que a extensão diz.
    Mismatch,
    /// Arquivo vazio, ilegível ou imagem sem cabeçalho válido.
    Unreadable,
}

/// Um arquivo conferido, pronto para ser guardado.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InspectedFile {
    pub kind: FileType,
    pub name: String,
    pub sha256: String,
    pub byte_size: u64,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

impl InspectedFile {
    /// Nome do arquivo na pasta `assets`.
    pub fn file_name(&self) -> String {
        format!("{}.{}", self.sha256, self.kind.extension())
    }
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// Nome para mostrar: o nome original, sem pastas e sem caracteres de
/// controle, cortado em 255 caracteres.
pub fn display_name(original: &str) -> String {
    let base = original
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(original)
        .chars()
        .filter(|character| !character.is_control())
        .collect::<String>();
    let trimmed = base.trim();
    trimmed.chars().take(ASSET_NAME_MAX_CHARS).collect()
}

/// Confere um arquivo pelo nome original e pelo conteúdo.
pub fn inspect_file(original_name: &str, bytes: &[u8]) -> Result<InspectedFile, RejectReason> {
    let kind = FileType::from_file_name(original_name).ok_or(RejectReason::Unsupported)?;
    let byte_size = u64::try_from(bytes.len()).unwrap_or(u64::MAX);
    if byte_size > ASSET_MAX_BYTES {
        return Err(RejectReason::TooLarge);
    }
    if bytes.is_empty() {
        return Err(RejectReason::Unreadable);
    }
    if !kind.matches(bytes) {
        return Err(RejectReason::Mismatch);
    }
    let (width, height) = if kind.group() == AssetGroup::Image {
        let size = imagesize::blob_size(bytes).map_err(|_| RejectReason::Unreadable)?;
        if size.width == 0
            || size.height == 0
            || size.width > IMAGE_MAX_SIDE
            || size.height > IMAGE_MAX_SIDE
        {
            return Err(RejectReason::Unreadable);
        }
        (
            Some(u32::try_from(size.width).unwrap_or(u32::MAX)),
            Some(u32::try_from(size.height).unwrap_or(u32::MAX)),
        )
    } else {
        (None, None)
    };
    let mut name = display_name(original_name);
    if name.is_empty() {
        name = format!("arquivo.{}", kind.extension());
    }
    Ok(InspectedFile {
        kind,
        name,
        sha256: sha256_hex(bytes),
        byte_size,
        width,
        height,
    })
}

/// Um arquivo do acervo.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct AssetSummary {
    pub id: String,
    pub name: String,
    pub mime: String,
    pub group: AssetGroup,
    /// Extensão do arquivo guardado (`png`, `pdf`…).
    pub extension: String,
    #[cfg_attr(feature = "ts-export", ts(type = "number"))]
    pub byte_size: u64,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub folder_id: Option<String>,
    pub tags: Vec<String>,
    /// De onde veio (um endereço, "foto minha"…), como o autor escreveu.
    pub source: String,
    pub description: String,
    pub created_at: String,
    pub updated_at: String,
}

/// Nome, origem, descrição e pasta de um arquivo.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct AssetFields {
    pub name: String,
    pub source: String,
    pub description: String,
    pub folder_id: Option<String>,
}

/// Uma nota, só com o necessário para uma lista ou um link.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NoteRef {
    pub id: String,
    pub title: String,
}

/// Um arquivo com onde ele é usado.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct AssetDetails {
    pub asset: AssetSummary,
    /// Fichas a que o arquivo está ligado.
    pub entities: Vec<RelatedEntity>,
    /// Notas em que ele está anexado.
    pub notes: Vec<NoteRef>,
    /// Fichas que usam a imagem como imagem principal ou num campo de imagem.
    pub image_of: Vec<RelatedEntity>,
    /// A imagem é a capa do projeto ou de um livro.
    pub used_as_cover: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct AssetFolder {
    pub id: String,
    pub name: String,
    pub position: u32,
    /// Arquivos fora da lixeira nesta pasta.
    pub asset_count: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct RejectedFile {
    pub name: String,
    pub reason: RejectReason,
}

/// Resultado de uma importação.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ImportReport {
    pub imported: Vec<AssetSummary>,
    /// Arquivos que já estavam no acervo (o mesmo conteúdo): nada foi copiado.
    pub duplicates: Vec<AssetSummary>,
    pub rejected: Vec<RejectedFile>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct AssetTrashItem {
    pub id: String,
    pub name: String,
    pub group: AssetGroup,
    pub deleted_at: String,
}

/// Notas e arquivos ligados a uma ficha.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EntityAttachments {
    pub entity_id: String,
    pub notes: Vec<NoteRef>,
    pub assets: Vec<AssetSummary>,
}

pub fn validated_fields(fields: &AssetFields) -> CoreResult<AssetFields> {
    let name = validated_text("name", &fields.name, ASSET_NAME_MAX_CHARS, false)?;
    if name.is_empty() {
        return Err(CoreError::Validation {
            field: "name",
            reason: String::from("is empty"),
        });
    }
    Ok(AssetFields {
        name,
        source: validated_text("source", &fields.source, ASSET_SOURCE_MAX_CHARS, false)?,
        description: validated_text(
            "description",
            &fields.description,
            ASSET_DESCRIPTION_MAX_CHARS,
            true,
        )?,
        folder_id: fields.folder_id.clone(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_each_type_by_extension_and_content() {
        let png = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x02\0\0\0\x03\x08\x02\0\0\0";
        let file = inspect_file("Mapa do Vale.PNG", png).expect("png");
        assert_eq!(file.kind, FileType::Png);
        assert_eq!((file.width, file.height), (Some(2), Some(3)));
        assert_eq!(file.name, "Mapa do Vale.PNG");
        assert_eq!(file.file_name(), format!("{}.png", sha256_hex(png)));

        assert_eq!(
            inspect_file("a.pdf", b"%PDF-1.7\n...").map(|f| f.kind),
            Ok(FileType::Pdf)
        );
        assert_eq!(
            inspect_file("notas.md", "# Título\n".as_bytes()).map(|f| f.kind),
            Ok(FileType::Markdown)
        );
        assert_eq!(
            inspect_file("tema.mp3", b"ID3\x04\0\0\0").map(|f| f.kind),
            Ok(FileType::Mp3)
        );
        assert_eq!(
            inspect_file("x.m4a", b"\0\0\0\x20ftypM4A ").map(|f| f.kind),
            Ok(FileType::M4a)
        );
        let odt = b"PK\x03\x04\x14\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\x08\0\0\0mimetypeapplication/vnd.oasis.opendocument.text";
        assert_eq!(
            inspect_file("c.odt", odt).map(|f| f.kind),
            Ok(FileType::Odt)
        );
        assert_eq!(inspect_file("c.docx", odt), Err(RejectReason::Mismatch));
        assert_eq!(
            inspect_file("c.docx", b"PK\x03\x04[Content_Types].xml").map(|f| f.kind),
            Ok(FileType::Docx)
        );
        assert_eq!(FileType::Docx.group(), AssetGroup::Document);
        assert_eq!(FileType::Ogg.group(), AssetGroup::Audio);
    }

    #[test]
    fn refuses_programs_unknown_types_and_wrong_content() {
        assert_eq!(
            inspect_file("jogo.exe", b"MZ\x90\0"),
            Err(RejectReason::Unsupported)
        );
        assert_eq!(
            inspect_file("leia.pdf", b"MZ\x90\0"),
            Err(RejectReason::Mismatch)
        );
        assert_eq!(
            inspect_file("texto.txt", b"MZ e mais"),
            Err(RejectReason::Mismatch)
        );
        assert_eq!(
            inspect_file("foto.jpg", b"%PDF-1.4"),
            Err(RejectReason::Mismatch)
        );
        assert_eq!(
            inspect_file("binario.txt", b"abc\0def"),
            Err(RejectReason::Mismatch)
        );
        assert_eq!(
            inspect_file("vazio.txt", b""),
            Err(RejectReason::Unreadable)
        );
        assert_eq!(
            inspect_file("sem-extensao", b"x"),
            Err(RejectReason::Unsupported)
        );
        assert_eq!(
            inspect_file("quebrada.png", b"\x89PNG\r\n\x1a\n"),
            Err(RejectReason::Unreadable)
        );
    }

    #[test]
    fn display_names_drop_folders_and_control_characters() {
        assert_eq!(display_name("C:\\fotos\\praia.jpg"), "praia.jpg");
        assert_eq!(display_name("/home/x/mapa\u{7}.png"), "mapa.png");
        assert_eq!(display_name(&"a".repeat(300)).chars().count(), 255);
    }
}
