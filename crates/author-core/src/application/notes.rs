//! Notas de um projeto aberto (FASE 2, etapa 2.6).
//!
//! Uma nota tem título, categoria livre, texto com o editor do manuscrito,
//! tags, links externos, arquivos anexados do acervo e ligações com fichas,
//! capítulos e cenas. Excluir manda para a lixeira; só [`Notes::purge`]
//! apaga de vez (as ligações e as tags saem junto; os arquivos ficam).
//!
//! Os links externos só aceitam `http://` e `https://`. Abrir um link é da
//! casca (navegador do sistema), depois de a interface pedir confirmação.

use std::sync::Arc;

use serde_json::Value;
use sqlx::{Sqlite, SqliteConnection, Transaction};

use crate::domain::document::{empty_content, validate_content};
use crate::domain::id::new_id;
use crate::domain::note::{
    LinkTarget, LinkedKind, Note, NoteFields, NoteSummary, NoteTrashItem, NoteUrlInput,
    validated_fields, validated_tags, validated_url,
};
use crate::domain::timestamp::now_iso_utc;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::db::Database;
use crate::infrastructure::file_store;
use crate::infrastructure::note_store::{self as store, NoteRecord, NoteWrite};
use crate::infrastructure::tag_store::{self, TagTarget};

pub struct Notes {
    database: Arc<Database>,
}

impl Notes {
    pub fn new(database: Arc<Database>) -> Self {
        Self { database }
    }

