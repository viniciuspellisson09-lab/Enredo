//! Leitura e escrita do arquivo `.enredo` (zip). Funções bloqueantes: quem
//! chama de código assíncrono deve usar `spawn_blocking`.
//!
//! Escrita: o arquivo é montado com um nome provisório e só ganha o nome
//! final depois de completo e gravado em disco; um arquivo existente nunca é
//! sobrescrito. Leitura: o conteúdo é conferido contra o manifesto antes de
//! qualquer uso, com limites de tamanho e nomes permitidos.

use std::collections::HashSet;
use std::fs::File;
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::domain::backup::{
    ASSETS_PREFIX, BACKUP_EXTENSION, BACKUP_FORMAT_VERSION, BackupEntry, BackupProblem,
    DATABASE_ENTRY, MANIFEST_FILE, MAX_ENTRIES, MAX_ENTRY_BYTES, MAX_MANIFEST_BYTES,
    MAX_TOTAL_BYTES, Manifest, ManifestFile, is_allowed_entry,
};
use crate::error::{CoreError, CoreResult};

/// Falha ao ler um backup: ou o arquivo não serve, ou houve um problema do
/// computador (disco cheio, permissão) ao usá-lo.
#[derive(Debug)]
pub enum ReadError {
    Invalid(BackupProblem),
    Core(CoreError),
}

impl From<BackupProblem> for ReadError {
    fn from(problem: BackupProblem) -> Self {
        Self::Invalid(problem)
    }
}

impl From<CoreError> for ReadError {
    fn from(error: CoreError) -> Self {
        Self::Core(error)
    }
}

pub type ReadResult<T> = Result<T, ReadError>;

fn hex(bytes: &[u8]) -> String {
    let mut text = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        text.push(char::from_digit(u32::from(byte >> 4), 16).unwrap_or('0'));
        text.push(char::from_digit(u32::from(byte & 0x0f), 16).unwrap_or('0'));
    }
    text
}

/// Copia `reader` para `writer` calculando o SHA-256. Devolve o tamanho e o
/// hash. Lê no máximo `limit + 1` bytes, para que um conteúdo maior que o
/// anunciado seja percebido sem ser lido inteiro.
fn copy_hashing(
    reader: impl Read,
    mut writer: impl Write,
    limit: u64,
) -> io::Result<(u64, String)> {
    let mut reader = reader.take(limit.saturating_add(1));
    let mut hasher = Sha256::new();
    let mut buffer = vec![0_u8; 64 * 1024];
    let mut total = 0_u64;
    loop {
        let read = reader.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
        writer.write_all(&buffer[..read])?;
        total += read as u64;
    }
    writer.flush()?;
    Ok((total, hex(&hasher.finalize())))
}

fn hash_file(path: &Path) -> CoreResult<(u64, String)> {
    let file = File::open(path).map_err(|source| CoreError::io(path, source))?;
    copy_hashing(BufReader::new(file), io::sink(), u64::MAX - 1)
        .map_err(|source| CoreError::io(path, source))
}

// ------------------------------------------------------------------ escrita

/// O que vai dentro de um backup novo.
pub struct NewBackup<'a> {
    /// Cópia consistente do `project.db`, já pronta.
    pub database_copy: &'a Path,
    /// Pasta `assets` do projeto (pode não existir).
    pub assets_dir: &'a Path,
    /// Manifesto sem a lista de arquivos, que é preenchida aqui.
    pub manifest: Manifest,
    /// Pasta de destino e nome do arquivo, sem extensão.
    pub backup_dir: &'a Path,
    pub file_stem: &'a str,
    /// Data e hora locais gravadas nas entradas do zip.
    pub modified: zip::DateTime,
}

fn io_error(path: &Path) -> impl Fn(io::Error) -> CoreError + '_ {
    move |source| CoreError::io(path, source)
}

fn zip_error(path: &Path) -> impl Fn(zip::result::ZipError) -> CoreError + '_ {
    move |error| CoreError::io(path, io::Error::other(error))
}

