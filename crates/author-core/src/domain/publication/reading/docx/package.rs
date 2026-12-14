//! Somente relações locais com destinos fixos. Nenhum modelo, macro ou
//! conteúdo remoto é importado do editor.
use super::{CoreError, CoreResult, Edition, LIMIT, R, W, Word, styles, xml};
use std::io::{Cursor, Write};
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

const REL: &str = "http://schemas.openxmlformats.org/package/2006/relationships";
const MIME: &str = "application/vnd.openxmlformats-officedocument.wordprocessingml";
const HEADER: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;

fn entry(zip: &mut ZipWriter<Cursor<Vec<u8>>>, name: &str, body: &[u8]) -> CoreResult<()> {
    let png = name.ends_with(".png");
    let method = if png {
        CompressionMethod::Stored
    } else {
        CompressionMethod::Deflated
    };
    zip.start_file(
        name,
        SimpleFileOptions::default().compression_method(method),
    )
    .map_err(|_| CoreError::PublicationContent)?;
    if !png {
        zip.write_all(HEADER.as_bytes())
            .map_err(|_| CoreError::PublicationContent)?;
    }
    zip.write_all(body)
        .map_err(|_| CoreError::PublicationContent)
}

pub(super) fn write(
    book: &Edition,
    word: Word,
    language: &str,
    png: Option<&[u8]>,
) -> CoreResult<Vec<u8>> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let layout = &book.layout;
    let mut types = format!(
        r#"<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="{MIME}.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="{MIME}.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="{MIME}.numbering+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>"#
    );
    let root = format!(
        r#"<Relationships xmlns="{REL}"><Relationship Id="rDoc" Type="{R}/officeDocument" Target="word/document.xml"/>
<Relationship Id="rMeta" Type="{REL}/metadata/core-properties" Target="docProps/core.xml"/></Relationships>"#
    );
    let mut rels = format!(
        r#"<Relationships xmlns="{REL}">
<Relationship Id="rStyles" Type="{R}/styles" Target="styles.xml"/>
<Relationship Id="rLists" Type="{R}/numbering" Target="numbering.xml"/>"#
    );
    if let Some(data) = png {
        types.push_str(r#"<Default Extension="png" ContentType="image/png"/>"#);
        rels.push_str(&format!(
            r#"<Relationship Id="rCover" Type="{R}/image" Target="media/cover.png"/>"#
        ));
        entry(&mut zip, "word/media/cover.png", data)?;
    }
    if layout.page_numbering.enabled {
        types.push_str(&format!(
            r#"<Override PartName="/word/footer1.xml" ContentType="{MIME}.footer+xml"/>"#
        ));
        rels.push_str(&format!(
            r#"<Relationship Id="rFooter" Type="{R}/footer" Target="footer1.xml"/>"#
        ));
        let footer = format!(
            r#"<w:ftr xmlns:w="{W}"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:fldSimple w:instr=" PAGE "><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>"#
        );
        entry(&mut zip, "word/footer1.xml", footer.as_bytes())?;
    }
    types.push_str("</Types>");
    rels.push_str("</Relationships>");
    let meta = format!(
        r#"<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>{}</dc:title><dc:creator>{}</dc:creator><dc:language>{language}</dc:language></cp:coreProperties>"#,
        xml(&book.book_title)?,
        xml(&book.author)?
    );
    let document = format!(
        r#"<w:document xmlns:w="{W}" xmlns:r="{R}"><w:body>{}{}</w:body></w:document>"#,
        word.body,
        styles::section(layout)
    );
    entry(&mut zip, "[Content_Types].xml", types.as_bytes())?;
    entry(&mut zip, "_rels/.rels", root.as_bytes())?;
    entry(&mut zip, "docProps/core.xml", meta.as_bytes())?;
    entry(&mut zip, "word/_rels/document.xml.rels", rels.as_bytes())?;
    entry(
        &mut zip,
        "word/styles.xml",
        styles::styles(layout, language).as_bytes(),
    )?;
    entry(&mut zip, "word/numbering.xml", word.lists.xml().as_bytes())?;
    entry(&mut zip, "word/document.xml", document.as_bytes())?;
    let bytes = zip
        .finish()
        .map_err(|_| CoreError::PublicationContent)?
        .into_inner();
    if bytes.len() > LIMIT {
        return Err(CoreError::PublicationContent);
    }
    Ok(bytes)
}
