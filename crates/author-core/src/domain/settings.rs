//! Preferências do aplicativo.

use std::future::Future;

use serde::{Deserialize, Serialize};

use crate::error::CoreResult;

/// Tema da interface. A especificação define o escuro como padrão e o claro
/// como opcional.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum Theme {
    #[default]
    Dark,
    Light,
}

/// Preferências de aparência.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct AppearanceSettings {
    pub theme: Theme,
}

/// Menor e maior quantidade de backups automáticos guardados por projeto.
pub const BACKUP_KEEP_MIN: u32 = 1;
pub const BACKUP_KEEP_MAX: u32 = 100;
pub const BACKUP_KEEP_DEFAULT: u32 = 10;

/// Preferências de backup como ficam gravadas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BackupSettings {
    /// Backup automático durante a edição e ao fechar um projeto alterado.
    pub auto_enabled: bool,
    /// Quantos backups automáticos guardar por projeto.
    pub keep: u32,
    /// Pasta escolhida pelo autor. Sem ela, vale a pasta padrão.
    pub folder: Option<String>,
}

impl Default for BackupSettings {
    fn default() -> Self {
        Self {
            auto_enabled: true,
            keep: BACKUP_KEEP_DEFAULT,
            folder: None,
        }
    }
}

/// Preferências de backup como a interface as vê.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BackupSettingsView {
    pub auto_enabled: bool,
    pub keep: u32,
    /// Pasta em uso, para mostrar.
    pub folder: String,
    /// `false` quando é a pasta padrão.
    pub custom_folder: bool,
}

/// O que a interface pode mudar diretamente (a pasta só muda pelo seletor
/// aberto pelo núcleo).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BackupOptions {
    pub auto_enabled: bool,
    pub keep: u32,
}

/// Chaves conhecidas de `app_settings`. Um enum fechado impede que chaves
/// arbitrárias sejam gravadas por engano.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SettingKey {
    Ai,
    AppearanceTheme,
    Backup,
}

impl SettingKey {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Ai => "ai.freellmapi",
            Self::AppearanceTheme => "appearance.theme",
            Self::Backup => "backup",
        }
    }
}

/// Armazenamento de preferências. O valor é sempre um documento JSON válido.
pub trait SettingsRepository: Send + Sync {
    fn get(&self, key: SettingKey) -> impl Future<Output = CoreResult<Option<String>>> + Send;

    fn set(
        &self,
        key: SettingKey,
        json_value: &str,
        updated_at: &str,
    ) -> impl Future<Output = CoreResult<()>> + Send;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_theme_is_dark() {
        assert_eq!(Theme::default(), Theme::Dark);
        assert_eq!(AppearanceSettings::default().theme, Theme::Dark);
    }

    #[test]
    fn theme_serializes_as_lowercase_text() {
        assert_eq!(serde_json::to_string(&Theme::Dark).unwrap(), "\"dark\"");
        assert_eq!(serde_json::to_string(&Theme::Light).unwrap(), "\"light\"");
    }

    #[test]
    fn unknown_theme_is_rejected() {
        assert!(serde_json::from_str::<Theme>("\"sepia\"").is_err());
    }
}