/// Primeiro nome livre na pasta: `stem.enredo`, `stem-2.enredo`, ...
fn free_backup_path(dir: &Path, stem: &str) -> CoreResult<PathBuf> {
    for attempt in 1..=999_u32 {
        let name = if attempt == 1 {
            format!("{stem}.{BACKUP_EXTENSION}")
        } else {
            format!("{stem}-{attempt}.{BACKUP_EXTENSION}")
        };
        let path = dir.join(name);
        // Um `.partial` que ficou de um processo interrompido também ocupa o nome.
        let partial = path.with_extension(format!("{BACKUP_EXTENSION}.partial"));
        if !path.exists() && !partial.exists() {
            return Ok(path);
        }
    }
    Err(CoreError::io(
        dir,
        io::Error::new(io::ErrorKind::AlreadyExists, "no free backup file name"),
    ))
}

/// Monta o arquivo de backup. Devolve o caminho final e o tamanho.
pub fn write_backup(new: NewBackup<'_>) -> CoreResult<(PathBuf, u64)> {
    let NewBackup {
        database_copy,
        assets_dir,
        mut manifest,
        backup_dir,
        file_stem,
        modified,
    } = new;
    std::fs::create_dir_all(backup_dir).map_err(io_error(backup_dir))?;

    // Arquivos a incluir, com hash calculado antes de compactar.
    let mut sources: Vec<(String, PathBuf)> =
        vec![(DATABASE_ENTRY.to_owned(), database_copy.to_path_buf())];
    if assets_dir.is_dir() {
        let mut assets = Vec::new();
        for item in std::fs::read_dir(assets_dir).map_err(io_error(assets_dir))? {
            let item = item.map_err(io_error(assets_dir))?;
            let path = item.path();
            let name = format!("{ASSETS_PREFIX}{}", item.file_name().to_string_lossy());
            // Só arquivos com nome aceito voltam numa restauração: o resto
            // (por exemplo, um arquivo deixado ali à mão) fica de fora.
            if path.is_file() && is_allowed_entry(&name) {
                assets.push((name, path));
            } else {
                tracing::warn!(file = %path.display(), "file in assets folder left out of the backup");
            }
        }
        assets.sort();
        sources.extend(assets);
    }
    manifest.files = sources
        .iter()
        .map(|(name, path)| {
            let (size, sha256) = hash_file(path)?;
            Ok(ManifestFile {
                path: name.clone(),
                size,
                sha256,
            })
        })
        .collect::<CoreResult<_>>()?;

    let target = free_backup_path(backup_dir, file_stem)?;
    let partial = target.with_extension(format!("{BACKUP_EXTENSION}.partial"));
    let written = (|| -> CoreResult<u64> {
        let file = File::create_new(&partial).map_err(io_error(&partial))?;
        let mut zip = ZipWriter::new(BufWriter::new(file));
        let options = SimpleFileOptions::default()
            .last_modified_time(modified)
            .large_file(true);
        for (name, path) in &sources {
            let method = if name == DATABASE_ENTRY {
                CompressionMethod::Deflated
            } else {
                // Imagens já vêm compactadas.
                CompressionMethod::Stored
            };
            zip.start_file(name.as_str(), options.compression_method(method))
                .map_err(zip_error(&partial))?;
            let mut source = BufReader::new(File::open(path).map_err(io_error(path))?);
            io::copy(&mut source, &mut zip).map_err(io_error(&partial))?;
        }
        // O manifesto vai por último: o banco fica no começo do arquivo.
        let json = serde_json::to_vec_pretty(&manifest).map_err(|source| {
            CoreError::StoredDataInvalid {
                context: String::from("backup manifest"),
                source,
            }
        })?;
        zip.start_file(
            MANIFEST_FILE,
            SimpleFileOptions::default()
                .last_modified_time(modified)
                .compression_method(CompressionMethod::Deflated),
        )
        .map_err(zip_error(&partial))?;
        zip.write_all(&json).map_err(io_error(&partial))?;
        let writer = zip.finish().map_err(zip_error(&partial))?;
        let file = writer
            .into_inner()
            .map_err(|error| CoreError::io(&partial, error.into_error()))?;
        file.sync_all().map_err(io_error(&partial))?;
        Ok(file.metadata().map_err(io_error(&partial))?.len())
    })();

    let size = match written {
        Ok(size) => size,
        Err(error) => {
            discard(&partial);
            return Err(error);
        }
    };
    if target.exists() {
        discard(&partial);
        return Err(CoreError::io(
            &target,
            io::Error::new(
                io::ErrorKind::AlreadyExists,
                "backup file appeared meanwhile",
            ),
        ));
    }
    if let Err(source) = std::fs::rename(&partial, &target) {
        discard(&partial);
        return Err(CoreError::io(&target, source));
    }
    Ok((target, size))
}

