//! Histórico de versões dos textos de um projeto.
//!
//! As regras (quando criar, o que podar) estão em `domain::version`. Aqui
//! ficam as operações, cada uma em uma transação.

use sqlx::SqliteConnection;
use time::OffsetDateTime;

use super::{Manuscript, text_holder};
use crate::domain::document::{TextDocument, content_hash};
use crate::domain::id::new_id;
use crate::domain::timestamp::{parse_iso_utc, to_iso_utc};
use crate::domain::version::{
    AUTO_VERSION_INTERVAL, DocumentVersion, VersionContent, VersionKind, validated_label,
    versions_to_prune,
};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::manuscript_store::{self as store, DocumentWrite};
use crate::infrastructure::version_store as versions;

/// Depois de um salvamento: cria uma versão automática se a última versão
/// do texto tem pelo menos [`AUTO_VERSION_INTERVAL`] (ou se não há nenhuma).
pub(super) async fn version_if_due(
    conn: &mut SqliteConnection,
    document_id: &str,
    at: OffsetDateTime,
) -> CoreResult<()> {
    let due = match versions::latest_version(conn, document_id).await? {
        None => true,
        Some((_, created_at)) => parse_iso_utc(&created_at)
            .is_none_or(|created_at| at - created_at >= AUTO_VERSION_INTERVAL),
    };
    if due {
        snapshot_and_prune(conn, document_id, VersionKind::Auto, "", at).await?;
    }
    Ok(())
}

/// Antes de uma substituição em massa: guarda o texto como está.
pub(super) async fn snapshot_before_replace(
    conn: &mut SqliteConnection,
    document_id: &str,
    at: OffsetDateTime,
) -> CoreResult<()> {
    snapshot_and_prune(conn, document_id, VersionKind::BeforeReplace, "", at).await?;
    Ok(())
}

async fn snapshot_and_prune(
    conn: &mut SqliteConnection,
    document_id: &str,
    kind: VersionKind,
    label: &str,
    at: OffsetDateTime,
) -> CoreResult<DocumentVersion> {
    let version =
        versions::snapshot_document(conn, &new_id(), document_id, kind, label, &to_iso_utc(at))
            .await?;
    prune(conn, document_id, at).await?;
    Ok(version)
}

async fn prune(
    conn: &mut SqliteConnection,
    document_id: &str,
    at: OffsetDateTime,
) -> CoreResult<()> {
    let stamps = versions::version_stamps(conn, document_id).await?;
    for id in versions_to_prune(&stamps, at) {
        versions::delete_version(conn, &id).await?;
    }
    Ok(())
}

impl Manuscript {
    /// Versões do texto de um item, da mais recente para a mais antiga. Um
    /// item sem texto salvo não tem versões.
    pub async fn versions(&self, node_id: &str) -> CoreResult<Vec<DocumentVersion>> {
        let mut tx = self.read().await?;
        match store::find_document(&mut tx, node_id).await? {
            Some(document) => versions::list_versions(&mut tx, &document.id).await,
            None => Ok(Vec::new()),
        }
    }

    /// Uma versão com o conteúdo, para visualizar.
    pub async fn version(&self, version_id: &str) -> CoreResult<VersionContent> {
        let mut tx = self.read().await?;
        let record = versions::find_version(&mut tx, version_id)
            .await?
            .ok_or_else(|| CoreError::not_found("version", version_id))?;
        let content = serde_json::from_str(&record.content).map_err(|source| {
            CoreError::StoredDataInvalid {
                context: format!("version `{version_id}`"),
                source,
            }
        })?;
        Ok(VersionContent {
            version: record.version,
            content,
        })
    }

    /// Guarda o texto, como está salvo agora, numa versão com nome.
    pub async fn create_version(&self, node_id: &str, label: &str) -> CoreResult<DocumentVersion> {
        let label = validated_label(label)?;
        let mut tx = self.write().await?;
        text_holder(&mut tx, node_id).await?;
        let document = store::find_document(&mut tx, node_id)
            .await?
            .ok_or_else(|| CoreError::Validation {
                field: "nodeId",
                reason: String::from("the text was never saved"),
            })?;
        let version = versions::snapshot_document(
            &mut tx,
            &new_id(),
            &document.id,
            VersionKind::Manual,
            &label,
            &to_iso_utc(OffsetDateTime::now_utc()),
        )
        .await?;
        tx.commit().await?;
        Ok(version)
    }

