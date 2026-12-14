//! A pasta de um projeto em disco: `project.db` e arquivos associados.

use std::path::Path;

use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions, SqliteRow};
use sqlx::{Row, SqlitePool};

use crate::error::{CoreError, CoreResult};
use crate::infrastructure::db::{Database, DatabaseKind};

/// Nome do banco dentro da pasta do projeto.
pub const PROJECT_DATABASE_FILE: &str = "project.db";
/// Pasta de arquivos pesados (capas e, mais adiante, outras imagens).
pub const ASSETS_DIR: &str = "assets";

/// Versão do formato da pasta do projeto (não do esquema do banco, que é
/// controlado pelas migrações).
const PROJECT_FORMAT_VERSION: i64 = 1;

/// A linha única de `project_meta`: a fonte da verdade sobre o projeto.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProjectMeta {
    pub id: String,
    pub name: String,
    pub description: String,
    pub genre: String,
    pub created_at: String,
    pub updated_at: String,
    pub archived_at: Option<String>,
}

/// Abre o banco do projeto, aplicando migrações pendentes (com backup prévio
/// quando o banco já tem dados).
pub async fn open(project_dir: &Path) -> CoreResult<Database> {
    Database::open(
        &project_dir.join(PROJECT_DATABASE_FILE),
        DatabaseKind::Project,
    )
    .await
}

pub async fn insert_meta(database: &Database, meta: &ProjectMeta) -> CoreResult<()> {
    sqlx::query(
        "INSERT INTO project_meta \
         (id, name, format_version, created_with, created_at, updated_at, description, genre, \
          archived_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
    )
    .bind(&meta.id)
    .bind(&meta.name)
    .bind(PROJECT_FORMAT_VERSION)
    .bind(env!("CARGO_PKG_VERSION"))
    .bind(&meta.created_at)
    .bind(&meta.updated_at)
    .bind(&meta.description)
    .bind(&meta.genre)
    .bind(&meta.archived_at)
    .execute(database.pool())
    .await?;
    Ok(())
}

pub async fn read_meta(database: &Database) -> CoreResult<ProjectMeta> {
    let row = sqlx::query(
        "SELECT id, name, description, genre, created_at, updated_at, archived_at \
         FROM project_meta LIMIT 1",
    )
    .fetch_optional(database.pool())
    .await?;
    match row {
        Some(row) => meta_from_row(&row, true),
        None => Err(CoreError::not_found(
            "project metadata",
            database.path().display().to_string(),
        )),
    }
}

pub async fn update_details(
    database: &Database,
    name: &str,
    description: &str,
    genre: &str,
    updated_at: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE project_meta SET name = ?1, description = ?2, genre = ?3, updated_at = ?4")
        .bind(name)
        .bind(description)
        .bind(genre)
        .bind(updated_at)
        .execute(database.pool())
        .await?;
    Ok(())
}

pub async fn set_archived(
    database: &Database,
    archived_at: Option<&str>,
    updated_at: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE project_meta SET archived_at = ?1, updated_at = ?2")
        .bind(archived_at)
        .bind(updated_at)
        .execute(database.pool())
        .await?;
    Ok(())
}

