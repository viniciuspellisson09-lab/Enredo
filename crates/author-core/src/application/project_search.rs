//! Pesquisa interna de um projeto aberto (FASE 2, etapa 2.7).
//!
//! Encontra capítulos e cenas (título, sinopse e texto), fichas de todas as
//! categorias (nome, apelidos, resumo, campos e tags), relações (estado,
//! descrição, história e momentos), notas (título, categoria, texto, links e
//! tags), linhas (nome e descrição) e cartões (título e resumo), sem diferença
//! de maiúsculas nem de acentos. O que está na lixeira não aparece.
//!
//! Antes de cada busca, os itens que os gatilhos marcaram como alterados são
//! refeitos no índice ([`ProjectSearch::refresh`]). [`ProjectSearch::rebuild`]
//! refaz o índice inteiro a partir dos dados.

use std::sync::Arc;
use std::time::{Duration, Instant};

use sqlx::{Sqlite, SqliteConnection, Transaction};

use crate::domain::project_search::{
    RESULTS_MAX, SearchHit, SearchKind, SearchTarget, fts_query, snippet_parts,
};
use crate::error::CoreResult;
use crate::infrastructure::db::Database;
use crate::infrastructure::search_store as store;

/// Itens refeitos por rodada ao atualizar o índice.
const REFRESH_BATCH: i64 = 200;

/// Tempo máximo de uma rodada (o que sobra fica para a próxima).
const REFRESH_SLICE: Duration = Duration::from_millis(50);

/// Pausa entre rodadas em segundo plano. Maior que as primeiras esperas do
/// SQLite por um banco ocupado, para que um salvamento entre logo.
const BACKGROUND_PAUSE: Duration = Duration::from_millis(30);

/// Candidatos lidos do índice antes de tirar o que está na lixeira.
const CANDIDATES: i64 = 200;

pub struct ProjectSearch {
    database: Arc<Database>,
}

impl ProjectSearch {
    pub fn new(database: Arc<Database>) -> Self {
        Self { database }
    }

    async fn write(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin_with("BEGIN IMMEDIATE").await?)
    }

    /// Refaz no índice o que mudou desde a última busca, em lotes curtos
    /// (até [`REFRESH_BATCH`] itens ou [`REFRESH_SLICE`] de trabalho), cada
    /// um na sua transação: montar o índice de um projeto grande não segura o
    /// banco, e um salvamento entra entre dois lotes.
    pub async fn refresh(&self) -> CoreResult<()> {
        self.refresh_paced(None).await
    }

    /// Como [`Self::refresh`], com uma pausa entre os lotes, para rodar em
    /// segundo plano (ao abrir o projeto): quem espera para gravar entra na
    /// pausa, em vez de disputar o banco com a montagem do índice.
    pub async fn refresh_in_background(&self) -> CoreResult<()> {
        self.refresh_paced(Some(BACKGROUND_PAUSE)).await
    }

    async fn refresh_paced(&self, pause: Option<Duration>) -> CoreResult<()> {
        let mut first = true;
        loop {
            if let Some(pause) = pause.filter(|_| !first) {
                tokio::time::sleep(pause).await;
            }
            first = false;
            let mut tx = self.write().await?;
            let dirty = store::dirty(&mut tx, REFRESH_BATCH).await?;
            if dirty.is_empty() {
                return Ok(());
            }
            let started = Instant::now();
            for (kind, id) in dirty {
                if started.elapsed() > REFRESH_SLICE {
                    break;
                }
                match store::source_text(&mut tx, kind, &id).await? {
                    Some((title, body)) => store::put(&mut tx, kind, &id, &title, &body).await?,
                    None => store::remove(&mut tx, kind, &id).await?,
                }
                store::clear_dirty(&mut tx, kind, &id).await?;
            }
            tx.commit().await?;
        }
    }

    /// Refaz o índice inteiro a partir dos dados.
    pub async fn rebuild(&self) -> CoreResult<()> {
        let mut tx = self.write().await?;
        store::reset(&mut tx).await?;
        tx.commit().await?;
        self.refresh().await
    }

    /// Até [`RESULTS_MAX`] resultados, do mais ao menos relevante. Sem
    /// nenhuma palavra no que foi digitado, nenhum resultado.
    pub async fn search(&self, input: &str) -> CoreResult<Vec<SearchHit>> {
        let Some(query) = fts_query(input) else {
            return Ok(Vec::new());
        };
        self.refresh().await?;
        let mut tx = self.database.pool().begin().await?;
        let mut hits = Vec::new();
        for (kind, id, marked) in store::matches(&mut tx, &query, CANDIDATES).await? {
            if let Some(mut hit) = describe(&mut tx, kind, &id).await? {
                hit.snippet = snippet_parts(&marked);
                hits.push(hit);
                if hits.len() == RESULTS_MAX {
                    break;
                }
            }
        }
        Ok(hits)
    }
}

/// O resultado de um item, sem o trecho; `None` se ele está na lixeira.
async fn describe(
    conn: &mut SqliteConnection,
    kind: SearchKind,
    id: &str,
) -> CoreResult<Option<SearchHit>> {
    let hit = |title: String, context: String, target: SearchTarget| SearchHit {
        kind,
        title,
        context,
        snippet: Vec::new(),
        target,
    };
    Ok(match kind {
        SearchKind::Node => store::live_node(conn, id).await?.map(|node| {
            hit(
                node.title,
                node.book_title,
                SearchTarget::Node {
                    book_id: node.book_id,
                    node_id: id.to_owned(),
                    node_kind: node.kind,
                },
            )
        }),
        SearchKind::Entity => store::live_entity(conn, id).await?.map(|entity| {
            hit(
                entity.name,
                entity.category_name,
                SearchTarget::Entity {
                    entity_id: id.to_owned(),
                    category_id: entity.category_id,
                    group: entity.group,
                },
            )
        }),
        SearchKind::Relationship => {
            let Some((source_id, target_id, type_name)) =
                store::relationship_ends(conn, id).await?
            else {
                return Ok(None);
            };
            let source = store::live_entity(conn, &source_id).await?;
            let target = store::live_entity(conn, &target_id).await?;
            match (source, target) {
                (Some(source), Some(target)) => Some(hit(
                    format!("{} · {}", source.name, target.name),
                    type_name,
                    SearchTarget::Relationship {
                        entity_id: source_id,
                        category_id: source.category_id,
                        group: source.group,
                    },
                )),
                _ => None,
            }
        }
        SearchKind::Thread => store::live_thread(conn, id).await?.map(|name| {
            hit(
                name,
                String::new(),
                SearchTarget::Thread {
                    thread_id: id.to_owned(),
                },
            )
        }),
        SearchKind::Card => {
            store::live_card(conn, id)
                .await?
                .map(|(title, board_id, board_name)| {
                    hit(
                        title,
                        board_name,
                        SearchTarget::Card {
                            board_id,
                            card_id: id.to_owned(),
                        },
                    )
                })
        }
        SearchKind::Note => store::live_note(conn, id).await?.map(|(title, category)| {
            hit(
                title,
                category,
                SearchTarget::Note {
                    note_id: id.to_owned(),
                },
            )
        }),
    })
}

mod context;

#[cfg(test)]
mod tests;
