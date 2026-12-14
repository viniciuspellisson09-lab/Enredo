//! Somente o projeto já aberto pode fornecer fontes ou receber a resposta.
//! Não manter a trava da biblioteca nem uma transação durante a chamada de rede.
use std::sync::Arc;

use sha2::{Digest, Sha256};

use super::{Library, OpenProject};
use crate::application::project_search::ProjectSearch;
use crate::application::sheets::canon;
use crate::domain::ai::{AIProvider, AiSettings, Prompt};
use crate::domain::ai_context::{ContextRequest, ContextReview};
use crate::domain::ai_writing::{AiConversation, AiTurn, WritingRequest};
use crate::domain::canon::{CanonLabel, CanonStatus};
use crate::domain::editorial::EditorialReport;
use crate::domain::id::new_id;
use crate::domain::timestamp::now_iso_utc;
use crate::error::{CoreError, CoreResult, ErrorCode};
use crate::infrastructure::ai_store;
use crate::infrastructure::db::Database;

fn active<'a>(open: &'a Option<OpenProject>, id: &str) -> CoreResult<&'a OpenProject> {
    open.as_ref()
        .filter(|project| project.id == id)
        .ok_or_else(|| CoreError::not_found("project", id))
}

impl Library {
    async fn reviewed_sources(
        &self,
        id: &str,
        request: &ContextRequest,
    ) -> CoreResult<(Arc<Database>, ContextReview)> {
        let database = Arc::clone(&active(&*self.open.lock().await, id)?.database);
        let mut review = ProjectSearch::new(Arc::clone(&database))
            .context(request)
            .await?;
        let open = self.open.lock().await;
        let project = active(&open, id)?;
        if !Arc::ptr_eq(&project.database, &database) {
            return Err(CoreError::not_found("project", id));
        }
        // Inclui a sessão, o escopo, a ordem, as versões e os recortes exatos.
        // A mesma seleção em outro projeto ou depois de reabrir não é autorizada.
        let bytes = serde_json::to_vec(&(&project.review_session, request, &review.sources))
            .map_err(|source| CoreError::StoredDataInvalid {
                context: "ai_context".into(),
                source,
            })?;
        review.review_id = format!("{:x}", Sha256::digest(bytes));
        Ok((database, review))
    }

    pub async fn ai_context(
        &self,
        id: &str,
        request: &ContextRequest,
    ) -> CoreResult<ContextReview> {
        Ok(self.reviewed_sources(id, request).await?.1)
    }

    pub async fn canon_labels(&self, id: &str, entity: &str) -> CoreResult<Vec<CanonLabel>> {
        let open = self.open.lock().await;
        let mut tx = active(&open, id)?.database.pool().begin().await?;
        canon::labels(&mut tx, entity).await
    }

    pub async fn canon_set(
        &self,
        id: &str,
        entity: &str,
        target: &str,
        status: Option<CanonStatus>,
    ) -> CoreResult<Vec<CanonLabel>> {
        let open = self.open.lock().await;
        let mut tx = active(&open, id)?
            .database
            .pool()
            .begin_with("BEGIN IMMEDIATE")
            .await?;
        let labels = canon::classify(&mut tx, entity, target, status).await?;
        tx.commit().await?;
        Ok(labels)
    }

    pub async fn canon_decide(
        &self,
        id: &str,
        turn_id: &str,
        index: u32,
        accept: bool,
    ) -> CoreResult<AiTurn> {
        let open = self.open.lock().await;
        let mut tx = active(&open, id)?
            .database
            .pool()
            .begin_with("BEGIN IMMEDIATE")
            .await?;
        let turn = canon::decide(&mut tx, turn_id, index, accept).await?;
        tx.commit().await?;
        Ok(turn)
    }

    pub async fn ai_conversations(&self, id: &str) -> CoreResult<Vec<AiConversation>> {
        let open = self.open.lock().await;
        ai_store::list(&active(&open, id)?.database).await
    }

    pub async fn ai_history(&self, id: &str, conversation: &str) -> CoreResult<Vec<AiTurn>> {
        let open = self.open.lock().await;
        ai_store::history(&active(&open, id)?.database, conversation).await
    }

    pub async fn ai_delete_conversation(&self, id: &str, conversation: &str) -> CoreResult<()> {
        let open = self.open.lock().await;
        ai_store::delete(&active(&open, id)?.database, conversation).await
    }

