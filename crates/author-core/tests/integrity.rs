//! Etapa 6.1 · Integridade das obras.
//!
//! Suíte repetível que comprova, pela API pública de `author-core` com SQLite
//! e arquivos reais em disco:
//! 1. Percurso completo da página em branco ao backup, versões, recuperação da
//!    lixeira, encerramento abrupto do processo, reabertura e restauração em
//!    perfil separado, comparando textos, ordem, relações, anexos e edição.
//! 2. Restauração de backups de versões anteriores do esquema (esquema 13 /
//!    fase 2 e esquema 23 / fase 4) em perfis separados, migração automática,
//!    edição, novo backup e ida e volta sem alterar os backups originais.
//! 3. Recuperação diante de backup adulterado, destino somente leitura e
//!    interrupção com temporário antigo, preservando os originais bit a bit.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::permissions_set_readonly_false
)]

use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use author_core::application::files::IncomingFile;
use author_core::application::library::{Library, PublicationTarget};
use author_core::domain::backup::{
    BACKUP_FORMAT_VERSION, BackupCheck, BackupKind, BackupProblem, DATABASE_ENTRY, MANIFEST_FILE,
    Manifest, ManifestFile,
};
use author_core::domain::document::content_hash;
use author_core::domain::manuscript::{BookDetails, NewNode, NodeKind};
use author_core::domain::note::{LinkTarget, NoteFields};
use author_core::domain::project::ProjectDetails;
use author_core::domain::publication::{
    EditorialElementKind, PublicationEditionInput, PublicationOptions, PublicationTemplate,
};
use author_core::domain::relationship::{NewRelationship, RelationshipDirection};
use author_core::{AppCore, CoreConfig, DEFAULT_BACKUP_DIR};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions};
use tempfile::TempDir;
use zip::ZipWriter;
use zip::write::SimpleFileOptions;

/// PNG mínimo 1x1 válido (mesmo formato usado nos testes de capa).
fn minimal_png() -> Vec<u8> {
    let mut bytes = Vec::new();
    bytes.extend_from_slice(b"\x89PNG\r\n\x1a\n");
    // IHDR (1x1, 8-bit RGB)
    bytes.extend_from_slice(&13u32.to_be_bytes());
    bytes.extend_from_slice(b"IHDR");
    bytes.extend_from_slice(&1u32.to_be_bytes());
    bytes.extend_from_slice(&1u32.to_be_bytes());
    bytes.extend_from_slice(&[8, 2, 0, 0, 0]);
    bytes.extend_from_slice(&[0x90, 0x77, 0x53, 0xde]);
    // IDAT mínimo
    bytes.extend_from_slice(&10u32.to_be_bytes());
    bytes.extend_from_slice(b"IDAT");
    bytes.extend_from_slice(&[0x08, 0xd7, 0x63, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]);
    bytes.extend_from_slice(&[0x27, 0x34, 0x27, 0x0a]);
    // IEND
    bytes.extend_from_slice(&0u32.to_be_bytes());
    bytes.extend_from_slice(b"IEND");
    bytes.extend_from_slice(&[0xae, 0x42, 0x60, 0x82]);
    bytes
}

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn file_digest(path: &Path) -> (u64, String) {
    let bytes = fs::read(path).expect("read file for digest");
    (bytes.len() as u64, sha256_hex(&bytes))
}

fn rich_scene_doc(opening: &str, quote: &str, item_a: &str, item_b: &str) -> Value {
    json!({
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "content": [
                    { "type": "text", "text": opening },
                    { "type": "text", "text": " — respondeu ", "marks": [{ "type": "italic" }] },
                    { "type": "text", "text": "Inês.", "marks": [{ "type": "bold" }] }
                ]
            },
            {
                "type": "blockquote",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{ "type": "text", "text": quote }]
                    }
                ]
            },
            {
                "type": "bulletList",
                "content": [
                    {
                        "type": "listItem",
                        "content": [{
                            "type": "paragraph",
                            "content": [{ "type": "text", "text": item_a }]
                        }]
                    },
                    {
                        "type": "listItem",
                        "content": [{
                            "type": "paragraph",
                            "content": [{ "type": "text", "text": item_b }]
                        }]
                    }
                ]
            }
        ]
    })
}

fn plain_doc(text: &str) -> Value {
    json!({
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "content": [{ "type": "text", "text": text }]
            }
        ]
    })
}

