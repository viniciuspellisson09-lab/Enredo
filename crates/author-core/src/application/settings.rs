//! Casos de uso de preferências.

use crate::domain::settings::{AppearanceSettings, SettingKey, SettingsRepository, Theme};
use crate::domain::timestamp::now_iso_utc;
use crate::error::{CoreError, CoreResult};

pub struct SettingsService<R> {
    repository: R,
}

impl<R: SettingsRepository> SettingsService<R> {
    pub fn new(repository: R) -> Self {
        Self { repository }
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
}