    async fn write(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin_with("BEGIN IMMEDIATE").await?)
    }

    async fn read(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin().await?)
    }

    /// Notas fora da lixeira, por título.
    pub async fn list(&self) -> CoreResult<Vec<NoteSummary>> {
        let mut tx = self.read().await?;
        store::live_notes(&mut tx).await
    }

    /// Todas as tags do projeto (de fichas, notas e arquivos), por nome.
    pub async fn tags(&self) -> CoreResult<Vec<String>> {
        let mut tx = self.read().await?;
        tag_store::all_tags(&mut tx).await
    }

    /// A nota inteira (também na lixeira, para a tela poder mostrá-la).
    pub async fn note(&self, id: &str) -> CoreResult<Note> {
        let mut tx = self.read().await?;
        full_note(&mut tx, id).await
    }

    /// Cria uma nota vazia, já ligada a `link` se vier um (nota criada a
    /// partir de uma ficha ou de um capítulo).
    pub async fn create(&self, fields: &NoteFields, link: Option<&LinkTarget>) -> CoreResult<Note> {
        let fields = validated_fields(fields)?;
        let content = validate_content(&empty_content())?;
        let id = new_id();
        let now = now_iso_utc();
        let mut tx = self.write().await?;
        store::insert_note(
            &mut tx,
            &NoteWrite {
                id: &id,
                title: &fields.title,
                category: &fields.category,
                content: &content.json,
                word_count: content.word_count,
                now: &now,
            },
        )
        .await?;
        if let Some(link) = link {
            let (kind, target) = link.resolved()?;
            live_target(&mut tx, kind, target).await?;
            store::add_link(&mut tx, &id, kind, target, &now).await?;
        }
        let note = full_note(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(note)
    }

    pub async fn update(&self, id: &str, fields: &NoteFields) -> CoreResult<Note> {
        let fields = validated_fields(fields)?;
        self.change(id, async |tx, note, now| {
            if note.summary.title != fields.title || note.summary.category != fields.category {
                store::update_fields(tx, id, &fields.title, &fields.category, now).await?;
            }
            Ok(())
        })
        .await
    }

    /// Grava o texto. Devolve só o resumo: o editor já tem o texto.
    pub async fn set_content(&self, id: &str, content: &Value) -> CoreResult<NoteSummary> {
        let content = validate_content(content)?;
        let now = now_iso_utc();
        let mut tx = self.write().await?;
        live_note(&mut tx, id).await?;
        store::set_content(&mut tx, id, &content.json, content.word_count, &now).await?;
        let summary = live_note(&mut tx, id).await?.summary;
        tx.commit().await?;
        Ok(summary)
    }

    pub async fn set_tags(&self, id: &str, tags: &[String]) -> CoreResult<Note> {
        let tags = validated_tags(tags)?;
        self.change(id, async |tx, note, now| {
            if note.summary.tags != tags {
                tag_store::set_tags(tx, TagTarget::Note, id, &tags, now).await?;
                store::touch(tx, id, now).await?;
            }
            Ok(())
        })
        .await
    }

    pub async fn add_link(&self, id: &str, target: &LinkTarget) -> CoreResult<Note> {
        let (kind, target) = target.resolved()?;
        self.change(id, async |tx, _, now| {
            live_target(tx, kind, target).await?;
            store::add_link(tx, id, kind, target, now).await
        })
        .await
    }

    pub async fn remove_link(&self, id: &str, target: &LinkTarget) -> CoreResult<Note> {
        let (kind, target) = target.resolved()?;
        self.change(id, async |tx, _, _| {
            store::remove_link(tx, id, kind, target).await
        })
        .await
    }

    pub async fn add_url(&self, id: &str, input: &NoteUrlInput) -> CoreResult<Note> {
        let input = validated_url(input)?;
        self.change(id, async |tx, _, now| {
            store::insert_url(tx, &new_id(), id, &input.title, &input.url, now).await?;
            store::touch(tx, id, now).await
        })
        .await
    }

    pub async fn update_url(&self, url_id: &str, input: &NoteUrlInput) -> CoreResult<Note> {
        let input = validated_url(input)?;
        let note_id = self.url_note(url_id).await?;
        self.change(&note_id, async |tx, _, now| {
            store::update_url(tx, url_id, &input.title, &input.url).await?;
            store::touch(tx, &note_id, now).await
        })
        .await
    }

    pub async fn remove_url(&self, url_id: &str) -> CoreResult<Note> {
        let note_id = self.url_note(url_id).await?;
        self.change(&note_id, async |tx, _, now| {
            store::delete_url(tx, url_id).await?;
            store::touch(tx, &note_id, now).await
        })
        .await
    }

    /// O endereço a abrir no navegador (de uma nota fora da lixeira). A
    /// casca só abre o que vem daqui: a interface manda o id, nunca o texto.
    pub async fn url_to_open(&self, url_id: &str) -> CoreResult<String> {
        let mut tx = self.read().await?;
        let (note_id, url) = store::find_url(&mut tx, url_id)
            .await?
            .ok_or_else(|| CoreError::not_found("note url", url_id))?;
        live_note(&mut tx, &note_id).await?;
        // Conferido de novo: o que está gravado também precisa ser http(s).
        let checked = validated_url(&NoteUrlInput {
            title: String::new(),
            url: url.url,
        })?;
        Ok(checked.url)
    }

    async fn url_note(&self, url_id: &str) -> CoreResult<String> {
        let mut tx = self.read().await?;
        store::find_url(&mut tx, url_id)
            .await?
            .map(|(note_id, _)| note_id)
            .ok_or_else(|| CoreError::not_found("note url", url_id))
    }

    /// Anexa um arquivo do acervo à nota.
    pub async fn attach(&self, id: &str, asset_id: &str) -> CoreResult<Note> {
        self.change(id, async |tx, _, now| {
            live_file(tx, asset_id).await?;
            file_store::link_note(tx, asset_id, id, now).await
        })
        .await
    }

    pub async fn detach(&self, id: &str, asset_id: &str) -> CoreResult<Note> {
        self.change(id, async |tx, _, _| {
            file_store::unlink_note(tx, asset_id, id).await
        })
        .await
    }

    // ----------------------------------------------------------- lixeira

    pub async fn delete(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        live_note(&mut tx, id).await?;
        store::set_deleted(&mut tx, id, Some(&now_iso_utc())).await?;
        tx.commit().await?;
        Ok(())
    }

    pub async fn trashed(&self) -> CoreResult<Vec<NoteTrashItem>> {
        let mut tx = self.read().await?;
        store::trashed_notes(&mut tx).await
    }

    pub async fn restore(&self, id: &str) -> CoreResult<Note> {
        let mut tx = self.write().await?;
        trashed_note(&mut tx, id).await?;
        store::set_deleted(&mut tx, id, None).await?;
        let note = full_note(&mut tx, id).await?;
        tx.commit().await?;
        Ok(note)
    }

    /// Apaga de vez uma nota da lixeira, com ligações, links e tags. Os
    /// arquivos anexados continuam no acervo.
    pub async fn purge(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        trashed_note(&mut tx, id).await?;
        tag_store::remove_target(&mut tx, TagTarget::Note, id).await?;
        store::delete_note(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }

    /// Roda `change` numa transação, com a nota fora da lixeira, e devolve a
    /// nota atualizada.
    async fn change(
        &self,
        id: &str,
        change: impl AsyncFnOnce(&mut SqliteConnection, &NoteRecord, &str) -> CoreResult<()>,
    ) -> CoreResult<Note> {
        let now = now_iso_utc();
        let mut tx = self.write().await?;
        let note = live_note(&mut tx, id).await?;
        change(&mut tx, &note, &now).await?;
        let note = full_note(&mut tx, id).await?;
        tx.commit().await?;
        Ok(note)
    }
}

async fn existing_note(conn: &mut SqliteConnection, id: &str) -> CoreResult<NoteRecord> {
    store::find_note(conn, id)
        .await?
        .ok_or_else(|| CoreError::not_found("note", id))
}

async fn live_note(conn: &mut SqliteConnection, id: &str) -> CoreResult<NoteRecord> {
    existing_note(conn, id)
        .await
        .ok()
        .filter(|note| note.deleted_at.is_none())
        .ok_or_else(|| CoreError::not_found("note", id))
}

async fn trashed_note(conn: &mut SqliteConnection, id: &str) -> CoreResult<NoteRecord> {
    existing_note(conn, id)
        .await
        .ok()
        .filter(|note| note.deleted_at.is_some())
        .ok_or_else(|| CoreError::not_found("trashed note", id))
}

/// Um arquivo do acervo fora da lixeira.
pub(crate) async fn live_file(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    match file_store::find_asset(conn, id).await? {
        Some(asset) if asset.is_live_file() => Ok(()),
        _ => Err(CoreError::not_found("asset", id)),
    }
}

/// Confere que a ficha ou o capítulo/cena existe e está fora da lixeira.
async fn live_target(conn: &mut SqliteConnection, kind: LinkedKind, id: &str) -> CoreResult<()> {
    let query = match kind {
        LinkedKind::Entity => "SELECT 1 FROM entities WHERE id = ?1 AND deleted_at IS NULL",
        LinkedKind::Node => concat!(
            "SELECT 1 FROM manuscript_nodes n JOIN books b ON b.id = n.book_id ",
            "WHERE n.id = ?1 AND n.deleted_at IS NULL AND b.deleted_at IS NULL"
        ),
    };
    let found: Option<i64> = sqlx::query_scalar(query)
        .bind(id)
        .fetch_optional(conn)
        .await?;
    match (found, kind) {
        (Some(_), _) => Ok(()),
        (None, LinkedKind::Entity) => Err(CoreError::not_found("entity", id)),
        (None, LinkedKind::Node) => Err(CoreError::not_found("node", id)),
    }
}

async fn full_note(conn: &mut SqliteConnection, id: &str) -> CoreResult<Note> {
    let record = existing_note(conn, id).await?;
    Ok(Note {
        summary: record.summary,
        content: store::note_content(conn, id).await?,
        links: store::links(conn, id).await?,
        urls: store::urls(conn, id).await?,
        attachments: file_store::note_files(conn, id).await?,
    })
}

#[cfg(test)]
mod tests;
