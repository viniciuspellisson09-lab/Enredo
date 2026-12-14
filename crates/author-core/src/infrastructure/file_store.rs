//! SQL do acervo de arquivos (etapa 2.6): arquivos, pastas e ligações com
//! fichas e notas. As capas (`kind = 'cover'`) ficam fora do acervo.

use std::path::Path;

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::asset::{
    AssetFields, AssetFolder, AssetSummary, AssetTrashItem, FileType, InspectedFile, NoteRef,
};
use crate::domain::relationship::RelatedEntity;
use crate::error::{CoreError, CoreResult};

fn stored_invalid(what: &str) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(
        format!("stored {what} is invalid").into(),
    ))
}

/// Grava o arquivo em `assets/` com o nome pelo hash, sem sobrescrever (o
/// mesmo nome é o mesmo conteúdo). Escreve num temporário e renomeia, para
/// nunca deixar um arquivo pela metade. Devolve `true` se o criou agora.
pub fn write_file(assets_dir: &Path, file_name: &str, bytes: &[u8]) -> CoreResult<bool> {
    std::fs::create_dir_all(assets_dir).map_err(|source| CoreError::io(assets_dir, source))?;
    let target = assets_dir.join(file_name);
    if target.is_file() {
        return Ok(false);
    }
    let partial = assets_dir.join(format!("{file_name}.partial"));
    std::fs::write(&partial, bytes).map_err(|source| CoreError::io(&partial, source))?;
    std::fs::rename(&partial, &target).map_err(|source| {
        let _ = std::fs::remove_file(&partial);
        CoreError::io(&target, source)
    })?;
    Ok(true)
}

macro_rules! asset_columns {
    () => {
        concat!(
            "a.id, a.kind, a.name, a.mime, a.file_name, a.byte_size, a.width, a.height, ",
            "a.folder_id, a.source, a.description, a.created_at, a.updated_at, a.deleted_at, ",
            $crate::tags_json!("asset", "a.id"),
            " AS tags"
        )
    };
}

/// Um arquivo como está no banco.
#[derive(Debug, Clone)]
pub struct AssetRecord {
    pub summary: AssetSummary,
    pub kind: String,
    pub file_name: String,
    pub deleted_at: Option<String>,
}

impl AssetRecord {
    pub fn file_type(&self) -> Option<FileType> {
        FileType::from_mime(&self.summary.mime)
    }

    pub fn is_live_file(&self) -> bool {
        self.kind == "file" && self.deleted_at.is_none()
    }
}

fn dimension(row: &SqliteRow, column: &str) -> CoreResult<Option<u32>> {
    let value: Option<i64> = row.try_get(column)?;
    value
        .map(|value| u32::try_from(value).map_err(|_| stored_invalid(column)))
        .transpose()
}

fn asset_from_row(row: &SqliteRow) -> CoreResult<AssetRecord> {
    let mime: String = row.try_get("mime")?;
    let file_type = FileType::from_mime(&mime).ok_or_else(|| stored_invalid("mime"))?;
    let byte_size: i64 = row.try_get("byte_size")?;
    let tags: String = row.try_get("tags")?;
    Ok(AssetRecord {
        summary: AssetSummary {
            id: row.try_get("id")?,
            name: row.try_get("name")?,
            mime,
            group: file_type.group(),
            extension: file_type.extension().to_owned(),
            byte_size: u64::try_from(byte_size).map_err(|_| stored_invalid("byte size"))?,
            width: dimension(row, "width")?,
            height: dimension(row, "height")?,
            folder_id: row.try_get("folder_id")?,
            tags: serde_json::from_str(&tags).map_err(|_| stored_invalid("tags"))?,
            source: row.try_get("source")?,
            description: row.try_get("description")?,
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
        },
        kind: row.try_get("kind")?,
        file_name: row.try_get("file_name")?,
        deleted_at: row.try_get("deleted_at")?,
    })
}

fn summaries(rows: &[SqliteRow]) -> CoreResult<Vec<AssetSummary>> {
    rows.iter()
        .map(|row| asset_from_row(row).map(|record| record.summary))
        .collect()
}

pub async fn find_asset(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<AssetRecord>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        asset_columns!(),
        " FROM assets a WHERE a.id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(asset_from_row).transpose()
}

pub async fn find_by_hash(
    conn: &mut SqliteConnection,
    sha256: &str,
) -> CoreResult<Option<AssetRecord>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        asset_columns!(),
        " FROM assets a WHERE a.sha256 = ?1"
    ))
    .bind(sha256)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(asset_from_row).transpose()
}

/// Arquivos do acervo fora da lixeira, por nome.
pub async fn live_files(conn: &mut SqliteConnection) -> CoreResult<Vec<AssetSummary>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        asset_columns!(),
        " FROM assets a WHERE a.kind = 'file' AND a.deleted_at IS NULL ",
        "ORDER BY a.name COLLATE NOCASE, a.id"
    ))
    .fetch_all(conn)
    .await?;
    summaries(&rows)
}