/// Dá identidade própria a uma cópia recém-criada de outro projeto. A cópia
/// começa sem sessão aberta: a do original (que pode estar em uso) não é dela.
pub async fn assign_new_identity(
    database: &Database,
    id: &str,
    name: &str,
    now: &str,
) -> CoreResult<()> {
    let mut tx = database.pool().begin().await?;
    sqlx::query(
        "UPDATE project_meta SET id = ?1, name = ?2, created_at = ?3, updated_at = ?3, \
         created_with = ?4, archived_at = NULL",
    )
    .bind(id)
    .bind(name)
    .bind(now)
    .bind(env!("CARGO_PKG_VERSION"))
    .execute(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM project_session")
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

/// Grava em `target` uma cópia consistente do banco, mesmo com ele em uso.
/// Falha se `target` já existir: nunca sobrescreve.
pub async fn copy_database(database: &Database, target: &Path) -> CoreResult<()> {
    sqlx::query("VACUUM INTO ?1")
        .bind(target.to_string_lossy().into_owned())
        .execute(database.pool())
        .await?;
    Ok(())
}

/// Lê `project_meta` sem alterar o arquivo: abre só para leitura e não aplica
/// migrações. Usado para reconhecer pastas de projeto ao reconstruir o
/// catálogo, inclusive de projetos criados por versões anteriores.
///
/// Devolve `None` quando o banco não tem a tabela ou a linha de metadados.
pub async fn peek_meta(project_dir: &Path) -> CoreResult<Option<ProjectMeta>> {
    let path = project_dir.join(PROJECT_DATABASE_FILE);
    let options = SqliteConnectOptions::new().filename(&path).read_only(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await?;
    let result = peek_meta_in(&pool).await;
    pool.close().await;
    result
}

async fn peek_meta_in(pool: &SqlitePool) -> CoreResult<Option<ProjectMeta>> {
    let columns: Vec<String> =
        sqlx::query_scalar("SELECT name FROM pragma_table_info('project_meta')")
            .fetch_all(pool)
            .await?;
    if columns.is_empty() {
        return Ok(None);
    }

    // Bancos anteriores à migração 0002 não têm as colunas de detalhes.
    let has_details = columns.iter().any(|column| column == "archived_at");
    let query = if has_details {
        "SELECT id, name, description, genre, created_at, updated_at, archived_at \
         FROM project_meta LIMIT 1"
    } else {
        "SELECT id, name, created_at, updated_at FROM project_meta LIMIT 1"
    };
    let row = sqlx::query(query).fetch_optional(pool).await?;
    row.map(|row| meta_from_row(&row, has_details)).transpose()
}

fn meta_from_row(row: &SqliteRow, has_details: bool) -> CoreResult<ProjectMeta> {
    Ok(ProjectMeta {
        id: row.try_get("id")?,
        name: row.try_get("name")?,
        description: if has_details {
            row.try_get("description")?
        } else {
            String::new()
        },
        genre: if has_details {
            row.try_get("genre")?
        } else {
            String::new()
        },
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
        archived_at: if has_details {
            row.try_get("archived_at")?
        } else {
            None
        },
    })
}

/// Copia uma pasta inteira. Falha se encontrar algo que não seja arquivo ou
/// pasta comum (links simbólicos não são seguidos nem copiados).
pub fn copy_dir(from: &Path, to: &Path) -> CoreResult<()> {
    std::fs::create_dir_all(to).map_err(|source| CoreError::io(to, source))?;
    let entries = std::fs::read_dir(from).map_err(|source| CoreError::io(from, source))?;
    for entry in entries {
        let entry = entry.map_err(|source| CoreError::io(from, source))?;
        let source_path = entry.path();
        let target_path = to.join(entry.file_name());
        let file_type = entry
            .file_type()
            .map_err(|source| CoreError::io(&source_path, source))?;
        if file_type.is_dir() {
            copy_dir(&source_path, &target_path)?;
        } else if file_type.is_file() {
            std::fs::copy(&source_path, &target_path)
                .map_err(|source| CoreError::io(&source_path, source))?;
        } else {
            return Err(CoreError::io(
                &source_path,
                std::io::Error::new(
                    std::io::ErrorKind::InvalidInput,
                    "only regular files and folders can be copied",
                ),
            ));
        }
    }
    Ok(())
}

/// Contador de alterações do projeto (ver migração 0006).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChangeState {
    pub counter: i64,
    pub backed_up: i64,
    pub last_auto_backup_at: Option<String>,
}

impl ChangeState {
    /// Há alterações que nenhum backup guardou.
    pub fn changed(&self) -> bool {
        self.counter != self.backed_up
    }
}

pub async fn change_state(database: &Database) -> CoreResult<ChangeState> {
    let row = sqlx::query(
        "SELECT counter, backed_up, last_auto_backup_at FROM project_changes WHERE id = 1",
    )
    .fetch_one(database.pool())
    .await?;
    Ok(ChangeState {
        counter: row.try_get("counter")?,
        backed_up: row.try_get("backed_up")?,
        last_auto_backup_at: row.try_get("last_auto_backup_at")?,
    })
}

/// Registra que um backup guardou o projeto até `counter`. Com `auto_at`,
/// registra também o instante do backup automático.
pub async fn mark_backed_up(
    database: &Database,
    counter: i64,
    auto_at: Option<&str>,
) -> CoreResult<()> {
    sqlx::query(
        "UPDATE project_changes SET backed_up = max(backed_up, ?1), \
         last_auto_backup_at = coalesce(?2, last_auto_backup_at) WHERE id = 1",
    )
    .bind(counter)
    .bind(auto_at)
    .execute(database.pool())
    .await?;
    Ok(())
}
