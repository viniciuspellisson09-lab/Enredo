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