#[derive(Debug, PartialEq)]
struct NodeSnapshot {
    kind: NodeKind,
    title: String,
    position: u32,
    word_count: u32,
    content: Option<Value>,
    versions: Vec<(String, String, Value)>,
}

#[derive(Debug, PartialEq)]
struct BookSnapshot {
    title: String,
    subtitle: String,
    nodes: Vec<NodeSnapshot>,
    edition: PublicationEditionInput,
}

#[derive(Debug, PartialEq)]
struct ProjectIntegritySnapshot {
    books: Vec<BookSnapshot>,
    entities: BTreeMap<String, (String, Vec<String>)>,
    relationships: Vec<(String, String, String, Option<u8>, String)>,
    assets: BTreeMap<String, (String, u64, String)>,
    note_titles_and_attachments: Vec<(String, Vec<String>)>,
}

async fn capture_snapshot(library: &Library, project_id: &str) -> ProjectIntegritySnapshot {
    let ms = library.manuscript(project_id).await.unwrap();
    let books_list = ms.books().await.unwrap();
    let mut books = Vec::new();
    for book in books_list {
        let outline = ms.outline(&book.id).await.unwrap();
        let mut nodes = Vec::new();
        for node in outline.nodes {
            let (content, versions) = if node.kind == NodeKind::Scene {
                let doc = ms.document(&node.id).await.unwrap();
                let mut vers = Vec::new();
                for v in ms.versions(&node.id).await.unwrap() {
                    let body = ms.version(&v.id).await.unwrap();
                    vers.push((v.label, format!("{:?}", v.kind), body.content));
                }
                (Some(doc.content), vers)
            } else {
                (None, Vec::new())
            };
            nodes.push(NodeSnapshot {
                kind: node.kind,
                title: node.title,
                position: node.position,
                word_count: node.word_count,
                content,
                versions,
            });
        }
        let ed = library
            .publication_edition(project_id, &book.id)
            .await
            .unwrap();
        let edition = PublicationEditionInput {
            template: ed.template,
            author: ed.author,
            scene_titles: ed.scene_titles,
            cover_asset_id: ed.cover_asset_id,
            cover: ed.cover,
            opening: ed.opening,
            closing: ed.closing,
            texts: ed.texts,
            layout: ed.layout,
        };
        books.push(BookSnapshot {
            title: book.title,
            subtitle: book.subtitle,
            nodes,
            edition,
        });
    }

    let sheets = library.sheets(project_id).await.unwrap();
    let mut entities = BTreeMap::new();
    let mut entity_names = BTreeMap::new();
    let type_names: BTreeMap<String, String> = sheets
        .relationship_types()
        .await
        .unwrap()
        .into_iter()
        .map(|t| (t.id, t.name))
        .collect();
    let mut relationships = Vec::new();
    for category in sheets.categories().await.unwrap() {
        for summary in sheets.entities(&category.id).await.unwrap() {
            let mut tags = summary.tags.clone();
            tags.sort();
            entity_names.insert(summary.id.clone(), summary.name.clone());
            entities.insert(summary.name.clone(), (category.name.clone(), tags));
        }
    }
    for (id, name) in &entity_names {
        for rel in sheets.entity_relationships(id).await.unwrap() {
            // Só grava na direção de saída para evitar duplicidade.
            if rel.direction == RelationshipDirection::Outgoing {
                let type_name = type_names.get(&rel.type_id).cloned().unwrap_or(rel.type_id);
                relationships.push((
                    type_name,
                    name.clone(),
                    rel.other.name,
                    rel.intensity,
                    rel.state,
                ));
            }
        }
    }
    relationships.sort();

    let files = library.files(project_id).await.unwrap();
    let mut assets = BTreeMap::new();
    let mut asset_names = BTreeMap::new();
    for asset in files.list().await.unwrap() {
        let (bytes, mime) = files.bytes(&asset.id).await.unwrap();
        asset_names.insert(asset.id.clone(), asset.name.clone());
        assets.insert(asset.name, (mime, bytes.len() as u64, sha256_hex(&bytes)));
    }

    let notes_svc = library.notes(project_id).await.unwrap();
    let mut note_titles_and_attachments = Vec::new();
    for summary in notes_svc.list().await.unwrap() {
        let note = notes_svc.note(&summary.id).await.unwrap();
        let mut att: Vec<String> = note.attachments.into_iter().map(|a| a.name).collect();
        att.sort();
        note_titles_and_attachments.push((note.summary.title, att));
    }
    note_titles_and_attachments.sort();

    ProjectIntegritySnapshot {
        books,
        entities,
        relationships,
        assets,
        note_titles_and_attachments,
    }
}

