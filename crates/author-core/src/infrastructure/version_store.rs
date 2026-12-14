//! SQL do histórico de versões e da marca de sessão de um projeto.
//!
//! Funções sobre uma conexão (em geral, dentro de uma transação aberta pelo
//! serviço). As regras ficam em `domain::version` e `application`.

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::manuscript::NodeKind;
use crate::domain::session::ChangedText;
use crate::domain::timestamp::parse_iso_utc;
use crate::domain::version::{DocumentVersion, VersionKind, VersionStamp};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::manuscript_store::count;

macro_rules! version_columns {
    () => {
        "id, document_id, revision, kind, label, word_count, char_count, created_at"
    };
}

fn invalid_row(what: &str) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(what.to_owned().into()))
}

fn version_from_row(row: &SqliteRow) -> CoreResult<DocumentVersion> {
    let kind: String = row.try_get("kind")?;
    Ok(DocumentVersion {
        id: row.try_get("id")?,
        revision: count(row, "revision")?,
        kind: VersionKind::from_db(&kind)
            .ok_or_else(|| invalid_row(&format!("unknown version kind `{kind}`")))?,
        label: row.try_get("label")?,
        word_count: count(row, "word_count")?,
        char_count: count(row, "char_count")?,
        created_at: row.try_get("created_at")?,
    })
}

/// Guarda o texto `document_id`, como está gravado agora, como uma versão.
pub async fn snapshot_document(
    conn: &mut SqliteConnection,
    version_id: &str,
    document_id: &str,
    kind: VersionKind,
    label: &str,
    now: &str,
) -> CoreResult<DocumentVersion> {
    let row = sqlx::query(concat!(
        "INSERT INTO document_versions (id, document_id, revision, content, schema_version, ",
        "word_count, char_count, content_hash, kind, label, created_at) ",
        "SELECT ?1, id, revision, content, schema_version, word_count, char_count, ",
        "content_hash, ?3, ?4, ?5 FROM documents WHERE id = ?2 ",
        "RETURNING ",
        version_columns!()
    ))
    .bind(version_id)
    .bind(document_id)
    .bind(kind.as_db())
    .bind(label)
    .bind(now)
    .fetch_optional(conn)
    .await?
    .ok_or_else(|| CoreError::not_found("document", document_id.to_owned()))?;
    version_from_row(&row)
}

/// Revisão e data da versão mais recente de um texto.
pub async fn latest_version(
    conn: &mut SqliteConnection,
    document_id: &str,
) -> CoreResult<Option<(u32, String)>> {
    let row = sqlx::query(
        "SELECT revision, created_at FROM document_versions WHERE document_id = ?1 \
         ORDER BY created_at DESC, rowid DESC LIMIT 1",
    )
    .bind(document_id)
    .fetch_optional(conn)
    .await?;
    row.map(|row| Ok((count(&row, "revision")?, row.try_get("created_at")?)))
        .transpose()
}

/// Versões de um texto, da mais recente para a mais antiga.
pub async fn list_versions(
    conn: &mut SqliteConnection,
    document_id: &str,
) -> CoreResult<Vec<DocumentVersion>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        version_columns!(),
        " FROM document_versions WHERE document_id = ?1 ",
        "ORDER BY created_at DESC, rowid DESC"
    ))
    .bind(document_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(version_from_row).collect()
}

/// Uma versão com o conteúdo.
pub struct VersionRecord {
    pub document_id: String,
    pub version: DocumentVersion,
    pub content: String,
    pub schema_version: u32,
    pub content_hash: String,
}

pub async fn find_version(
    conn: &mut SqliteConnection,
    version_id: &str,
) -> CoreResult<Option<VersionRecord>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        version_columns!(),
        ", content, schema_version, content_hash FROM document_versions WHERE id = ?1"
    ))
    .bind(version_id)
    .fetch_optional(conn)
    .await?;
    row.map(|row| {
        Ok(VersionRecord {
            document_id: row.try_get("document_id")?,
            version: version_from_row(&row)?,
            content: row.try_get("content")?,
            schema_version: count(&row, "schema_version")?,
            content_hash: row.try_get("content_hash")?,
        })
    })
    .transpose()
}

