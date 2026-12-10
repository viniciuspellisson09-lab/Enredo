//! Arquivo de backup `.enredo`: formato, limites e regras.
//!
//! Um backup é um zip comum com `manifest.json`, `project.db` e, se houver,
//! arquivos em `assets/`. O manifesto descreve o projeto e traz o tamanho e o
//! SHA-256 de cada arquivo. Um backup é sempre tratado como dado não
//! confiável: só nomes esperados são aceitos, com limite de tamanho, e nada é
//! aproveitado antes de todos os hashes conferirem.

use serde::{Deserialize, Serialize};
use time::{Duration, OffsetDateTime};

/// Versão do formato do arquivo. Sobe quando o layout do zip ou do manifesto
/// muda de um jeito que versões antigas não saberiam ler.
pub const BACKUP_FORMAT_VERSION: u32 = 1;
/// Extensão dos arquivos de backup, sem o ponto.
pub const BACKUP_EXTENSION: &str = "enredo";
pub const MANIFEST_FILE: &str = "manifest.json";
pub const DATABASE_ENTRY: &str = "project.db";
pub const ASSETS_PREFIX: &str = "assets/";

/// Maior manifesto aceito.
pub const MAX_MANIFEST_BYTES: u64 = 1024 * 1024;
/// Maior arquivo aceito dentro de um backup.
pub const MAX_ENTRY_BYTES: u64 = 4 * 1024 * 1024 * 1024;
/// Maior soma de arquivos descompactados.
pub const MAX_TOTAL_BYTES: u64 = 8 * 1024 * 1024 * 1024;
/// Mais entradas aceitas no zip.
pub const MAX_ENTRIES: usize = 10_000;
const ASSET_NAME_MAX_CHARS: usize = 128;

/// Intervalo mínimo entre backups automáticos durante a edição.
pub const AUTO_BACKUP_INTERVAL: Duration = Duration::minutes(30);

/// De quanto em quanto tempo o aplicativo pergunta ao núcleo se um backup
/// automático é devido.
pub const AUTO_BACKUP_CHECK_INTERVAL: std::time::Duration = std::time::Duration::from_secs(5 * 60);

/// Por que um backup foi criado.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum BackupKind {
    /// Pedido pelo autor. Nunca é apagado pelo Enredo.
    Manual,
    /// Feito sozinho durante a edição ou ao fechar o projeto. Os mais antigos
    /// saem quando passam do limite configurado.
    Auto,
    /// Feito antes de excluir o projeto. Nunca é apagado pelo Enredo.
    BeforeDelete,
}

impl BackupKind {
    /// Parte final do nome do arquivo, para distinguir os tipos no Explorer.
    pub fn file_suffix(self) -> &'static str {
        match self {
            Self::Manual => "",
            Self::Auto => "_auto",
            Self::BeforeDelete => "_antes-de-excluir",
        }
    }
}

/// Um arquivo descrito no manifesto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestFile {
    pub path: String,
    pub size: u64,
    /// SHA-256 do conteúdo, em hexadecimal minúsculo.
    pub sha256: String,
}

/// O `manifest.json` de um backup.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub format_version: u32,
    pub app_version: String,
    /// Versão da estrutura do `project.db` guardado.
    pub schema_version: i64,
    pub project_id: String,
    pub project_name: String,
    pub created_at: String,
    pub kind: BackupKind,
    pub files: Vec<ManifestFile>,
}

/// Um backup como a interface o vê.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BackupEntry {
    /// Nome do arquivo, sem pasta.
    pub file_name: String,
    pub project_id: String,
    pub project_name: String,
    pub kind: BackupKind,
    pub created_at: String,
    pub app_version: String,
    #[cfg_attr(feature = "ts-export", ts(type = "number"))]
    pub size_bytes: u64,
}

