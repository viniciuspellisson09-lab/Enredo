//! Ponto de entrada do núcleo para a casca do aplicativo.

use std::path::{Path, PathBuf};

use time::UtcOffset;

use crate::application::diagnostics::{DatabaseDiagnostics, database_diagnostics};
use crate::application::library::{BackupPolicy, Library};
use crate::application::settings::SettingsService;
use crate::domain::settings::{BackupOptions, BackupSettings, BackupSettingsView};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::db::{Database, DatabaseKind};
use crate::infrastructure::project_catalog::ProjectCatalog;
use crate::infrastructure::settings_repository::SqliteSettingsRepository;

/// Nome do banco do aplicativo dentro da pasta de dados.
pub const APP_DATABASE_FILE: &str = "app.db";
/// Pasta, dentro da pasta de dados, com uma subpasta por projeto.
pub const LIBRARY_DIR: &str = "library";

/// Pasta padrão de backups quando a casca não informa outra.
pub const DEFAULT_BACKUP_DIR: &str = "project-backups";

/// Onde o núcleo guarda e procura cada coisa.
#[derive(Debug, Clone)]
pub struct CoreConfig {
    /// Pasta do `app.db`.
    pub data_dir: PathBuf,
    /// Pasta com uma subpasta por projeto.
    pub library_dir: PathBuf,
    /// Pasta de backups quando o autor não escolheu outra.
    pub default_backup_dir: PathBuf,
    /// Fuso do computador, para nomes de arquivos com a hora local.
    pub utc_offset: UtcOffset,
}

impl CoreConfig {
    /// Tudo dentro de `data_dir`, com horário UTC. Usado em testes.
    pub fn in_dir(data_dir: &Path) -> Self {
        Self {
            data_dir: data_dir.to_path_buf(),
            library_dir: data_dir.join(LIBRARY_DIR),
            default_backup_dir: data_dir.join(DEFAULT_BACKUP_DIR),
            utc_offset: UtcOffset::UTC,
        }
    }
}

/// Serviços do núcleo já ligados ao banco do aplicativo.
pub struct AppCore {
    database: Database,
    settings: SettingsService<SqliteSettingsRepository>,
    library: Library,
    config: CoreConfig,
}

impl AppCore {
    /// Abre o núcleo com os projetos em `data_dir/library`.
    pub async fn open(data_dir: &Path) -> CoreResult<Self> {
        Self::open_with(CoreConfig::in_dir(data_dir)).await
    }

    /// Abre (ou cria) o `app.db` em `data_dir`, aplica as migrações pendentes
    /// e confere o catálogo de projetos com as pastas em `library_dir`.
    ///
    /// As duas pastas são separadas porque, no Windows, as preferências ficam
    /// no perfil móvel e os projetos, que são bancos em uso, ficam só neste
    /// computador.
    pub async fn open_with_library_dir(data_dir: &Path, library_dir: &Path) -> CoreResult<Self> {
        Self::open_with(CoreConfig {
            library_dir: library_dir.to_path_buf(),
            ..CoreConfig::in_dir(data_dir)
        })
        .await
    }

    pub async fn open_with(config: CoreConfig) -> CoreResult<Self> {
        let database =
            Database::open(&config.data_dir.join(APP_DATABASE_FILE), DatabaseKind::App).await?;
        let settings = SettingsService::new(SqliteSettingsRepository::new(database.pool().clone()));
        let backup = settings.backup().await.unwrap_or_else(|error| {
            tracing::error!(%error, "could not read backup settings; using defaults");
            BackupSettings::default()
        });
        let library = Library::new(
            ProjectCatalog::new(database.pool().clone()),
            config.library_dir.clone(),
            policy_for(&config, &backup),
        )?;

        // Um problema ao conferir a biblioteca não impede o aplicativo de
        // abrir: os projetos já catalogados continuam acessíveis.
        match library.reconcile().await {
            Ok(report) => tracing::info!(
                registered = report.registered,
                relocated = report.relocated,
                refreshed = report.refreshed,
                skipped = report.skipped.len(),
                "library reconciled"
            ),
            Err(error) => tracing::error!(%error, "could not reconcile the library"),
        }

        Ok(Self {
            database,
            settings,
            library,
            config,
        })
    }

    pub fn settings(&self) -> &SettingsService<SqliteSettingsRepository> {
        &self.settings
    }

    pub fn library(&self) -> &Library {
        &self.library
    }

    /// Preferências de backup, com a pasta em uso.
    pub async fn backup_settings(&self) -> CoreResult<BackupSettingsView> {
        Ok(self.view(&self.settings.backup().await?))
    }

    /// Liga ou desliga o backup automático e muda quantos guardar.
    pub async fn set_backup_options(
        &self,
        options: BackupOptions,
    ) -> CoreResult<BackupSettingsView> {
        let mut settings = self.settings.backup().await?;
        settings.auto_enabled = options.auto_enabled;
        settings.keep = options.keep;
        self.store_backup_settings(settings).await
    }

    /// Troca a pasta de backups (`None` volta à padrão). A pasta vem do
    /// seletor do sistema, aberto pela casca; nunca da interface.
    pub async fn set_backup_folder(
        &self,
        folder: Option<PathBuf>,
    ) -> CoreResult<BackupSettingsView> {
        if let Some(folder) = &folder {
            if !folder.is_absolute() {
                return Err(CoreError::Validation {
                    field: "folder",
                    reason: String::from("must be an absolute path"),
                });
            }
            // Dentro da biblioteca, os backups se misturariam aos projetos.
            if folder.starts_with(&self.config.library_dir) {
                return Err(CoreError::Validation {
                    field: "folder",
                    reason: String::from("must not be inside the project library"),
                });
            }
            std::fs::create_dir_all(folder).map_err(|source| CoreError::io(folder, source))?;
        }
        let mut settings = self.settings.backup().await?;
        settings.folder = folder.map(|folder| folder.to_string_lossy().into_owned());
        self.store_backup_settings(settings).await
    }

    async fn store_backup_settings(
        &self,
        settings: BackupSettings,
    ) -> CoreResult<BackupSettingsView> {
        self.settings.set_backup(&settings).await?;
        self.library
            .set_backup_policy(policy_for(&self.config, &settings))
            .await;
        Ok(self.view(&settings))
    }

    fn view(&self, settings: &BackupSettings) -> BackupSettingsView {
        BackupSettingsView {
            auto_enabled: settings.auto_enabled,
            keep: settings.keep,
            folder: policy_for(&self.config, settings)
                .dir
                .to_string_lossy()
                .into_owned(),
            custom_folder: settings.folder.is_some(),
        }
    }

    pub async fn database_diagnostics(&self) -> CoreResult<DatabaseDiagnostics> {
        database_diagnostics(&self.database).await
    }

    /// Fecha as conexões, garantindo que o WAL seja consolidado nos arquivos.
    pub async fn close(self) {
        self.shutdown().await;
    }

    /// Como [`AppCore::close`], para quando o núcleo é compartilhado (o
    /// aplicativo o guarda no estado do Tauri). Depois disso, nenhuma
    /// operação deve ser feita.
    pub async fn shutdown(&self) {
        self.library.close_project().await;
        self.database.close().await;
    }
}

fn policy_for(config: &CoreConfig, settings: &BackupSettings) -> BackupPolicy {
    BackupPolicy {
        dir: settings
            .folder
            .as_ref()
            .map_or_else(|| config.default_backup_dir.clone(), PathBuf::from),
        auto_enabled: settings.auto_enabled,
        keep: settings.keep,
        utc_offset: config.utc_offset,
    }
}
