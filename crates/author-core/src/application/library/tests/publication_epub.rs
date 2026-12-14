use super::publication::{paragraph, setup};
use super::*;
use crate::domain::manuscript::{NewNode, NodeDetails, NodeKind};
use crate::domain::publication::{
    ChapterRange, CoverSpec, EditorialElement, EditorialElementKind, EpubOptions,
    PublicationEditionInput,
};
use serde_json::json;
use std::fs;
use std::io::{Cursor, Read};
use zip::{CompressionMethod, ZipArchive};

fn digital() -> EpubOptions {
    EpubOptions {
        language: "pt-BR".into(),
        cover_description: None,
    }
}

fn text_files(bytes: &[u8]) -> std::collections::HashMap<String, String> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut files = std::collections::HashMap::new();
    for i in 0..archive.len() {
        let mut item = archive.by_index(i).unwrap();
        if i == 0 {
            assert_eq!(item.name().unwrap(), "mimetype");
            assert_eq!(item.compression(), CompressionMethod::Stored);
            assert_eq!(item.data_start(), Some(38));
        }
        if !item.name().unwrap().ends_with(".png") {
            let mut s = String::new();
            item.read_to_string(&mut s).unwrap();
            assert!(files.insert(item.name().unwrap().to_string(), s).is_none());
        }
    }
    assert_eq!(files["mimetype"], "application/epub+zip");
    files
}

#[tokio::test]
async fn epub_preserves_editor_structure_and_isolates_selected_text() {
    let (fixture, id, first, mut opts) = setup().await;
    let lib = &fixture.library;
    let ms = lib.manuscript(&id).await.unwrap();
    let mut doc: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../tests/fixtures/editor-all-features.json"
    ))
    .unwrap();
    doc["content"].as_array_mut().unwrap().push(json!({"type":"paragraph","content":[
        {"type":"text","text":"— Duas  vozes & <script> 'água' 🪐 a\u{301}","marks":[{"type":"comment","attrs":{"id":"652e5d26-3122-48d5-8ba2-897b55cd54d3"}}]}
    ]}));
    ms.save_document(&first, 1, &doc).await.unwrap();
    ms.update_node(
        &first,
        NodeDetails {
            title: "O retorno & <ilha>".into(),
            summary: "SEGREDO-SINOPSE".into(),
        },
    )
    .await
    .unwrap();
    let new = |kind, parent_id, title: &str| NewNode {
        kind,
        parent_id,
        title: title.into(),
    };
    let part = ms
        .create_node(&opts.book_id, new(NodeKind::Part, None, "Parte II"))
        .await
        .unwrap();
    let chapter = ms
        .create_node(
            &opts.book_id,
            new(
                NodeKind::Chapter,
                Some(part.id.clone()),
                "O retorno & <ilha>",
            ),
        )
        .await
        .unwrap();
    for text in ["Atravessou a ponte.", "O fim."] {
        let scene = ms
            .create_node(
                &opts.book_id,
                new(NodeKind::Scene, Some(chapter.id.clone()), "SEGREDO-CENA"),
            )
            .await
            .unwrap();
        ms.save_document(&scene.id, 0, &paragraph(text))
            .await
            .unwrap();
    }
    let trash = ms
        .create_node(
            &opts.book_id,
            new(NodeKind::Chapter, None, "SEGREDO-LIXEIRA"),
        )
        .await
        .unwrap();
    ms.save_document(&trash.id, 0, &paragraph("SEGREDO-REMOVIDO"))
        .await
        .unwrap();
    ms.delete_node(&trash.id).await.unwrap();
    opts.opening = Some(vec![
        EditorialElement::new(EditorialElementKind::Toc, true),
        EditorialElement::new(EditorialElementKind::Dedication, true),
    ]);
    let (preview, proof) = lib.prepare_epub(&id, &opts, digital()).await.unwrap();
    assert!(preview.can_export);
    assert_eq!(
        preview.empty_elements,
        vec![EditorialElementKind::Dedication]
    );
    let proof = proof.unwrap();
    let files = text_files(proof.bytes());
    let nav = &files["EPUB/nav.xhtml"];
    assert!(nav.contains("Parte II</a><ol><li>"));
    assert_eq!(nav.matches("O retorno &amp; &lt;ilha&gt;").count(), 2);
    assert_eq!(files["EPUB/book.opf"].matches("idref=\"nav\"").count(), 1);
    assert_eq!(
        files["EPUB/toc.ncx"]
            .matches("O retorno &amp; &lt;ilha&gt;")
            .count(),
        2
    );
    for item in &preview.spine {
        assert!(files[&format!("EPUB/{}", item.file)].contains(&item.body));
    }
    let full = files.into_values().collect::<String>();
    for yes in [
        "<strong>",
        "<em>",
        "<u>",
        "<h2>",
        "<h3>",
        "<h4>",
        "<br/>",
        "<blockquote>",
        "<ul>",
        "<ol start=\"3\"",
        "<li>",
        "* * *",
        "Duas  vozes &amp; &lt;script&gt; &apos;água&apos; 🪐 a\u{301}",
        "<dc:language>pt-BR</dc:language>",
    ] {
        assert!(full.contains(yes), "{yes}");
    }
    for no in [
        "<script>",
        "SEGREDO-",
        "652e5d26",
        "— O mar está azul.",
        &first,
        &chapter.id,
        &id,
    ] {
        assert!(!full.contains(no), "{no}");
    }
    assert_eq!(full.matches("Atravessou a ponte.").count(), 1);
    opts.chapters = Some(ChapterRange {
        first: chapter.id.clone(),
        last: chapter.id,
    });
    opts.opening = None;
    let (preview, proof) = lib.prepare_epub(&id, &opts, digital()).await.unwrap();
    assert_eq!(preview.spine.len(), 1);
    assert_eq!(preview.spine[0].level, 0);
    assert_eq!(preview.omitted_chapters, 1);
    let excerpt = text_files(proof.unwrap().bytes())
        .into_values()
        .collect::<String>();
    assert!(excerpt.contains("O fim."));
    assert!(!excerpt.contains("Parte II") && !excerpt.contains("Duas  vozes"));
    assert!(!excerpt.contains("idref=\"nav\""));
}