/// Por que um arquivo não pode ser restaurado. Cada motivo tem uma explicação
/// própria na interface.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum BackupProblem {
    /// Não é um zip legível.
    NotAnArchive,
    /// Não tem `manifest.json`.
    MissingManifest,
    /// O manifesto não pôde ser lido ou não descreve o conteúdo.
    InvalidManifest,
    /// Feito por uma versão do Enredo com outro formato de arquivo.
    UnsupportedFormat,
    /// Tem arquivos que um backup do Enredo não tem (ou caminhos perigosos).
    UnexpectedEntry,
    /// Grande demais para ser um backup.
    TooLarge,
    /// Algum arquivo não confere com o manifesto: foi alterado ou danificado.
    ChecksumMismatch,
    /// O projeto foi salvo por uma versão mais nova do Enredo.
    NewerThanApp,
    /// O banco de dados dentro do backup está danificado.
    DamagedDatabase,
}

/// Resultado da conferência de um arquivo antes de restaurar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum BackupCheck {
    /// Pode ser restaurado. `token` identifica o arquivo no pedido de restauração.
    #[serde(rename_all = "camelCase")]
    Valid { token: String, backup: BackupEntry },
    #[serde(rename_all = "camelCase")]
    Invalid {
        file_name: String,
        problem: BackupProblem,
    },
}

/// Diz se o nome de uma entrada do zip é um dos esperados. Só aceita nomes
/// relativos simples: nada de `..`, barras invertidas, caminhos absolutos ou
/// pastas dentro de `assets/`.
pub fn is_allowed_entry(name: &str) -> bool {
    if name == MANIFEST_FILE || name == DATABASE_ENTRY {
        return true;
    }
    name.strip_prefix(ASSETS_PREFIX)
        .is_some_and(is_safe_asset_name)
}

