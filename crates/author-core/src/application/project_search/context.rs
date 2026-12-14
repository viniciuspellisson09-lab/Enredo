//! Reúne fontes para revisão local dentro de uma única leitura do projeto.
use super::{CANDIDATES, ProjectSearch, describe, store};
use crate::domain::ai_context::{ContextRequest, ContextReview, SourceReason};
use crate::domain::manuscript::NodeKind;
use crate::domain::project_search::{Mentions, SearchKind, fts_query, snippet_parts};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::sheet_store;
use std::collections::{HashMap, HashSet};

struct Candidate {
    kind: SearchKind,
    id: String,
    reason: SourceReason,
}

impl Candidate {
    fn new(kind: SearchKind, id: String, reason: SourceReason) -> Self {
        Self { kind, id, reason }
    }
    fn key(&self) -> String {
        format!("{}:{}", self.kind.as_str(), self.id)
    }
}

impl ProjectSearch {
    pub(crate) async fn context(&self, request: &ContextRequest) -> CoreResult<ContextReview> {
        request.validate()?;
        let query = fts_query(&request.query).filter(|_| !request.kinds.is_empty());
        if query.is_some() {
            self.refresh().await?;
        }
        let mut tx = self.database.pool().begin().await?;
        let mut candidates = Vec::new();
        let mut current_text = String::new();
        if let Some(node) = request.node_id.as_deref() {
            if !store::live_node(&mut tx, node)
                .await?
                .is_some_and(|n| n.kind != NodeKind::Part)
            {
                return Err(CoreError::not_found("node", node));
            }
            if request.include_current && !request.excluded.contains(&format!("node:{node}")) {
                current_text = store::manuscript_text(&mut tx, node).await?;
                let reason = if let Some(selection) = &request.selection {
                    // O editor representa blocos e linhas vazias de forma diferente.
                    let normalize = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
                    if !normalize(&current_text).contains(&normalize(selection)) {
                        return Err(CoreError::Validation {
                            field: "selection",
                            reason: "selection changed".into(),
                        });
                    }
                    current_text = selection.to_owned();
                    SourceReason::Selection
                } else {
                    SourceReason::Current
                };
                candidates.push(Candidate::new(SearchKind::Node, node.to_owned(), reason));
            }
            for kind in [
                SearchKind::Entity,
                SearchKind::Note,
                SearchKind::Thread,
                SearchKind::Card,
            ] {
                if request.kinds.contains(&kind) {
                    for id in store::linked_sources(&mut tx, node, kind).await? {
                        candidates.push(Candidate::new(kind, id, SourceReason::Linked));
                    }
                }
            }
            if request.kinds.contains(&SearchKind::Entity) && !current_text.is_empty() {
                let mentions = Mentions::new(&current_text);
                for entity in sheet_store::all_live_entities(&mut tx).await? {
                    if std::iter::once(&entity.name)
                        .chain(&entity.aliases)
                        .any(|name| mentions.contains(name))
                    {
                        candidates.push(Candidate::new(
                            SearchKind::Entity,
                            entity.id,
                            SourceReason::Mention,
                        ));
                    }
                }
            }
        }
        let mut focus = HashMap::new();
        if let Some(query) = query {
            for (kind, id, marked) in
                store::matches_in(&mut tx, &query, CANDIDATES, Some(&request.kinds)).await?
            {
                let candidate = Candidate::new(kind, id, SourceReason::Search);
                if let Some(word) = snippet_parts(&marked).into_iter().find(|s| s.hit) {
                    focus.insert(candidate.key(), word.text);
                }
                // Mesmo se a busca achar o documento inteiro, a seleção é o limite.
                if kind != SearchKind::Node || request.node_id.as_ref() != Some(&candidate.id) {
                    candidates.push(candidate);
                }
            }
        }

        let mut seen: HashSet<String> = request.excluded.iter().cloned().collect();
        let mut review = ContextReview::default();
        let mut calendars = None;
        for candidate in candidates {
            let key = candidate.key();
            if !seen.insert(key.clone()) {
                continue;
            }
            let Candidate { kind, id, reason } = candidate;
            let Some(hit) = describe(&mut tx, kind, &id).await? else {
                continue;
            };
            if review.tokens + 72 > request.budget {
                review.limited = true;
                break;
            }
            let word = focus.get(&key).map(String::as_str);
            if kind == SearchKind::Entity {
                let Some(data) = crate::application::sheets::canon::context(
                    &mut tx,
                    &id,
                    request.include_drafts,
                    word,
                    &mut calendars,
                )
                .await?
                else {
                    continue;
                };
                let index = review.sources.len();
                review.add(request.budget, key, reason, hit, &data.body, None);
                if let Some(item) = review.sources.get_mut(index) {
                    item.facts = data
                        .facts
                        .into_iter()
                        .take_while(|(end, _)| *end <= item.excerpt.len())
                        .map(|(_, fact)| fact)
                        .collect();
                }
                continue;
            }
            let body = match reason {
                SourceReason::Selection | SourceReason::Current => {
                    std::mem::take(&mut current_text)
                }
                _ => {
                    let Some((_, text)) = store::source_text(&mut tx, kind, &id).await? else {
                        continue;
                    };
                    text
                }
            };
            if body.trim().is_empty() && hit.title.trim().is_empty() {
                continue;
            }
            review.add(request.budget, key, reason, hit, &body, word);
        }
        Ok(review)
    }
}