#[tokio::test]
async fn epub_requires_a_current_proof_and_preserves_existing_files() {
    let (fixture, id, node, opts) = setup().await;
    let lib = &fixture.library;
    let (_, proof) = lib.prepare_epub(&id, &opts, digital()).await.unwrap();
    let proof = proof.unwrap();
    let path = fixture.dir.path().join("Edição & revisão.EPUB");
    let dest = || PublicationTarget::selected_epub(&path).unwrap();
    assert!(
        lib.export_proof(&id, &opts, &proof, dest(), false, || false)
            .await
            .unwrap()
    );
    assert_eq!(fs::read(&path).unwrap(), proof.bytes());
    let stale = dest();
    fs::write(&path, "original").unwrap();
    assert!(
        lib.export_proof(&id, &opts, &proof, stale, true, || false)
            .await
            .is_err()
    );
    let count = fs::read_dir(fixture.dir.path()).unwrap().count();
    let calls = std::cell::Cell::new(0);
    assert!(
        !lib.export_proof(&id, &opts, &proof, dest(), true, || {
            calls.set(calls.get() + 1);
            calls.get() == 3
        })
        .await
        .unwrap()
    );
    assert!(
        !lib.export_proof(&id, &opts, &proof, dest(), false, || false)
            .await
            .unwrap()
    );
    let wrong = PublicationTarget::selected_pdf(&path.with_extension("pdf")).unwrap();
    assert!(
        lib.export_proof(&id, &opts, &proof, wrong, false, || false)
            .await
            .is_err()
    );
    let protected =
        PublicationTarget::selected_epub(&lib.library_dir().join("interno.epub")).unwrap();
    assert!(
        lib.export_proof(&id, &opts, &proof, protected, false, || false)
            .await
            .is_err()
    );
    let ms = lib.manuscript(&id).await.unwrap();
    ms.save_document(&node, 1, &crate::domain::document::empty_content())
        .await
        .unwrap();
    assert!(
        lib.export_proof(&id, &opts, &proof, dest(), true, || false)
            .await
            .is_err()
    );
    let (empty, none) = lib.prepare_epub(&id, &opts, digital()).await.unwrap();
    assert!(!empty.can_export && none.is_none());
    assert_eq!(fs::read_to_string(&path).unwrap(), "original");
    assert_eq!(fs::read_dir(fixture.dir.path()).unwrap().count(), count);
    ms.save_document(&node, 2, &paragraph("a\u{1}b"))
        .await
        .unwrap();
    assert!(lib.prepare_epub(&id, &opts, digital()).await.is_err());
}

