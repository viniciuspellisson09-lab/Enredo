//! Conexão com SQLite, PRAGMAs obrigatórios e migrações versionadas.
//!
//! Existem dois conjuntos de migrações, embutidos no binário:
//! - `migrations/app`: o banco do aplicativo (`app.db`);
//! - `migrations/project`: o banco de cada projeto (`project.db`).
//!
//! Regras de segurança ao abrir um banco:
//! 1. um arquivo que não é um banco SQLite válido nunca é alterado;
//! 2. um banco criado por uma versão mais nova do aplicativo é recusado;
//! 3. antes de migrar um banco que já tem dados, é feita uma cópia íntegra;
//! 4. cada migração roda em transação: se falhar, o banco fica na versão anterior.

use std::path::{Path, PathBuf};
use std::time::Duration;

use sqlx::migrate::Migrator;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous};
use sqlx::{Row, SqlitePool};
use time::OffsetDateTime;

use crate::domain::timestamp::to_compact_utc;
use crate::error::{CoreError, CoreResult};

static APP_MIGRATOR: Migrator = sqlx::migrate!("./migrations/app");
static PROJECT_MIGRATOR: Migrator = sqlx::migrate!("./migrations/project");

const MIGRATIONS_TABLE: &str = "_sqlx_migrations";
const BACKUP_DIR: &str = "backups";
const BUSY_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_CONNECTIONS: u32 = 4;

/// Qual conjunto de migrações se aplica ao arquivo.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DatabaseKind {
    /// `app.db`: preferências e, a partir da FASE 1, o catálogo de projetos.
    App,
    /// `project.db`: os dados de um projeto literário.
    Project,
}

impl DatabaseKind {
    fn migrator(self) -> &'static Migrator {
        match self {
            Self::App => &APP_MIGRATOR,
            Self::Project => &PROJECT_MIGRATOR,
        }
    }

    /// Última versão de estrutura que esta versão do aplicativo conhece.
    pub fn latest_schema_version(self) -> i64 {
        latest_version(self.migrator())
    }
}

/// Resultado de `PRAGMA integrity_check` e `PRAGMA foreign_key_check`.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct IntegrityReport {
    pub problems: Vec<String>,
}

impl IntegrityReport {
    pub fn is_ok(&self) -> bool {
        self.problems.is_empty()
    }
}

/// Um banco aberto, já migrado para a versão mais recente conhecida.
#[derive(Debug)]
pub struct Database {
    pool: SqlitePool,
    path: PathBuf,
    latest_known_version: i64,
}

impl Database {
    /// Abre o banco em `path`, criando-o se não existir, e aplica as migrações.
    pub async fn open(path: &Path, kind: DatabaseKind) -> CoreResult<Self> {
        Self::open_with_migrator(path, kind.migrator()).await
    }

