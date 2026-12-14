use tempfile::TempDir;

use super::*;
use crate::application::notes::Notes;
use crate::application::sheets::Sheets;
use crate::domain::asset::AssetGroup;
use crate::domain::cover::tests::png;
use crate::domain::note::NoteFields;
use crate::error::ErrorCode;
use crate::infrastructure::{asset_store, project_store};

struct Fixture {
    dir: TempDir,
    database: Arc<Database>,
    files: Files,
}

impl Fixture {
    async fn new() -> Self {
        let dir = TempDir::new().unwrap();
        let database = Arc::new(project_store::open(dir.path()).await.unwrap());
        Self {
            files: Files::new(Arc::clone(&database), dir.path().join("assets")),
            database,
            dir,
        }
    }

    fn assets(&self) -> Vec<String> {
        let mut names: Vec<String> = std::fs::read_dir(self.dir.path().join("assets"))
            .map(|entries| {
                entries
                    .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        names
    }

    async fn import_one(&self, name: &str, bytes: &[u8]) -> AssetSummary {
        let report = self
            .files
            .import(vec![incoming(name, bytes)], None)
            .await
            .unwrap();
        assert!(report.rejected.is_empty(), "{:?}", report.rejected);
        report
            .imported
            .into_iter()
            .chain(report.duplicates)
            .next()
            .unwrap()
    }
}

fn incoming(name: &str, bytes: &[u8]) -> IncomingFile {
    IncomingFile::Bytes {
        name: name.to_owned(),
        bytes: Ok(bytes.to_vec()),
    }
}

fn code(result: CoreResult<impl std::fmt::Debug>) -> ErrorCode {
    result.unwrap_err().code()
}

#[tokio::test]
async fn import_checks_types_and_reports_duplicates() {
    let fixture = Fixture::new().await;
    let report = fixture
        .files
        .import(
            vec![
                incoming("mapa.png", &png(800, 600)),
                incoming("fontes.pdf", b"%PDF-1.7 conteudo"),
                incoming("notas.md", "# Título\n".as_bytes()),
                incoming("tema.mp3", b"ID3\x04\x00 musica"),
                // Repetido na mesma leva: entra uma vez só.
                incoming("mapa (2).png", &png(800, 600)),
                incoming("setup.exe", b"MZ\x90\x00"),
                incoming("falso.pdf", b"MZ\x90\x00 programa"),
                incoming("foto.png", b"%PDF-1.7 nao e imagem"),
                incoming("vazio.txt", b""),
                IncomingFile::Bytes {
                    name: String::from("enorme.wav"),
                    bytes: Err(RejectReason::TooLarge),
                },
            ],
            None,
        )
        .await
        .unwrap();
    let names: Vec<&str> = report
        .imported
        .iter()
        .map(|asset| asset.name.as_str())
        .collect();
    assert_eq!(names, ["mapa.png", "fontes.pdf", "notas.md", "tema.mp3"]);
    let map = &report.imported[0];
    assert_eq!((map.width, map.height), (Some(800), Some(600)));
    assert_eq!(map.group, AssetGroup::Image);
    assert_eq!(report.imported[2].mime, "text/markdown");
    let reasons: Vec<(&str, RejectReason)> = report
        .rejected
        .iter()
        .map(|file| (file.name.as_str(), file.reason))
        .collect();
    assert_eq!(
        reasons,
        [
            ("setup.exe", RejectReason::Unsupported),
            ("falso.pdf", RejectReason::Mismatch),
            ("foto.png", RejectReason::Mismatch),
            ("vazio.txt", RejectReason::Unreadable),
            ("enorme.wav", RejectReason::TooLarge),
        ]
    );
    assert_eq!(fixture.assets().len(), 4);
    assert!(fixture.assets().iter().all(|name| name.len() >= 67));

    // O mesmo conteúdo com outro nome é duplicado: nada é copiado.
    let again = fixture
        .files
        .import(vec![incoming("outro nome.pdf", b"%PDF-1.7 conteudo")], None)
        .await
        .unwrap();
    assert!(again.imported.is_empty());
    assert_eq!(again.duplicates[0].name, "fontes.pdf");
    assert_eq!(fixture.assets().len(), 4);
    assert_eq!(fixture.files.list().await.unwrap().len(), 4);

    let too_many: Vec<IncomingFile> = (0..101)
        .map(|n| incoming(&format!("{n}.txt"), n.to_string().as_bytes()))
        .collect();
    assert_eq!(
        code(fixture.files.import(too_many, None).await),
        ErrorCode::Validation
    );
}

#[tokio::test]
async fn import_reads_files_from_disk_with_a_size_limit() {
    let fixture = Fixture::new().await;
    let source = TempDir::new().unwrap();
    let text = source.path().join("diário.txt");
    std::fs::write(&text, "Querido diário").unwrap();
    let missing = source.path().join("sumiu.txt");
    let report = fixture
        .files
        .import_paths(vec![text, missing, source.path().to_path_buf()], None)
        .await
        .unwrap();
    assert_eq!(report.imported[0].name, "diário.txt");
    assert_eq!(report.rejected.len(), 2);
    assert!(
        report
            .rejected
            .iter()
            .all(|file| file.reason == RejectReason::Unreadable)
    );
}

#[tokio::test]
async fn folders_tags_and_fields_are_kept() {
    let fixture = Fixture::new().await;
    let folder = fixture.files.create_folder(" Mapas ").await.unwrap();
    assert_eq!(folder.name, "Mapas");
    let report = fixture
        .files
        .import(vec![incoming("norte.png", &png(10, 10))], Some(&folder.id))
        .await
        .unwrap();
    let map = &report.imported[0];
    assert_eq!(map.folder_id.as_deref(), Some(folder.id.as_str()));
    assert_eq!(fixture.files.folders().await.unwrap()[0].asset_count, 1);
    assert_eq!(
        code(
            fixture
                .files
                .import(vec![incoming("a.txt", b"a")], Some("nada"))
                .await
        ),
        ErrorCode::NotFound
    );
    // A importação recusada não deixa arquivo para trás.
    assert_eq!(fixture.assets().len(), 1);

    let updated = fixture
        .files
        .update(
            &map.id,
            &AssetFields {
                name: String::from("Mapa do norte"),
                source: String::from("https://exemplo.com/mapa"),
                description: String::from("Desenhado à mão.\nEscala aproximada."),
                folder_id: None,
            },
        )
        .await
        .unwrap();
    assert_eq!(updated.name, "Mapa do norte");
    assert_eq!(updated.folder_id, None);
    let tagged = fixture
        .files
        .set_tags(&map.id, &[String::from("geografia")])
        .await
        .unwrap();
    assert_eq!(tagged.tags, ["geografia"]);

    fixture
        .files
        .rename_folder(&folder.id, "Cartografia")
        .await
        .unwrap();
    fixture
        .files
        .update(
            &map.id,
            &AssetFields {
                folder_id: Some(folder.id.clone()),
                ..AssetFields {
                    name: updated.name.clone(),
                    source: updated.source.clone(),
                    description: updated.description.clone(),
                    folder_id: None,
                }
            },
        )
        .await
        .unwrap();
    // Apagar a pasta deixa os arquivos sem pasta.
    fixture.files.delete_folder(&folder.id).await.unwrap();
    assert!(fixture.files.folders().await.unwrap().is_empty());
    assert_eq!(fixture.files.list().await.unwrap()[0].folder_id, None);
}

#[tokio::test]
async fn bytes_and_documents_never_leave_the_assets_folder() {
    let fixture = Fixture::new().await;
    let image = fixture.import_one("retrato.png", &png(20, 30)).await;
    let pdf = fixture.import_one("carta.pdf", b"%PDF-1.4 carta").await;
    let (bytes, mime) = fixture.files.bytes(&image.id).await.unwrap();
    assert_eq!(bytes, png(20, 30));
    assert_eq!(mime, "image/png");

    let path = fixture.files.document_path(&pdf.id).await.unwrap();
    assert!(path.starts_with(fixture.dir.path().join("assets")));
    assert_eq!(
        code(fixture.files.document_path(&image.id).await),
        ErrorCode::Validation
    );

    // Um nome adulterado no banco nunca vira caminho.
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    sqlx::query("UPDATE assets SET file_name = ?2 WHERE id = ?1")
        .bind(&pdf.id)
        .bind(format!("../../{}.pdf", "0".repeat(58)))
        .execute(&mut *conn)
        .await
        .unwrap();
    drop(conn);
    assert_eq!(
        code(fixture.files.document_path(&pdf.id).await),
        ErrorCode::Validation
    );
}

#[tokio::test]
async fn files_in_use_stay_and_purge_removes_the_file() {
    let fixture = Fixture::new().await;
    let sheets = Sheets::new(Arc::clone(&fixture.database));
    let notes = Notes::new(Arc::clone(&fixture.database));
    let ana = sheets
        .create_entity("category-character", "Ana")
        .await
        .unwrap();
    let portrait = fixture.import_one("ana.png", &png(40, 40)).await;
    let letter = fixture.import_one("carta.txt", b"Querida Ana").await;

    sheets.set_image(&ana.id, Some(&portrait.id)).await.unwrap();
    let details = fixture.files.details(&portrait.id).await.unwrap();
    assert_eq!(details.image_of[0].name, "Ana");
    assert_eq!(
        code(fixture.files.delete(&portrait.id).await),
        ErrorCode::Validation
    );
    // Também com a ficha na lixeira (ela pode voltar).
    sheets.delete_entity(&ana.id).await.unwrap();
    assert_eq!(
        code(fixture.files.delete(&portrait.id).await),
        ErrorCode::Validation
    );
    sheets.restore_entity(&ana.id).await.unwrap();

    // Ligar à ficha e anexar a uma nota.
    let attachments = fixture
        .files
        .link_entity(&ana.id, &letter.id)
        .await
        .unwrap();
    assert_eq!(attachments.assets[0].name, "carta.txt");
    let note = notes
        .create(
            &NoteFields {
                title: String::from("Cartas"),
                category: String::new(),
            },
            None,
        )
        .await
        .unwrap();
    let note = notes.attach(&note.summary.id, &letter.id).await.unwrap();
    assert_eq!(note.attachments.len(), 1);
    let details = fixture.files.details(&letter.id).await.unwrap();
    assert_eq!(details.entities.len(), 1);
    assert_eq!(details.notes[0].title, "Cartas");

    // Na lixeira o arquivo some das fichas e notas, e volta ao restaurar.
    fixture.files.delete(&letter.id).await.unwrap();
    assert!(
        fixture
            .files
            .entity_attachments(&ana.id)
            .await
            .unwrap()
            .assets
            .is_empty()
    );
    assert_eq!(
        code(notes.attach(&note.summary.id, &letter.id).await),
        ErrorCode::NotFound
    );
    assert_eq!(fixture.files.trashed().await.unwrap().len(), 1);
    fixture.files.restore(&letter.id).await.unwrap();
    assert_eq!(
        notes
            .note(&note.summary.id)
            .await
            .unwrap()
            .attachments
            .len(),
        1
    );

    // Apagar de vez tira o registro, as ligações e o arquivo do disco.
    let before = fixture.assets().len();
    fixture.files.delete(&letter.id).await.unwrap();
    fixture.files.purge(&letter.id).await.unwrap();
    assert_eq!(fixture.assets().len(), before - 1);
    assert!(
        notes
            .note(&note.summary.id)
            .await
            .unwrap()
            .attachments
            .is_empty()
    );
    assert_eq!(
        code(fixture.files.details(&letter.id).await),
        ErrorCode::NotFound
    );
    let unlinked = fixture
        .files
        .unlink_entity(&ana.id, &letter.id)
        .await
        .unwrap();
    assert!(unlinked.assets.is_empty());
}

#[tokio::test]
async fn covers_and_library_files_share_content_without_losing_either() {
    let fixture = Fixture::new().await;
    let picture = png(300, 450);
    let cover = crate::domain::cover::inspect(&picture).unwrap();
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    let cover_id =
        asset_store::cover_asset_id(&mut conn, "capa", &cover, "2026-12-11T00:00:00.000Z")
            .await
            .unwrap();
    drop(conn);
    // Sem `project_meta` neste banco de teste: a capa é de um livro.
    let book = crate::application::manuscript::Manuscript::new(Arc::clone(&fixture.database))
        .create_book(crate::domain::manuscript::BookDetails {
            title: String::from("Farol"),
            subtitle: String::new(),
            genre: String::new(),
            description: String::new(),
            word_goal: None,
        })
        .await
        .unwrap();
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    asset_store::set_book_cover(
        &mut conn,
        &book.id,
        Some(&cover_id),
        "2026-12-11T00:00:00.000Z",
    )
    .await
    .unwrap();
    drop(conn);
    // A capa fica fora do acervo.
    assert!(fixture.files.list().await.unwrap().is_empty());

    // Importar a mesma imagem traz a capa para o acervo, com nome.
    let imported = fixture.import_one("capa final.png", &picture).await;
    assert_eq!(imported.id, cover_id);
    assert_eq!(imported.name, "capa final.png");
    let details = fixture.files.details(&cover_id).await.unwrap();
    assert!(details.used_as_cover);
    assert_eq!(
        code(fixture.files.delete(&cover_id).await),
        ErrorCode::Validation
    );

    // Trocar a capa não apaga o arquivo do acervo.
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    asset_store::set_book_cover(&mut conn, &book.id, None, "2026-12-11T00:00:00.000Z")
        .await
        .unwrap();
    assert!(
        asset_store::remove_unused_assets(&mut conn)
            .await
            .unwrap()
            .is_empty()
    );
    drop(conn);
    assert_eq!(fixture.files.list().await.unwrap().len(), 1);
}