async fn restore_external_backup(core: &AppCore, path: PathBuf, name: &str) -> String {
    let token = match core.library().check_backup_file(path).await.unwrap() {
        BackupCheck::Valid { token, .. } => token,
        BackupCheck::Invalid { problem, .. } => panic!("backup recusado: {problem:?}"),
    };
    let restored = core.library().restore_backup(&token, name).await.unwrap();
    restored.id
}

#[tokio::test]
async fn blank_page_to_backup_versions_trash_crash_and_separate_profile_restore() {
    let profile_a_dir = TempDir::new().unwrap();
    let profile_b_dir = TempDir::new().unwrap();

    let core_a = AppCore::open(profile_a_dir.path()).await.unwrap();
    let lib_a = core_a.library();

    // 1. Página em branco -> projeto, livro, parte, capítulos e cenas com acentos e formatação.
    let project = lib_a
        .create(ProjectDetails {
            name: "O sino da ilha".into(),
            description: "Obra fictícia de integridade".into(),
            genre: "Ficção".into(),
        })
        .await
        .unwrap();
    let ms = lib_a.manuscript(&project.id).await.unwrap();
    let book = ms
        .create_book(BookDetails {
            title: "O sino da ilha".into(),
            subtitle: "Crônicas da névoa".into(),
            genre: "Ficção".into(),
            description: "Volume único".into(),
            word_goal: Some(50_000),
        })
        .await
        .unwrap();
    let part = ms
        .create_node(
            &book.id,
            NewNode {
                kind: NodeKind::Part,
                parent_id: None,
                title: "Parte I — O farol".into(),
            },
        )
        .await
        .unwrap();
    let ch1 = ms
        .create_node(
            &book.id,
            NewNode {
                kind: NodeKind::Chapter,
                parent_id: Some(part.id.clone()),
                title: "A carta do farol".into(),
            },
        )
        .await
        .unwrap();
    let sc1 = ms
        .create_node(
            &book.id,
            NewNode {
                kind: NodeKind::Scene,
                parent_id: Some(ch1.id.clone()),
                title: "Manhã de maresia".into(),
            },
        )
        .await
        .unwrap();
    let sc2 = ms
        .create_node(
            &book.id,
            NewNode {
                kind: NodeKind::Scene,
                parent_id: Some(ch1.id.clone()),
                title: "O sino ao longe".into(),
            },
        )
        .await
        .unwrap();

    let original_doc = rich_scene_doc(
        "“A maré subiu antes da alvorada”",
        "Quem ouve o sino duas vezes não esquece o cais.",
        "Chave de latão",
        "Carta selada com cera",
    );
    let saved_sc1 = ms.save_document(&sc1.id, 0, &original_doc).await.unwrap();
    ms.save_document(
        &sc2.id,
        0,
        &plain_doc("O sino tocou três vezes sobre as águas calmas."),
    )
    .await
    .unwrap();

    // 2. Criar versão manual, editar a cena e restaurar a versão anterior.
    let v1 = ms
        .create_version(&sc1.id, "Rascunho aprovado")
        .await
        .unwrap();
    let edited_doc = plain_doc("Alteração temporária que será desfeita pela versão.");
    let saved_edit = ms
        .save_document(&sc1.id, saved_sc1.revision, &edited_doc)
        .await
        .unwrap();
    assert_eq!(ms.document(&sc1.id).await.unwrap().content, edited_doc);
    ms.restore_version(&sc1.id, &v1.id, saved_edit.revision)
        .await
        .unwrap();
    assert_eq!(ms.document(&sc1.id).await.unwrap().content, original_doc);

    // 3. Mover cena para a lixeira e recuperar preservando texto e ordem.
    ms.delete_node(&sc2.id).await.unwrap();
    assert_eq!(ms.trash().await.unwrap().len(), 1);
    ms.restore(&sc2.id).await.unwrap();
    assert!(ms.trash().await.unwrap().is_empty());
    let restored_outline = ms.outline(&book.id).await.unwrap();
    let scene_ids: Vec<&str> = restored_outline
        .nodes
        .iter()
        .filter(|n| n.kind == NodeKind::Scene)
        .map(|n| n.id.as_str())
        .collect();
    assert_eq!(scene_ids, vec![sc1.id.as_str(), sc2.id.as_str()]);

    // 4. Fichas, relações, anexo PNG e nota vinculada.
    let sheets = lib_a.sheets(&project.id).await.unwrap();
    let ines = sheets
        .create_entity("category-character", "Inês")
        .await
        .unwrap();
    sheets
        .set_tags(
            &ines.id,
            &[String::from("protagonista"), String::from("ilha")],
        )
        .await
        .unwrap();
    let farol = sheets
        .create_entity("category-place", "Farol da Ponta")
        .await
        .unwrap();
    let rel_types = sheets.relationship_types().await.unwrap();
    sheets
        .create_relationship(
            &ines.id,
            NewRelationship {
                type_id: rel_types[0].id.clone(),
                source_id: ines.id.clone(),
                target_id: farol.id.clone(),
                intensity: Some(4),
                state: "Guardiã noturna".into(),
            },
        )
        .await
        .unwrap();

    let files = lib_a.files(&project.id).await.unwrap();
    let imported = files
        .import(
            vec![IncomingFile::Bytes {
                name: "mapa-ilha.png".into(),
                bytes: Ok(minimal_png()),
            }],
            None,
        )
        .await
        .unwrap();
    assert_eq!(imported.imported.len(), 1);
    let asset_id = imported.imported[0].id.clone();
    files.link_entity(&ines.id, &asset_id).await.unwrap();

    let notes = lib_a.notes(&project.id).await.unwrap();
    let note = notes
        .create(
            &NoteFields {
                title: "Pesquisa sobre faróis".into(),
                category: "História".into(),
            },
            Some(&LinkTarget {
                entity_id: Some(farol.id.clone()),
                node_id: None,
            }),
        )
        .await
        .unwrap();
    notes.attach(&note.summary.id, &asset_id).await.unwrap();

    // 5. Configurar edição de publicação.
    let mut ed = lib_a
        .publication_edition(&project.id, &book.id)
        .await
        .unwrap();
    ed.template = PublicationTemplate::Novel;
    ed.author = "Clara Mendes".into();
    ed.texts.dedication = "Para quem lê sob a chuva.".into();
    ed.texts.credits = "Primeira edição fictícia, 2026.".into();
    for item in &mut ed.opening {
        if matches!(
            item.kind,
            EditorialElementKind::Dedication | EditorialElementKind::Toc
        ) {
            item.enabled = true;
        }
    }
    lib_a
        .save_publication_edition(
            &project.id,
            &book.id,
            PublicationEditionInput {
                template: ed.template,
                author: ed.author,
                scene_titles: ed.scene_titles,
                cover_asset_id: None,
                cover: None,
                opening: ed.opening,
                closing: ed.closing,
                texts: ed.texts,
                layout: ed.layout,
            },
        )
        .await
        .unwrap();

    let expected_snapshot = capture_snapshot(lib_a, &project.id).await;

    // 6. Criar backup manual e registrar hash do arquivo original.
    let backup = lib_a.create_backup(&project.id).await.unwrap();
    let backup_path = profile_a_dir
        .path()
        .join(DEFAULT_BACKUP_DIR)
        .join(&backup.file_name);
    let original_backup_digest = file_digest(&backup_path);

    // 7. Fazer nova edição salva e simular encerramento abrupto do processo (drop sem close).
    let after_backup_doc = plain_doc("Texto salvo instantes antes do fechamento abrupto.");
    let sc2_current = ms.document(&sc2.id).await.unwrap();
    ms.save_document(&sc2.id, sc2_current.revision, &after_backup_doc)
        .await
        .unwrap();
    drop(core_a);

    // Reabrir no mesmo Perfil A: o texto salvo sobrevive e a sessão anterior é reportada.
    let reopened_a = AppCore::open(profile_a_dir.path()).await.unwrap();
    reopened_a.library().open(&project.id).await.unwrap();
    let prev = reopened_a
        .library()
        .previous_session(&project.id)
        .await
        .unwrap();
    assert!(
        prev.is_some(),
        "fechamento abrupto com texto salvo deve registrar sessão anterior"
    );
    let ms_reopened = reopened_a.library().manuscript(&project.id).await.unwrap();
    assert!(ms_reopened.check_structure().await.unwrap().is_empty());
    assert_eq!(
        ms_reopened.document(&sc2.id).await.unwrap().content,
        after_backup_doc
    );
    reopened_a.close().await;

    // 8. Restaurar o backup em Perfil B completamente separado e comparar tudo.
    let core_b = AppCore::open(profile_b_dir.path()).await.unwrap();
    let restored_id =
        restore_external_backup(&core_b, backup_path.clone(), "O sino da ilha (cópia)").await;
    let restored_snapshot = capture_snapshot(core_b.library(), &restored_id).await;
    assert_eq!(restored_snapshot, expected_snapshot);
    core_b.close().await;

    // 9. O backup original não pode ter sofrido nenhuma alteração.
    assert_eq!(file_digest(&backup_path), original_backup_digest);
}