fn discard(path: &Path) {
    if let Err(error) = std::fs::remove_file(path)
        && error.kind() != io::ErrorKind::NotFound
    {
        tracing::warn!(file = %path.display(), %error, "could not remove a partial backup file");
    }
}

// ------------------------------------------------------------------ leitura

fn open_archive(path: &Path) -> ReadResult<ZipArchive<BufReader<File>>> {
    let file = File::open(path).map_err(|source| CoreError::io(path, source))?;
    ZipArchive::new(BufReader::new(file))
        .map_err(|_| ReadError::Invalid(BackupProblem::NotAnArchive))
}

fn read_manifest_from(archive: &mut ZipArchive<BufReader<File>>) -> ReadResult<Manifest> {
    let entry = match archive.by_name(MANIFEST_FILE) {
        Ok(entry) => entry,
        Err(zip::result::ZipError::FileNotFound) => {
            return Err(BackupProblem::MissingManifest.into());
        }
        Err(_) => return Err(BackupProblem::NotAnArchive.into()),
    };
    if entry.size() > MAX_MANIFEST_BYTES {
        return Err(BackupProblem::TooLarge.into());
    }
    let mut json = Vec::new();
    entry
        .take(MAX_MANIFEST_BYTES + 1)
        .read_to_end(&mut json)
        .map_err(|_| ReadError::Invalid(BackupProblem::ChecksumMismatch))?;
    if json.len() as u64 > MAX_MANIFEST_BYTES {
        return Err(BackupProblem::TooLarge.into());
    }
    let manifest: Manifest = serde_json::from_slice(&json)
        .map_err(|_| ReadError::Invalid(BackupProblem::InvalidManifest))?;
    if manifest.format_version != BACKUP_FORMAT_VERSION {
        return Err(BackupProblem::UnsupportedFormat.into());
    }
    Ok(manifest)
}

fn entry_of(path: &Path, manifest: &Manifest, size_bytes: u64) -> BackupEntry {
    BackupEntry {
        file_name: path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default(),
        project_id: manifest.project_id.clone(),
        project_name: manifest.project_name.clone(),
        kind: manifest.kind,
        created_at: manifest.created_at.clone(),
        app_version: manifest.app_version.clone(),
        size_bytes,
    }
}

/// Lê só o manifesto, para listar backups. Não confere o conteúdo.
pub fn read_entry(path: &Path) -> ReadResult<BackupEntry> {
    let size = std::fs::metadata(path)
        .map_err(|source| CoreError::io(path, source))?
        .len();
    let mut archive = open_archive(path)?;
    let manifest = read_manifest_from(&mut archive)?;
    Ok(entry_of(path, &manifest, size))
}

