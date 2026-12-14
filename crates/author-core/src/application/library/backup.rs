//! Backups de projetos: criar, listar, conferir, restaurar como projeto novo
//! e excluir um projeto deixando um backup final.
//!
//! Regras (plano da FASE 1, seção 6): restaurar nunca sobrescreve nada, só
//! cria um projeto novo com identidade própria; um arquivo só é aceito depois
//! de conferido por inteiro; o Enredo só apaga sozinho os seus próprios
//! backups automáticos além do limite configurado.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use time::OffsetDateTime;

use super::{BackupPolicy, Library, OpenProject, discard_new_project_dir, entry_from_meta};
use crate::domain::backup::{
    BACKUP_FORMAT_VERSION, BackupCheck, BackupEntry, BackupKind, BackupProblem, Manifest,
    auto_backup_due, auto_backups_to_remove, backup_file_stem, is_backup_file_name,
};
use crate::domain::id::new_id;
use crate::domain::project::{ProjectSummary, folder_name_for, slug_for, validated_name};
use crate::domain::timestamp::{now_iso_utc, parse_iso_utc, to_iso_utc};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::backup_archive::{self, NewBackup, ReadError};
use crate::infrastructure::db::{Database, DatabaseKind};
use crate::infrastructure::project_store::{self, ASSETS_DIR};

/// Quantos arquivos conferidos ficam à espera de confirmação.
const MAX_PENDING_RESTORES: usize = 16;

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> CoreResult<T> {
    tokio::task::spawn_blocking(work).await.map_err(|error| {
        CoreError::io(
            PathBuf::new(),
            std::io::Error::other(format!("background task failed: {error}")),
        )
    })
}

fn zip_time(local: OffsetDateTime) -> zip::DateTime {
    zip::DateTime::from_date_and_time(
        u16::try_from(local.year()).unwrap_or(1980),
        u8::from(local.month()),
        local.day(),
        local.hour(),
        local.minute(),
        local.second(),
    )
    .unwrap_or_default()
}

/// Grava um backup do banco aberto `database`, que mora em `project_dir`.
/// Prefixo das cópias temporárias do banco feitas para um backup.
const SNAPSHOT_PREFIX: &str = ".backup-";

/// Apaga cópias temporárias de backups interrompidos (processo encerrado no
/// meio). Só as antigas, para nunca tocar em um backup em andamento.
pub(super) fn remove_stale_snapshots(project_dir: &Path) {
    let Ok(entries) = std::fs::read_dir(project_dir) else {
        return;
    };
    let stale_after = std::time::Duration::from_secs(60 * 60);
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if !(name.starts_with(SNAPSHOT_PREFIX) && name.ends_with(".db")) {
            continue;
        }
        let old = entry
            .metadata()
            .and_then(|meta| meta.modified())
            .ok()
            .and_then(|modified| modified.elapsed().ok())
            .is_some_and(|age| age >= stale_after);
        if old && let Err(error) = std::fs::remove_file(entry.path()) {
            tracing::warn!(file = %name, %error, "could not remove a stale backup copy");
        }
    }
}

