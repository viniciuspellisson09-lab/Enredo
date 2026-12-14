use super::*;
use crate::domain::backup::BackupCheck;
use crate::domain::manuscript::{NewNode, NodeDetails, NodeKind};
use crate::domain::publication::{
    ChapterRange, EditorialElement, EditorialElementKind, PublicationEditionInput,
    PublicationOptions, PublicationTemplate,
};
use serde_json::json;
use std::fs;

pub(super) async fn setup() -> (Fixture, String, String, PublicationOptions) {
    let fixture = Fixture::new().await;
    let id = fixture.create("Publicação").await.id;
    let node = write_scene(&fixture.library, &id, "Capítulo", "— O mar está azul.").await;
    let ms = fixture.library.manuscript(&id).await.unwrap();
    let book_id = ms.books().await.unwrap().remove(0).id;
    (
        fixture,
        id,
        node,
        PublicationOptions {
            book_id,
            chapters: None,
            scene_titles: false,
            opening: None,
            closing: None,
        },
    )
}

pub(super) fn paragraph(text: &str) -> serde_json::Value {
    json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":text}]}]})
}

#[tokio::test]
async fn converted_chapter_is_exported_once_and_scope_excludes_private_text() {
    let (f, id, node, mut opts) = setup().await;
    let lib = &f.library;
    let ms = lib.manuscript(&id).await.unwrap();
    let new = |kind, parent_id, title: &str| NewNode {
        kind,
        parent_id,
        title: title.into(),
    };
    // A primeira cena herda o documento do capítulo, inclusive a revisão.
    ms.create_node(
        &opts.book_id,
        new(NodeKind::Scene, Some(node.clone()), "Primeira"),
    )
    .await
    .unwrap();
    let scene = ms
        .create_node(
            &opts.book_id,
            new(NodeKind::Scene, Some(node.clone()), "Título privado"),
        )
        .await
        .unwrap();
    ms.save_document(&scene.id, 0, &paragraph("Outra cena."))
        .await
        .unwrap();
    ms.update_node(
        &node,
        NodeDetails {
            title: "Capítulo".into(),
            summary: "Sinopse privada".into(),
        },
    )
    .await
    .unwrap();
    let part = ms
        .create_node(&opts.book_id, new(NodeKind::Part, None, "Parte II"))
        .await
        .unwrap();
    let chapter = ms
        .create_node(
            &opts.book_id,
            new(NodeKind::Chapter, Some(part.id.clone()), "Capítulo"),
        )
        .await
        .unwrap();
    let marked = json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Amanhã…","marks":[{"type":"comment","attrs":{"id":"652e5d26-3122-48d5-8ba2-897b55cd54d3"}}]}]}]});
    ms.save_document(&chapter.id, 0, &marked).await.unwrap();
    let removed = ms
        .create_node(&opts.book_id, new(NodeKind::Chapter, None, "Removido"))
        .await
        .unwrap();
    ms.save_document(&removed.id, 0, &paragraph("Lixeira privada"))
        .await
        .unwrap();
    ms.delete_node(&removed.id).await.unwrap();
    let full = lib.publication_preview(&id, &opts).await.unwrap();
    assert_eq!(
        full.text,
        "Livro\n\nCapítulo\n\n— O mar está azul.\n\n* * *\n\nOutra cena.\n\nParte II\n\nCapítulo\n\nAmanhã…\n"
    );
    assert_eq!(full.omitted_chapters, 0);
    assert!(full.sections.iter().all(|s| !s.empty));
    opts.scene_titles = true;
    let titled = lib.publication_preview(&id, &opts).await.unwrap();
    assert!(titled.text.contains("Título privado"));
    assert_ne!(full.review_id, titled.review_id);
    opts.chapters = Some(ChapterRange {
        first: chapter.id.clone(),
        last: chapter.id.clone(),
    });
    let excerpt = lib.publication_preview(&id, &opts).await.unwrap();
    assert_eq!(excerpt.text, "Capítulo\n\nAmanhã…\n");
    assert_eq!(excerpt.omitted_chapters, 1);
    for bad in [node, removed.id, part.id] {
        opts.chapters = Some(ChapterRange {
            first: chapter.id.clone(),
            last: bad,
        });
        assert!(lib.publication_preview(&id, &opts).await.is_err());
    }
}

