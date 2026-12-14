//! Arquivos do projeto (por enquanto, só capas): a tabela `assets` e a
//! pasta `assets/`.

use std::path::Path;

use sqlx::{Row, SqliteConnection};

use crate::domain::cover::CoverImage;
use crate::error::{CoreError, CoreResult};

/// Grava a imagem em `assets/` com o nome pelo hash, sem sobrescrever: se o
/// arquivo já existe, é a mesma imagem. Escreve num arquivo temporário e
/// renomeia, para nunca deixar uma capa pela metade.
pub fn write_cover_file(assets_dir: &Path, cover: &CoverImage, bytes: &[u8]) -> CoreResult<()> {
    std::fs::create_dir_all(assets_dir).map_err(|source| CoreError::io(assets_dir, source))?;
    let target = assets_dir.join(cover.file_name());
    if target.is_file() {
        return Ok(());
    }
    let partial = assets_dir.join(format!("{}.partial", cover.file_name()));
    std::fs::write(&partial, bytes).map_err(|source| CoreError::io(&partial, source))?;
    std::fs::rename(&partial, &target).map_err(|source| {
        let _ = std::fs::remove_file(&partial);
        CoreError::io(&target, source)
    })
}

/// O id da capa com este conteúdo, registrando-a se for nova.
pub async fn cover_asset_id(
    conn: &mut SqliteConnection,
    new_id: &str,
    cover: &CoverImage,
    now: &str,
) -> CoreResult<String> {
    if let Some(id) = sqlx::query_scalar::<_, String>("SELECT id FROM assets WHERE sha256 = ?1")
        .bind(&cover.sha256)
        .fetch_optional(&mut *conn)
        .await?
    {
        return Ok(id);
    }
    sqlx::query(concat!(
        "INSERT INTO assets (id, kind, file_name, mime, sha256, byte_size, width, height, ",
        "created_at, updated_at) VALUES (?1, 'cover', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)"
    ))
    .bind(new_id)
    .bind(cover.file_name())
    .bind(cover.format.mime())
    .bind(&cover.sha256)
    .bind(i64::try_from(cover.byte_size).unwrap_or(i64::MAX))
    .bind(i64::from(cover.width))
    .bind(i64::from(cover.height))
    .bind(now)
    .execute(conn)
    .await?;
    Ok(new_id.to_owned())
}

pub async fn set_project_cover(
    conn: &mut SqliteConnection,
    asset_id: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE project_meta SET cover_asset_id = ?1, updated_at = ?2")
        .bind(asset_id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

/// `false` se o livro não existe (ou está na lixeira).
pub async fn set_book_cover(
    conn: &mut SqliteConnection,
    book_id: &str,
    asset_id: Option<&str>,
    now: &str,
) -> CoreResult<bool> {
    let done = sqlx::query(concat!(
        "UPDATE books SET cover_asset_id = ?2, updated_at = ?3 ",
        "WHERE id = ?1 AND deleted_at IS NULL"
    ))
    .bind(book_id)
    .bind(asset_id)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(done.rows_affected() > 0)
}

/// Apaga os registros de capas que nada mais usa e devolve os nomes, para
/// tirá-los da pasta depois do commit. Contam como uso: capas (também de
/// livros na lixeira), imagens de fichas (também na lixeira) e imagens que o
/// histórico de uma ficha pode trazer de volta.
pub async fn remove_unused_assets(conn: &mut SqliteConnection) -> CoreResult<Vec<String>> {
    let rows = sqlx::query(concat!(
        "DELETE FROM assets WHERE kind = 'cover' AND id NOT IN (",
        "SELECT cover_asset_id FROM project_meta WHERE cover_asset_id IS NOT NULL ",
        "UNION SELECT cover_asset_id FROM books WHERE cover_asset_id IS NOT NULL ",
        "UNION SELECT image_asset_id FROM entities WHERE image_asset_id IS NOT NULL ",
        "UNION SELECT v.value ->> '$' FROM entity_values v ",
        "JOIN template_fields f ON f.id = v.field_id WHERE f.field_type = 'image' ",
        "UNION SELECT c.old_value ->> '$' FROM entity_changes c ",
        "JOIN template_fields f ON f.id = c.field_id ",
        "WHERE f.field_type = 'image' AND c.old_value IS NOT NULL ",
        "UNION SELECT c.new_value ->> '$' FROM entity_changes c ",
        "JOIN template_fields f ON f.id = c.field_id ",
        "WHERE f.field_type = 'image' AND c.new_value IS NOT NULL) ",
        "RETURNING file_name"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| row.try_get("file_name").map_err(CoreError::from))
        .collect()
}

/// Capa do projeto, palavras dos livros visíveis e soma das metas deles.
pub async fn project_progress(
    conn: &mut SqliteConnection,
) -> CoreResult<(Option<String>, u32, Option<u32>)> {
    let row = sqlx::query(concat!(
        "SELECT (SELECT a.file_name FROM project_meta m JOIN assets a ",
        "ON a.id = m.cover_asset_id LIMIT 1) AS cover, ",
        "(SELECT coalesce(sum(d.word_count), 0) FROM documents d ",
        "JOIN manuscript_nodes n ON n.id = d.node_id JOIN books b ON b.id = n.book_id ",
        "WHERE n.deleted_at IS NULL AND b.deleted_at IS NULL) AS words, ",
        "(SELECT sum(word_goal) FROM books WHERE deleted_at IS NULL) AS goal"
    ))
    .fetch_one(conn)
    .await?;
    let words: i64 = row.try_get("words")?;
    let goal: Option<i64> = row.try_get("goal")?;
    Ok((
        row.try_get("cover")?,
        u32::try_from(words).unwrap_or(u32::MAX),
        goal.map(|goal| u32::try_from(goal).unwrap_or(u32::MAX)),
    ))
}