async fn snapshot(
    database: &Database,
    project_dir: &Path,
    kind: BackupKind,
    policy: &BackupPolicy,
) -> CoreResult<BackupEntry> {
    let now = OffsetDateTime::now_utc();
    let meta = project_store::read_meta(database).await?;
    let schema_version = database.schema_version().await?;
    let changes = project_store::change_state(database).await?;

    // A cópia consistente fica na pasta do projeto (disco local), não na
    // pasta de backups, que pode estar sincronizada com a nuvem.
    let copy = project_dir.join(format!("{SNAPSHOT_PREFIX}{}.db", new_id()));
    let result = async {
        project_store::copy_database(database, &copy).await?;
        let manifest = Manifest {
            format_version: BACKUP_FORMAT_VERSION,
            app_version: env!("CARGO_PKG_VERSION").to_owned(),
            schema_version,
            project_id: meta.id.clone(),
            project_name: meta.name.clone(),
            created_at: to_iso_utc(now),
            kind,
            files: Vec::new(),
        };
        let local = now.to_offset(policy.utc_offset);
        let stem = backup_file_stem(&slug_for(&meta.name), local, kind);
        let backup_dir = policy.dir.clone();
        let assets_dir = project_dir.join(ASSETS_DIR);
        let copy_path = copy.clone();
        let written = blocking(move || {
            backup_archive::write_backup(NewBackup {
                database_copy: &copy_path,
                assets_dir: &assets_dir,
                manifest: manifest.clone(),
                backup_dir: &backup_dir,
                file_stem: &stem,
                modified: zip_time(local),
            })
            .map(|(path, size)| (path, size, manifest))
        })
        .await??;
        Ok::<_, CoreError>(written)
    }
    .await;
    if let Err(error) = std::fs::remove_file(&copy)
        && error.kind() != std::io::ErrorKind::NotFound
    {
        tracing::warn!(file = %copy.display(), %error, "could not remove the temporary backup copy");
    }
    let (path, size, manifest) = result?;

    // O que o backup guardou não conta mais como alteração pendente.
    let auto_at = (kind == BackupKind::Auto).then(|| to_iso_utc(now));
    if let Err(error) =
        project_store::mark_backed_up(database, changes.counter, auto_at.as_deref()).await
    {
        tracing::warn!(project = %meta.id, %error, "could not record the backup in the project");
    }
    let entry = BackupEntry {
        file_name: path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default(),
        project_id: manifest.project_id,
        project_name: manifest.project_name,
        kind,
        created_at: manifest.created_at,
        app_version: manifest.app_version,
        size_bytes: size,
    };
    tracing::info!(project = %entry.project_id, file = %entry.file_name, ?kind, "backup created");
    Ok(entry)
}

/// Backups de `project_id` na pasta, do mais recente para o mais antigo.
/// Arquivos ilegíveis ou de outros projetos são ignorados.
async fn backups_in(dir: &Path, project_id: &str) -> CoreResult<Vec<BackupEntry>> {
    let dir = dir.to_path_buf();
    let project_id = project_id.to_owned();
    blocking(move || {
        let Ok(items) = std::fs::read_dir(&dir) else {
            // Pasta ainda não criada: nenhum backup.
            return Ok(Vec::new());
        };
        let mut found = Vec::new();
        for item in items.flatten() {
            let name = item.file_name().to_string_lossy().into_owned();
            if !is_backup_file_name(&name) || !item.path().is_file() {
                continue;
            }
            match backup_archive::read_entry(&item.path()) {
                Ok(entry) if entry.project_id == project_id => found.push(entry),
                Ok(_) => {}
                Err(ReadError::Invalid(problem)) => {
                    tracing::debug!(file = %name, ?problem, "unreadable file in the backup folder");
                }
                Err(ReadError::Core(error)) => {
                    tracing::warn!(file = %name, %error, "could not read a file in the backup folder");
                }
            }
        }
        found.sort_by(|a, b| {
            b.created_at
                .cmp(&a.created_at)
                .then_with(|| b.file_name.cmp(&a.file_name))
        });
        Ok(found)
    })
    .await?
}

impl Library {
    pub async fn backup_policy(&self) -> BackupPolicy {
        self.backup_policy.lock().await.clone()
    }

    pub async fn set_backup_policy(&self, policy: BackupPolicy) {
        *self.backup_policy.lock().await = policy;
    }

    /// Backup feito a pedido do autor.
    pub async fn create_backup(&self, id: &str) -> CoreResult<BackupEntry> {
        let entry = self.entry(id).await?;
        let project_dir = self.project_dir(&entry)?;
        let policy = self.backup_policy().await;
        self.with_database(&entry, |database| async move {
            snapshot(&database, &project_dir, BackupKind::Manual, &policy).await
        })
        .await
    }

    /// Backups do projeto `id` na pasta de backups.
    pub async fn backups(&self, id: &str) -> CoreResult<Vec<BackupEntry>> {
        let entry = self.entry(id).await?;
        backups_in(&self.backup_policy().await.dir, &entry.id).await
    }