#[tokio::test]
async fn exact_utf8_cancel_replace_and_changed_destination() {
    let (f, id, _, opts) = setup().await;
    let lib = &f.library;
    let preview = lib.publication_preview(&id, &opts).await.unwrap();
    let path = f.dir.path().join("Edição final.txt");
    let target = || PublicationTarget::selected(&path).unwrap();
    assert!(
        lib.export_txt(&id, &opts, &preview.review_id, target(), false, || false)
            .await
            .unwrap()
    );
    assert_eq!(fs::read(&path).unwrap(), preview.text.as_bytes());
    fs::write(&path, "original").unwrap();
    let before = fs::read_dir(f.dir.path()).unwrap().count();
    assert!(
        !lib.export_txt(&id, &opts, &preview.review_id, target(), false, || false)
            .await
            .unwrap()
    );
    let calls = std::cell::Cell::new(0);
    assert!(
        !lib.export_txt(&id, &opts, &preview.review_id, target(), true, || {
            calls.set(calls.get() + 1);
            calls.get() == 3
        })
        .await
        .unwrap()
    );
    assert_eq!(fs::read_to_string(&path).unwrap(), "original");
    assert_eq!(fs::read_dir(f.dir.path()).unwrap().count(), before);
    let selected = target();
    let modified = fs::metadata(&path).unwrap().modified().unwrap();
    fs::write(&path, "alterado").unwrap();
    fs::File::options()
        .write(true)
        .open(&path)
        .unwrap()
        .set_modified(modified)
        .unwrap();
    assert!(
        lib.export_txt(&id, &opts, &preview.review_id, selected, true, || false)
            .await
            .is_err()
    );
    assert_eq!(fs::read_to_string(&path).unwrap(), "alterado");
    assert!(
        lib.export_txt(&id, &opts, &preview.review_id, target(), true, || false)
            .await
            .unwrap()
    );
    assert_eq!(fs::read_to_string(&path).unwrap(), preview.text);
}

#[tokio::test]
async fn revision_scope_and_session_are_rechecked_even_for_equal_text() {
    let (f, id, node, mut opts) = setup().await;
    let lib = &f.library;
    let preview = lib.publication_preview(&id, &opts).await.unwrap();
    let path = f.dir.path().join("livro.txt");
    fs::write(&path, "original").unwrap();
    let dest = || PublicationTarget::selected(&path).unwrap();
    opts.scene_titles = true;
    assert!(
        lib.export_txt(&id, &opts, &preview.review_id, dest(), true, || false)
            .await
            .is_err()
    );
    opts.scene_titles = false;
    let ms = lib.manuscript(&id).await.unwrap();
    ms.save_document(&node, 1, &paragraph("Agora"))
        .await
        .unwrap();
    ms.save_document(&node, 2, &paragraph("— O mar está azul."))
        .await
        .unwrap();
    let same = lib.publication_preview(&id, &opts).await.unwrap();
    assert_eq!(same.text, preview.text);
    assert!(
        lib.export_txt(&id, &opts, &preview.review_id, dest(), true, || false)
            .await
            .is_err()
    );
    lib.close_project().await;
    lib.open(&id).await.unwrap();
    assert!(
        lib.export_txt(&id, &opts, &same.review_id, dest(), true, || false)
            .await
            .is_err()
    );
    assert_eq!(fs::read_to_string(&path).unwrap(), "original");
}