pub async fn insert_file(
    conn: &mut SqliteConnection,
    id: &str,
    file: &InspectedFile,
    folder_id: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO assets (id, kind, file_name, mime, sha256, byte_size, width, height, ",
        "name, folder_id, created_at, updated_at) ",
        "VALUES (?1, 'file', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)"
    ))
    .bind(id)
    .bind(file.file_name())
    .bind(file.kind.mime())
    .bind(&file.sha256)
    .bind(i64::try_from(file.byte_size).unwrap_or(i64::MAX))
    .bind(file.width.map(i64::from))
    .bind(file.height.map(i64::from))
    .bind(&file.name)
    .bind(folder_id)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

/// Traz para o acervo um arquivo que já existia como capa ou estava na
/// lixeira.
pub async fn bring_into_library(
    conn: &mut SqliteConnection,
    id: &str,
    name: &str,
    folder_id: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE assets SET kind = 'file', deleted_at = NULL, ",
        "name = CASE WHEN name = '' THEN ?2 ELSE name END, ",
        "folder_id = coalesce(?3, folder_id), updated_at = ?4 WHERE id = ?1"
    ))
    .bind(id)
    .bind(name)
    .bind(folder_id)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_fields(
    conn: &mut SqliteConnection,
    id: &str,
    fields: &AssetFields,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE assets SET name = ?2, source = ?3, description = ?4, folder_id = ?5, ",
        "updated_at = ?6 WHERE id = ?1"
    ))
    .bind(id)
    .bind(&fields.name)
    .bind(&fields.source)
    .bind(&fields.description)
    .bind(&fields.folder_id)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn touch(conn: &mut SqliteConnection, id: &str, now: &str) -> CoreResult<()> {
    sqlx::query("UPDATE assets SET updated_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_deleted(
    conn: &mut SqliteConnection,
    id: &str,
    deleted_at: Option<&str>,
) -> CoreResult<()> {
    sqlx::query("UPDATE assets SET deleted_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(deleted_at)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn trashed_files(conn: &mut SqliteConnection) -> CoreResult<Vec<AssetTrashItem>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        asset_columns!(),
        " FROM assets a WHERE a.kind = 'file' AND a.deleted_at IS NOT NULL ",
        "ORDER BY a.deleted_at DESC, a.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            let record = asset_from_row(row)?;
            Ok(AssetTrashItem {
                id: record.summary.id,
                name: record.summary.name,
                group: record.summary.group,
                deleted_at: record.deleted_at.unwrap_or_default(),
            })
        })
        .collect()
}

pub async fn delete_asset(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM assets WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

// ------------------------------------------------------------------- usos

/// Fichas (também na lixeira) que usam a imagem como imagem principal ou num
/// campo de imagem, por nome.
pub async fn image_of(conn: &mut SqliteConnection, id: &str) -> CoreResult<Vec<RelatedEntity>> {
    let rows = sqlx::query(concat!(
        "SELECT e.id, e.name, e.category_id FROM entities e WHERE e.image_asset_id = ?1 ",
        "OR EXISTS (SELECT 1 FROM entity_values v JOIN template_fields f ON f.id = v.field_id ",
        "WHERE v.entity_id = e.id AND f.field_type = 'image' AND v.value ->> '$' = ?1) ",
        "ORDER BY e.name COLLATE NOCASE, e.id"
    ))
    .bind(id)
    .fetch_all(conn)
    .await?;
    related_entities(&rows)
}

/// `true` se a imagem é a capa do projeto ou de um livro (também na lixeira).
pub async fn used_as_cover(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let found: Option<i64> = sqlx::query_scalar(concat!(
        "SELECT 1 FROM project_meta WHERE cover_asset_id = ?1 ",
        "UNION SELECT 1 FROM books WHERE cover_asset_id = ?1 ",
        "UNION SELECT 1 FROM publication_editions WHERE cover_asset_id = ?1 ",
        "OR json_extract(payload, '$.cover.back.crop.assetId') = ?1 LIMIT 1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    Ok(found.is_some())
}

fn related_entities(rows: &[SqliteRow]) -> CoreResult<Vec<RelatedEntity>> {
    rows.iter()
        .map(|row| {
            Ok(RelatedEntity {
                id: row.try_get("id")?,
                name: row.try_get("name")?,
                category_id: row.try_get("category_id")?,
            })
        })
        .collect()
}

/// Fichas fora da lixeira ligadas ao arquivo.
pub async fn linked_entities(
    conn: &mut SqliteConnection,
    asset_id: &str,
) -> CoreResult<Vec<RelatedEntity>> {
    let rows = sqlx::query(concat!(
        "SELECT e.id, e.name, e.category_id FROM asset_links l ",
        "JOIN entities e ON e.id = l.entity_id ",
        "WHERE l.asset_id = ?1 AND e.deleted_at IS NULL ORDER BY e.name COLLATE NOCASE, e.id"
    ))
    .bind(asset_id)
    .fetch_all(conn)
    .await?;
    related_entities(&rows)
}

/// Notas fora da lixeira em que o arquivo está anexado.
pub async fn linked_notes(conn: &mut SqliteConnection, asset_id: &str) -> CoreResult<Vec<NoteRef>> {
    let rows = sqlx::query(concat!(
        "SELECT n.id, n.title FROM asset_links l JOIN notes n ON n.id = l.note_id ",
        "WHERE l.asset_id = ?1 AND n.deleted_at IS NULL ORDER BY n.title COLLATE NOCASE, n.id"
    ))
    .bind(asset_id)
    .fetch_all(conn)
    .await?;
    note_refs(&rows)
}

pub fn note_refs(rows: &[SqliteRow]) -> CoreResult<Vec<NoteRef>> {
    rows.iter()
        .map(|row| {
            Ok(NoteRef {
                id: row.try_get("id")?,
                title: row.try_get("title")?,
            })
        })
        .collect()
}

/// Arquivos do acervo (fora da lixeira) ligados a uma ficha, por nome.
pub async fn entity_files(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<Vec<AssetSummary>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        asset_columns!(),
        " FROM asset_links l JOIN assets a ON a.id = l.asset_id ",
        "WHERE l.entity_id = ?1 AND a.kind = 'file' AND a.deleted_at IS NULL ",
        "ORDER BY a.name COLLATE NOCASE, a.id"
    ))
    .bind(entity_id)
    .fetch_all(conn)
    .await?;
    summaries(&rows)
}

/// Arquivos do acervo (fora da lixeira) anexados a uma nota, por nome.
pub async fn note_files(
    conn: &mut SqliteConnection,
    note_id: &str,
) -> CoreResult<Vec<AssetSummary>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        asset_columns!(),
        " FROM asset_links l JOIN assets a ON a.id = l.asset_id ",
        "WHERE l.note_id = ?1 AND a.kind = 'file' AND a.deleted_at IS NULL ",
        "ORDER BY a.name COLLATE NOCASE, a.id"
    ))
    .bind(note_id)
    .fetch_all(conn)
    .await?;
    summaries(&rows)
}