    pub(crate) async fn open_with_migrator(path: &Path, migrator: &Migrator) -> CoreResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|source| CoreError::io(parent, source))?;
        }

        let options = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true)
            .foreign_keys(true)
            .journal_mode(SqliteJournalMode::Wal)
            .synchronous(SqliteSynchronous::Full)
            .busy_timeout(BUSY_TIMEOUT);

        let pool = SqlitePoolOptions::new()
            .max_connections(MAX_CONNECTIONS)
            .connect_with(options)
            .await
            .map_err(|source| classify_open_error(path, source))?;

        let database = Self {
            pool,
            path: path.to_path_buf(),
            latest_known_version: latest_version(migrator),
        };

        match database.prepare(migrator).await {
            Ok(()) => Ok(database),
            Err(error) => {
                database.pool.close().await;
                Err(error)
            }
        }
    }

    async fn prepare(&self, migrator: &Migrator) -> CoreResult<()> {
        // Lê o esquema: um arquivo que não é SQLite falha aqui, antes de qualquer escrita.
        sqlx::query("SELECT count(*) FROM sqlite_master")
            .fetch_one(&self.pool)
            .await
            .map_err(|source| classify_open_error(&self.path, source))?;

        let applied = self.applied_versions().await?;
        let latest_applied = applied.iter().copied().max().unwrap_or(0);

        if latest_applied > self.latest_known_version {
            return Err(CoreError::DatabaseNewerThanApp {
                path: self.path.clone(),
                found: latest_applied,
                supported: self.latest_known_version,
            });
        }

        let has_pending = migrator
            .iter()
            .filter(|migration| !migration.migration_type.is_down_migration())
            .any(|migration| !applied.contains(&migration.version));

        if has_pending && !applied.is_empty() {
            let backup = self.backup_before_migration(latest_applied).await?;
            tracing::info!(
                database = %self.path.display(),
                backup = %backup.display(),
                from_version = latest_applied,
                to_version = self.latest_known_version,
                "backup created before migration"
            );
        }

        migrator
            .run(&self.pool)
            .await
            .map_err(|source| CoreError::MigrationFailed {
                path: self.path.clone(),
                source,
            })
    }

    async fn applied_versions(&self) -> CoreResult<Vec<i64>> {
        let table_exists: Option<i64> =
            sqlx::query_scalar("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1")
                .bind(MIGRATIONS_TABLE)
                .fetch_optional(&self.pool)
                .await?;
        if table_exists.is_none() {
            return Ok(Vec::new());
        }
        let versions: Vec<i64> =
            sqlx::query_scalar("SELECT version FROM _sqlx_migrations ORDER BY version")
                .fetch_all(&self.pool)
                .await?;
        Ok(versions)
    }

    /// Copia o banco inteiro para `backups/`, ao lado do arquivo original.
    ///
    /// `VACUUM INTO` produz uma cópia consistente mesmo com o WAL ativo e
    /// falha se o destino já existir, o que impede sobrescrita silenciosa.
    async fn backup_before_migration(&self, from_version: i64) -> CoreResult<PathBuf> {
        let directory = self.path.parent().map_or_else(
            || PathBuf::from(BACKUP_DIR),
            |parent| parent.join(BACKUP_DIR),
        );
        std::fs::create_dir_all(&directory).map_err(|source| CoreError::io(&directory, source))?;

        let stem = self
            .path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("database");
        let timestamp = to_compact_utc(OffsetDateTime::now_utc());
        let base = format!("{stem}-pre-migration-v{from_version}-{timestamp}");

        let mut target = directory.join(format!("{base}.db"));
        let mut attempt = 1_u32;
        while target.exists() {
            attempt += 1;
            target = directory.join(format!("{base}-{attempt}.db"));
        }

        sqlx::query("VACUUM INTO ?1")
            .bind(target.to_string_lossy().into_owned())
            .execute(&self.pool)
            .await?;
        Ok(target)
    }

    pub fn pool(&self) -> &SqlitePool {
        &self.pool
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Última migração conhecida por esta versão do aplicativo.
    pub fn latest_known_version(&self) -> i64 {
        self.latest_known_version
    }

    /// Última migração aplicada ao arquivo.
    pub async fn schema_version(&self) -> CoreResult<i64> {
        Ok(self
            .applied_versions()
            .await?
            .into_iter()
            .max()
            .unwrap_or(0))
    }

    pub async fn sqlite_version(&self) -> CoreResult<String> {
        Ok(sqlx::query_scalar("SELECT sqlite_version()")
            .fetch_one(&self.pool)
            .await?)
    }

    pub async fn journal_mode(&self) -> CoreResult<String> {
        Ok(sqlx::query_scalar("PRAGMA journal_mode")
            .fetch_one(&self.pool)
            .await?)
    }

    pub fn size_bytes(&self) -> CoreResult<u64> {
        std::fs::metadata(&self.path)
            .map(|metadata| metadata.len())
            .map_err(|source| CoreError::io(&self.path, source))
    }

    /// Verifica a estrutura do arquivo e as chaves estrangeiras.
    pub async fn integrity_check(&self) -> CoreResult<IntegrityReport> {
        let mut problems = Vec::new();

        let rows: Vec<String> = sqlx::query_scalar("PRAGMA integrity_check")
            .fetch_all(&self.pool)
            .await?;
        problems.extend(rows.into_iter().filter(|row| row != "ok"));

        let violations = sqlx::query("PRAGMA foreign_key_check")
            .fetch_all(&self.pool)
            .await?;
        for violation in violations {
            let table: String = violation.try_get(0)?;
            let row_id: Option<i64> = violation.try_get(1)?;
            let parent: String = violation.try_get(2)?;
            problems.push(format!(
                "foreign key violation: table `{table}` row {} references missing row in `{parent}`",
                row_id.map_or_else(|| String::from("?"), |id| id.to_string()),
            ));
        }

        Ok(IntegrityReport { problems })
    }

    /// Fecha todas as conexões. O SQLite consolida o WAL ao fechar a última.
    pub async fn close(&self) {
        self.pool.close().await;
    }
}

fn latest_version(migrator: &Migrator) -> i64 {
    migrator
        .iter()
        .filter(|migration| !migration.migration_type.is_down_migration())
        .map(|migration| migration.version)
        .max()
        .unwrap_or(0)
}

/// SQLITE_CORRUPT (11) e SQLITE_NOTADB (26), considerando códigos estendidos.
fn is_corruption(error: &sqlx::Error) -> bool {
    error
        .as_database_error()
        .and_then(|database_error| database_error.code())
        .and_then(|code| code.parse::<i32>().ok())
        .is_some_and(|code| matches!(code & 0xff, 11 | 26))
}

fn classify_open_error(path: &Path, source: sqlx::Error) -> CoreError {
    if is_corruption(&source) {
        CoreError::DatabaseCorrupted {
            path: path.to_path_buf(),
            source,
        }
    } else {
        CoreError::Database(source)
    }
}

#[cfg(test)]
mod tests;