#[tokio::test]
async fn empty_books_and_protected_or_unwritable_files_are_refused() {
    let (f, id, node, opts) = setup().await;
    let lib = &f.library;
    let preview = lib.publication_preview(&id, &opts).await.unwrap();
    let backup = lib.backup_policy().await.dir;
    fs::create_dir_all(&backup).unwrap();
    for root in [lib.library_dir(), &backup] {
        let path = root.join("livro.txt");
        let dest = PublicationTarget::selected(&path).unwrap();
        assert!(
            lib.export_txt(&id, &opts, &preview.review_id, dest, false, || false)
                .await
                .is_err()
        );
        assert!(!path.exists());
    }
    let dest = f.dir.path().join("documento.txt");
    fs::write(&dest, "protegido").unwrap();
    let mut permissions = fs::metadata(&dest).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&dest, permissions).unwrap();
    assert!(PublicationTarget::selected(&dest).is_err());
    assert!(PublicationTarget::selected(&f.dir.path().join("banco.db")).is_err());
    let ms = lib.manuscript(&id).await.unwrap();
    ms.save_document(&node, 1, &crate::domain::document::empty_content())
        .await
        .unwrap();
    let empty = lib.publication_preview(&id, &opts).await.unwrap();
    assert!(!empty.can_export && empty.sections[0].empty);
    let dest = PublicationTarget::selected(&f.dir.path().join("vazio.txt")).unwrap();
    assert!(
        lib.export_txt(&id, &opts, &empty.review_id, dest, false, || false)
            .await
            .is_err()
    );
}

#[cfg(windows)]
#[tokio::test]
async fn exclusive_lock_preserves_existing_file() {
    use std::os::windows::fs::OpenOptionsExt;
    let (f, id, _, opts) = setup().await;
    let preview = f.library.publication_preview(&id, &opts).await.unwrap();
    let path = f.dir.path().join("Edição.txt");
    fs::write(&path, "original").unwrap();
    let dest = PublicationTarget::selected(&path).unwrap();
    let lock = fs::File::options()
        .read(true)
        .share_mode(0)
        .open(&path)
        .unwrap();
    assert!(
        f.library
            .export_txt(&id, &opts, &preview.review_id, dest, true, || false)
            .await
            .is_err()
    );
    drop(lock);
    assert_eq!(fs::read_to_string(path).unwrap(), "original");
}

#[tokio::test]
async fn edition_persists_across_reopen_and_backup_restore() {
    let (f, id, _, opts) = setup().await;
    let lib = &f.library;
    let mut edition = lib.publication_edition(&id, &opts.book_id).await.unwrap();
    assert_eq!(edition.template, PublicationTemplate::Novel);
    assert!(edition.author.is_empty());

    edition.apply_template(PublicationTemplate::Critique);
    edition.author = "Marina Campos".into();
    edition.opening = vec![
        EditorialElement::new(EditorialElementKind::TitlePage, true),
        EditorialElement::new(EditorialElementKind::Dedication, true),
        EditorialElement::new(EditorialElementKind::Credits, true),
        EditorialElement::new(EditorialElementKind::Toc, true),
        EditorialElement::new(EditorialElementKind::Epigraph, false),
        EditorialElement::new(EditorialElementKind::Preface, false),
    ];
    edition.closing = vec![
        EditorialElement::new(EditorialElementKind::Biography, true),
        EditorialElement::new(EditorialElementKind::Acknowledgments, true),
    ];
    edition.texts.dedication = "Para quem lê à noite.".into();
    edition.texts.credits = "Primeira edição, 2026.".into();
    edition.texts.acknowledgments = "Agradecimentos à revisão.".into();
    edition.texts.biography = "Autora de ficção.".into();

    let saved = lib
        .save_publication_edition(
            &id,
            &opts.book_id,
            PublicationEditionInput {
                template: edition.template,
                author: edition.author.clone(),
                scene_titles: edition.scene_titles,
                cover_asset_id: None,
                cover: None,
                opening: edition.opening.clone(),
                closing: edition.closing.clone(),
                texts: edition.texts.clone(),
                layout: edition.layout.clone(),
            },
        )
        .await
        .unwrap();
    assert_eq!(saved.author, "Marina Campos");

    lib.close_project().await;
    lib.open(&id).await.unwrap();
    let reopened = lib.publication_edition(&id, &opts.book_id).await.unwrap();
    assert_eq!(reopened, saved);

    let backup = lib.create_backup(&id).await.unwrap();
    let BackupCheck::Valid { token, .. } = lib.check_backup(&backup.file_name).await.unwrap()
    else {
        panic!("expected valid backup");
    };
    let restored = lib.restore_backup(&token, "Restaurado").await.unwrap();
    lib.open(&restored.id).await.unwrap();
    let restored_edition = lib
        .publication_edition(&restored.id, &opts.book_id)
        .await
        .unwrap();
    assert_eq!(restored_edition, saved);
}