/// Aplica as migrações `0001..=max_version` em um `project.db` novo e grava
/// registros compatíveis com aquela versão, empacotando como `.enredo`.
async fn build_legacy_backup(
    dir: &Path,
    file_name: &str,
    max_version: i64,
    app_version: &str,
) -> (PathBuf, Vec<u8>) {
    let db_path = dir.join(format!("legacy_{max_version}.db"));
    let opts = SqliteConnectOptions::new()
        .filename(&db_path)
        .create_if_missing(true)
        .journal_mode(SqliteJournalMode::Delete)
        .foreign_keys(true);
    let pool: SqlitePool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(opts)
        .await
        .unwrap();

    let migrations_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("migrations/project");
    let mut entries: Vec<(i64, PathBuf)> = fs::read_dir(&migrations_dir)
        .unwrap()
        .filter_map(|e| {
            let path = e.unwrap().path();
            let stem = path.file_stem()?.to_str()?;
            let version: i64 = stem.split('_').next()?.parse().ok()?;
            (version <= max_version).then_some((version, path))
        })
        .collect();
    entries.sort_by_key(|(v, _)| *v);
    assert_eq!(entries.len() as i64, max_version);

    sqlx::query(
        "CREATE TABLE IF NOT EXISTS _sqlx_migrations (
            version BIGINT PRIMARY KEY,
            description TEXT NOT NULL,
            installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            success BOOLEAN NOT NULL,
            checksum BLOB NOT NULL,
            execution_time BIGINT NOT NULL
        )",
    )
    .execute(&pool)
    .await
    .unwrap();

    for (version, path) in &entries {
        let sql = fs::read_to_string(path).unwrap();
        let description = path
            .file_stem()
            .unwrap()
            .to_str()
            .unwrap()
            .split_once('_')
            .map(|(_, d)| d.replace('_', " "))
            .unwrap_or_default();
        let checksum: Vec<u8> = sha2::Sha384::digest(sql.as_bytes()).to_vec();
        sqlx::raw_sql(sqlx::AssertSqlSafe(sql))
            .execute(&pool)
            .await
            .unwrap();
        sqlx::query(
            "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
             VALUES (?, ?, 1, ?, 1)",
        )
        .bind(version)
        .bind(description)
        .bind(checksum)
        .execute(&pool)
        .await
        .unwrap();
    }

    let now = "2026-12-01T12:00:00Z";
    let project_id = format!("01900000-0000-7000-8000-0000000000{max_version:02}");
    sqlx::query(
        "INSERT INTO project_meta (id, name, format_version, created_with, description, genre, created_at, updated_at)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?)",
    )
    .bind(&project_id)
    .bind(format!("Obra legada v{max_version}"))
    .bind(app_version)
    .bind("Migrada de versão anterior")
    .bind("Romance")
    .bind(now)
    .bind(now)
    .execute(&pool)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO books (id, title, subtitle, position, created_at, updated_at)
         VALUES ('book-1', 'Caderno Antigo', 'Volume único', 0, ?, ?)",
    )
    .bind(now)
    .bind(now)
    .execute(&pool)
    .await
    .unwrap();

    sqlx::query(
        "INSERT INTO manuscript_nodes (id, book_id, parent_id, kind, title, summary, position, created_at, updated_at)
         VALUES
           ('ch-1', 'book-1', NULL, 'chapter', 'Primeiro capítulo', '', 0, ?, ?),
           ('sc-1', 'book-1', 'ch-1', 'scene', 'Abertura', '', 0, ?, ?)",
    )
    .bind(now)
    .bind(now)
    .bind(now)
    .bind(now)
    .execute(&pool)
    .await
    .unwrap();

    let doc = plain_doc("Prosa antiga com acentuação: coração, travessão — e memória.");
    let doc_json = serde_json::to_string(&doc).unwrap();
    let doc_hash = content_hash(&doc_json);
    sqlx::query(
        "INSERT INTO documents (id, node_id, schema_version, content, content_hash, word_count, char_count, revision, created_at, updated_at)
         VALUES ('doc-1', 'sc-1', 1, ?, ?, 9, 60, 1, ?, ?)",
    )
    .bind(&doc_json)
    .bind(&doc_hash)
    .bind(now)
    .bind(now)
    .execute(&pool)
    .await
    .unwrap();

    // Duas fichas + relação + anexo PNG real.
    let char_tpl: String =
        sqlx::query_scalar("SELECT template_id FROM categories WHERE id = 'category-character'")
            .fetch_one(&pool)
            .await
            .unwrap();
    let place_tpl: String =
        sqlx::query_scalar("SELECT template_id FROM categories WHERE id = 'category-place'")
            .fetch_one(&pool)
            .await
            .unwrap();
    sqlx::query(
        "INSERT INTO entities (id, category_id, template_id, name, summary, created_at, updated_at)
         VALUES
           ('ent-1', 'category-character', ?, 'Helena', 'Viajante', ?, ?),
           ('ent-2', 'category-place', ?, 'Porto Velho', 'Cais de pedra', ?, ?)",
    )
    .bind(&char_tpl)
    .bind(now)
    .bind(now)
    .bind(&place_tpl)
    .bind(now)
    .bind(now)
    .execute(&pool)
    .await
    .unwrap();

    let rel_type_id: String = sqlx::query_scalar("SELECT id FROM relationship_types LIMIT 1")
        .fetch_one(&pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO relationships (id, type_id, source_id, target_id, intensity, state, description, created_at, updated_at)
         VALUES ('rel-1', ?, 'ent-1', 'ent-2', 3, 'Partida', 'Memória do cais', ?, ?)",
    )
    .bind(&rel_type_id)
    .bind(now)
    .bind(now)
    .execute(&pool)
    .await
    .unwrap();

    let png_bytes = minimal_png();
    let png_hash = sha256_hex(&png_bytes);
    let stored_name = format!("{png_hash}.png");
    sqlx::query(
        "INSERT INTO assets (id, kind, file_name, mime, sha256, byte_size, width, height, name, created_at, updated_at)
         VALUES ('asset-1', 'file', ?, 'image/png', ?, ?, 1, 1, 'croqui.png', ?, ?)",
    )
    .bind(&stored_name)
    .bind(&png_hash)
    .bind(png_bytes.len() as i64)
    .bind(now)
    .bind(now)
    .execute(&pool)
    .await
    .unwrap();

    sqlx::query("INSERT INTO asset_links (asset_id, entity_id, note_id, created_at) VALUES ('asset-1', 'ent-1', NULL, ?)")
        .bind(now)
        .execute(&pool)
        .await
        .unwrap();

    pool.close().await;

    let db_bytes = fs::read(&db_path).unwrap();
    let asset_entry = format!("assets/{stored_name}");
    let manifest = Manifest {
        format_version: BACKUP_FORMAT_VERSION,
        app_version: app_version.to_owned(),
        schema_version: max_version,
        project_id,
        project_name: format!("Obra legada v{max_version}"),
        created_at: now.to_owned(),
        kind: BackupKind::Manual,
        files: vec![
            ManifestFile {
                path: DATABASE_ENTRY.to_owned(),
                size: db_bytes.len() as u64,
                sha256: sha256_hex(&db_bytes),
            },
            ManifestFile {
                path: asset_entry.clone(),
                size: png_bytes.len() as u64,
                sha256: png_hash,
            },
        ],
    };
    let manifest_bytes = serde_json::to_vec_pretty(&manifest).unwrap();

    let archive_path = dir.join(file_name);
    let mut writer = ZipWriter::new(fs::File::create(&archive_path).unwrap());
    writer
        .start_file(MANIFEST_FILE, SimpleFileOptions::default())
        .unwrap();
    writer.write_all(&manifest_bytes).unwrap();
    writer
        .start_file(DATABASE_ENTRY, SimpleFileOptions::default())
        .unwrap();
    writer.write_all(&db_bytes).unwrap();
    writer
        .start_file(&asset_entry, SimpleFileOptions::default())
        .unwrap();
    writer.write_all(&png_bytes).unwrap();
    writer.finish().unwrap();

    (archive_path, png_bytes)
}

