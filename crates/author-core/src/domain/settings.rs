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

/// Chaves conhecidas de `app_settings`. Um enum fechado impede que chaves
/// arbitrárias sejam gravadas por engano.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SettingKey {
    AppearanceTheme,
}

impl SettingKey {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::AppearanceTheme => "appearance.theme",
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