    /// Volta o texto de um item a uma versão. Antes, o texto atual vira uma
    /// versão própria, que nunca é podada. `base_revision` é a revisão que a
    /// interface tem em mãos: se o texto mudou depois dela, nada é feito e o
    /// resultado é `Conflict`.
    pub async fn restore_version(
        &self,
        node_id: &str,
        version_id: &str,
        base_revision: u32,
    ) -> CoreResult<TextDocument> {
        let at = OffsetDateTime::now_utc();
        let now = to_iso_utc(at);
        let mut tx = self.write().await?;
        text_holder(&mut tx, node_id).await?;
        let missing = || CoreError::not_found("version", version_id);
        let document = store::find_document(&mut tx, node_id)
            .await?
            .ok_or_else(missing)?;
        if document.revision != base_revision {
            return Err(CoreError::Conflict {
                entity: "document",
                id: node_id.to_owned(),
                expected: base_revision,
                found: document.revision,
            });
        }
        let record = versions::find_version(&mut tx, version_id)
            .await?
            .filter(|record| record.document_id == document.id)
            .ok_or_else(missing)?;
        if content_hash(&record.content) != record.content_hash {
            return Err(CoreError::Validation {
                field: "versionId",
                reason: String::from("the stored version does not match its checksum"),
            });
        }

        // Já é o texto atual: nada a restaurar.
        if record.content_hash != document.content_hash {
            versions::snapshot_document(
                &mut tx,
                &new_id(),
                &document.id,
                VersionKind::BeforeRestore,
                "",
                &now,
            )
            .await?;
            let write = DocumentWrite {
                node_id,
                content: &record.content,
                schema_version: record.schema_version,
                word_count: record.version.word_count,
                char_count: record.version.char_count,
                content_hash: &record.content_hash,
                now: &now,
            };
            if !store::update_document(&mut tx, base_revision, &write).await? {
                return Err(CoreError::Conflict {
                    entity: "document",
                    id: node_id.to_owned(),
                    expected: base_revision,
                    found: document.revision,
                });
            }
            prune(&mut tx, &document.id, at).await?;
        }
        tx.commit().await?;
        self.document(node_id).await
    }

    /// Ao fechar um texto: se ele mudou desde a última versão, cria uma
    /// versão automática do estado final.
    pub async fn close_document(&self, node_id: &str) -> CoreResult<()> {
        self.close_document_at(node_id, OffsetDateTime::now_utc())
            .await
    }

    pub(crate) async fn close_document_at(
        &self,
        node_id: &str,
        at: OffsetDateTime,
    ) -> CoreResult<()> {
        let mut tx = self.write().await?;
        let Some(document) = store::find_document(&mut tx, node_id).await? else {
            return Ok(());
        };
        let latest = versions::latest_version(&mut tx, &document.id).await?;
        if latest.is_none_or(|(revision, _)| revision != document.revision) {
            snapshot_and_prune(&mut tx, &document.id, VersionKind::Auto, "", at).await?;
        }
        tx.commit().await?;
        Ok(())
    }

    /// Ao fechar o projeto: cada texto alterado desde a última versão ganha
    /// uma versão automática.
    pub async fn close_all_documents(&self) -> CoreResult<()> {
        let at = OffsetDateTime::now_utc();
        let mut tx = self.write().await?;
        for document_id in versions::documents_without_current_version(&mut tx).await? {
            snapshot_and_prune(&mut tx, &document_id, VersionKind::Auto, "", at).await?;
        }
        tx.commit().await?;
        Ok(())
    }

    /// Aplica a poda a todos os textos. Roda ao abrir o projeto, para que
    /// textos parados também percam as versões vencidas.
    pub async fn prune_all_versions(&self) -> CoreResult<()> {
        let at = OffsetDateTime::now_utc();
        let mut tx = self.write().await?;
        for document_id in versions::documents_with_versions(&mut tx).await? {
            prune(&mut tx, &document_id, at).await?;
        }
        tx.commit().await?;
        Ok(())
    }
}