pub async fn link_entity(
    conn: &mut SqliteConnection,
    asset_id: &str,
    entity_id: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(
        "INSERT OR IGNORE INTO asset_links (asset_id, entity_id, created_at) VALUES (?1, ?2, ?3)",
    )
    .bind(asset_id)
    .bind(entity_id)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn unlink_entity(
    conn: &mut SqliteConnection,
    asset_id: &str,
    entity_id: &str,
) -> CoreResult<()> {
    sqlx::query("DELETE FROM asset_links WHERE asset_id = ?1 AND entity_id = ?2")
        .bind(asset_id)
        .bind(entity_id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn link_note(
    conn: &mut SqliteConnection,
    asset_id: &str,
    note_id: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(
        "INSERT OR IGNORE INTO asset_links (asset_id, note_id, created_at) VALUES (?1, ?2, ?3)",
    )
    .bind(asset_id)
    .bind(note_id)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn unlink_note(
    conn: &mut SqliteConnection,
    asset_id: &str,
    note_id: &str,
) -> CoreResult<()> {
    sqlx::query("DELETE FROM asset_links WHERE asset_id = ?1 AND note_id = ?2")
        .bind(asset_id)
        .bind(note_id)
        .execute(conn)
        .await?;
    Ok(())
}

// ------------------------------------------------------------------ pastas

pub async fn folders(conn: &mut SqliteConnection) -> CoreResult<Vec<AssetFolder>> {
    let rows = sqlx::query(concat!(
        "SELECT f.id, f.name, f.position, (SELECT count(*) FROM assets a ",
        "WHERE a.folder_id = f.id AND a.kind = 'file' AND a.deleted_at IS NULL) AS asset_count ",
        "FROM asset_folders f ORDER BY f.position, f.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            let position: i64 = row.try_get("position")?;
            let count: i64 = row.try_get("asset_count")?;
            Ok(AssetFolder {
                id: row.try_get("id")?,
                name: row.try_get("name")?,
                position: u32::try_from(position).map_err(|_| stored_invalid("position"))?,
                asset_count: u32::try_from(count).unwrap_or(u32::MAX),
            })
        })
        .collect()
}

pub async fn folder_exists(conn: &mut SqliteConnection, id: &str) -> CoreResult<bool> {
    let found: Option<i64> = sqlx::query_scalar("SELECT 1 FROM asset_folders WHERE id = ?1")
        .bind(id)
        .fetch_optional(conn)
        .await?;
    Ok(found.is_some())
}

pub async fn insert_folder(
    conn: &mut SqliteConnection,
    id: &str,
    name: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO asset_folders (id, name, position, created_at, updated_at) ",
        "VALUES (?1, ?2, (SELECT coalesce(max(position) + 1, 0) FROM asset_folders), ?3, ?3)"
    ))
    .bind(id)
    .bind(name)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn rename_folder(
    conn: &mut SqliteConnection,
    id: &str,
    name: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE asset_folders SET name = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(name)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

/// Apaga a pasta; os arquivos dela ficam sem pasta.
pub async fn delete_folder(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM asset_folders WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}
