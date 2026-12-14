//! Capas e progresso na Biblioteca.

use serde_json::json;

use super::*;
use crate::domain::cover::tests::{jpeg, png};
use crate::domain::manuscript::{BookDetails, NewNode, NodeKind};

fn image(fixture: &Fixture, name: &str, bytes: &[u8]) -> PathBuf {
    let path = fixture.dir.path().join(name);
    std::fs::write(&path, bytes).unwrap();
    path
}

fn assets(folder: &Path) -> Vec<String> {
    let dir = folder.join(ASSETS_DIR);
    if !dir.is_dir() {
        return Vec::new();
    }
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

fn book(title: &str, word_goal: Option<u32>) -> BookDetails {
    BookDetails {
        title: title.to_owned(),
        subtitle: String::new(),
        genre: String::new(),
        description: String::new(),
        word_goal,
    }
}

#[tokio::test]
async fn a_project_cover_is_stored_by_hash_shown_and_removed() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Farol").await;
    let folder = fixture.folder_of(&project.id).await;
    let picture = png(1600, 2400);

    let with_cover = fixture
        .library
        .set_project_cover(&project.id, &image(&fixture, "capa.PNG", &picture))
        .await
        .unwrap();
    let file = with_cover
        .cover
        .clone()
        .expect("the summary names the cover");
    assert!(file.ends_with(".png"));
    assert_eq!(assets(&folder), vec![file.clone()]);
    let shown = fixture.library.cover(&project.id, &file).await.unwrap();
    assert_eq!(shown.mime, "image/png");
    assert_eq!(shown.bytes, picture);
    // A Biblioteca vê a capa sem abrir o projeto.
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed[0].cover.as_deref(), Some(file.as_str()));

    // Trocar por outra imagem apaga a antiga, que nada mais usa.
    let other = fixture
        .library
        .set_project_cover(&project.id, &image(&fixture, "foto.jpg", &jpeg(800, 1200)))
        .await
        .unwrap();
    let other_file = other.cover.unwrap();
    assert!(other_file.ends_with(".jpg"));
    assert_eq!(assets(&folder), vec![other_file.clone()]);

    let removed = fixture
        .library
        .remove_project_cover(&project.id)
        .await
        .unwrap();
    assert_eq!(removed.cover, None);
    assert!(assets(&folder).is_empty());
    assert_eq!(
        code_of(fixture.library.cover(&project.id, &other_file).await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn invalid_images_and_names_are_refused_without_changing_anything() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Farol").await;
    let folder = fixture.folder_of(&project.id).await;

    for (name, bytes) in [
        ("texto.png", b"isto nao e imagem".to_vec()),
        ("enorme.png", png(30_000, 10)),
    ] {
        assert_eq!(
            code_of(
                fixture
                    .library
                    .set_project_cover(&project.id, &image(&fixture, name, &bytes))
                    .await
            ),
            ErrorCode::Validation
        );
    }
    assert!(assets(&folder).is_empty());
    for name in ["../app.db", "project.db", "x.png"] {
        assert_eq!(
            code_of(fixture.library.cover(&project.id, name).await),
            ErrorCode::NotFound
        );
    }
}

#[tokio::test]
async fn book_covers_share_files_and_the_library_shows_progress() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Farol").await;
    let folder = fixture.folder_of(&project.id).await;
    let manuscript = fixture.library.manuscript(&project.id).await.unwrap();
    let first = manuscript
        .create_book(book("Um", Some(1000)))
        .await
        .unwrap();
    let second = manuscript
        .create_book(book("Dois", Some(500)))
        .await
        .unwrap();
    let chapter = manuscript
        .create_node(
            &first.id,
            NewNode {
                kind: NodeKind::Chapter,
                parent_id: None,
                title: "Abertura".to_owned(),
            },
        )
        .await
        .unwrap();
    let text = json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [
        { "type": "text", "text": "uma duas três quatro" }
    ] }] });
    manuscript
        .save_document(&chapter.id, 0, &text)
        .await
        .unwrap();

    let picture = image(&fixture, "capa.png", &png(600, 900));
    let covered = fixture
        .library
        .set_book_cover(&project.id, &first.id, Some(&picture))
        .await
        .unwrap();
    let same = fixture
        .library
        .set_book_cover(&project.id, &second.id, Some(&picture))
        .await
        .unwrap();
    assert_eq!(covered.cover, same.cover);
    assert_eq!(assets(&folder).len(), 1);
    assert_eq!(manuscript.books().await.unwrap()[0].cover, covered.cover);

    // Tirar de um livro mantém o arquivo, ainda usado pelo outro.
    fixture
        .library
        .set_book_cover(&project.id, &first.id, None)
        .await
        .unwrap();
    assert_eq!(assets(&folder).len(), 1);
    assert_eq!(
        code_of(
            fixture
                .library
                .set_book_cover(&project.id, "nada", Some(&picture))
                .await
        ),
        ErrorCode::NotFound
    );

    // Ao fechar o projeto, a Biblioteca recebe o progresso.
    fixture.library.close_project().await;
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed[0].word_count, 4);
    assert_eq!(listed[0].word_goal, Some(1500));

    // A cópia já nasce com o progresso e as capas.
    let copy = fixture
        .library
        .duplicate(&project.id, "Farol 2")
        .await
        .unwrap();
    assert_eq!(copy.word_count, 4);
    assert_eq!(assets(&fixture.folder_of(&copy.id).await).len(), 1);
}
