//! Pastas do aplicativo no sistema.

use std::path::PathBuf;

use author_core::LIBRARY_DIR;
use tauri::{AppHandle, Manager};

/// Variável de ambiente que redireciona os dados do aplicativo.
/// Usada pelos testes de ponta a ponta para isolar cada execução.
pub const DATA_DIR_OVERRIDE: &str = "ENREDO_DATA_DIR";

/// Nome da pasta de backups.
const BACKUP_DIR_NAME: &str = "Backups";

#[derive(Debug, Clone)]
pub struct AppPaths {
    /// Onde fica o `app.db`.
    pub data_dir: PathBuf,
    /// Onde ficam as pastas dos projetos.
    pub library_dir: PathBuf,
    /// Onde ficam os arquivos de log.
    pub log_dir: PathBuf,
    /// Pasta padrão dos backups (Documentos\\Enredo\\Backups).
    pub default_backup_dir: PathBuf,
}

impl AppPaths {
    pub fn resolve(app: &AppHandle) -> tauri::Result<Self> {
        if let Some(root) = std::env::var_os(DATA_DIR_OVERRIDE).filter(|value| !value.is_empty()) {
            let root = PathBuf::from(root);
            return Ok(Self {
                log_dir: root.join("logs"),
                library_dir: root.join(LIBRARY_DIR),
                default_backup_dir: root.join(BACKUP_DIR_NAME),
                data_dir: root,
            });
        }
        Ok(Self {
            data_dir: app.path().app_data_dir()?,
            // Dados locais (no Windows, `%LOCALAPPDATA%`): os projetos são
            // bancos em uso e não devem acompanhar um perfil móvel.
            library_dir: app.path().app_local_data_dir()?.join(LIBRARY_DIR),
            log_dir: app.path().app_log_dir()?,
            // Uma pasta visível, fácil de achar e de copiar (plano da FASE 1).
            default_backup_dir: app
                .path()
                .document_dir()?
                .join("Enredo")
                .join(BACKUP_DIR_NAME),
        })
    }
}
