//! Biblioteca pela API pública do núcleo, com pastas e SQLite reais em disco.

use author_core::domain::project::ProjectDetails;
use author_core::{AppCore, LIBRARY_DIR};
use tempfile::TempDir;

fn details(name: &str) -> ProjectDetails {
    ProjectDetails {
        name: name.to_owned(),
        description: String::new(),
        genre: String::new(),
    }
}

#[tokio::test]
async fn projects_live_in_the_library_folder_given_at_startup() {
    let data = TempDir::new().unwrap();
    let local = TempDir::new().unwrap();
    let library_dir = local.path().join(LIBRARY_DIR);

    let core = AppCore::open_with_library_dir(data.path(), &library_dir)
        .await
        .unwrap();
    let project = core.library().create(details("Maré Alta")).await.unwrap();
    core.close().await;

    // O projeto fica na pasta indicada; a pasta de preferências não ganha projetos.
    let folders: Vec<_> = std::fs::read_dir(&library_dir)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    assert_eq!(folders.len(), 1);
    assert!(folders[0].join("project.db").is_file());
    assert!(!data.path().join(LIBRARY_DIR).exists());

    // Reabrindo com as mesmas pastas, o projeto continua na biblioteca.
    let reopened = AppCore::open_with_library_dir(data.path(), &library_dir)
        .await
        .unwrap();
    let listed = reopened.library().list().await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, project.id);
    assert!(listed[0].available);
    reopened.close().await;
}

#[tokio::test]
async fn catalog_is_rebuilt_from_the_library_folder_when_preferences_are_lost() {
    let data = TempDir::new().unwrap();
    let local = TempDir::new().unwrap();
    let library_dir = local.path().join(LIBRARY_DIR);

    let core = AppCore::open_with_library_dir(data.path(), &library_dir)
        .await
        .unwrap();
    let project = core.library().create(details("Maré Alta")).await.unwrap();
    core.close().await;

    // Outra pasta de preferências (perfil novo, `app.db` perdido): os
    // projetos são reencontrados pelas pastas.
    let fresh_data = TempDir::new().unwrap();
    let reopened = AppCore::open_with_library_dir(fresh_data.path(), &library_dir)
        .await
        .unwrap();
    let listed = reopened.library().list().await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, project.id);
    assert_eq!(listed[0].name, "Maré Alta");
    reopened.close().await;
}

#[tokio::test]
async fn manuscript_opens_the_project_on_demand_and_is_copied_when_duplicating() {
    use author_core::domain::manuscript::{BookDetails, NewNode, NodeKind};

    let data = TempDir::new().unwrap();
    let core = AppCore::open(data.path()).await.unwrap();
    let library = core.library();
    let first = library.create(details("Primeiro")).await.unwrap();
    let second = library.create(details("Segundo")).await.unwrap();

    // Nenhum projeto foi aberto: o conteúdo é alcançado pelo identificador.
    assert_eq!(library.open_project_id().await, None);
    let manuscript = library.manuscript(&first.id).await.unwrap();
    let book = manuscript
        .create_book(BookDetails {
            title: String::from("Livro"),
            subtitle: String::new(),
            genre: String::new(),
            description: String::new(),
            word_goal: None,
        })
        .await
        .unwrap();
    manuscript
        .create_node(
            &book.id,
            NewNode {
                kind: NodeKind::Chapter,
                parent_id: None,
                title: String::from("Capítulo 1"),
            },
        )
        .await
        .unwrap();
    assert_eq!(library.open_project_id().await, Some(first.id.clone()));

    // Projetos são independentes: o outro projeto não ganhou livros.
    let other = library.manuscript(&second.id).await.unwrap();
    assert!(other.books().await.unwrap().is_empty());
    assert_eq!(library.open_project_id().await, Some(second.id.clone()));

    // A cópia leva os livros e a estrutura, e mexer nela não altera o original.
    let copy = library.duplicate(&first.id, "Cópia").await.unwrap();
    let copied = library.manuscript(&copy.id).await.unwrap();
    let copied_books = copied.books().await.unwrap();
    assert_eq!(copied_books.len(), 1);
    assert_eq!(copied_books[0].chapter_count, 1);
    copied.delete_book(&copied_books[0].id).await.unwrap();

    let original = library.manuscript(&first.id).await.unwrap();
    assert_eq!(original.books().await.unwrap().len(), 1);

    assert!(library.manuscript("missing").await.is_err());
    core.close().await;
}
