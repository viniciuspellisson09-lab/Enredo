//! Localizar e substituir em todos os textos de um livro.
//!
//! Substituir é uma operação em massa: antes de mudar cada texto, o núcleo
//! guarda uma versão `before_replace` dele, então dá para voltar atrás pelo
//! histórico. As palavras trocadas não contam como escrita do dia.

use serde_json::Value;
use sqlx::SqliteConnection;
use time::OffsetDateTime;

use super::history::snapshot_before_replace;
use super::{Manuscript, in_reading_order, live_book};
use crate::domain::document::{SCHEMA_VERSION, validate_content};
use crate::domain::manuscript::NodeKind;
use crate::domain::search::{
    BookReplace, BookSearch, Matcher, ReplacedText, SearchQuery, TextMatches, find_in_content,
    replace_in_content, validated_replacement,
};
use crate::domain::timestamp::to_iso_utc;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::manuscript_store::{self as store, DocumentRecord, DocumentWrite};

/// Os textos salvos do livro, na ordem de leitura, com o conteúdo já lido.
async fn book_texts(
    conn: &mut SqliteConnection,
    book_id: &str,
) -> CoreResult<Vec<(String, DocumentRecord, Value)>> {
    live_book(conn, book_id).await?;
    let nodes = in_reading_order(store::live_nodes_of_book(conn, book_id).await?);
    let mut texts = Vec::new();
    for node in &nodes {
        let holds_text = match node.kind {
            NodeKind::Part => false,
            NodeKind::Scene => true,
            NodeKind::Chapter => !nodes.iter().any(|other| {
                other.kind == NodeKind::Scene && other.parent_id.as_deref() == Some(&node.id)
            }),
        };
        if !holds_text {
            continue;
        }
        let Some(record) = store::find_document(conn, &node.id).await? else {
            continue;
        };
        let content = serde_json::from_str(&record.content).map_err(|source| {
            CoreError::StoredDataInvalid {
                context: format!("the text of manuscript node `{}`", node.id),
                source,
            }
        })?;
        texts.push((node.id.clone(), record, content));
    }
    Ok(texts)
}

impl Manuscript {
    /// Onde o termo aparece nos textos do livro.
    pub async fn find_in_book(&self, book_id: &str, query: &SearchQuery) -> CoreResult<BookSearch> {
        let matcher = Matcher::new(query)?;
        let mut tx = self.read().await?;
        let mut result = BookSearch {
            texts: Vec::new(),
            total: 0,
        };
        for (node_id, _, content) in book_texts(&mut tx, book_id).await? {
            let (count, snippets) = find_in_content(&content, &matcher);
            if count > 0 {
                result.total = result.total.saturating_add(count);
                result.texts.push(TextMatches {
                    node_id,
                    count,
                    snippets,
                });
            }
        }
        Ok(result)
    }

    /// Troca o termo em todos os textos do livro, numa transação só. Cada
    /// texto alterado ganha antes uma versão `before_replace`.
    pub async fn replace_in_book(
        &self,
        book_id: &str,
        query: &SearchQuery,
        replacement: &str,
    ) -> CoreResult<BookReplace> {
        let matcher = Matcher::new(query)?;
        let replacement = validated_replacement(replacement)?;
        let at = OffsetDateTime::now_utc();
        let now = to_iso_utc(at);
        let mut tx = self.write().await?;
        let mut result = BookReplace {
            texts: Vec::new(),
            total: 0,
        };
        for (node_id, record, content) in book_texts(&mut tx, book_id).await? {
            let (changed, replaced) = replace_in_content(&content, &matcher, &replacement);
            if replaced == 0 {
                continue;
            }
            let valid = validate_content(&changed)?;
            if valid.hash == record.content_hash {
                continue;
            }
            snapshot_before_replace(&mut tx, &record.id, at).await?;
            let write = DocumentWrite {
                node_id: &node_id,
                content: &valid.json,
                schema_version: SCHEMA_VERSION,
                word_count: valid.word_count,
                char_count: valid.char_count,
                content_hash: &valid.hash,
                now: &now,
            };
            if !store::update_document(&mut tx, record.revision, &write).await? {
                return Err(CoreError::Conflict {
                    entity: "document",
                    id: node_id,
                    expected: record.revision,
                    found: record.revision,
                });
            }
            result.total = result.total.saturating_add(replaced);
            result.texts.push(ReplacedText {
                node_id,
                revision: record.revision.saturating_add(1),
                replaced,
                word_count: valid.word_count,
                char_count: valid.char_count,
            });
        }
        tx.commit().await?;
        Ok(result)
    }
}