/// Tipo e data de cada versão de um texto, para a poda.
pub async fn version_stamps(
    conn: &mut SqliteConnection,
    document_id: &str,
) -> CoreResult<Vec<VersionStamp>> {
    let rows =
        sqlx::query("SELECT id, kind, created_at FROM document_versions WHERE document_id = ?1")
            .bind(document_id)
            .fetch_all(conn)
            .await?;
    rows.iter()
        .map(|row| {
            let id: String = row.try_get("id")?;
            let kind: String = row.try_get("kind")?;
            let created_at: String = row.try_get("created_at")?;
            Ok(VersionStamp {
                kind: VersionKind::from_db(&kind)
                    .ok_or_else(|| invalid_row(&format!("unknown version kind `{kind}`")))?,
                created_at: parse_iso_utc(&created_at).ok_or_else(|| {
                    invalid_row(&format!(
                        "version `{id}` has an invalid date `{created_at}`"
                    ))
                })?,
                id,
            })
        })
        .collect()
}

pub async fn delete_version(conn: &mut SqliteConnection, version_id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM document_versions WHERE id = ?1")
        .bind(version_id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Textos com versões, para a poda de todo o projeto.
pub async fn documents_with_versions(conn: &mut SqliteConnection) -> CoreResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT DISTINCT document_id FROM document_versions")
            .fetch_all(conn)
            .await?,
    )
}

/// Textos cuja revisão atual ainda não está em nenhuma versão.
pub async fn documents_without_current_version(
    conn: &mut SqliteConnection,
) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(
        "SELECT d.id FROM documents d WHERE d.revision > coalesce(\
         (SELECT max(v.revision) FROM document_versions v WHERE v.document_id = d.id), 0)",
    )
    .fetch_all(conn)
    .await?)
}

// ------------------------------------------------------------- sessão

/// Início da sessão marcada como aberta, se houver.
pub async fn open_session(conn: &mut SqliteConnection) -> CoreResult<Option<String>> {
    Ok(
        sqlx::query_scalar("SELECT started_at FROM project_session WHERE id = 1")
            .fetch_optional(conn)
            .await?,
    )
}

pub async fn start_session(
    conn: &mut SqliteConnection,
    started_at: &str,
    app_version: &str,
) -> CoreResult<()> {
    sqlx::query(
        "INSERT INTO project_session (id, started_at, app_version) VALUES (1, ?1, ?2) \
         ON CONFLICT (id) DO UPDATE SET started_at = excluded.started_at, \
         app_version = excluded.app_version",
    )
    .bind(started_at)
    .bind(app_version)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn end_session(conn: &mut SqliteConnection) -> CoreResult<()> {
    sqlx::query("DELETE FROM project_session")
        .execute(conn)
        .await?;
    Ok(())
}

/// Textos visíveis salvos a partir de `since`, do mais recente para o mais antigo.
pub async fn texts_saved_since(
    conn: &mut SqliteConnection,
    since: &str,
) -> CoreResult<Vec<ChangedText>> {
    let rows = sqlx::query(
        "SELECT n.id AS node_id, n.book_id, b.title AS book_title, n.kind, n.title, \
         d.updated_at FROM documents d \
         JOIN manuscript_nodes n ON n.id = d.node_id \
         JOIN books b ON b.id = n.book_id \
         WHERE d.updated_at >= ?1 AND n.deleted_at IS NULL AND b.deleted_at IS NULL \
         ORDER BY d.updated_at DESC",
    )
    .bind(since)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            let kind: String = row.try_get("kind")?;
            Ok(ChangedText {
                node_id: row.try_get("node_id")?,
                book_id: row.try_get("book_id")?,
                book_title: row.try_get("book_title")?,
                kind: NodeKind::parse(&kind).ok_or_else(|| {
                    invalid_row(&format!("unknown manuscript node kind `{kind}`"))
                })?,
                title: row.try_get("title")?,
                saved_at: row.try_get("updated_at")?,
            })
        })
        .collect()
}