#[tokio::test]
async fn epub_only_publishes_the_front_and_rechecks_its_image() {
    use crate::application::files::IncomingFile;
    use sha2::Digest;
    let (f, id, _, opts) = setup().await;
    let lib = &f.library;
    let original = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../src-tauri/icons/32x32.png"
    ));
    let files = lib.files(&id).await.unwrap();
    let report = files
        .import(
            vec![IncomingFile::Bytes {
                name: "SEGREDO-NOME.png".into(),
                bytes: Ok(original.to_vec()),
            }],
            None,
        )
        .await
        .unwrap();
    let asset = report.imported[0].id.clone();
    let image = f
        .folder_of(&id)
        .await
        .join(ASSETS_DIR)
        .join(format!("{:x}.png", sha2::Sha256::digest(original)));
    let ed = lib.publication_edition(&id, &opts.book_id).await.unwrap();
    let cover:CoverSpec=serde_json::from_value(json!({
        "width":148,"height":210,"measures":null,
        "front":{"background":"#162738","ink":"#fafafa","crop":{"assetId":asset,"zoom":1.2,"x":50,"y":40,"dim":20},
            "labels":[{"text":"O mar","points":20,"top":20,"bold":true,"centered":true}]},
        "back":{"background":"#fffaff","ink":"#222222","crop":null,
            "labels":[{"text":"SEGREDO-VERSO","points":15,"top":30,"bold":false,"centered":true}]}
    })).unwrap();
    let mut texts = ed.texts;
    texts.credits = "SEGREDO-CRÉDITOS".into();
    lib.save_publication_edition(
        &id,
        &opts.book_id,
        PublicationEditionInput {
            template: ed.template,
            author: "João & Maria".into(),
            scene_titles: false,
            cover_asset_id: Some(asset.clone()),
            cover: Some(cover),
            layout: ed.layout,
            opening: ed.opening,
            closing: ed.closing,
            texts,
        },
    )
    .await
    .unwrap();
    let mut config = EpubOptions {
        language: "pt-PT".into(),
        cover_description: Some(String::new()),
    };
    assert!(lib.prepare_epub(&id, &opts, config.clone()).await.is_err());
    config.cover_description = Some("Pena <dourada> & céu.".into());
    let (preview, proof) = lib.prepare_epub(&id, &opts, config.clone()).await.unwrap();
    let proof = proof.unwrap();
    let files = text_files(proof.bytes());
    assert!(
        files["EPUB/cover.xhtml"]
            .contains("alt=\"Capa de O mar. Pena &lt;dourada&gt; &amp; céu.\"")
    );
    assert!(files["EPUB/book.opf"].contains("<dc:creator>João &amp; Maria</dc:creator>"));
    assert!(files["EPUB/book.opf"].contains("properties=\"cover-image\""));
    assert!(files["EPUB/cover.xhtml"].contains("xml:lang=\"pt-PT\""));
    assert!(
        files
            .values()
            .all(|t| !t.contains("SEGREDO-") && !t.contains(&asset))
    );
    let mut zip = ZipArchive::new(Cursor::new(proof.bytes())).unwrap();
    let mut art = Vec::new();
    zip.by_name("EPUB/cover.png")
        .unwrap()
        .read_to_end(&mut art)
        .unwrap();
    use base64::{Engine, engine::general_purpose::STANDARD};
    assert_eq!(STANDARD.decode(preview.cover_png.unwrap()).unwrap(), art);
    assert_eq!(imagesize::blob_size(&art).unwrap().height, 1920);
    assert_eq!(fs::read(&image).unwrap(), original);
    fs::write(&image, b"alterada").unwrap();
    let dest = f.dir.path().join("livro.epub");
    assert!(
        lib.export_proof(
            &id,
            &opts,
            &proof,
            PublicationTarget::selected_epub(&dest).unwrap(),
            false,
            || false
        )
        .await
        .is_err()
    );
    assert!(!dest.exists());
    assert!(lib.prepare_epub(&id, &opts, config).await.is_err());
    let (no_front, proof) = lib.prepare_epub(&id, &opts, digital()).await.unwrap();
    assert!(no_front.cover_png.is_none());
    assert!(!text_files(proof.unwrap().bytes())["EPUB/book.opf"].contains("cover-image"));
}
