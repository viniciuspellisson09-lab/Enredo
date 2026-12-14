//! Estado compartilhado entre os comandos.

use author_core::{AppCore, CoreError};
use tracing_appender::non_blocking::WorkerGuard;

use crate::error::{CommandError, CommandResult};
use crate::paths::AppPaths;

pub struct AppState {
    pub publication: crate::commands::publication::PublicationSession,
    pub ai: crate::commands::ai::AiSession,
    /// O núcleo, ou o motivo de ele não ter iniciado. Guardar a falha permite
    /// que a interface abra e explique o problema em vez de o processo cair.
    core: Result<AppCore, CommandError>,
    paths: AppPaths,
    _log_guard: Option<WorkerGuard>,
}

impl AppState {
    pub fn new(
        core: Result<AppCore, CoreError>,
        paths: AppPaths,
        log_guard: Option<WorkerGuard>,
    ) -> Self {
        Self {
            publication: Default::default(),
            ai: Default::default(),
            core: core.map_err(CommandError::from),
            paths,
            _log_guard: log_guard,
        }
    }

    pub fn core(&self) -> CommandResult<&AppCore> {
        self.core.as_ref().map_err(Clone::clone)
    }

    pub fn paths(&self) -> &AppPaths {
        &self.paths
    }
}