    pub async fn ai_write(
        &self,
        id: &str,
        settings: &AiSettings,
        request: WritingRequest,
        provider: &impl AIProvider,
        mut on_text: impl FnMut(&str) -> Result<(), ErrorCode> + Send,
    ) -> Result<AiTurn, ErrorCode> {
        let tested = settings
            .last_test
            .as_ref()
            .filter(|_| settings.enabled)
            .ok_or(ErrorCode::AiDisabled)?;
        if request.provider != tested.provider
            || provider.kind() != tested.provider
            || request.model != tested.model
            || !tested.provider.accepts(&tested.model)
        {
            return Err(ErrorCode::AiModel);
        }
        let (db, review) = self
            .reviewed_sources(id, &request.context)
            .await
            .map_err(|error| match error.code() {
                ErrorCode::NotFound | ErrorCode::Validation => ErrorCode::AiReviewChanged,
                code => code,
            })?;
        if review.review_id != request.review_id {
            return Err(ErrorCode::AiReviewChanged);
        }
        let previous = if let Some(conversation) = &request.conversation_id {
            let last = ai_store::last(&db, conversation)
                .await
                .map_err(|e| e.code())?;
            match &request.previous_turn_id {
                Some(turn) if turn == &last.id => Some(last),
                Some(_) => return Err(ErrorCode::AiReviewChanged),
                None => None,
            }
        } else if request.previous_turn_id.is_some() {
            return Err(ErrorCode::Validation);
        } else {
            None
        };
        let prompt = request.prompt(&review.sources, previous.as_ref())?;
        if !self
            .open
            .lock()
            .await
            .as_ref()
            .is_some_and(|p| Arc::ptr_eq(&db, &p.database))
        {
            return Err(ErrorCode::AiCancelled);
        }

        let editorial_mode = request.mode.editorial_task().is_some();
        let mut answer = String::new();
        let metrics = provider
            .stream(
                &tested.model,
                Prompt::Writing {
                    structured: crate::domain::ai_schema::schema(
                        request.mode,
                        review.sources.len(),
                    ),
                    system: prompt.system,
                    input: &prompt.input,
                    max_tokens: prompt.max_tokens,
                },
                |part| {
                    if answer.len() + part.len() > 32 * 1024 || part.contains('\0') {
                        return Err(ErrorCode::AiResponse);
                    }
                    answer.push_str(part);
                    // Não enviar JSON parcial ou citações ainda não conferidas à janela.
                    if editorial_mode {
                        Ok(())
                    } else {
                        on_text(part)
                    }
                },
            )
            .await?;
        if metrics.provider != request.provider
            || metrics.model != request.model
            || answer.trim().is_empty()
        {
            return Err(ErrorCode::AiResponse);
        }

        let issues = if request.mode == crate::domain::ai_writing::WritingMode::Continuity {
            let issues = crate::domain::canon::parse_report(&answer, &review.sources)?;
            answer = if issues.is_empty() {
                "Nenhum conflito identificado nos trechos enviados.".to_owned()
            } else {
                issues
                    .iter()
                    .map(|issue| {
                        let f = &issue.finding;
                        format!("{} [F{}] [F{}]", f.reason, f.first.source, f.second.source)
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            };
            issues
        } else {
            vec![]
        };
        let editorial = if editorial_mode {
            let report = EditorialReport::parse(&answer, request.mode, &review.sources)?;
            answer = report.summary();
            Some(report)
        } else {
            None
        };
        let new = request.conversation_id.is_none();
        let turn = AiTurn {
            id: new_id(),
            conversation_id: request.conversation_id.unwrap_or_else(new_id),
            previous_turn_id: request.previous_turn_id,
            created_at: now_iso_utc(),
            mode: request.mode,
            instruction: request.instruction.trim().into(),
            answer: answer.trim().replace("\r\n", "\n").replace('\r', "\n"),
            sources: review.sources,
            issues,
            editorial,
            metrics,
        };
        let open = self.open.lock().await;
        if !open.as_ref().is_some_and(|p| Arc::ptr_eq(&db, &p.database)) {
            return Err(ErrorCode::AiCancelled);
        }
        ai_store::append(&db, &turn, new)
            .await
            .map_err(|e| e.code())?;
        Ok(turn)
    }
}
