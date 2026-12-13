//! Índice da pesquisa interna (migração `project/0015_project_search`).
//!
//! `search_dirty` diz o que mudou (gatilhos); [`source_text`] lê o título e o
//! texto atuais de um item; [`put`] e [`remove`] mexem no índice pelo rowid de
//! `search_docs`, sem varrer a tabela FTS. Linhas e cartões na lixeira saem do índice.
//! O serviço confere se cada resultado continua visível na hora da busca.

use serde_json::Value;
use sqlx::{Row, SqliteConnection};

use crate::domain::manuscript::NodeKind;
use crate::domain::project_search::{HIT_END, HIT_START, SearchKind, plain_text};
use crate::domain::sheet::{CategoryGroup, FieldOptions, FieldType};
use crate::error::{CoreError, CoreResult};

fn stored_invalid(what: &str) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(
        format!("stored {what} is invalid").into(),
    ))
}

fn kind_of(text: &str) -> CoreResult<SearchKind> {
    SearchKind::parse(text).ok_or_else(|| stored_invalid("search kind"))
}

/// Até `limit` itens marcados como alterados.
pub async fn dirty(
    conn: &mut SqliteConnection,
    limit: i64,
) -> CoreResult<Vec<(SearchKind, String)>> {
    let rows: Vec<(String, String)> =
        sqlx::query_as("SELECT kind, target_id FROM search_dirty LIMIT ?1")
            .bind(limit)
            .fetch_all(conn)
            .await?;
    rows.into_iter()
        .map(|(kind, id)| Ok((kind_of(&kind)?, id)))
        .collect()
}

pub async fn clear_dirty(
    conn: &mut SqliteConnection,
    kind: SearchKind,
    id: &str,
) -> CoreResult<()> {
    sqlx::query("DELETE FROM search_dirty WHERE kind = ?1 AND target_id = ?2")
        .bind(kind.as_str())
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Esvazia o índice e marca todos os itens para entrar de novo.
pub async fn reset(conn: &mut SqliteConnection) -> CoreResult<()> {
    for sql in [
        "DELETE FROM search_index",
        "DELETE FROM search_docs",
        "INSERT OR IGNORE INTO search_dirty SELECT 'node', id FROM manuscript_nodes",
        "INSERT OR IGNORE INTO search_dirty SELECT 'entity', id FROM entities",
        "INSERT OR IGNORE INTO search_dirty SELECT 'relationship', id FROM relationships",
        "INSERT OR IGNORE INTO search_dirty SELECT 'note', id FROM notes",
        "INSERT OR IGNORE INTO search_dirty SELECT 'thread', id FROM plot_threads",
        "INSERT OR IGNORE INTO search_dirty SELECT 'card', id FROM plot_cards",
    ] {
        sqlx::query(sql).execute(&mut *conn).await?;
    }
    Ok(())
}

async fn doc_id(
    conn: &mut SqliteConnection,
    kind: SearchKind,
    id: &str,
) -> CoreResult<Option<i64>> {
    Ok(
        sqlx::query_scalar("SELECT id FROM search_docs WHERE kind = ?1 AND target_id = ?2")
            .bind(kind.as_str())
            .bind(id)
            .fetch_optional(conn)
            .await?,
    )
}

/// Tira o item do índice (se estava lá).
pub async fn remove(conn: &mut SqliteConnection, kind: SearchKind, id: &str) -> CoreResult<()> {
    if let Some(row) = doc_id(conn, kind, id).await? {
        sqlx::query("DELETE FROM search_index WHERE rowid = ?1")
            .bind(row)
            .execute(&mut *conn)
            .await?;
        sqlx::query("DELETE FROM search_docs WHERE id = ?1")
            .bind(row)
            .execute(conn)
            .await?;
    }
    Ok(())
}

/// Põe (ou troca) o título e o texto do item no índice.
pub async fn put(
    conn: &mut SqliteConnection,
    kind: SearchKind,
    id: &str,
    title: &str,
    body: &str,
) -> CoreResult<()> {
    let row = match doc_id(conn, kind, id).await? {
        Some(row) => {
            sqlx::query("DELETE FROM search_index WHERE rowid = ?1")
                .bind(row)
                .execute(&mut *conn)
                .await?;
            row
        }
        None => {
            sqlx::query_scalar(
                "INSERT INTO search_docs (kind, target_id) VALUES (?1, ?2) RETURNING id",
            )
            .bind(kind.as_str())
            .bind(id)
            .fetch_one(&mut *conn)
            .await?
        }
    };
    sqlx::query("INSERT INTO search_index (rowid, title, body) VALUES (?1, ?2, ?3)")
        .bind(row)
        .bind(title)
        .bind(body)
        .execute(conn)
        .await?;
    Ok(())
}

fn push_line(body: &mut String, text: &str) {
    let text = text.trim();
    if text.is_empty() {
        return;
    }
    if !body.is_empty() {
        body.push('\n');
    }
    body.push_str(text);
}

fn parse_json(text: &str, what: &str) -> CoreResult<Value> {
    serde_json::from_str(text).map_err(|_| stored_invalid(what))
}

async fn tags_of(conn: &mut SqliteConnection, kind: &str, id: &str) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(concat!(
        "SELECT t.name FROM taggings g JOIN tags t ON t.id = g.tag_id ",
        "WHERE g.target_kind = ?1 AND g.target_id = ?2 ORDER BY t.name"
    ))
    .bind(kind)
    .bind(id)
    .fetch_all(conn)
    .await?)
}