fn is_safe_asset_name(name: &str) -> bool {
    !name.is_empty()
        && name.chars().count() <= ASSET_NAME_MAX_CHARS
        && !name.starts_with('.')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

/// Diz se `file_name` pode ser o nome de um backup na pasta de backups: só um
/// nome, sem pasta, com a extensão `.enredo`.
pub fn is_backup_file_name(file_name: &str) -> bool {
    let Some(stem) = file_name.strip_suffix(".enredo") else {
        return false;
    };
    !stem.is_empty()
        && !stem.starts_with('.')
        && file_name.chars().count() <= 200
        && !file_name
            .chars()
            .any(|c| matches!(c, '/' | '\\' | ':' | '\0') || c.is_control())
}

/// Nome do arquivo de um backup novo, sem extensão: nome simplificado do
/// projeto, data e hora locais e o tipo.
pub fn backup_file_stem(slug: &str, local_time: OffsetDateTime, kind: BackupKind) -> String {
    format!(
        "{slug}_{:04}-{:02}-{:02}_{:02}{:02}{}",
        local_time.year(),
        u8::from(local_time.month()),
        local_time.day(),
        local_time.hour(),
        local_time.minute(),
        kind.file_suffix()
    )
}

/// Diz se está na hora de um backup automático durante a edição: houve
/// mudança e passou o intervalo desde o último (ou desde a abertura).
pub fn auto_backup_due(
    changed: bool,
    last_auto_backup: Option<OffsetDateTime>,
    session_started: OffsetDateTime,
    now: OffsetDateTime,
) -> bool {
    let reference = last_auto_backup.map_or(session_started, |last| last.max(session_started));
    changed && now - reference >= AUTO_BACKUP_INTERVAL
}

/// Backups automáticos de um projeto que passam do limite `keep`, do mais
/// recente para o mais antigo. Os demais tipos nunca entram na conta.
pub fn auto_backups_to_remove(backups: &[BackupEntry], keep: usize) -> Vec<String> {
    let mut automatic: Vec<&BackupEntry> = backups
        .iter()
        .filter(|backup| backup.kind == BackupKind::Auto)
        .collect();
    automatic.sort_by(|a, b| {
        b.created_at
            .cmp(&a.created_at)
            .then_with(|| b.file_name.cmp(&a.file_name))
    });
    automatic
        .into_iter()
        .skip(keep)
        .map(|backup| backup.file_name.clone())
        .collect()
}

#[cfg(test)]
mod tests {
    use time::macros::datetime;

    use super::*;

    #[test]
    fn only_expected_entries_are_allowed() {
        for name in [
            "manifest.json",
            "project.db",
            "assets/0f1e2d.png",
            "assets/capa_1-a.webp",
        ] {
            assert!(is_allowed_entry(name), "{name}");
        }
        for name in [
            "",
            "outro.txt",
            "../project.db",
            "/project.db",
            "C:\\project.db",
            "assets/",
            "assets/../project.db",
            "assets/sub/capa.png",
            "assets/.oculto",
            "assets\\capa.png",
            "Project.db",
            "manifest.json/",
        ] {
            assert!(!is_allowed_entry(name), "{name}");
        }
    }

    #[test]
    fn backup_file_names_are_plain_names_with_the_extension() {
        assert!(is_backup_file_name("minha-saga_2026-12-10_2130.enredo"));
        assert!(is_backup_file_name("Cópia de backup (2).enredo"));
        for name in [
            ".enredo",
            "x.zip",
            "../x.enredo",
            "pasta/x.enredo",
            "pasta\\x.enredo",
            "C:x.enredo",
            ".oculto.enredo",
        ] {
            assert!(!is_backup_file_name(name), "{name}");
        }
    }

    #[test]
    fn file_stems_carry_the_local_time_and_the_kind() {
        let at = datetime!(2026-12-10 21:30:59 -3);
        assert_eq!(
            backup_file_stem("minha-saga", at, BackupKind::Manual),
            "minha-saga_2026-12-10_2130"
        );
        assert_eq!(
            backup_file_stem("minha-saga", at, BackupKind::Auto),
            "minha-saga_2026-12-10_2130_auto"
        );
        assert_eq!(
            backup_file_stem("x", at, BackupKind::BeforeDelete),
            "x_2026-12-10_2130_antes-de-excluir"
        );
    }

    #[test]
    fn automatic_backups_wait_thirty_minutes_and_need_a_change() {
        let opened = datetime!(2026-12-10 10:00 UTC);
        let due = |changed, last, now| auto_backup_due(changed, last, opened, now);

        assert!(!due(true, None, datetime!(2026-12-10 10:29 UTC)));
        assert!(due(true, None, datetime!(2026-12-10 10:30 UTC)));
        assert!(!due(false, None, datetime!(2026-12-10 12:00 UTC)));
        // Conta a partir do último backup automático, se for depois da abertura.
        let last = Some(datetime!(2026-12-10 11:00 UTC));
        assert!(!due(true, last, datetime!(2026-12-10 11:20 UTC)));
        assert!(due(true, last, datetime!(2026-12-10 11:30 UTC)));
        // Um backup de uma sessão anterior não antecipa o desta.
        let old = Some(datetime!(2026-12-09 08:00 UTC));
        assert!(!due(true, old, datetime!(2026-12-10 10:10 UTC)));
    }

    fn entry(file_name: &str, kind: BackupKind, created_at: &str) -> BackupEntry {
        BackupEntry {
            file_name: file_name.to_owned(),
            project_id: String::from("p"),
            project_name: String::from("P"),
            kind,
            created_at: created_at.to_owned(),
            app_version: String::from("0.1.0"),
            size_bytes: 1,
        }
    }

    #[test]
    fn only_the_oldest_automatic_backups_beyond_the_limit_go_away() {
        let backups = [
            entry("a1", BackupKind::Auto, "2026-12-01T10:00:00.000Z"),
            entry("m1", BackupKind::Manual, "2026-11-01T10:00:00.000Z"),
            entry("a3", BackupKind::Auto, "2026-12-03T10:00:00.000Z"),
            entry("d1", BackupKind::BeforeDelete, "2026-10-01T10:00:00.000Z"),
            entry("a2", BackupKind::Auto, "2026-12-02T10:00:00.000Z"),
        ];
        assert_eq!(auto_backups_to_remove(&backups, 2), ["a1"]);
        assert_eq!(auto_backups_to_remove(&backups, 1), ["a2", "a1"]);
        assert!(auto_backups_to_remove(&backups, 10).is_empty());
    }
}