/// Confere o backup inteiro e, com `target_dir`, extrai os arquivos para lá
/// (a pasta deve existir e estar vazia). Sem `target_dir`, só confere.
///
/// Recusa: zip ilegível, manifesto ausente ou de outro formato, entrada com
/// nome inesperado, entrada repetida, arquivo do manifesto ausente, tamanho
/// acima dos limites, tamanho ou hash diferentes do manifesto, e estrutura de
/// banco mais nova que `supported_schema`.
pub fn verify_backup(
    path: &Path,
    supported_schema: i64,
    target_dir: Option<&Path>,
) -> ReadResult<(BackupEntry, Manifest)> {
    let size = std::fs::metadata(path)
        .map_err(|source| CoreError::io(path, source))?
        .len();
    let mut archive = open_archive(path)?;
    if archive.len() > MAX_ENTRIES {
        return Err(BackupProblem::TooLarge.into());
    }
    let manifest = read_manifest_from(&mut archive)?;
    if manifest.schema_version > supported_schema {
        return Err(BackupProblem::NewerThanApp.into());
    }

    // O manifesto precisa descrever exatamente o que há no zip.
    let mut declared = HashSet::new();
    let mut total = 0_u64;
    for file in &manifest.files {
        if file.path == MANIFEST_FILE
            || !is_allowed_entry(&file.path)
            || !declared.insert(file.path.as_str())
            || file.sha256.len() != 64
        {
            return Err(BackupProblem::InvalidManifest.into());
        }
        if file.size > MAX_ENTRY_BYTES {
            return Err(BackupProblem::TooLarge.into());
        }
        total = total.saturating_add(file.size);
    }
    if total > MAX_TOTAL_BYTES {
        return Err(BackupProblem::TooLarge.into());
    }
    if !declared.contains(DATABASE_ENTRY) {
        return Err(BackupProblem::InvalidManifest.into());
    }
    let mut present = HashSet::new();
    for index in 0..archive.len() {
        let entry = archive
            .by_index_raw(index)
            .map_err(|_| ReadError::Invalid(BackupProblem::NotAnArchive))?;
        let name = entry
            .name()
            .map_err(|_| ReadError::Invalid(BackupProblem::UnexpectedEntry))?
            .into_owned();
        if entry.is_symlink() || entry.enclosed_name().is_none() {
            return Err(BackupProblem::UnexpectedEntry.into());
        }
        // Uma pasta `assets/` vazia é aceita; qualquer outra pasta, não.
        if entry.is_dir() && name == ASSETS_PREFIX {
            continue;
        }
        if !is_allowed_entry(&name) || !present.insert(name.clone()) {
            return Err(BackupProblem::UnexpectedEntry.into());
        }
        if name != MANIFEST_FILE && !declared.contains(name.as_str()) {
            return Err(BackupProblem::UnexpectedEntry.into());
        }
    }
    if declared.iter().any(|name| !present.contains(*name)) {
        return Err(BackupProblem::InvalidManifest.into());
    }

    if let Some(dir) = target_dir {
        std::fs::create_dir_all(dir.join("assets")).map_err(|source| CoreError::io(dir, source))?;
    }
    for file in &manifest.files {
        let entry = archive
            .by_name(&file.path)
            .map_err(|_| ReadError::Invalid(BackupProblem::ChecksumMismatch))?;
        if entry.size() != file.size {
            return Err(BackupProblem::ChecksumMismatch.into());
        }
        let result = match target_dir {
            Some(dir) => {
                let destination = dir.join(&file.path);
                let output = File::create_new(&destination)
                    .map_err(|source| CoreError::io(&destination, source))?;
                let mut writer = BufWriter::new(output);
                let copied = copy_hashing(entry, &mut writer, file.size);
                match copied {
                    Ok(result) => {
                        let output = writer
                            .into_inner()
                            .map_err(|error| CoreError::io(&destination, error.into_error()))?;
                        output
                            .sync_all()
                            .map_err(|source| CoreError::io(&destination, source))?;
                        Ok(result)
                    }
                    Err(error) => Err(error),
                }
            }
            None => copy_hashing(entry, io::sink(), file.size),
        };
        // Um erro de leitura do zip (dados danificados, CRC) é problema do
        // arquivo; os de escrita já saíram acima como erro do computador.
        let (copied, sha256) =
            result.map_err(|_| ReadError::Invalid(BackupProblem::ChecksumMismatch))?;
        if copied != file.size || sha256 != file.sha256 {
            return Err(BackupProblem::ChecksumMismatch.into());
        }
    }
    Ok((entry_of(path, &manifest, size), manifest))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_leftover_partial_file_keeps_its_name_taken() {
        let dir = tempfile::TempDir::new().unwrap();
        std::fs::write(dir.path().join("saga_2026-12-10_2130.enredo.partial"), b"x").unwrap();

        let path = free_backup_path(dir.path(), "saga_2026-12-10_2130").unwrap();

        assert_eq!(path, dir.path().join("saga_2026-12-10_2130-2.enredo"));
    }
}