/// O texto que um valor de campo leva para a busca: textos e rótulos das
/// opções escolhidas (ids de fichas, imagens e datas ficam de fora).
pub(crate) fn value_text(field_type: FieldType, options: &FieldOptions, value: &Value) -> String {
    let label = |id: &str| {
        options
            .choices
            .iter()
            .find(|choice| choice.id == id)
            .map(|choice| choice.label.clone())
    };
    match field_type {
        FieldType::ShortText => value.as_str().unwrap_or_default().to_owned(),
        FieldType::LongText => plain_text(value),
        FieldType::TextList => value
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join("\n")
            })
            .unwrap_or_default(),
        FieldType::Choice => value.as_str().and_then(label).unwrap_or_default(),
        FieldType::MultiChoice => value
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .filter_map(Value::as_str)
                    .filter_map(label)
                    .collect::<Vec<_>>()
                    .join("\n")
            })
            .unwrap_or_default(),
        FieldType::Number => value.as_f64().map(|n| n.to_string()).unwrap_or_default(),
        FieldType::Boolean | FieldType::Date | FieldType::EntityRef | FieldType::Image => {
            String::new()
        }
    }
}

/// Título e texto atuais de um item, ou `None` se ele não existe mais.
pub async fn source_text(
    conn: &mut SqliteConnection,
    kind: SearchKind,
    id: &str,
) -> CoreResult<Option<(String, String)>> {
    match kind {
        SearchKind::Node => node_text(conn, id).await,
        SearchKind::Entity => entity_text(conn, id).await,
        SearchKind::Relationship => relationship_text(conn, id).await,
        SearchKind::Note => note_text(conn, id).await,
        SearchKind::Thread => Ok(sqlx::query_as(
            "SELECT name, description FROM plot_threads WHERE id = ?1 AND deleted_at IS NULL",
        )
        .bind(id)
        .fetch_optional(conn)
        .await?),
        SearchKind::Card => Ok(sqlx::query_as(concat!(
            "SELECT c.title, c.summary FROM plot_cards c JOIN boards b ON b.id = c.board_id ",
            "WHERE c.id = ?1 AND c.deleted_at IS NULL AND b.deleted_at IS NULL"
        ))
        .bind(id)
        .fetch_optional(conn)
        .await?),
    }
}

