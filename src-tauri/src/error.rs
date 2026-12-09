//! Erro devolvido pelos comandos à interface.

use author_core::{CoreError, ErrorCode};
use serde::Serialize;

/// Contrato de erro: um código estável, que a interface traduz, e uma
/// mensagem técnica para diagnóstico.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct CommandError {
    pub code: ErrorCode,
    pub message: String,
}

impl CommandError {
    pub fn internal(message: impl Into<String>) -> Self {
        Self {
            code: ErrorCode::Internal,
            message: message.into(),
        }
    }
}

impl From<CoreError> for CommandError {
    fn from(error: CoreError) -> Self {
        tracing::error!(code = ?error.code(), error = %error_chain(&error), "command failed");
        Self {
            code: error.code(),
            message: error.to_string(),
        }
    }
}

/// Mensagem do erro seguida de suas causas, para o log.
pub fn error_chain(error: &dyn std::error::Error) -> String {
    let mut text = error.to_string();
    let mut source = error.source();
    while let Some(cause) = source {
        text.push_str(": ");
        text.push_str(&cause.to_string());
        source = cause.source();
    }
    text
}

pub type CommandResult<T> = Result<T, CommandError>;
