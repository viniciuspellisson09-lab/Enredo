//! Comentários e notas dos textos de um projeto.
//!
//! O núcleo guarda o comentário; a âncora (a marca `comment` no texto) é
//! colocada e retirada pelo editor e gravada com o salvamento do texto.

use super::{Manuscript, text_holder};
use crate::domain::comment::{Comment, CommentKind, NewComment, shortened_quote, validated_body};
use crate::domain::id::new_id;
use crate::domain::timestamp::now_iso_utc;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::comment_store::{self as store, CommentWrite};

impl Manuscript {
    /// Comentários e notas de um texto, do mais antigo ao mais novo,
    /// inclusive os resolvidos e os que perderam o trecho.
    pub async fn comments(&self, node_id: &str) -> CoreResult<Vec<Comment>> {
        let mut tx = self.read().await?;
        text_holder(&mut tx, node_id).await?;
        store::node_comments(&mut tx, node_id).await
    }

    pub async fn create_comment(&self, node_id: &str, new: NewComment) -> CoreResult<Comment> {
        let body = validated_body(&new.body)?;
        let quote = match new.kind {
            CommentKind::Comment => shortened_quote(&new.quote),
            CommentKind::Note => String::new(),
        };
        let mut tx = self.write().await?;
        text_holder(&mut tx, node_id).await?;
        let comment = store::insert_comment(
            &mut tx,
            &CommentWrite {
                id: &new_id(),
                node_id,
                kind: new.kind,
                body: &body,
                quote: &quote,
                now: &now_iso_utc(),
            },
        )
        .await?;
        tx.commit().await?;
        Ok(comment)
    }

    pub async fn update_comment(&self, id: &str, body: &str) -> CoreResult<Comment> {
        let body = validated_body(body)?;
        let mut tx = self.write().await?;
        let comment = store::update_body(&mut tx, id, &body, &now_iso_utc())
            .await?
            .ok_or_else(|| CoreError::not_found("comment", id))?;
        tx.commit().await?;
        Ok(comment)
    }

    pub async fn set_comment_resolved(&self, id: &str, resolved: bool) -> CoreResult<Comment> {
        let now = now_iso_utc();
        let mut tx = self.write().await?;
        let current = store::find_comment(&mut tx, id)
            .await?
            .ok_or_else(|| CoreError::not_found("comment", id))?;
        // Resolver de novo não muda a data em que foi resolvido.
        if current.resolved_at.is_some() == resolved {
            return Ok(current);
        }
        let resolved_at = resolved.then_some(now.as_str());
        let comment = store::set_resolved(&mut tx, id, resolved_at, &now)
            .await?
            .ok_or_else(|| CoreError::not_found("comment", id))?;
        tx.commit().await?;
        Ok(comment)
    }

    /// Exclui de vez. A interface pede confirmação e tira a marca do texto.
    pub async fn delete_comment(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        if !store::delete_comment(&mut tx, id).await? {
            return Err(CoreError::not_found("comment", id));
        }
        tx.commit().await?;
        Ok(())
    }
}
