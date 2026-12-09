//! Logs em arquivo rotativo. Nunca registrar texto de manuscrito nem segredos.

use std::path::Path;

use tracing_appender::non_blocking::WorkerGuard;
use tracing_appender::rolling::{RollingFileAppender, Rotation};
use tracing_subscriber::fmt::writer::MakeWriterExt;

const LOG_FILE_PREFIX: &str = "enredo";
const LOG_FILE_SUFFIX: &str = "log";
const MAX_LOG_FILES: usize = 14;

/// Inicia o log em `log_dir`. O guard devolvido precisa viver até o fim do
/// processo; ao ser descartado, o que estiver em memória é gravado.
///
/// Uma falha aqui não impede o aplicativo de abrir: sem arquivo de log, as
/// mensagens vão apenas para a saída de erro.
pub fn init(log_dir: &Path) -> Option<WorkerGuard> {
    let level = if cfg!(debug_assertions) {
        tracing::Level::DEBUG
    } else {
        tracing::Level::INFO
    };

    let appender = std::fs::create_dir_all(log_dir).ok().and_then(|()| {
        RollingFileAppender::builder()
            .rotation(Rotation::DAILY)
            .filename_prefix(LOG_FILE_PREFIX)
            .filename_suffix(LOG_FILE_SUFFIX)
            .max_log_files(MAX_LOG_FILES)
            .build(log_dir)
            .ok()
    });

    match appender {
        Some(appender) => {
            let (file_writer, guard) = tracing_appender::non_blocking(appender);
            let result = tracing_subscriber::fmt()
                .with_max_level(level)
                .with_ansi(false)
                .with_writer(file_writer.and(std::io::stderr))
                .try_init();
            result.ok().map(|()| guard)
        }
        None => {
            let _ = tracing_subscriber::fmt()
                .with_max_level(level)
                .with_writer(std::io::stderr)
                .try_init();
            None
        }
    }
}
