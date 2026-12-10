//! Catálogo de projetos em `app.db` (tabela `projects`).

use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqlitePool};

use crate::error::CoreResult;

/// Uma linha do catálogo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CatalogEntry {
    pub id: String,
    pub name: String,
    pub folder_name: String,
    pub description: String,
    pub genre: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_opened_at: Option<String>,
    pub archived_at: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ProjectCatalog {
    pool: SqlitePool,
}

impl ProjectCatalog {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    /// Todos os projetos, do aberto mais recentemente para o mais antigo.
    pub async fn list(&self) -> CoreResult<Vec<CatalogEntry>> {
        let rows = sqlx::query(
            "SELECT id, name, folder_name, description, genre, created_at, updated_at, \
             last_opened_at, archived_at \
             FROM projects \
             ORDER BY COALESCE(last_opened_at, created_at) DESC, name COLLATE NOCASE, id",
        )
        .fetch_all(&self.pool)
        .await?;
        rows.iter().map(entry_from_row).collect()
    }

    pub async fn get(&self, id: &str) -> CoreResult<Option<CatalogEntry>> {
        let row = sqlx::query(
            "SELECT id, name, folder_name, description, genre, created_at, updated_at, \
             last_opened_at, archived_at \
             FROM projects WHERE id = ?1",
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await?;
        row.as_ref().map(entry_from_row).transpose()
    }

    pub async fn insert(&self, entry: &CatalogEntry) -> CoreResult<()> {
        sqlx::query(
            "INSERT INTO projects \
             (id, name, folder_name, description, genre, created_at, updated_at, \
              last_opened_at, archived_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        )
        .bind(&entry.id)
        .bind(&entry.name)
        .bind(&entry.folder_name)
        .bind(&entry.description)
        .bind(&entry.genre)
        .bind(&entry.created_at)
        .bind(&entry.updated_at)
        .bind(&entry.last_opened_at)
        .bind(&entry.archived_at)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    /// Copia para o catálogo os dados que pertencem ao projeto.
    pub async fn sync_details(&self, entry: &CatalogEntry) -> CoreResult<()> {
        sqlx::query(
            "UPDATE projects SET name = ?2, description = ?3, genre = ?4, created_at = ?5, \
             updated_at = ?6, archived_at = ?7 WHERE id = ?1",
        )
        .bind(&entry.id)
        .bind(&entry.name)
        .bind(&entry.description)
        .bind(&entry.genre)
        .bind(&entry.created_at)
        .bind(&entry.updated_at)
        .bind(&entry.archived_at)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn set_last_opened(&self, id: &str, at: &str) -> CoreResult<()> {
        sqlx::query("UPDATE projects SET last_opened_at = ?2 WHERE id = ?1")
            .bind(id)
            .bind(at)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn set_folder(&self, id: &str, folder_name: &str) -> CoreResult<()> {
        sqlx::query("UPDATE projects SET folder_name = ?2 WHERE id = ?1")
            .bind(id)
            .bind(folder_name)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Remove apenas a linha do catálogo. Nenhum arquivo é tocado.
    pub async fn remove(&self, id: &str) -> CoreResult<()> {
        sqlx::query("DELETE FROM projects WHERE id = ?1")
            .bind(id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }
}

fn entry_from_row(row: &SqliteRow) -> CoreResult<CatalogEntry> {
    Ok(CatalogEntry {
        id: row.try_get("id")?,
        name: row.try_get("name")?,
        folder_name: row.try_get("folder_name")?,
        description: row.try_get("description")?,
        genre: row.try_get("genre")?,
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
        last_opened_at: row.try_get("last_opened_at")?,
        archived_at: row.try_get("archived_at")?,
    })
}
