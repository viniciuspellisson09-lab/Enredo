//! Acervo de arquivos de um projeto aberto (FASE 2, etapa 2.6).
//!
//! Imagens (PNG, JPEG, WebP), documentos (PDF, TXT, MD, DOCX, ODT) e áudio
//! (MP3, OGG, WAV, M4A) de até 50 MB, conferidos pela extensão e pelo
//! conteúdo; executáveis nunca entram. Cada arquivo fica em `assets/` com o
//! nome pelo hash do conteúdo: importar o mesmo arquivo de novo não copia
//! nada e aparece como duplicado.
//!
//! As capas usam a mesma tabela (`kind = 'cover'`), mas ficam fora do
//! acervo e são apagadas sozinhas quando ninguém as usa. Um arquivo do
//! acervo só sai do disco quando o autor o apaga de vez na lixeira, e não
//! vai para a lixeira enquanto for capa ou imagem de uma ficha.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use sqlx::{Sqlite, SqliteConnection, Transaction};

use crate::domain::asset::{
    ASSET_MAX_BYTES, AssetDetails, AssetFields, AssetFolder, AssetGroup, AssetSummary,
    AssetTrashItem, EntityAttachments, FOLDER_NAME_MAX_CHARS, IMPORT_MAX_FILES, ImportReport,
    InspectedFile, RejectReason, RejectedFile, display_name, inspect_file, validated_fields,
};
use crate::domain::id::new_id;
use crate::domain::note::validated_tags;
use crate::domain::sheet::validated_label;
use crate::domain::timestamp::now_iso_utc;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::db::Database;
use crate::infrastructure::file_store::{self as store, AssetRecord};
use crate::infrastructure::note_store;
use crate::infrastructure::tag_store::{self, TagTarget};

pub struct Files {
    database: Arc<Database>,
    assets_dir: PathBuf,
}

/// Um arquivo a importar: um caminho escolhido pelo autor ou, nos testes,
/// o conteúdo já em memória.
pub enum IncomingFile {
    Path(PathBuf),
    Bytes {
        name: String,
        bytes: Result<Vec<u8>, RejectReason>,
    },
}

impl IncomingFile {
    fn name(&self) -> String {
        match self {
            Self::Path(path) => path
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_default(),
            Self::Bytes { name, .. } => name.clone(),
        }
    }

    /// O conteúdo, recusando de cara o que passa do limite (sem ler).
    fn into_bytes(self) -> Result<Vec<u8>, RejectReason> {
        match self {
            Self::Path(path) => match std::fs::metadata(&path) {
                Ok(meta) if !meta.is_file() => Err(RejectReason::Unreadable),
                Ok(meta) if meta.len() > ASSET_MAX_BYTES => Err(RejectReason::TooLarge),
                Ok(_) => std::fs::read(&path).map_err(|_| RejectReason::Unreadable),
                Err(_) => Err(RejectReason::Unreadable),
            },
            Self::Bytes { bytes, .. } => bytes,
        }
    }
}

/// Lê, confere e grava um arquivo em `assets/`. Roda fora das tarefas
/// assíncronas; só um arquivo fica na memória por vez.
fn take_in(
    assets_dir: &Path,
    file: IncomingFile,
) -> CoreResult<Result<(InspectedFile, bool), RejectedFile>> {
    let name = file.name();
    let checked = file
        .into_bytes()
        .and_then(|bytes| inspect_file(&name, &bytes).map(|inspected| (inspected, bytes)));
    match checked {
        Ok((inspected, bytes)) => {
            let written = store::write_file(assets_dir, &inspected.file_name(), &bytes)?;
            Ok(Ok((inspected, written)))
        }
        Err(reason) => Ok(Err(RejectedFile {
            name: display_name(&name),
            reason,
        })),
    }
}

fn invalid(field: &'static str, reason: &str) -> CoreError {
    CoreError::Validation {
        field,
        reason: reason.to_owned(),
    }
}

impl Files {
    pub fn new(database: Arc<Database>, assets_dir: PathBuf) -> Self {
        Self {
            database,
            assets_dir,
        }
    }

