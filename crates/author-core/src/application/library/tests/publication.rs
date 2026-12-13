use super::*;
use crate::domain::manuscript::{NewNode, NodeDetails, NodeKind};
use crate::domain::publication::{ChapterRange, PublicationOptions};
use serde_json::json;
use std::fs;

async fn setup() -> (Fixture, String, String, PublicationOptions) {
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
        },
    )
}

fn paragraph(text: &str) -> serde_json::Value {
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