#[tokio::test]
async fn switching_template_keeps_dedication_and_credits_and_invalidates_review() {
    let (f, id, _, opts) = setup().await;
    let lib = &f.library;
    let mut edition = lib.publication_edition(&id, &opts.book_id).await.unwrap();
    edition.author = "Lia".into();
    edition.texts.dedication = "Para a ilha.".into();
    edition.texts.credits = "Direitos reservados.".into();
    for item in &mut edition.opening {
        if matches!(
            item.kind,
            EditorialElementKind::Dedication | EditorialElementKind::Credits
        ) {
            item.enabled = true;
        }
    }
    lib.save_publication_edition(
        &id,
        &opts.book_id,
        PublicationEditionInput {
            template: edition.template,
            author: edition.author.clone(),
            scene_titles: edition.scene_titles,
            cover_asset_id: None,
            cover: None,
            opening: edition.opening.clone(),
            closing: edition.closing.clone(),
            texts: edition.texts.clone(),
            layout: edition.layout.clone(),
        },
    )
    .await
    .unwrap();
    let first = lib.publication_preview(&id, &opts).await.unwrap();
    assert!(first.text.contains("Dedicatória\nPara a ilha."));
    assert!(first.text.contains("Créditos\nDireitos reservados."));

    edition.apply_template(PublicationTemplate::Critique);
    let after = lib
        .save_publication_edition(
            &id,
            &opts.book_id,
            PublicationEditionInput {
                template: edition.template,
                author: edition.author,
                scene_titles: edition.scene_titles,
                cover_asset_id: None,
                cover: None,
                opening: edition.opening,
                closing: edition.closing,
                texts: edition.texts,
                layout: edition.layout,
            },
        )
        .await
        .unwrap();
    assert_eq!(after.template, PublicationTemplate::Critique);
    assert_eq!(after.texts.dedication, "Para a ilha.");
    assert_eq!(after.texts.credits, "Direitos reservados.");

    let path = f.dir.path().join("obsoleto.txt");
    let dest = PublicationTarget::selected(&path).unwrap();
    assert!(
        lib.export_txt(&id, &opts, &first.review_id, dest, false, || false)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn toc_renders_once_with_duplicate_titles_and_partial_range_starts_without_elements() {
    let (f, id, first_chapter, mut opts) = setup().await;
    let lib = &f.library;
    let ms = lib.manuscript(&id).await.unwrap();
    let part = ms
        .create_node(
            &opts.book_id,
            NewNode {
                kind: NodeKind::Part,
                parent_id: None,
                title: "Parte I".into(),
            },
        )
        .await
        .unwrap();
    let dup = ms
        .create_node(
            &opts.book_id,
            NewNode {
                kind: NodeKind::Chapter,
                parent_id: Some(part.id),
                title: "Capítulo".into(),
            },
        )
        .await
        .unwrap();
    ms.save_document(&dup.id, 0, &paragraph("Segunda passagem."))
        .await
        .unwrap();

    ms.create_node(
        &opts.book_id,
        NewNode {
            kind: NodeKind::Chapter,
            parent_id: None,
            title: "Epílogo".into(),
        },
    )
    .await
    .unwrap();
    let mut edition = lib.publication_edition(&id, &opts.book_id).await.unwrap();
    edition.texts.dedication = "Ao leitor.".into();
    for item in &mut edition.opening {
        if matches!(
            item.kind,
            EditorialElementKind::Toc | EditorialElementKind::Epigraph
        ) {
            item.enabled = true;
        }
    }
    lib.save_publication_edition(
        &id,
        &opts.book_id,
        PublicationEditionInput {
            template: edition.template,
            author: edition.author,
            scene_titles: edition.scene_titles,
            cover_asset_id: None,
            cover: None,
            opening: edition.opening,
            closing: edition.closing,
            texts: edition.texts,
            layout: edition.layout,
        },
    )
    .await
    .unwrap();

    let full = lib.publication_preview(&id, &opts).await.unwrap();
    assert_eq!(full.text.matches("Sumário").count(), 1);
    assert!(
        full.text
            .contains("Sumário\n1. Capítulo\nParte I\n  2. Capítulo")
    );
    assert_eq!(full.toc.len(), 4);
    assert_eq!(full.toc[3].level, 0);
    assert!(full.text.contains("\n3. Epílogo"));
    assert_eq!(full.toc[0].id, first_chapter);
    assert_eq!(full.toc[2].id, dup.id);
    assert_eq!(full.empty_elements, vec![EditorialElementKind::Epigraph]);

    // Em recorte parcial, elementos editoriais começam desligados.
    opts.chapters = Some(ChapterRange {
        first: dup.id.clone(),
        last: dup.id.clone(),
    });
    let partial = lib.publication_preview(&id, &opts).await.unwrap();
    assert!(!partial.text.contains("Sumário"));
    assert!(!partial.text.contains("Livro"));
    assert!(partial.empty_elements.is_empty());

    // Mas podem ser incluídos individualmente.
    opts.opening = Some(vec![EditorialElement::new(
        EditorialElementKind::Dedication,
        true,
    )]);
    let with_dedication = lib.publication_preview(&id, &opts).await.unwrap();
    assert!(with_dedication.text.contains("Dedicatória\nAo leitor."));
    assert!(!with_dedication.text.contains("Sumário"));
}

#[tokio::test]
async fn print_preview_distinguishes_even_odd_and_chapter_first_pages_and_persists_layout() {
    use crate::domain::publication::{
        ChapterBreak, ChapterStyle, PageMargins, PageNumberStart, PageNumbering, PageSide,
        PageSizePreset, PublicationFont, PublicationLayout, RunningFooter, RunningHeader,
        TextAlignment,
    };

    let (f, id, first_chapter, opts) = setup().await;
    let lib = &f.library;
    let ms = lib.manuscript(&id).await.unwrap();

    // Preenche o primeiro capítulo com vários parágrafos para ocupar mais de uma página.
    let long_blocks: Vec<_> = (1..=35)
        .map(|i| {
            serde_json::json!({
                "type": "paragraph",
                "content": [{
                    "type": "text",
                    "text": format!("Parágrafo {i} com prosa longa para avançar da primeira página ímpar para o verso par seguinte e conferir cabeçalhos, rodapés e margens espelhadas na prévia de impressão.")
                }]
            })
        })
        .collect();
    let long_doc = serde_json::json!({ "type": "doc", "content": long_blocks });
    ms.save_document(&first_chapter, 1, &long_doc)
        .await
        .unwrap();

    let second = ms
        .create_node(
            &opts.book_id,
            NewNode {
                kind: NodeKind::Chapter,
                parent_id: None,
                title: "A travessia".into(),
            },
        )
        .await
        .unwrap();
    ms.save_document(&second.id, 0, &paragraph("Chegada ao porto."))
        .await
        .unwrap();

    let mut edition = lib.publication_edition(&id, &opts.book_id).await.unwrap();
    edition.author = "Marina Campos".into();
    for item in &mut edition.opening {
        if item.kind == EditorialElementKind::Toc {
            item.enabled = true;
        }
    }
    edition.layout = PublicationLayout {
        page_size: PageSizePreset::A5,
        custom_width_mm: 148,
        custom_height_mm: 210,
        margins: PageMargins {
            inner_mm: 24,
            outer_mm: 14,
            top_mm: 18,
            bottom_mm: 20,
        },
        font_family: PublicationFont::Literata,
        font_size_pt: 11.5,
        line_height: 1.5,
        first_line_indent_mm: 7,
        paragraph_spacing_pt: 0,
        alignment: TextAlignment::Justify,
        chapter_style: ChapterStyle::Classic,
        chapter_break: ChapterBreak::OddPage,
        running_header: RunningHeader::BookAndChapter,
        running_footer: RunningFooter::PageNumberOuter,
        page_numbering: PageNumbering {
            enabled: true,
            start_at: PageNumberStart::Content,
            suppress_on_chapter_first_page: true,
        },
    };

    let saved = lib
        .save_publication_edition(
            &id,
            &opts.book_id,
            PublicationEditionInput {
                template: edition.template,
                author: edition.author.clone(),
                scene_titles: edition.scene_titles,
                cover_asset_id: None,
                cover: None,
                opening: edition.opening.clone(),
                closing: edition.closing.clone(),
                texts: edition.texts.clone(),
                layout: edition.layout.clone(),
            },
        )
        .await
        .unwrap();

    let preview = lib.publication_preview(&id, &opts).await.unwrap();
    assert_eq!(preview.print.page_width_mm, 148);
    assert_eq!(preview.print.page_height_mm, 210);
    assert!(preview.print.total_pages >= 4);

    // Conferir primeira página do capítulo 1 (ímpar, cabeçalho e número suprimidos).
    let ch1_first = preview
        .print
        .pages
        .iter()
        .find(|p| p.is_chapter_first_page && p.node_id.as_deref() == Some(first_chapter.as_str()))
        .expect("chapter 1 first page");
    assert_eq!(ch1_first.side, PageSide::Odd);
    assert_eq!(ch1_first.margin_left_mm, 24);
    assert_eq!(ch1_first.margin_right_mm, 14);
    assert_eq!(ch1_first.header_text, None);
    assert_eq!(ch1_first.page_number, None);

    // Conferir página par seguinte do capítulo 1 (margem externa à esquerda, cabeçalho do livro, rodapé externo à esquerda).
    let ch1_even = preview
        .print
        .pages
        .iter()
        .find(|p| p.index == ch1_first.index + 1)
        .expect("chapter 1 even page");
    assert_eq!(ch1_even.side, PageSide::Even);
    assert_eq!(ch1_even.margin_left_mm, 14);
    assert_eq!(ch1_even.margin_right_mm, 24);
    assert_eq!(ch1_even.header_text.as_deref(), Some("Livro"));
    assert_eq!(ch1_even.footer_left.as_deref(), Some("2"));
    assert_eq!(ch1_even.footer_right, None);

    // Conferir que o capítulo 2 também inicia em página ímpar e o sumário aponta para ela.
    let ch2_first = preview
        .print
        .pages
        .iter()
        .find(|p| p.is_chapter_first_page && p.node_id.as_deref() == Some(second.id.as_str()))
        .expect("chapter 2 first page");
    assert_eq!(ch2_first.side, PageSide::Odd);
    let toc_ch2 = preview
        .toc
        .iter()
        .find(|entry| entry.id == second.id)
        .expect("toc entry for chapter 2");
    assert_eq!(toc_ch2.page_index, Some(ch2_first.index));
    assert!(toc_ch2.page_number.is_some());

    // Alterar a diagramação invalida a revisão anterior.
    let mut updated_layout = saved.layout.clone();
    updated_layout.margins.inner_mm = 20;
    lib.save_publication_edition(
        &id,
        &opts.book_id,
        PublicationEditionInput {
            template: saved.template,
            author: saved.author.clone(),
            scene_titles: saved.scene_titles,
            cover_asset_id: None,
            cover: None,
            opening: saved.opening.clone(),
            closing: saved.closing.clone(),
            texts: saved.texts.clone(),
            layout: updated_layout.clone(),
        },
    )
    .await
    .unwrap();
    let after = lib.publication_preview(&id, &opts).await.unwrap();
    assert_ne!(after.review_id, preview.review_id);

    // Reabrir preserva a diagramação salva.
    lib.close_project().await;
    lib.open(&id).await.unwrap();
    let reopened = lib.publication_edition(&id, &opts.book_id).await.unwrap();
    assert_eq!(reopened.layout, updated_layout);
}

#[tokio::test]
async fn layout_validation_rejects_impossible_margins_and_invalid_typography() {
    let (f, id, _, opts) = setup().await;
    let lib = &f.library;
    let mut edition = lib.publication_edition(&id, &opts.book_id).await.unwrap();
    edition.layout.page_size = crate::domain::publication::PageSizePreset::Custom;
    edition.layout.custom_width_mm = 100;
    edition.layout.margins.inner_mm = 40;
    edition.layout.margins.outer_mm = 40;

    let bad = lib
        .save_publication_edition(
            &id,
            &opts.book_id,
            PublicationEditionInput {
                template: edition.template,
                author: edition.author,
                scene_titles: edition.scene_titles,
                cover_asset_id: None,
                cover: None,
                opening: edition.opening,
                closing: edition.closing,
                texts: edition.texts,
                layout: edition.layout,
            },
        )
        .await;
    assert!(bad.is_err());
}

#[tokio::test]
async fn proof_is_reused_and_changed_images_do_not_replace_the_destination() {
    use crate::application::files::IncomingFile;
    use crate::domain::publication::{CoverCrop, CoverPanel, CoverSpec, PdfOutput, PrintMeasures};
    use sha2::Digest;
    use std::cell::Cell;
    let (f, id, _, opts) = setup().await;
    let lib = &f.library;
    let files = lib.files(&id).await.unwrap();
    let original = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../src-tauri/icons/32x32.png"
    ));
    let report = files
        .import(
            vec![IncomingFile::Bytes {
                name: "arte.png".into(),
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
    let prev = lib.publication_preview(&id, &opts).await.unwrap();
    let front = CoverPanel {
        background: "#405060".into(),
        ink: "#fafafa".into(),
        crop: None,
        labels: vec![],
    };
    let back = CoverPanel {
        crop: Some(CoverCrop {
            asset_id: asset.clone(),
            zoom: 1.5,
            x: 10.,
            y: 60.,
            dim: 20.,
        }),
        ..front.clone()
    };
    let cover = CoverSpec {
        width: 148.,
        height: 210.,
        front,
        back: Some(back),
        measures: Some(PrintMeasures {
            bleed: 3.,
            spine: 4.,
            confirmed_pages: prev.print.total_pages,
        }),
    };
    let input = PublicationEditionInput {
        template: ed.template,
        author: ed.author,
        scene_titles: ed.scene_titles,
        cover_asset_id: None,
        cover: Some(cover),
        layout: ed.layout,
        opening: ed.opening,
        closing: ed.closing,
        texts: ed.texts,
    };
    let saved = lib
        .save_publication_edition(&id, &opts.book_id, input)
        .await
        .unwrap();
    assert!(files.delete(&asset).await.is_err());
    assert!(
        lib.prepare_pdf(&id, &opts, &prev.review_id, PdfOutput::Spread)
            .await
            .is_err()
    );
    let review = lib.publication_preview(&id, &opts).await.unwrap();
    let proof = lib
        .prepare_pdf(&id, &opts, &review.review_id, PdfOutput::Spread)
        .await
        .unwrap();
    assert!(proof.low_resolution);
    assert_eq!(fs::read(&image).unwrap(), original);
    let path = f.dir.path().join("capa.pdf");
    let dest = || PublicationTarget::selected_pdf(&path).unwrap();
    fs::write(&path, b"anterior").unwrap();
    let calls = Cell::new(0);
    assert!(
        !lib.export_proof(&id, &opts, &proof, dest(), true, || {
            calls.set(calls.get() + 1);
            calls.get() >= 3
        })
        .await
        .unwrap()
    );
    assert_eq!(fs::read(&path).unwrap(), b"anterior");
    assert!(
        lib.export_proof(&id, &opts, &proof, dest(), true, || false)
            .await
            .unwrap()
    );
    assert!(fs::read(&path).unwrap() == proof.bytes());
    fs::write(&path, b"preservado").unwrap();
    fs::write(&image, b"substituida").unwrap();
    assert!(
        lib.export_proof(&id, &opts, &proof, dest(), true, || false)
            .await
            .is_err()
    );
    assert_eq!(fs::read(&path).unwrap(), b"preservado");
    fs::write(&image, original).unwrap();
    let backup = lib.create_backup(&id).await.unwrap();
    let BackupCheck::Valid { token, .. } = lib.check_backup(&backup.file_name).await.unwrap()
    else {
        panic!()
    };
    let restored = lib.restore_backup(&token, "Cópia da edição").await.unwrap();
    lib.open(&restored.id).await.unwrap();
    assert_eq!(
        lib.publication_edition(&restored.id, &opts.book_id)
            .await
            .unwrap(),
        saved
    );
    let review = lib.publication_preview(&restored.id, &opts).await.unwrap();
    let restored_proof = lib
        .prepare_pdf(&restored.id, &opts, &review.review_id, PdfOutput::Spread)
        .await
        .unwrap();
    assert!(proof.bytes() == restored_proof.bytes());
}

#[tokio::test]
async fn long_paragraph_fills_each_page_and_missing_glyph_blocks_only_pdf() {
    use crate::domain::publication::{PdfOutput, PrintSectionKind};
    let (f, id, node, opts) = setup().await;
    let lib = &f.library;
    let ms = lib.manuscript(&id).await.unwrap();
    let long = "A noite ainda era uma criança. ".repeat(360);
    ms.save_document(&node, 1, &paragraph(&long)).await.unwrap();
    let review = lib.publication_preview(&id, &opts).await.unwrap();
    assert!(review.print.total_pages > 3);
    assert!(
        review
            .print
            .pages
            .iter()
            .filter(|p| p.section_kind == PrintSectionKind::Body)
            .all(|p| !p.blocks.is_empty())
    );
    let proof = lib
        .prepare_pdf(&id, &opts, &review.review_id, PdfOutput::Interior)
        .await
        .unwrap();
    assert!(proof.bytes().starts_with(b"%PDF"));
    ms.save_document(&node, 2, &paragraph("Um planeta 🪐"))
        .await
        .unwrap();
    let path = f.dir.path().join("romance.pdf");
    assert!(
        lib.export_proof(
            &id,
            &opts,
            &proof,
            PublicationTarget::selected_pdf(&path).unwrap(),
            false,
            || false
        )
        .await
        .is_err()
    );
    assert!(!path.exists());
    let review = lib.publication_preview(&id, &opts).await.unwrap();
    assert!(review.text.contains("🪐"));
    assert!(matches!(
        lib.prepare_pdf(&id, &opts, &review.review_id, PdfOutput::Interior)
            .await,
        Err(CoreError::Print(author_print::PrintError::Glyph))
    ));
}