    async fn write(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin_with("BEGIN IMMEDIATE").await?)
    }

    async fn read(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin().await?)
    }

    /// Arquivos do acervo fora da lixeira, por nome.
    pub async fn list(&self) -> CoreResult<Vec<AssetSummary>> {
        let mut tx = self.read().await?;
        store::live_files(&mut tx).await
    }

    // ------------------------------------------------------------ pastas

    pub async fn folders(&self) -> CoreResult<Vec<AssetFolder>> {
        let mut tx = self.read().await?;
        store::folders(&mut tx).await
    }

    pub async fn create_folder(&self, name: &str) -> CoreResult<AssetFolder> {
        let name = validated_label("name", name, FOLDER_NAME_MAX_CHARS)?;
        let id = new_id();
        let mut tx = self.write().await?;
        store::insert_folder(&mut tx, &id, &name, &now_iso_utc()).await?;
        let folder = folder(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(folder)
    }

    pub async fn rename_folder(&self, id: &str, name: &str) -> CoreResult<AssetFolder> {
        let name = validated_label("name", name, FOLDER_NAME_MAX_CHARS)?;
        let mut tx = self.write().await?;
        folder(&mut tx, id).await?;
        store::rename_folder(&mut tx, id, &name, &now_iso_utc()).await?;
        let folder = folder(&mut tx, id).await?;
        tx.commit().await?;
        Ok(folder)
    }

    /// Apaga a pasta. Os arquivos dela continuam no acervo, sem pasta.
    pub async fn delete_folder(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        folder(&mut tx, id).await?;
        store::delete_folder(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }

    // -------------------------------------------------------- importação

    /// Importa arquivos escolhidos pelo autor (no máximo 100 por vez).
    pub async fn import_paths(
        &self,
        paths: Vec<PathBuf>,
        folder_id: Option<&str>,
    ) -> CoreResult<ImportReport> {
        self.import(
            paths.into_iter().map(IncomingFile::Path).collect(),
            folder_id,
        )
        .await
    }

    /// Confere e guarda os arquivos. Os recusados e os que já estavam no
    /// acervo voltam no relatório; nada que já estava muda de lugar.
    pub async fn import(
        &self,
        files: Vec<IncomingFile>,
        folder_id: Option<&str>,
    ) -> CoreResult<ImportReport> {
        if files.len() > IMPORT_MAX_FILES {
            return Err(invalid("paths", "more than 100 files at once"));
        }
        let mut report = ImportReport::default();
        let mut accepted: Vec<InspectedFile> = Vec::new();
        let mut written = Vec::new();
        for file in files {
            let assets_dir = self.assets_dir.clone();
            let taken = tokio::task::spawn_blocking(move || take_in(&assets_dir, file))
                .await
                .map_err(|error| {
                    CoreError::io(
                        &self.assets_dir,
                        std::io::Error::other(format!("import task failed: {error}")),
                    )
                })?;
            match taken {
                Ok(Ok((inspected, was_written))) => {
                    if was_written {
                        written.push(inspected.file_name());
                    }
                    if !accepted
                        .iter()
                        .any(|other| other.sha256 == inspected.sha256)
                    {
                        accepted.push(inspected);
                    }
                }
                Ok(Err(rejected)) => report.rejected.push(rejected),
                Err(error) => {
                    remove_files(&self.assets_dir, &written);
                    return Err(error);
                }
            }
        }

        let result = async {
            let now = now_iso_utc();
            let mut tx = self.write().await?;
            if let Some(folder_id) = folder_id {
                folder(&mut tx, folder_id).await?;
            }
            for inspected in &accepted {
                match store::find_by_hash(&mut tx, &inspected.sha256).await? {
                    Some(existing) if existing.is_live_file() => {
                        report.duplicates.push(existing.summary);
                    }
                    Some(existing) => {
                        // Uma capa ou um arquivo na lixeira: volta para o acervo.
                        store::bring_into_library(
                            &mut tx,
                            &existing.summary.id,
                            &inspected.name,
                            folder_id,
                            &now,
                        )
                        .await?;
                        report
                            .imported
                            .push(live_file(&mut tx, &existing.summary.id).await?);
                    }
                    None => {
                        let id = new_id();
                        store::insert_file(&mut tx, &id, inspected, folder_id, &now).await?;
                        report.imported.push(live_file(&mut tx, &id).await?);
                    }
                }
            }
            tx.commit().await?;
            Ok::<_, CoreError>(())
        }
        .await;

        if let Err(error) = result {
            // Nada entrou no banco: tira do disco o que foi copiado agora.
            remove_files(&self.assets_dir, &written);
            return Err(error);
        }
        Ok(report)
    }

    // ------------------------------------------------------------ edição

    pub async fn update(&self, id: &str, fields: &AssetFields) -> CoreResult<AssetSummary> {
        let fields = validated_fields(fields)?;
        let mut tx = self.write().await?;
        live_file(&mut tx, id).await?;
        if let Some(folder_id) = &fields.folder_id {
            folder(&mut tx, folder_id).await?;
        }
        store::update_fields(&mut tx, id, &fields, &now_iso_utc()).await?;
        let asset = live_file(&mut tx, id).await?;
        tx.commit().await?;
        Ok(asset)
    }

    pub async fn set_tags(&self, id: &str, tags: &[String]) -> CoreResult<AssetSummary> {
        let tags = validated_tags(tags)?;
        let now = now_iso_utc();
        let mut tx = self.write().await?;
        let asset = live_file(&mut tx, id).await?;
        if asset.tags != tags {
            tag_store::set_tags(&mut tx, TagTarget::Asset, id, &tags, &now).await?;
            store::touch(&mut tx, id, &now).await?;
        }
        let asset = live_file(&mut tx, id).await?;
        tx.commit().await?;
        Ok(asset)
    }

    /// O arquivo e onde ele é usado.
    pub async fn details(&self, id: &str) -> CoreResult<AssetDetails> {
        let mut tx = self.read().await?;
        let asset = live_file(&mut tx, id).await?;
        Ok(AssetDetails {
            asset,
            entities: store::linked_entities(&mut tx, id).await?,
            notes: store::linked_notes(&mut tx, id).await?,
            image_of: store::image_of(&mut tx, id).await?,
            used_as_cover: store::used_as_cover(&mut tx, id).await?,
        })
    }

    /// O conteúdo e o tipo de um arquivo (do acervo ou capa), para mostrar
    /// imagens e tocar áudio dentro do aplicativo.
    pub async fn bytes(&self, id: &str) -> CoreResult<(Vec<u8>, String)> {
        let record = {
            let mut tx = self.read().await?;
            store::find_asset(&mut tx, id)
                .await?
                .ok_or_else(|| CoreError::not_found("asset", id))?
        };
        let path = self.stored_path(&record)?;
        let read_path = path.clone();
        let bytes = tokio::task::spawn_blocking(move || std::fs::read(&read_path))
            .await
            .map_err(|error| CoreError::io(&path, std::io::Error::other(error.to_string())))?
            .map_err(|source| CoreError::io(&path, source))?;
        Ok((bytes, record.summary.mime))
    }

    /// Caminho de um documento do acervo, para a casca abri-lo no programa
    /// padrão do sistema. Só documentos: imagens e áudio abrem no app, e
    /// nada que se execute chega aqui.
    pub async fn document_path(&self, id: &str) -> CoreResult<PathBuf> {
        let record = {
            let mut tx = self.read().await?;
            store::find_asset(&mut tx, id)
                .await?
                .filter(AssetRecord::is_live_file)
                .ok_or_else(|| CoreError::not_found("asset", id))?
        };
        if record.summary.group != AssetGroup::Document {
            return Err(invalid("id", "only documents open outside the app"));
        }
        let path = self.stored_path(&record)?;
        if !path.is_file() {
            return Err(CoreError::not_found("asset file", record.file_name));
        }
        Ok(path)
    }

    fn stored_path(&self, record: &AssetRecord) -> CoreResult<PathBuf> {
        // O nome gravado é sempre `<sha256>.<extensão>`; qualquer outra
        // coisa (uma barra, `..`) nunca vira caminho.
        let expected = record
            .file_type()
            .map(|kind| kind.extension())
            .ok_or_else(|| invalid("file", "unknown type"))?;
        let valid = record.file_name.split_once('.').is_some_and(|(hash, ext)| {
            hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_hexdigit()) && ext == expected
        });
        if !valid {
            return Err(invalid("file", "stored file name is invalid"));
        }
        Ok(self.assets_dir.join(&record.file_name))
    }

    // ----------------------------------------------------------- lixeira

    /// Manda o arquivo para a lixeira. Recusado enquanto ele for capa ou
    /// imagem de uma ficha (também de uma ficha na lixeira).
    pub async fn delete(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        live_file(&mut tx, id).await?;
        if store::used_as_cover(&mut tx, id).await? {
            return Err(invalid("id", "the file is a cover"));
        }
        if !store::image_of(&mut tx, id).await?.is_empty() {
            return Err(invalid("id", "the file is the image of a sheet"));
        }
        store::set_deleted(&mut tx, id, Some(&now_iso_utc())).await?;
        tx.commit().await?;
        Ok(())
    }

    pub async fn trashed(&self) -> CoreResult<Vec<AssetTrashItem>> {
        let mut tx = self.read().await?;
        store::trashed_files(&mut tx).await
    }

    pub async fn restore(&self, id: &str) -> CoreResult<AssetSummary> {
        let mut tx = self.write().await?;
        trashed_file(&mut tx, id).await?;
        store::set_deleted(&mut tx, id, None).await?;
        let asset = live_file(&mut tx, id).await?;
        tx.commit().await?;
        Ok(asset)
    }

    /// Apaga de vez um arquivo da lixeira: o registro, as ligações, as tags e
    /// o arquivo no disco.
    pub async fn purge(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        let record = trashed_file(&mut tx, id).await?;
        let path = self.stored_path(&record)?;
        tag_store::remove_target(&mut tx, TagTarget::Asset, id).await?;
        store::delete_asset(&mut tx, id).await?;
        tx.commit().await?;
        // Só depois do commit: o banco já não aponta para o arquivo.
        if let Err(error) = std::fs::remove_file(&path)
            && error.kind() != std::io::ErrorKind::NotFound
        {
            tracing::warn!(file = %path.display(), %error, "could not remove a purged file");
        }
        Ok(())
    }

    // ------------------------------------------------------------ fichas

    /// Notas e arquivos ligados a uma ficha.
    pub async fn entity_attachments(&self, entity_id: &str) -> CoreResult<EntityAttachments> {
        let mut tx = self.read().await?;
        existing_entity(&mut tx, entity_id).await?;
        attachments(&mut tx, entity_id).await
    }

    pub async fn link_entity(
        &self,
        entity_id: &str,
        asset_id: &str,
    ) -> CoreResult<EntityAttachments> {
        let mut tx = self.write().await?;
        live_entity(&mut tx, entity_id).await?;
        live_file(&mut tx, asset_id).await?;
        store::link_entity(&mut tx, asset_id, entity_id, &now_iso_utc()).await?;
        let result = attachments(&mut tx, entity_id).await?;
        tx.commit().await?;
        Ok(result)
    }

    pub async fn unlink_entity(
        &self,
        entity_id: &str,
        asset_id: &str,
    ) -> CoreResult<EntityAttachments> {
        let mut tx = self.write().await?;
        live_entity(&mut tx, entity_id).await?;
        store::unlink_entity(&mut tx, asset_id, entity_id).await?;
        let result = attachments(&mut tx, entity_id).await?;
        tx.commit().await?;
        Ok(result)
    }
}