async fn node_text(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<(String, String)>> {
    let row = sqlx::query(concat!(
        "SELECT n.title, n.summary, d.content FROM manuscript_nodes n ",
        "LEFT JOIN documents d ON d.node_id = n.id WHERE n.id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    let Some(row) = row else {
        return Ok(None);
    };
    let mut body = String::new();
    push_line(&mut body, &row.try_get::<String, _>("summary")?);
    if let Some(content) = row.try_get::<Option<String>, _>("content")? {
        push_line(&mut body, &plain_text(&parse_json(&content, "document")?));
    }
    Ok(Some((row.try_get("title")?, body)))
}

async fn entity_text(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(String, String)>> {
    let row: Option<(String, String)> =
        sqlx::query_as("SELECT name, summary FROM entities WHERE id = ?1")
            .bind(id)
            .fetch_optional(&mut *conn)
            .await?;
    let Some((name, summary)) = row else {
        return Ok(None);
    };
    let mut body = String::new();
    let aliases: Vec<String> = sqlx::query_scalar(
        "SELECT alias FROM entity_aliases WHERE entity_id = ?1 ORDER BY position",
    )
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
    push_line(&mut body, &aliases.join(", "));
    push_line(&mut body, &summary);
    let values: Vec<(String, String, String)> = sqlx::query_as(concat!(
        "SELECT f.field_type, f.options, v.value FROM entity_values v ",
        "JOIN template_fields f ON f.id = v.field_id WHERE v.entity_id = ?1"
    ))
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
    for (field_type, options, value) in values {
        let field_type =
            FieldType::from_db(&field_type).ok_or_else(|| stored_invalid("field type"))?;
        let options: FieldOptions =
            serde_json::from_str(&options).map_err(|_| stored_invalid("field options"))?;
        push_line(
            &mut body,
            &value_text(field_type, &options, &parse_json(&value, "field value")?),
        );
    }
    push_line(&mut body, &tags_of(conn, "entity", id).await?.join(", "));
    Ok(Some((name, body)))
}

async fn relationship_text(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(String, String)>> {
    let row: Option<(String, String, String)> =
        sqlx::query_as("SELECT state, description, history FROM relationships WHERE id = ?1")
            .bind(id)
            .fetch_optional(&mut *conn)
            .await?;
    let Some((state, description, history)) = row else {
        return Ok(None);
    };
    let mut body = String::new();
    push_line(&mut body, &state);
    push_line(&mut body, &description);
    push_line(&mut body, &history);
    let points: Vec<(String, String)> = sqlx::query_as(
        "SELECT state, note FROM relationship_points WHERE relationship_id = ?1 ORDER BY position",
    )
    .bind(id)
    .fetch_all(conn)
    .await?;
    for (point_state, note) in points {
        push_line(&mut body, &point_state);
        push_line(&mut body, &note);
    }
    // Sem título: os nomes dos dois lados já são achados pelas fichas, e a
    // tela mostra a relação com eles.
    Ok(Some((String::new(), body)))
}

async fn note_text(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<(String, String)>> {
    let row: Option<(String, String, String)> =
        sqlx::query_as("SELECT title, category, content FROM notes WHERE id = ?1")
            .bind(id)
            .fetch_optional(&mut *conn)
            .await?;
    let Some((title, category, content)) = row else {
        return Ok(None);
    };
    let mut body = String::new();
    push_line(&mut body, &category);
    push_line(&mut body, &plain_text(&parse_json(&content, "note")?));
    let urls: Vec<(String, String)> =
        sqlx::query_as("SELECT title, url FROM note_urls WHERE note_id = ?1 ORDER BY position")
            .bind(id)
            .fetch_all(&mut *conn)
            .await?;
    for (url_title, url) in urls {
        push_line(&mut body, &url_title);
        push_line(&mut body, &url);
    }
    push_line(&mut body, &tags_of(conn, "note", id).await?.join(", "));
    Ok(Some((title, body)))
}

/// Itens encontrados, do mais ao menos relevante (o título pesa mais), com o
/// trecho marcado por [`HIT_START`] e [`HIT_END`].
pub async fn matches(
    conn: &mut SqliteConnection,
    query: &str,
    limit: i64,
) -> CoreResult<Vec<(SearchKind, String, String)>> {
    matches_in(conn, query, limit, None).await
}

pub async fn matches_in(
    conn: &mut SqliteConnection,
    query: &str,
    limit: i64,
    kinds: Option<&[SearchKind]>,
) -> CoreResult<Vec<(SearchKind, String, String)>> {
    let scope = kinds.map(|values| serde_json::json!(values).to_string());
    let rows: Vec<(String, String, String)> = sqlx::query_as(concat!(
        "SELECT d.kind, d.target_id, ",
        "snippet(search_index, -1, ?2, ?3, '…', 14) AS marked ",
        "FROM search_index JOIN search_docs d ON d.id = search_index.rowid ",
        "WHERE search_index MATCH ?1 ",
        "AND (?5 IS NULL OR d.kind IN (SELECT value FROM json_each(?5))) ",
        "ORDER BY bm25(search_index, 8.0, 1.0), d.id LIMIT ?4"
    ))
    .bind(query)
    .bind(HIT_START.to_string())
    .bind(HIT_END.to_string())
    .bind(limit)
    .bind(scope)
    .fetch_all(conn)
    .await?;
    rows.into_iter()
        .map(|(kind, id, marked)| Ok((kind_of(&kind)?, id, marked)))
        .collect()
}

pub async fn linked_sources(
    conn: &mut SqliteConnection,
    node: &str,
    kind: SearchKind,
) -> CoreResult<Vec<String>> {
    let query = match kind {
        SearchKind::Entity => {
            "SELECT entity_id FROM node_entities WHERE node_id = ?1 ORDER BY entity_id"
        }
        SearchKind::Note => {
            "SELECT note_id FROM note_links WHERE node_id = ?1 ORDER BY created_at, note_id"
        }
        SearchKind::Thread => {
            "SELECT thread_id FROM scene_threads WHERE node_id = ?1 ORDER BY position, thread_id"
        }
        SearchKind::Card => {
            "SELECT id FROM plot_cards WHERE node_id = ?1 AND deleted_at IS NULL ORDER BY position, id"
        }
        _ => return Ok(Vec::new()),
    };
    Ok(sqlx::query_scalar(query).bind(node).fetch_all(conn).await?)
}

pub async fn manuscript_text(conn: &mut SqliteConnection, node: &str) -> CoreResult<String> {
    let content: Option<String> =
        sqlx::query_scalar("SELECT content FROM documents WHERE node_id = ?1")
            .bind(node)
            .fetch_optional(conn)
            .await?;
    match content {
        Some(json) => Ok(plain_text(&parse_json(&json, "document")?)),
        None => Ok(String::new()),
    }
}

/// Capítulo ou cena fora da lixeira: tipo, título, livro.
pub struct LiveNode {
    pub kind: NodeKind,
    pub title: String,
    pub book_id: String,
    pub book_title: String,
}

pub async fn live_node(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<LiveNode>> {
    let row: Option<(String, String, String, String)> = sqlx::query_as(concat!(
        "SELECT n.kind, n.title, n.book_id, b.title FROM manuscript_nodes n ",
        "JOIN books b ON b.id = n.book_id ",
        "WHERE n.id = ?1 AND n.deleted_at IS NULL AND b.deleted_at IS NULL"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.map(|(kind, title, book_id, book_title)| {
        Ok(LiveNode {
            kind: NodeKind::parse(&kind).ok_or_else(|| stored_invalid("node kind"))?,
            title,
            book_id,
            book_title,
        })
    })
    .transpose()
}

/// Ficha fora da lixeira: nome, categoria e onde ela aparece.
pub struct LiveEntity {
    pub name: String,
    pub category_id: String,
    pub category_name: String,
    pub group: CategoryGroup,
}

pub async fn live_entity(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<LiveEntity>> {
    let row: Option<(String, String, String, String)> = sqlx::query_as(concat!(
        "SELECT e.name, e.category_id, c.name, c.group_key FROM entities e ",
        "JOIN categories c ON c.id = e.category_id ",
        "WHERE e.id = ?1 AND e.deleted_at IS NULL"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.map(|(name, category_id, category_name, group)| {
        Ok(LiveEntity {
            name,
            category_id,
            category_name,
            group: CategoryGroup::from_db(&group).ok_or_else(|| stored_invalid("group"))?,
        })
    })
    .transpose()
}

/// Lados e tipo de uma relação.
pub async fn relationship_ends(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(String, String, String)>> {
    Ok(sqlx::query_as(concat!(
        "SELECT r.source_id, r.target_id, t.name FROM relationships r ",
        "JOIN relationship_types t ON t.id = r.type_id WHERE r.id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?)
}

/// Nota fora da lixeira: título e categoria.
pub async fn live_note(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(String, String)>> {
    Ok(
        sqlx::query_as("SELECT title, category FROM notes WHERE id = ?1 AND deleted_at IS NULL")
            .bind(id)
            .fetch_optional(conn)
            .await?,
    )
}

pub async fn live_thread(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<String>> {
    Ok(
        sqlx::query_scalar("SELECT name FROM plot_threads WHERE id = ?1 AND deleted_at IS NULL")
            .bind(id)
            .fetch_optional(conn)
            .await?,
    )
}

/// O nome do quadro vem da consulta, inclusive depois de renomeá-lo.
pub async fn live_card(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(String, String, String)>> {
    Ok(sqlx::query_as(concat!(
        "SELECT c.title, b.id, b.name FROM plot_cards c JOIN boards b ON b.id = c.board_id ",
        "WHERE c.id = ?1 AND c.deleted_at IS NULL AND b.deleted_at IS NULL"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?)
}
