//! Backups: ida e volta, arquivos adulterados ou perigosos, exclusão com
//! backup final e backup automático.

use std::io::{Read, Write};
use std::path::Path;

use serde_json::Value;
use time::Duration;
use zip::write::SimpleFileOptions;
use zip::{ZipArchive, ZipWriter};

use super::*;
use crate::domain::backup::{BackupCheck, BackupKind, BackupProblem, Manifest};

impl Fixture {
    fn backup_dir(&self) -> PathBuf {
        self.dir.path().join("Backups")
    }

    fn backup_files(&self) -> Vec<String> {
        let mut names: Vec<String> = std::fs::read_dir(self.backup_dir())
            .map(|items| {
                items
                    .map(|item| item.unwrap().file_name().to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        names
    }

    async fn set_auto(&self, auto_enabled: bool, keep: u32) {
        let mut policy = self.library.backup_policy().await;
        policy.auto_enabled = auto_enabled;
        policy.keep = keep;
        self.library.set_backup_policy(policy).await;
    }

    /// Confere um arquivo e devolve o token, falhando se ele for recusado.
    async fn token_for(&self, file_name: &str) -> String {
        match self.library.check_backup(file_name).await.unwrap() {
            BackupCheck::Valid { token, .. } => token,
            BackupCheck::Invalid { problem, .. } => panic!("backup refused: {problem:?}"),
        }
    }

    async fn problem_with(&self, path: PathBuf) -> BackupProblem {
        match self.library.check_backup_file(path).await.unwrap() {
            BackupCheck::Invalid { problem, .. } => problem,
            BackupCheck::Valid { .. } => panic!("a damaged backup was accepted"),
        }
    }
}

/// Texto de uma cena, como texto simples.
async fn scene_text(library: &Library, project_id: &str, scene: &str) -> String {
    let document = library
        .manuscript(project_id)
        .await
        .unwrap()
        .document(scene)
        .await
        .unwrap();
    document.content["content"][0]["content"][0]["text"]
        .as_str()
        .unwrap_or_default()
        .to_owned()
}

/// Reescreve um backup, entrada por entrada. `change` recebe o nome e os
/// bytes e devolve os bytes novos (`None` tira a entrada); `extra` acrescenta
/// entradas no fim.
fn rewrite(
    source: &Path,
    target: &Path,
    change: impl Fn(&str, Vec<u8>) -> Option<Vec<u8>>,
    extra: &[(&str, &[u8])],
) {
    let mut archive = ZipArchive::new(std::fs::File::open(source).unwrap()).unwrap();
    let mut writer = ZipWriter::new(std::fs::File::create(target).unwrap());
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).unwrap();
        let name = entry.name().unwrap().into_owned();
        let mut bytes = Vec::new();
        entry.read_to_end(&mut bytes).unwrap();
        if let Some(bytes) = change(&name, bytes) {
            writer
                .start_file(name.as_str(), SimpleFileOptions::default())
                .unwrap();
            writer.write_all(&bytes).unwrap();
        }
    }
    for (name, bytes) in extra {
        writer
            .start_file(*name, SimpleFileOptions::default())
            .unwrap();
        writer.write_all(bytes).unwrap();
    }
    writer.finish().unwrap();
}

/// Troca campos do manifesto.
fn edit_manifest(bytes: Vec<u8>, edit: impl Fn(&mut Value)) -> Vec<u8> {
    let mut manifest: Value = serde_json::from_slice(&bytes).unwrap();
    edit(&mut manifest);
    serde_json::to_vec(&manifest).unwrap()
}

fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

#[tokio::test]
async fn a_backup_restores_as_a_new_independent_project_with_the_same_content() {
    let fixture = Fixture::new().await;
    let original = fixture
        .library
        .create(details("Diário de Bordo", "Um diário.", "Aventura"))
        .await
        .unwrap();
    let scene = write_scene(&fixture.library, &original.id, "Partida", "Era uma vez.").await;
    fixture
        .library
        .manuscript(&original.id)
        .await
        .unwrap()
        .create_version(&scene, "Primeira")
        .await
        .unwrap();

    let backup = fixture.library.create_backup(&original.id).await.unwrap();
    assert_eq!(backup.kind, BackupKind::Manual);
    assert_eq!(backup.project_id, original.id);
    assert_eq!(backup.project_name, "Diário de Bordo");
    assert!(
        backup.file_name.starts_with("diario-de-bordo_"),
        "{}",
        backup.file_name
    );
    assert!(backup.file_name.ends_with(".enredo"));
    assert_eq!(
        fixture.backup_files(),
        std::slice::from_ref(&backup.file_name)
    );
    assert_eq!(
        fixture.library.backups(&original.id).await.unwrap(),
        std::slice::from_ref(&backup)
    );

    let token = fixture.token_for(&backup.file_name).await;
    let restored = fixture
        .library
        .restore_backup(&token, "  Diário restaurado ")
        .await
        .unwrap();

    assert_ne!(restored.id, original.id);
    assert_eq!(restored.name, "Diário restaurado");
    assert_eq!(restored.description, "Um diário.");
    assert_eq!(restored.genre, "Aventura");
    assert!(restored.available);
    assert_eq!(fixture.library.list().await.unwrap().len(), 2);
    // Mesmo conteúdo, com histórico, em outra pasta.
    assert_eq!(
        scene_text(&fixture.library, &restored.id, &scene).await,
        "Era uma vez."
    );
    let versions = fixture
        .library
        .manuscript(&restored.id)
        .await
        .unwrap()
        .versions(&scene)
        .await
        .unwrap();
    assert!(versions.iter().any(|version| version.label == "Primeira"));
    assert_ne!(
        fixture.folder_of(&restored.id).await,
        fixture.folder_of(&original.id).await
    );
    // O restaurado começa sem aviso de sessão, e o original não mudou.
    assert_eq!(
        fixture
            .library
            .previous_session(&restored.id)
            .await
            .unwrap(),
        None
    );
    assert_eq!(
        scene_text(&fixture.library, &original.id, &scene).await,
        "Era uma vez."
    );
    // O token vale uma vez só.
    assert_eq!(
        code_of(fixture.library.restore_backup(&token, "De novo").await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn backups_never_overwrite_and_list_only_the_project_s_own() {
    let fixture = Fixture::new().await;
    let first = fixture.create("Mar").await;
    let second = fixture.create("Mar").await;

    let a = fixture.library.create_backup(&first.id).await.unwrap();
    let b = fixture.library.create_backup(&first.id).await.unwrap();
    let other = fixture.library.create_backup(&second.id).await.unwrap();
    std::fs::write(fixture.backup_dir().join("anotacoes.enredo"), b"nao e zip").unwrap();
    std::fs::write(fixture.backup_dir().join("lista.txt"), b"x").unwrap();

    // No mesmo minuto, o segundo arquivo ganha outro nome.
    assert_ne!(a.file_name, b.file_name);
    assert_eq!(fixture.backup_files().len(), 5);
    let listed: Vec<String> = fixture
        .library
        .backups(&first.id)
        .await
        .unwrap()
        .into_iter()
        .map(|backup| backup.file_name)
        .collect();
    assert_eq!(listed.len(), 2);
    assert!(listed.contains(&a.file_name) && listed.contains(&b.file_name));
    assert!(!listed.contains(&other.file_name));
}

#[tokio::test]
async fn damaged_or_dangerous_files_are_refused_with_the_reason() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Original").await;
    write_scene(&fixture.library, &project.id, "Capítulo", "Texto.").await;
    let backup = fixture.library.create_backup(&project.id).await.unwrap();
    let source = fixture.backup_dir().join(&backup.file_name);
    let tests = fixture.dir.path().join("testes");
    std::fs::create_dir_all(&tests).unwrap();
    let variant = |name: &str| tests.join(format!("{name}.enredo"));
    let keep = |_: &str, bytes: Vec<u8>| Some(bytes);

    // Bytes do banco trocados, manifesto intacto.
    rewrite(
        &source,
        &variant("adulterado"),
        |name, mut bytes| {
            if name == "project.db" {
                let middle = bytes.len() / 2;
                bytes[middle] ^= 0xff;
            }
            Some(bytes)
        },
        &[],
    );
    // Entradas inesperadas, inclusive com caminho para fora da pasta.
    rewrite(&source, &variant("fora"), keep, &[("../fora.txt", b"x")]);
    rewrite(
        &source,
        &variant("subpasta"),
        keep,
        &[("assets/a/b.png", b"x")],
    );
    rewrite(
        &source,
        &variant("estranho"),
        keep,
        &[("leia-me.txt", b"x")],
    );
    rewrite(&source, &variant("absoluto"), keep, &[("/etc/x", b"x")]);
    // Sem manifesto; formato desconhecido; estrutura mais nova; tamanho
    // impossível; manifesto que não descreve o conteúdo.
    rewrite(
        &source,
        &variant("sem-manifesto"),
        |name, bytes| (name != "manifest.json").then_some(bytes),
        &[],
    );
    let manifest_edit = |edit: fn(&mut Value)| {
        move |name: &str, bytes: Vec<u8>| {
            Some(if name == "manifest.json" {
                edit_manifest(bytes, edit)
            } else {
                bytes
            })
        }
    };
    rewrite(
        &source,
        &variant("formato"),
        manifest_edit(|m| m["formatVersion"] = Value::from(99)),
        &[],
    );
    rewrite(
        &source,
        &variant("novo"),
        manifest_edit(|m| m["schemaVersion"] = Value::from(9999)),
        &[],
    );
    rewrite(
        &source,
        &variant("enorme"),
        manifest_edit(|m| m["files"][0]["size"] = Value::from(u64::MAX / 2)),
        &[],
    );
    rewrite(
        &source,
        &variant("lista"),
        manifest_edit(|m| m["files"] = Value::Array(Vec::new())),
        &[],
    );
    rewrite(
        &source,
        &variant("manifesto-quebrado"),
        |name, bytes| {
            Some(if name == "manifest.json" {
                b"{".to_vec()
            } else {
                bytes
            })
        },
        &[],
    );
    std::fs::write(variant("texto"), b"isto nao e um zip").unwrap();

    for (name, expected) in [
        ("adulterado", BackupProblem::ChecksumMismatch),
        ("fora", BackupProblem::UnexpectedEntry),
        ("subpasta", BackupProblem::UnexpectedEntry),
        ("estranho", BackupProblem::UnexpectedEntry),
        ("absoluto", BackupProblem::UnexpectedEntry),
        ("sem-manifesto", BackupProblem::MissingManifest),
        ("formato", BackupProblem::UnsupportedFormat),
        ("novo", BackupProblem::NewerThanApp),
        ("enorme", BackupProblem::TooLarge),
        ("lista", BackupProblem::InvalidManifest),
        ("manifesto-quebrado", BackupProblem::InvalidManifest),
        ("texto", BackupProblem::NotAnArchive),
    ] {
        assert_eq!(
            fixture.problem_with(variant(name)).await,
            expected,
            "{name}"
        );
    }
    // Nada foi criado na biblioteca.
    assert_eq!(fixture.library.list().await.unwrap().len(), 1);
    assert_eq!(fixture.folders().len(), 1);
}

#[tokio::test]
async fn a_backup_with_a_damaged_database_is_refused_on_restore_and_leaves_nothing() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Original").await;
    let backup = fixture.library.create_backup(&project.id).await.unwrap();
    let source = fixture.backup_dir().join(&backup.file_name);
    // Manifesto coerente com um banco que não é SQLite: passa na conferência
    // dos hashes e só falha ao abrir o banco.
    let garbage = vec![7_u8; 8192];
    let hash = sha256_hex(&garbage);
    let target = fixture.backup_dir().join("estragado.enredo");
    rewrite(
        &source,
        &target,
        |name, bytes| {
            Some(match name {
                "project.db" => garbage.clone(),
                "manifest.json" => edit_manifest(bytes, |m| {
                    m["files"][0]["size"] = Value::from(8192);
                    m["files"][0]["sha256"] = Value::from(hash.clone());
                }),
                _ => bytes,
            })
        },
        &[],
    );

    let token = fixture.token_for("estragado.enredo").await;
    let result = fixture.library.restore_backup(&token, "Restaurado").await;
    assert!(matches!(
        result,
        Err(CoreError::InvalidBackup {
            problem: BackupProblem::DamagedDatabase
        })
    ));
    assert_eq!(fixture.library.list().await.unwrap().len(), 1);
    assert_eq!(fixture.folders().len(), 1);
}

#[tokio::test]
async fn checking_a_file_outside_the_backup_folder_by_name_is_refused() {
    let fixture = Fixture::new().await;
    for name in ["../app.db", "pasta/x.enredo", "x.zip"] {
        assert_eq!(
            code_of(fixture.library.check_backup(name).await),
            ErrorCode::Validation,
            "{name}"
        );
    }
    assert_eq!(
        code_of(fixture.library.check_backup("nao-existe.enredo").await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn deleting_a_project_needs_its_exact_name_and_leaves_a_final_backup() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Mares").await;
    let other = fixture.create("Outro").await;
    let scene = write_scene(&fixture.library, &project.id, "Capítulo", "Guardado.").await;
    let folder = fixture.folder_of(&project.id).await;

    for wrong in ["mares", "Mare", ""] {
        assert_eq!(
            code_of(fixture.library.delete_project(&project.id, wrong).await),
            ErrorCode::Validation
        );
    }
    assert!(folder.exists());
    assert!(fixture.backup_files().is_empty());

    // O projeto está aberto: é fechado antes de a pasta sair.
    let backup = fixture
        .library
        .delete_project(&project.id, " Mares ")
        .await
        .unwrap();
    assert_eq!(backup.kind, BackupKind::BeforeDelete);
    assert!(backup.file_name.contains("_antes-de-excluir"));
    assert!(!folder.exists());
    assert_eq!(fixture.library.open_project_id().await, None);
    let listed = fixture.library.list().await.unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, other.id);
    assert_eq!(
        code_of(fixture.library.open(&project.id).await),
        ErrorCode::NotFound
    );

    // O backup final traz tudo de volta.
    let token = fixture.token_for(&backup.file_name).await;
    let restored = fixture
        .library
        .restore_backup(&token, "Mares")
        .await
        .unwrap();
    assert_eq!(
        scene_text(&fixture.library, &restored.id, &scene).await,
        "Guardado."
    );
}

#[tokio::test]
async fn a_project_whose_final_backup_fails_is_not_deleted() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Mares").await;
    let folder = fixture.folder_of(&project.id).await;
    // A "pasta" de backups é um arquivo: o backup não tem onde ser gravado.
    std::fs::write(fixture.backup_dir(), b"x").unwrap();

    assert_eq!(
        code_of(fixture.library.delete_project(&project.id, "Mares").await),
        ErrorCode::Io
    );
    assert!(folder.exists());
    assert_eq!(fixture.library.list().await.unwrap().len(), 1);
}

#[tokio::test]
async fn closing_a_changed_project_makes_an_automatic_backup_and_old_ones_go_away() {
    let fixture = Fixture::new().await;
    fixture.set_auto(true, 2).await;
    let project = fixture.create("Mares").await;
    let manual = fixture.library.create_backup(&project.id).await.unwrap();
    fixture.library.close_project().await;
    // O backup manual guardou tudo: fechar sem mudança não faz outro.
    assert_eq!(fixture.backup_files().len(), 1);

    let mut automatic = Vec::new();
    for round in 0..3 {
        fixture.library.open(&project.id).await.unwrap();
        write_scene(&fixture.library, &project.id, &format!("C{round}"), "x").await;
        fixture.library.close_project().await;
        let backups = fixture.library.backups(&project.id).await.unwrap();
        automatic.push(
            backups
                .iter()
                .find(|backup| {
                    backup.kind == BackupKind::Auto && !automatic.contains(&backup.file_name)
                })
                .unwrap()
                .file_name
                .clone(),
        );
        // Dois arquivos no mesmo minuto não podem ter a mesma data.
        std::thread::sleep(std::time::Duration::from_millis(5));
    }

    // Ficam os dois automáticos mais recentes e o manual.
    let mut kept = fixture.backup_files();
    kept.sort();
    let mut expected = vec![manual.file_name, automatic[1].clone(), automatic[2].clone()];
    expected.sort();
    assert_eq!(kept, expected);

    // Fechar de novo sem mudança não cria nada.
    fixture.library.open(&project.id).await.unwrap();
    fixture.library.close_project().await;
    assert_eq!(fixture.backup_files().len(), 3);
}

#[tokio::test]
async fn with_automatic_backup_off_nothing_is_created_on_close() {
    let fixture = Fixture::new().await;
    fixture.set_auto(false, 2).await;
    let project = fixture.create("Mares").await;
    fixture.library.open(&project.id).await.unwrap();
    write_scene(&fixture.library, &project.id, "C", "x").await;
    fixture.library.close_project().await;
    assert!(fixture.backup_files().is_empty());
}

#[tokio::test]
async fn while_editing_an_automatic_backup_comes_every_thirty_minutes() {
    let fixture = Fixture::new().await;
    fixture.set_auto(true, 10).await;
    let project = fixture.create("Mares").await;
    fixture.library.open(&project.id).await.unwrap();
    write_scene(&fixture.library, &project.id, "C", "x").await;

    // Recém-aberto: ainda não.
    fixture.library.auto_backup_tick().await;
    assert!(fixture.backup_files().is_empty());

    // Passados 31 minutos da abertura, com mudança: sim, uma vez.
    fixture.library.open.lock().await.as_mut().unwrap().started -= Duration::minutes(31);
    fixture.library.auto_backup_tick().await;
    assert_eq!(fixture.backup_files().len(), 1);
    fixture.library.auto_backup_tick().await;
    assert_eq!(fixture.backup_files().len(), 1);
}

#[tokio::test]
async fn a_manifest_lists_every_file_with_its_size_and_hash() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Mares").await;
    let assets = fixture.folder_of(&project.id).await.join("assets");
    std::fs::create_dir_all(&assets).unwrap();
    std::fs::write(assets.join("capa.png"), b"imagem").unwrap();
    std::fs::write(assets.join(".oculto"), b"fica de fora").unwrap();

    let backup = fixture.library.create_backup(&project.id).await.unwrap();
    let mut archive =
        ZipArchive::new(std::fs::File::open(fixture.backup_dir().join(&backup.file_name)).unwrap())
            .unwrap();
    let mut json = String::new();
    archive
        .by_name("manifest.json")
        .unwrap()
        .read_to_string(&mut json)
        .unwrap();
    let manifest: Manifest = serde_json::from_str(&json).unwrap();
    assert_eq!(manifest.format_version, 1);
    assert_eq!(manifest.project_id, project.id);
    assert_eq!(
        manifest.schema_version,
        DatabaseKind::Project.latest_schema_version()
    );
    let paths: Vec<&str> = manifest
        .files
        .iter()
        .map(|file| file.path.as_str())
        .collect();
    assert_eq!(paths, ["project.db", "assets/capa.png"]);
    assert_eq!(manifest.files[1].size, 6);
    assert_eq!(manifest.files[1].sha256, sha256_hex(b"imagem"));
    // Sem a cópia temporária do banco largada na pasta do projeto.
    let leftovers: Vec<String> = std::fs::read_dir(fixture.folder_of(&project.id).await)
        .unwrap()
        .map(|item| item.unwrap().file_name().to_string_lossy().into_owned())
        .filter(|name| name.starts_with(".backup-"))
        .collect();
    assert!(leftovers.is_empty(), "{leftovers:?}");

    // E a capa volta na restauração.
    let token = fixture.token_for(&backup.file_name).await;
    let restored = fixture
        .library
        .restore_backup(&token, "Cópia")
        .await
        .unwrap();
    let restored_assets = fixture.folder_of(&restored.id).await.join("assets");
    assert_eq!(
        std::fs::read(restored_assets.join("capa.png")).unwrap(),
        b"imagem"
    );
    assert!(!restored_assets.join(".oculto").exists());
}

#[tokio::test]
async fn opening_a_project_removes_only_old_leftover_copies() {
    let fixture = Fixture::new().await;
    let project = fixture.create("Saga").await;
    let dir = fixture.folder_of(&project.id).await;
    let old = dir.join(".backup-antigo.db");
    let recent = dir.join(".backup-recente.db");
    std::fs::write(&old, b"x").unwrap();
    std::fs::write(&recent, b"x").unwrap();
    let two_hours_ago = std::time::SystemTime::now() - std::time::Duration::from_secs(2 * 60 * 60);
    std::fs::File::options()
        .write(true)
        .open(&old)
        .unwrap()
        .set_modified(two_hours_ago)
        .unwrap();

    fixture.library.open(&project.id).await.unwrap();

    assert!(!old.exists());
    assert!(recent.exists());
}

#[tokio::test]
async fn the_world_of_a_project_survives_a_backup_and_restore() {
    use crate::application::files::IncomingFile;
    use crate::domain::calendar::DateParts;
    use crate::domain::cover::tests::png;
    use crate::domain::note::{LinkTarget, NoteFields};
    use crate::domain::relationship::NewRelationship;
    use crate::domain::timeline::EventDatesInput;

    let fixture = Fixture::new().await;
    let library = &fixture.library;
    let original = library.create(details("Ilha", "", "")).await.unwrap();
    let scene = write_scene(library, &original.id, "Chegada", "Inês viu o farol.").await;
    let sheets = library.sheets(&original.id).await.unwrap();
    let ines = sheets
        .create_entity("category-character", "Inês")
        .await
        .unwrap();
    sheets
        .set_tags(&ines.id, &[String::from("família")])
        .await
        .unwrap();
    let farol = sheets
        .create_entity("category-place", "Farol")
        .await
        .unwrap();
    let types = sheets.relationship_types().await.unwrap();
    sheets
        .create_relationship(
            &ines.id,
            NewRelationship {
                type_id: types[0].id.clone(),
                source_id: ines.id.clone(),
                target_id: farol.id.clone(),
                state: String::from("guardiã"),
                intensity: Some(3),
            },
        )
        .await
        .unwrap();
    let storm = sheets
        .create_entity("category-event", "A tempestade")
        .await
        .unwrap();
    let date = DateParts {
        calendar_id: None,
        era: None,
        year: 1890,
        month: Some(5),
        day: Some(12),
        hour: None,
        minute: None,
    };
    sheets
        .set_event_dates(
            &storm.id,
            EventDatesInput {
                start: Some(date.clone()),
                end: None,
            },
        )
        .await
        .unwrap();
    sheets.link_scene(&scene, &ines.id).await.unwrap();
    let notes = library.notes(&original.id).await.unwrap();
    let note = notes
        .create(
            &NoteFields {
                title: String::from("Faróis da costa"),
                category: String::from("Pesquisa"),
            },
            Some(&LinkTarget {
                entity_id: Some(farol.id.clone()),
                node_id: None,
            }),
        )
        .await
        .unwrap();
    let files = library.files(&original.id).await.unwrap();
    let report = files
        .import(
            vec![IncomingFile::Bytes {
                name: String::from("mapa.png"),
                bytes: Ok(png(4, 3)),
            }],
            None,
        )
        .await
        .unwrap();
    let map = report.imported[0].clone();
    notes.attach(&note.summary.id, &map.id).await.unwrap();
    // O índice da busca já existe no original.
    assert_eq!(
        library
            .search(&original.id)
            .await
            .unwrap()
            .search("farol")
            .await
            .unwrap()
            .len(),
        2
    );

    let backup = library.create_backup(&original.id).await.unwrap();
    let token = fixture.token_for(&backup.file_name).await;
    let restored = library
        .restore_backup(&token, "Ilha restaurada")
        .await
        .unwrap();

    let sheets = library.sheets(&restored.id).await.unwrap();
    let sheet = sheets.entity(&ines.id).await.unwrap();
    assert_eq!(sheet.tags, ["família"]);
    let relations = sheets.entity_relationships(&ines.id).await.unwrap();
    assert_eq!(relations.len(), 1);
    assert_eq!(relations[0].state, "guardiã");
    let timeline = sheets.timeline(None).await.unwrap();
    assert_eq!(timeline.events.len(), 1);
    assert_eq!(timeline.events[0].name, "A tempestade");
    assert_eq!(
        sheets.appearances(&ines.id).await.unwrap()[0].node_id,
        scene
    );
    let notes = library.notes(&restored.id).await.unwrap();
    let restored_note = notes.note(&note.summary.id).await.unwrap();
    assert_eq!(restored_note.attachments.len(), 1);
    assert_eq!(restored_note.links.len(), 1);
    let files = library.files(&restored.id).await.unwrap();
    let (bytes, _) = files.bytes(&map.id).await.unwrap();
    assert_eq!(bytes, png(4, 3));
    // A busca funciona no restaurado (o índice vem junto ou é refeito).
    let hits = library
        .search(&restored.id)
        .await
        .unwrap()
        .search("farol")
        .await
        .unwrap();
    let mut titles: Vec<String> = hits.into_iter().map(|hit| hit.title).collect();
    titles.sort();
    assert_eq!(titles, ["Chegada", "Farol"]);
    let notes_found = library
        .search(&restored.id)
        .await
        .unwrap()
        .search("costa")
        .await
        .unwrap();
    assert_eq!(notes_found[0].title, "Faróis da costa");
}

#[tokio::test]
async fn planning_and_its_links_survive_backup_and_restore() {
    use crate::domain::plot::{
        ArcFields, ArcMark, ArcMarkKind, ArcPointFields, BoardStarter, CardFields, CardKind,
        NewBoard, PlanStatus, ThreadFields, ThreadKind, ThreadStatus,
    };
    use crate::domain::relationship_map::{MapPin, MapQuery};
    use crate::domain::timeline::{LaneKind, TimelineViewInput};

    let fixture = Fixture::new().await;
    let library = &fixture.library;
    let original = library.create(details("Marés", "", "")).await.unwrap();
    let chapter = write_scene(library, &original.id, "Porto", "Inês chegou.").await;
    let sheets = library.sheets(&original.id).await.unwrap();
    let ines = sheets
        .create_entity("category-character", "Inês")
        .await
        .unwrap();
    let plot = library.plot(&original.id).await.unwrap();
    let thread = plot
        .create_thread(&ThreadFields {
            name: "A herança".into(),
            description: String::new(),
            kind: ThreadKind::Main,
            status: ThreadStatus::Open,
            tone: 2,
            entity_id: Some(ines.id.clone()),
        })
        .await
        .unwrap();
    let board = plot
        .create_board(&NewBoard {
            name: "Atos".into(),
            description: String::new(),
            starter: BoardStarter::Blank,
            book_id: None,
        })
        .await
        .unwrap();
    let card = plot
        .create_card(
            &board.summary.id,
            &board.columns[0].id,
            None,
            &CardFields {
                title: "A carta".into(),
                summary: "Disputa pela herança".into(),
                kind: CardKind::Scene,
                status: Some(PlanStatus::Idea),
            },
        )
        .await
        .unwrap();
    plot.set_card_threads(&card.id, std::slice::from_ref(&thread.id))
        .await
        .unwrap();
    plot.set_card_entities(&card.id, std::slice::from_ref(&ines.id))
        .await
        .unwrap();
    let card = plot.create_card_scene(&card.id, &chapter).await.unwrap();
    let scene = &card.scene.as_ref().unwrap().id;
    let plan = plot.scene_plan(scene).await.unwrap();
    let arc = plot
        .create_arc(&ArcFields {
            name: "Ruptura".into(),
            description: String::new(),
            entity_id: None,
            thread_id: Some(thread.id.clone()),
        })
        .await
        .unwrap();
    let arc = plot
        .add_point(
            &arc.summary.id,
            &ArcPointFields {
                state: "Recebe a carta".into(),
                note: String::new(),
                tension: 3,
                mark: Some(ArcMark {
                    kind: ArcMarkKind::Card,
                    id: card.id.clone(),
                }),
            },
            None,
        )
        .await
        .unwrap();
    let map = sheets
        .create_saved_map(
            "Família",
            MapQuery {
                center_id: Some(ines.id.clone()),
                distance: 1,
                category_ids: vec![],
                type_ids: vec![],
                until_node_id: None,
            },
            vec![MapPin {
                entity_id: ines.id.clone(),
                x: 10.0,
                y: 20.0,
            }],
        )
        .await
        .unwrap();
    let view = sheets
        .create_timeline_view(TimelineViewInput {
            name: "Trama".into(),
            lane_kind: LaneKind::Thread,
            lane_ids: vec![thread.id.clone()],
        })
        .await
        .unwrap();
    let hits = library
        .search(&original.id)
        .await
        .unwrap()
        .search("heranca")
        .await
        .unwrap();
    assert_eq!(hits.len(), 3); // linha, cartão e sinopse da cena criada

    let backup = library.create_backup(&original.id).await.unwrap();
    let token = fixture.token_for(&backup.file_name).await;
    let restored = library
        .restore_backup(&token, "Marés restaurado")
        .await
        .unwrap();
    let plot = library.plot(&restored.id).await.unwrap();
    let sheets = library.sheets(&restored.id).await.unwrap();
    assert_eq!(plot.card(&card.id).await.unwrap(), card);
    assert_eq!(plot.scene_plan(scene).await.unwrap(), plan);
    assert_eq!(plot.arc(&arc.summary.id).await.unwrap(), arc);
    assert_eq!(sheets.saved_map(&map.id).await.unwrap(), map);
    assert_eq!(sheets.timeline_views().await.unwrap(), [view]);
    let cast = sheets.scene_cast(scene).await.unwrap();
    assert_eq!(cast.cards[0].id, card.id);
    assert_eq!(cast.linked[0].id, ines.id);
    let search = library.search(&restored.id).await.unwrap();
    assert_eq!(search.search("heranca").await.unwrap(), hits);
}
