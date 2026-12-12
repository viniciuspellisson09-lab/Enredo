//! Casos de uso de preferências.

use crate::domain::ai::AiSettings;
use crate::domain::settings::{
    AppearanceSettings, BACKUP_KEEP_MAX, BACKUP_KEEP_MIN, BackupSettings, SettingKey,
    SettingsRepository, Theme,
};
use crate::domain::timestamp::now_iso_utc;
use crate::error::{CoreError, CoreResult};

pub struct SettingsService<R> {
    repository: R,
}

impl<R: SettingsRepository> SettingsService<R> {
    pub fn new(repository: R) -> Self {
        Self { repository }
    }

    pub async fn ai(&self) -> CoreResult<AiSettings> {
        Ok(self
            .repository
            .get(SettingKey::Ai)
            .await?
            .and_then(|raw| serde_json::from_str::<AiSettings>(&raw).ok())
            .filter(|s| {
                !s.enabled
                    || s.last_test
                        .as_ref()
                        .is_some_and(|test| crate::domain::ai::is_flash_lite(&test.model))
            })
            .unwrap_or_default())
    }

    pub async fn set_ai(&self, settings: &AiSettings) -> CoreResult<()> {
        let json =
            serde_json::to_string(settings).map_err(|source| CoreError::StoredDataInvalid {
                context: SettingKey::Ai.as_str().to_owned(),
                source,
            })?;
        self.repository
            .set(SettingKey::Ai, &json, &now_iso_utc())
            .await
    }

    /// Lê as preferências de aparência.
    ///
    /// Um valor ausente ou ilegível nunca impede o aplicativo de abrir: nesse
    /// caso vale o padrão, e o problema é registrado no log.
    pub async fn appearance(&self) -> CoreResult<AppearanceSettings> {
        let theme = match self.repository.get(SettingKey::AppearanceTheme).await? {
            None => Theme::default(),
            Some(raw) => serde_json::from_str::<Theme>(&raw).unwrap_or_else(|error| {
                tracing::warn!(
                    key = SettingKey::AppearanceTheme.as_str(),
                    %error,
                    "stored setting is invalid; falling back to default"
                );
                Theme::default()
            }),
        };
        Ok(AppearanceSettings { theme })
    }

    /// Grava o tema escolhido e devolve as preferências resultantes.
    pub async fn set_theme(&self, theme: Theme) -> CoreResult<AppearanceSettings> {
        let json =
            serde_json::to_string(&theme).map_err(|source| CoreError::StoredDataInvalid {
                context: SettingKey::AppearanceTheme.as_str().to_owned(),
                source,
            })?;
        self.repository
            .set(SettingKey::AppearanceTheme, &json, &now_iso_utc())
            .await?;
        Ok(AppearanceSettings { theme })
    }

    /// Preferências de backup. Valor ilegível vale o padrão, como no tema.
    pub async fn backup(&self) -> CoreResult<BackupSettings> {
        Ok(match self.repository.get(SettingKey::Backup).await? {
            None => BackupSettings::default(),
            Some(raw) => serde_json::from_str::<BackupSettings>(&raw)
                .map(|mut settings| {
                    settings.keep = settings.keep.clamp(BACKUP_KEEP_MIN, BACKUP_KEEP_MAX);
                    settings
                })
                .unwrap_or_else(|error| {
                    tracing::warn!(
                        key = SettingKey::Backup.as_str(),
                        %error,
                        "stored setting is invalid; falling back to default"
                    );
                    BackupSettings::default()
                }),
        })
    }

    /// Grava as preferências de backup, depois de conferir os limites.
    pub async fn set_backup(&self, settings: &BackupSettings) -> CoreResult<()> {
        if !(BACKUP_KEEP_MIN..=BACKUP_KEEP_MAX).contains(&settings.keep) {
            return Err(CoreError::Validation {
                field: "keep",
                reason: format!("must be between {BACKUP_KEEP_MIN} and {BACKUP_KEEP_MAX}"),
            });
        }
        let json =
            serde_json::to_string(settings).map_err(|source| CoreError::StoredDataInvalid {
                context: SettingKey::Backup.as_str().to_owned(),
                source,
            })?;
        self.repository
            .set(SettingKey::Backup, &json, &now_iso_utc())
            .await
    }
}