fn remove_files(assets_dir: &Path, file_names: &[String]) {
    for file_name in file_names {
        let _ = std::fs::remove_file(assets_dir.join(file_name));
    }
}

async fn folder(conn: &mut SqliteConnection, id: &str) -> CoreResult<AssetFolder> {
    store::folders(conn)
        .await?
        .into_iter()
        .find(|folder| folder.id == id)
        .ok_or_else(|| CoreError::not_found("folder", id))
}

/// Um arquivo do acervo fora da lixeira.
async fn live_file(conn: &mut SqliteConnection, id: &str) -> CoreResult<AssetSummary> {
    store::find_asset(conn, id)
        .await?
        .filter(AssetRecord::is_live_file)
        .map(|record| record.summary)
        .ok_or_else(|| CoreError::not_found("asset", id))
}

async fn trashed_file(conn: &mut SqliteConnection, id: &str) -> CoreResult<AssetRecord> {
    store::find_asset(conn, id)
        .await?
        .filter(|record| record.kind == "file" && record.deleted_at.is_some())
        .ok_or_else(|| CoreError::not_found("trashed asset", id))
}

async fn existing_entity(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    let found: Option<i64> = sqlx::query_scalar("SELECT 1 FROM entities WHERE id = ?1")
        .bind(id)
        .fetch_optional(conn)
        .await?;
    found
        .map(|_| ())
        .ok_or_else(|| CoreError::not_found("entity", id))
}

async fn live_entity(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    let found: Option<i64> =
        sqlx::query_scalar("SELECT 1 FROM entities WHERE id = ?1 AND deleted_at IS NULL")
            .bind(id)
            .fetch_optional(conn)
            .await?;
    found
        .map(|_| ())
        .ok_or_else(|| CoreError::not_found("entity", id))
}

async fn attachments(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<EntityAttachments> {
    Ok(EntityAttachments {
        entity_id: entity_id.to_owned(),
        notes: note_store::entity_notes(conn, entity_id).await?,
        assets: store::entity_files(conn, entity_id).await?,
    })
}

#[cfg(test)]
mod tests;