    /// Confere um arquivo escolhido pelo autor no seletor do sistema.
    pub async fn check_backup_file(&self, path: PathBuf) -> CoreResult<BackupCheck> {
        let schema = DatabaseKind::Project.latest_schema_version();
        let file_name = path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default();
        let checked_path = path.clone();
        let result =
            blocking(move || backup_archive::verify_backup(&checked_path, schema, None)).await?;
        match result {
            Ok((backup, _)) => {
                let token = new_id();
                let mut pending = self.pending_restores.lock().await;
                if pending.len() >= MAX_PENDING_RESTORES {
                    pending.clear();
                }
                pending.insert(token.clone(), path);
                Ok(BackupCheck::Valid { token, backup })
            }
            Err(ReadError::Invalid(problem)) => {
                tracing::info!(file = %file_name, ?problem, "backup file refused");
                Ok(BackupCheck::Invalid { file_name, problem })
            }
            Err(ReadError::Core(error)) => Err(error),
        }
    }

    /// Confere um backup da pasta de backups, pelo nome do arquivo.
    pub async fn check_backup(&self, file_name: &str) -> CoreResult<BackupCheck> {
        if !is_backup_file_name(file_name) {
            return Err(CoreError::Validation {
                field: "fileName",
                reason: String::from("not a backup file name"),
            });
        }
        let path = self.backup_policy().await.dir.join(file_name);
        if !path.is_file() {
            return Err(CoreError::not_found("backup", file_name));
        }
        self.check_backup_file(path).await
    }

    /// Restaura um backup já conferido como um projeto novo, chamado `name`.
    /// O arquivo é conferido de novo por inteiro durante a extração.
    pub async fn restore_backup(&self, token: &str, name: &str) -> CoreResult<ProjectSummary> {
        let name = validated_name(name)?;
        let path = self
            .pending_restores
            .lock()
            .await
            .get(token)
            .cloned()
            .ok_or_else(|| CoreError::not_found("backup", token))?;

        let new_id = new_id();
        let folder_name = folder_name_for(&name, &new_id);
        let target_dir = self.library_dir.join(&folder_name);
        std::fs::create_dir(&target_dir).map_err(|source| CoreError::io(&target_dir, source))?;

        let restored = async {
            let schema = DatabaseKind::Project.latest_schema_version();
            let (source, extract_dir) = (path.clone(), target_dir.clone());
            let manifest = match blocking(move || {
                backup_archive::verify_backup(&source, schema, Some(&extract_dir))
            })
            .await?
            {
                Ok((_, manifest)) => manifest,
                Err(ReadError::Invalid(problem)) => {
                    return Err(CoreError::InvalidBackup { problem });
                }
                Err(ReadError::Core(error)) => return Err(error),
            };

            let database = project_store::open(&target_dir)
                .await
                .map_err(|error| match error {
                    CoreError::DatabaseNewerThanApp { .. } => CoreError::InvalidBackup {
                        problem: BackupProblem::NewerThanApp,
                    },
                    CoreError::DatabaseCorrupted { .. } | CoreError::MigrationFailed { .. } => {
                        CoreError::InvalidBackup {
                            problem: BackupProblem::DamagedDatabase,
                        }
                    }
                    other => other,
                })?;
            let now = now_iso_utc();
            let checked = async {
                if !database.integrity_check().await?.is_ok() {
                    return Err(CoreError::InvalidBackup {
                        problem: BackupProblem::DamagedDatabase,
                    });
                }
                let meta = project_store::read_meta(&database).await.map_err(|_| {
                    CoreError::InvalidBackup {
                        problem: BackupProblem::DamagedDatabase,
                    }
                })?;
                if meta.id != manifest.project_id {
                    return Err(CoreError::InvalidBackup {
                        problem: BackupProblem::InvalidManifest,
                    });
                }
                project_store::assign_new_identity(&database, &new_id, &name, &now).await?;
                project_store::read_meta(&database).await
            }
            .await;
            database.close().await;
            let entry = entry_from_meta(&checked?, folder_name.clone(), None);
            self.catalog.insert(&entry).await?;
            Ok(entry)
        }
        .await;

        match restored {
            Ok(entry) => {
                self.pending_restores.lock().await.remove(token);
                tracing::info!(project = %entry.id, "backup restored as a new project");
                Ok(self.summary(self.refresh_progress(entry).await))
            }
            Err(error) => {
                discard_new_project_dir(&target_dir);
                Err(error)
            }
        }
    }