#[tokio::test]
async fn legacy_schema_backups_restore_migrate_and_roundtrip_without_altering_originals() {
    let staging = TempDir::new().unwrap();

    for (version, app_ver) in [(13_i64, "0.2.5"), (23_i64, "0.4.7")] {
        let (legacy_path, expected_png) = build_legacy_backup(
            staging.path(),
            &format!("obra_v{version}.enredo"),
            version,
            app_ver,
        )
        .await;
        let original_digest = file_digest(&legacy_path);

        // Perfil separado 1: restaurar e migrar automaticamente ao abrir.
        let profile_1 = TempDir::new().unwrap();
        let core_1 = AppCore::open(profile_1.path()).await.unwrap();
        let restored_id = restore_external_backup(
            &core_1,
            legacy_path.clone(),
            &format!("Restaurada v{version}"),
        )
        .await;

        let ms = core_1.library().manuscript(&restored_id).await.unwrap();
        assert!(ms.check_structure().await.unwrap().is_empty());
        let doc = ms.document("sc-1").await.unwrap();
        assert_eq!(
            doc.content,
            plain_doc("Prosa antiga com acentuação: coração, travessão — e memória.")
        );

        // Conferir relação e anexo intactos após migração.
        let sheets = core_1.library().sheets(&restored_id).await.unwrap();
        let rels = sheets.entity_relationships("ent-1").await.unwrap();
        assert_eq!(rels.len(), 1);
        assert_eq!(rels[0].state, "Partida");

        let files = core_1.library().files(&restored_id).await.unwrap();
        let (bytes, mime) = files.bytes("asset-1").await.unwrap();
        assert_eq!(mime, "image/png");
        assert_eq!(bytes, expected_png);

        // Edição de publicação abre com padrões limpos e aceita nova configuração.
        let mut ed = core_1
            .library()
            .publication_edition(&restored_id, "book-1")
            .await
            .unwrap();
        assert!(ed.author.is_empty());
        ed.author = "Autor Migrado".into();
        core_1
            .library()
            .save_publication_edition(
                &restored_id,
                "book-1",
                PublicationEditionInput {
                    template: ed.template,
                    author: ed.author,
                    scene_titles: ed.scene_titles,
                    cover_asset_id: ed.cover_asset_id,
                    cover: ed.cover,
                    opening: ed.opening,
                    closing: ed.closing,
                    texts: ed.texts,
                    layout: ed.layout,
                },
            )
            .await
            .unwrap();

        // Editar cena, criar versão e gerar novo backup no esquema atual.
        let next_doc = plain_doc("Prosa revisada após migração da versão anterior.");
        ms.save_document("sc-1", doc.revision, &next_doc)
            .await
            .unwrap();
        ms.create_version("sc-1", "Pós-migração").await.unwrap();

        let snap_1 = capture_snapshot(core_1.library(), &restored_id).await;
        let new_backup = core_1.library().create_backup(&restored_id).await.unwrap();
        let new_backup_path = profile_1
            .path()
            .join(DEFAULT_BACKUP_DIR)
            .join(&new_backup.file_name);
        core_1.close().await;

        // Perfil separado 2: restaurar o novo backup e comparar tudo.
        let profile_2 = TempDir::new().unwrap();
        let core_2 = AppCore::open(profile_2.path()).await.unwrap();
        let roundtrip_id =
            restore_external_backup(&core_2, new_backup_path, &format!("Ida e volta v{version}"))
                .await;
        let snap_2 = capture_snapshot(core_2.library(), &roundtrip_id).await;
        assert_eq!(snap_2, snap_1);
        core_2.close().await;

        // O backup legado original permanece intocado bit a bit.
        assert_eq!(file_digest(&legacy_path), original_digest);
    }
}

