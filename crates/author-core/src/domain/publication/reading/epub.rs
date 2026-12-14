//! EPUB 3 redistribuível. Nomes de arquivo internos são sequenciais, nunca
//! caminhos, identificadores da biblioteca ou títulos escolhidos pelo usuário.
use super::{CoreError, CoreResult, Edition, LIMIT, ReadingSection, xml};
use crate::domain::timestamp::now_iso_utc;
use std::io::{Cursor, Write};
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

const CONTAINER: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>"#;

const STYLE: &str = r#"body { margin: 5%; line-height: 1.5; overflow-wrap: break-word; }
h1, h2, h3, h4, h5 { line-height: 1.2; break-after: avoid; }
p { margin: 0; white-space: pre-wrap; }
p + p { text-indent: 1.25em; }
blockquote { margin: 1em 1.5em; }
li > p { text-indent: 0; }
.break { text-align: center; margin: 1.4em 0; }
.cover { text-align: center; }
.cover img { width: 100%; max-width: 100%; height: auto; }
nav ol { list-style-type: none; padding-left: 1em; }
nav li { margin: .45em 0; }"#;

// O índice NCX oferece os mesmos destinos a leitores com navegação EPUB 2.
fn navigation(
    spine: &[ReadingSection],
    title: &str,
    id: uuid::Uuid,
) -> CoreResult<(String, String)> {
    let mut nav = String::from(r#"<nav epub:type="toc" id="toc"><h1>Sumário</h1><ol>"#);
    let mut ncx = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="urn:uuid:{id}"/></head>
<docTitle><text>{title}</text></docTitle><navMap>"#
    );
    let mut depth = 0;
    for (i, item) in spine.iter().filter(|p| p.file != "nav.xhtml").enumerate() {
        if i > 0 {
            match item.level.cmp(&depth) {
                std::cmp::Ordering::Greater => nav.push_str("<ol>"),
                std::cmp::Ordering::Equal => {
                    nav.push_str("</li>");
                    ncx.push_str("</navPoint>");
                }
                std::cmp::Ordering::Less => {
                    nav.push_str("</li></ol></li>");
                    ncx.push_str("</navPoint></navPoint>");
                }
            }
        }
        depth = item.level;
        let name = xml(&item.title)?;
        let file = &item.file;
        nav.push_str(&format!(r#"<li><a href="{file}">{name}</a>"#));
        ncx.push_str(&format!(
            r#"<navPoint id="n{i}"><navLabel><text>{name}</text></navLabel><content src="{file}"/>"#
        ));
    }
    if depth > 0 {
        nav.push_str("</li></ol>");
        ncx.push_str("</navPoint>");
    }
    nav.push_str("</li></ol></nav>");
    ncx.push_str("</navPoint></navMap></ncx>");
    Ok((nav, ncx))
}

fn xhtml(title: &str, body: &str, lang: &str) -> CoreResult<String> {
    let title = xml(title)?;
    Ok(format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="{lang}" xml:lang="{lang}">
<head><title>{title}</title><link rel="stylesheet" type="text/css" href="book.css"/></head>
<body>{body}</body></html>"#
    ))
}

fn entry(zip: &mut ZipWriter<Cursor<Vec<u8>>>, path: &str, data: &[u8]) -> CoreResult<()> {
    let method = if path == "mimetype" || path.ends_with(".png") {
        CompressionMethod::Stored
    } else {
        CompressionMethod::Deflated
    };
    zip.start_file(
        path,
        SimpleFileOptions::default().compression_method(method),
    )
    .map_err(|_| CoreError::PublicationContent)?;
    zip.write_all(data)
        .map_err(|_| CoreError::PublicationContent)
}

pub(super) fn build(
    book: &Edition,
    spine: &mut [ReadingSection],
    lang: &str,
    cover: Option<&[u8]>,
) -> CoreResult<Vec<u8>> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    entry(&mut zip, "mimetype", b"application/epub+zip")?;
    entry(&mut zip, "META-INF/container.xml", CONTAINER.as_bytes())?;
    entry(&mut zip, "EPUB/book.css", STYLE.as_bytes())?;
    let mut manifest = String::from(
        r#"<item id="style" href="book.css" media-type="text/css"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>"#,
    );
    if let Some(png) = cover {
        entry(&mut zip, "EPUB/cover.png", png)?;
        manifest.push_str(
            r#"<item id="art" href="cover.png" media-type="image/png" properties="cover-image"/>"#,
        );
    }
    let id = uuid::Uuid::now_v7();
    let title = xml(&book.book_title)?;
    let (nav, ncx) = navigation(spine, &title, id)?;
    entry(&mut zip, "EPUB/toc.ncx", ncx.as_bytes())?;
    entry(
        &mut zip,
        "EPUB/nav.xhtml",
        xhtml("Sumário", &nav, lang)?.as_bytes(),
    )?;
    let mut order = String::new();
    for (index, item) in spine.iter_mut().enumerate() {
        if item.file == "nav.xhtml" {
            item.body.clone_from(&nav);
            order.push_str(r#"<itemref idref="nav"/>"#);
        } else {
            let file = &item.file;
            let content = xhtml(&item.title, &item.body, lang)?;
            entry(&mut zip, &format!("EPUB/{file}"), content.as_bytes())?;
            manifest.push_str(&format!(
                r#"<item id="s{index}" href="{file}" media-type="application/xhtml+xml"/>"#
            ));
            order.push_str(&format!(r#"<itemref idref="s{index}"/>"#));
        }
    }
    let date = now_iso_utc();
    let modified = &date[..19];
    let author = if book.author.is_empty() {
        String::new()
    } else {
        format!("<dc:creator>{}</dc:creator>", xml(&book.author)?)
    };
    let opf = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="{lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:{id}</dc:identifier>
<dc:title>{title}</dc:title>{author}<dc:language>{lang}</dc:language>
<meta property="dcterms:modified">{modified}Z</meta>
</metadata><manifest>{manifest}</manifest><spine toc="ncx">{order}</spine></package>"#
    );
    entry(&mut zip, "EPUB/book.opf", opf.as_bytes())?;
    let bytes = zip
        .finish()
        .map_err(|_| CoreError::PublicationContent)?
        .into_inner();
    if bytes.len() > LIMIT || title.trim().is_empty() {
        return Err(CoreError::PublicationContent);
    }
    Ok(bytes)
}