    /// Exclui um projeto. Exige o nome exato do projeto e só apaga a pasta
    /// depois de gravar um backup final; se o backup falhar, nada é apagado.
    pub async fn delete_project(&self, id: &str, confirm_name: &str) -> CoreResult<BackupEntry> {
        let entry = self.entry(id).await?;
        if confirm_name.trim() != entry.name {
            return Err(CoreError::Validation {
                field: "confirmName",
                reason: String::from("does not match the project name"),
            });
        }
        let project_dir = self.project_dir(&entry)?;
        if !self.is_available(&entry) {
            return Err(CoreError::Validation {
                field: "id",
                reason: String::from("the project folder is missing"),
            });
        }

        let policy = self.backup_policy().await;
        let mut open = self.open.lock().await;
        let backup = match open.as_ref().filter(|current| current.id == entry.id) {
            Some(current) => {
                snapshot(
                    &current.database,
                    &project_dir,
                    BackupKind::BeforeDelete,
                    &policy,
                )
                .await?
            }
            None => {
                let database = project_store::open(&project_dir).await?;
                let result =
                    snapshot(&database, &project_dir, BackupKind::BeforeDelete, &policy).await;
                database.close().await;
                result?
            }
        };
        if let Some(current) = open.take_if(|current| current.id == entry.id) {
            self.finish(current, false).await;
        }
        drop(open);

        std::fs::remove_dir_all(&project_dir)
            .map_err(|source| CoreError::io(&project_dir, source))?;
        self.catalog.remove(&entry.id).await?;
        tracing::info!(project = %entry.id, backup = %backup.file_name, "project deleted after a final backup");
        Ok(backup)
    }

    /// Chamado de tempos em tempos: faz o backup automático do projeto em uso
    /// se ele mudou e passou o intervalo.
    pub async fn auto_backup_tick(&self) {
        let policy = self.backup_policy().await;
        if !policy.auto_enabled {
            return;
        }
        let current = self.open.lock().await.as_ref().map(|open| {
            (
                open.id.clone(),
                Arc::clone(&open.database),
                open.dir.clone(),
                open.started,
            )
        });
        let Some((id, database, dir, started)) = current else {
            return;
        };
        let due = match project_store::change_state(&database).await {
            Ok(state) => auto_backup_due(
                state.changed(),
                state.last_auto_backup_at.as_deref().and_then(parse_iso_utc),
                started,
                OffsetDateTime::now_utc(),
            ),
            Err(error) => {
                tracing::warn!(project = %id, %error, "could not read the change counter");
                false
            }
        };
        if due {
            self.auto_backup(&id, &database, &dir, &policy).await;
        }
    }

    /// Ao fechar um projeto alterado, com o backup automático ligado.
    pub(super) async fn auto_backup_on_close(&self, open: &OpenProject) {
        let policy = self.backup_policy().await;
        if !policy.auto_enabled {
            return;
        }
        match project_store::change_state(&open.database).await {
            Ok(state) if state.changed() => {
                self.auto_backup(&open.id, &open.database, &open.dir, &policy)
                    .await;
            }
            Ok(_) => {}
            Err(error) => {
                tracing::warn!(project = %open.id, %error, "could not read the change counter");
            }
        }
    }

    async fn auto_backup(&self, id: &str, database: &Database, dir: &Path, policy: &BackupPolicy) {
        if let Err(error) = snapshot(database, dir, BackupKind::Auto, policy).await {
            tracing::error!(project = %id, %error, "automatic backup failed");
            return;
        }
        // Só os backups automáticos deste projeto além do limite saem.
        match backups_in(&policy.dir, id).await {
            Ok(backups) => {
                let keep = usize::try_from(policy.keep).unwrap_or(usize::MAX);
                for file_name in auto_backups_to_remove(&backups, keep) {
                    let path = policy.dir.join(&file_name);
                    match std::fs::remove_file(&path) {
                        Ok(()) => tracing::info!(file = %file_name, "old automatic backup removed"),
                        Err(error) => {
                            tracing::warn!(file = %file_name, %error, "could not remove an old automatic backup");
                        }
                    }
                }
            }
            Err(error) => tracing::warn!(project = %id, %error, "could not list backups to prune"),
        }
    }
}
