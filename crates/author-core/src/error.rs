//! Erros do núcleo, com códigos estáveis para a interface.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

/// Código estável de erro. É o que a interface usa para escolher a mensagem
/// traduzida; a mensagem de [`CoreError`] serve para logs e diagnóstico.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum ErrorCode {
    PrintSize,
    PrintPages,
    PrintImage,
    PrintOverflow,
    PrintGlyph,
    PrintStyle,
    PrintLimit,
    PublicationChanged,
    PublicationDestination,
    PublicationContent,
    AiAuthentication,
    AiCredential,
    AiUnavailable,
    AiTimeout,
    AiQuota,
    AiResponse,
    AiModel,
    AiCancelled,
    AiBusy,
    AiReviewChanged,
    CanonChanged,
    AiBudget,
    AiDisabled,
    Validation,
    NotFound,
    Conflict,
    DatabaseCorrupted,
    DatabaseNewerThanApp,
    MigrationFailed,
    Database,
    Io,
    StoredDataInvalid,
    /// O arquivo escolhido não é um backup do Enredo que possa ser restaurado.
    InvalidBackup,
    Internal,
}

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error(transparent)]
    Print(#[from] author_print::PrintError),
    #[error("publication preview no longer matches this project")]
    PublicationChanged,
    #[error("publication destination is invalid, protected or changed")]
    PublicationDestination,
    #[error("manuscript cannot be exported safely")]
    PublicationContent,
    #[error("the reviewed canon fact or decision has changed")]
    CanonChanged,
    #[error("invalid value for `{field}`: {reason}")]
    Validation { field: &'static str, reason: String },

    #[error("{entity} `{id}` was not found")]
    NotFound { entity: &'static str, id: String },

    /// O registro mudou desde que a interface o leu: gravar por cima
    /// apagaria uma alteração sem aviso.
    #[error(
        "{entity} `{id}` is at revision {found}, but the change was based on revision {expected}"
    )]
    Conflict {
        entity: &'static str,
        id: String,
        expected: u32,
        found: u32,
    },

    #[error("database at `{path}` is corrupted or is not a SQLite database")]
    DatabaseCorrupted {
        path: PathBuf,
        #[source]
        source: sqlx::Error,
    },

    #[error(
        "database at `{path}` was created by a newer version of the app \
         (schema {found}, this build supports up to {supported})"
    )]
    DatabaseNewerThanApp {
        path: PathBuf,
        found: i64,
        supported: i64,
    },

    #[error("failed to migrate database at `{path}`")]
    MigrationFailed {
        path: PathBuf,
        #[source]
        source: sqlx::migrate::MigrateError,
    },

    #[error("database operation failed")]
    Database(#[from] sqlx::Error),

    #[error("I/O failure at `{path}`")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },

    #[error("the backup file cannot be restored: {problem:?}")]
    InvalidBackup {
        problem: crate::domain::backup::BackupProblem,
    },

    #[error("stored data is invalid in {context}")]
    StoredDataInvalid {
        context: String,
        #[source]
        source: serde_json::Error,
    },
}

impl CoreError {
    pub fn code(&self) -> ErrorCode {
        match self {
            Self::Print(problem) => {
                use author_print::PrintError::*;
                match problem {
                    Size => ErrorCode::PrintSize,
                    Pages => ErrorCode::PrintPages,
                    Image => ErrorCode::PrintImage,
                    Overflow => ErrorCode::PrintOverflow,
                    Glyph => ErrorCode::PrintGlyph,
                    Style => ErrorCode::PrintStyle,
                    Limit => ErrorCode::PrintLimit,
                }
            }
            Self::PublicationChanged => ErrorCode::PublicationChanged,
            Self::PublicationDestination => ErrorCode::PublicationDestination,
            Self::PublicationContent => ErrorCode::PublicationContent,
            Self::CanonChanged => ErrorCode::CanonChanged,
            Self::Validation { .. } => ErrorCode::Validation,
            Self::NotFound { .. } => ErrorCode::NotFound,
            Self::Conflict { .. } => ErrorCode::Conflict,
            Self::DatabaseCorrupted { .. } => ErrorCode::DatabaseCorrupted,
            Self::DatabaseNewerThanApp { .. } => ErrorCode::DatabaseNewerThanApp,
            Self::MigrationFailed { .. } => ErrorCode::MigrationFailed,
            Self::Database(_) => ErrorCode::Database,
            Self::Io { .. } => ErrorCode::Io,
            Self::StoredDataInvalid { .. } => ErrorCode::StoredDataInvalid,
            Self::InvalidBackup { .. } => ErrorCode::InvalidBackup,
        }
    }

    pub(crate) fn not_found(entity: &'static str, id: impl Into<String>) -> Self {
        Self::NotFound {
            entity,
            id: id.into(),
        }
    }

    pub(crate) fn io(path: impl Into<PathBuf>, source: std::io::Error) -> Self {
        Self::Io {
            path: path.into(),
            source,
        }
    }
}

pub type CoreResult<T> = Result<T, CoreError>;