#[tokio::test]
async fn recovery_preserves_originals_on_corruption_blocked_destination_and_interrupted_temp() {
    let profile_a = TempDir::new().unwrap();
    let profile_b = TempDir::new().unwrap();
    let export_dir = TempDir::new().unwrap();

    let core_a = AppCore::open(profile_a.path()).await.unwrap();
    let lib_a = core_a.library();
    let project = lib_a
        .create(ProjectDetails {
            name: "Recuperação".into(),
            description: String::new(),
            genre: String::new(),
        })
        .await
        .unwrap();
    let ms = lib_a.manuscript(&project.id).await.unwrap();
    let book = ms
        .create_book(BookDetails {
            title: "Livro seguro".into(),
            subtitle: String::new(),
            genre: String::new(),
            description: String::new(),
            word_goal: None,
        })
        .await
        .unwrap();
    let ch = ms
        .create_node(
            &book.id,
            NewNode {
                kind: NodeKind::Chapter,
                parent_id: None,
                title: "Capítulo único".into(),
            },
        )
        .await
        .unwrap();
    let sc = ms
        .create_node(
            &book.id,
            NewNode {
                kind: NodeKind::Scene,
                parent_id: Some(ch.id),
                title: "Cena 1".into(),
            },
        )
        .await
        .unwrap();
    ms.save_document(&sc.id, 0, &plain_doc("Conteúdo protegido."))
        .await
        .unwrap();

    // 1. Exportar TXT e proteger o destino como somente leitura; nova gravação falha sem tocar no original.
    let opts = PublicationOptions {
        book_id: book.id.clone(),
        chapters: None,
        scene_titles: false,
        opening: None,
        closing: None,
    };
    let preview = lib_a.publication_preview(&project.id, &opts).await.unwrap();
    let txt_path = export_dir.path().join("livro.txt");
    let target = PublicationTarget::selected(&txt_path).unwrap();
    lib_a
        .export_txt(&project.id, &opts, &preview.review_id, target, true, || {
            false
        })
        .await
        .unwrap();
    let txt_digest = file_digest(&txt_path);

    let mut perms = fs::metadata(&txt_path).unwrap().permissions();
    perms.set_readonly(true);
    fs::set_permissions(&txt_path, perms.clone()).unwrap();
    assert!(PublicationTarget::selected(&txt_path).is_err());
    assert_eq!(file_digest(&txt_path), txt_digest);

    // Restaurar permissão para limpeza do TempDir no Windows.
    perms.set_readonly(false);
    fs::set_permissions(&txt_path, perms).unwrap();

    // 2. Criar backup válido e uma cópia adulterada; cópia adulterada é recusada sem criar projeto parcial.
    let backup = lib_a.create_backup(&project.id).await.unwrap();
    let backup_path = profile_a
        .path()
        .join(DEFAULT_BACKUP_DIR)
        .join(&backup.file_name);
    let backup_digest = file_digest(&backup_path);

    let corrupted_path = export_dir.path().join("adulterado.enredo");
    fs::write(&corrupted_path, b"nao e um zip valido").unwrap();

    let core_b = AppCore::open(profile_b.path()).await.unwrap();
    let check = core_b
        .library()
        .check_backup_file(corrupted_path)
        .await
        .unwrap();
    assert!(matches!(
        check,
        BackupCheck::Invalid {
            problem: BackupProblem::NotAnArchive,
            ..
        }
    ));
    assert!(core_b.library().list().await.unwrap().is_empty());

    // 3. Simular sobra de arquivo temporário antigo de backup interrompido + drop abrupto.
    let library_root = profile_a.path().join("library");
    let project_folder = fs::read_dir(&library_root)
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let stale_temp = project_folder.join(".backup-interrompido.db");
    fs::write(&stale_temp, b"temporario parcial").unwrap();
    let two_hours_ago = std::time::SystemTime::now() - std::time::Duration::from_secs(7200);
    fs::File::options()
        .write(true)
        .open(&stale_temp)
        .unwrap()
        .set_modified(two_hours_ago)
        .unwrap();
    drop(core_a);

    // Reabrir limpa a sobra antiga e mantém a obra íntegra.
    let reopened = AppCore::open_with(CoreConfig::in_dir(profile_a.path()))
        .await
        .unwrap();
    reopened.library().open(&project.id).await.unwrap();
    assert!(!stale_temp.exists());
    let snap_reopened = capture_snapshot(reopened.library(), &project.id).await;
    reopened.close().await;

    // Restaurar o backup original no Perfil B coincide integralmente e preserva o arquivo original.
    let restored_id =
        restore_external_backup(&core_b, backup_path.clone(), "Recuperação (cópia)").await;
    let snap_b = capture_snapshot(core_b.library(), &restored_id).await;
    assert_eq!(snap_b, snap_reopened);
    core_b.close().await;

    assert_eq!(file_digest(&backup_path), backup_digest);
}
