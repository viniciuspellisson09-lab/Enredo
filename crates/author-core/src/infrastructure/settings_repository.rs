//! Preferências em `app_settings`.

use sqlx::SqlitePool;

use crate::domain::settings::{SettingKey, SettingsRepository};
use crate::error::CoreResult;

#[derive(Clone)]
pub struct SqliteSettingsRepository {
    pool: SqlitePool,
}

impl SqliteSettingsRepository {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

impl SettingsRepository for SqliteSettingsRepository {
    async fn get(&self, key: SettingKey) -> CoreResult<Option<String>> {
        let value: Option<String> =
            sqlx::query_scalar("SELECT value FROM app_settings WHERE key = ?1")
                .bind(key.as_str())
                .fetch_optional(&self.pool)
                .await?;
        Ok(value)
    }

    async fn set(&self, key: SettingKey, json_value: &str, updated_at: &str) -> CoreResult<()> {
        sqlx::query(
            "INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3) \
             ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        )
        .bind(key.as_str())
        .bind(json_value)
        .bind(updated_at)
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}
