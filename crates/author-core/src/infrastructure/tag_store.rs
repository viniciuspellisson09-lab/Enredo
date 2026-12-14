//! Tags de fichas, notas e arquivos (etapa 2.6). Uma tag que perde o último
//! uso é apagada.

use sqlx::SqliteConnection;

use crate::domain::id::new_id;
use crate::error::CoreResult;

/// A que uma tag está presa (o valor de `taggings.target_kind`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TagTarget {
    Entity,
    Note,
    Asset,
}

impl TagTarget {
    pub fn as_db(self) -> &'static str {
        match self {
            Self::Entity => "entity",
            Self::Note => "note",
            Self::Asset => "asset",
        }
    }
}

/// Expressão SQL com as tags de um alvo, em JSON, por nome. `$kind` e a
/// coluna do id entram literais (nada vem de fora).
#[macro_export]
macro_rules! tags_json {
    ($kind:literal, $id:literal) => {
        concat!(
            "(SELECT json_group_array(name) FROM (SELECT t.name FROM taggings g ",
            "JOIN tags t ON t.id = g.tag_id WHERE g.target_kind = '",
            $kind,
            "' AND g.target_id = ",
            $id,
            " ORDER BY t.name COLLATE NOCASE))"
        )
    };
}

/// Troca as tags do alvo pelas dadas (já conferidas).
pub async fn set_tags(
    conn: &mut SqliteConnection,
    target: TagTarget,
    target_id: &str,
    tags: &[String],
    now: &str,
) -> CoreResult<()> {
    sqlx::query("DELETE FROM taggings WHERE target_kind = ?1 AND target_id = ?2")
        .bind(target.as_db())
        .bind(target_id)
        .execute(&mut *conn)
        .await?;
    for tag in tags {
        let existing: Option<String> = sqlx::query_scalar("SELECT id FROM tags WHERE name = ?1")
            .bind(tag)
            .fetch_optional(&mut *conn)
            .await?;
        let tag_id = match existing {
            Some(id) => id,
            None => {
                let id = new_id();
                sqlx::query("INSERT INTO tags (id, name, created_at) VALUES (?1, ?2, ?3)")
                    .bind(&id)
                    .bind(tag)
                    .bind(now)
                    .execute(&mut *conn)
                    .await?;
                id
            }
        };
        sqlx::query(
            "INSERT OR IGNORE INTO taggings (tag_id, target_kind, target_id) VALUES (?1, ?2, ?3)",
        )
        .bind(&tag_id)
        .bind(target.as_db())
        .bind(target_id)
        .execute(&mut *conn)
        .await?;
    }
    remove_unused_tags(conn).await
}

/// Copia as tags de um alvo para outro (ficha duplicada).
pub async fn copy_tags(
    conn: &mut SqliteConnection,
    target: TagTarget,
    from: &str,
    to: &str,
) -> CoreResult<()> {
    sqlx::query(
        "INSERT OR IGNORE INTO taggings (tag_id, target_kind, target_id) \
         SELECT tag_id, target_kind, ?3 FROM taggings WHERE target_kind = ?1 AND target_id = ?2",
    )
    .bind(target.as_db())
    .bind(from)
    .bind(to)
    .execute(conn)
    .await?;
    Ok(())
}

/// Tira as tags de um alvo apagado de vez.
pub async fn remove_target(
    conn: &mut SqliteConnection,
    target: TagTarget,
    target_id: &str,
) -> CoreResult<()> {
    sqlx::query("DELETE FROM taggings WHERE target_kind = ?1 AND target_id = ?2")
        .bind(target.as_db())
        .bind(target_id)
        .execute(&mut *conn)
        .await?;
    remove_unused_tags(conn).await
}

async fn remove_unused_tags(conn: &mut SqliteConnection) -> CoreResult<()> {
    sqlx::query("DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM taggings)")
        .execute(conn)
        .await?;
    Ok(())
}

/// Todas as tags do projeto, por nome (para sugerir ao digitar).
pub async fn all_tags(conn: &mut SqliteConnection) -> CoreResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT name FROM tags ORDER BY name COLLATE NOCASE")
            .fetch_all(conn)
            .await?,
    )
}
