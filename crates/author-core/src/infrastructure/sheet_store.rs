//! SQL das fichas: categorias, modelos, fichas, valores e histórico.

use serde_json::Value;
use sqlx::sqlite::SqliteRow;
use sqlx::{Row, SqliteConnection};

use crate::domain::sheet::{
    Category, CategoryGroup, ChangeTarget, EntityChange, EntitySummary, FieldOptions, FieldType,
    Template, TemplateField, TemplateSection, TemplateSummary,
};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::manuscript_store::count;

fn stored_invalid(what: &str) -> CoreError {
    CoreError::Database(sqlx::Error::Decode(
        format!("stored {what} is invalid").into(),
    ))
}

fn json_column(row: &SqliteRow, column: &str) -> CoreResult<Value> {
    let text: String = row.try_get(column)?;
    serde_json::from_str(&text).map_err(|_| stored_invalid(column))
}

fn optional_json_column(row: &SqliteRow, column: &str) -> CoreResult<Option<Value>> {
    let text: Option<String> = row.try_get(column)?;
    text.map(|text| serde_json::from_str(&text).map_err(|_| stored_invalid(column)))
        .transpose()
}

fn string_list(row: &SqliteRow, column: &str) -> CoreResult<Vec<String>> {
    let value = json_column(row, column)?;
    serde_json::from_value(value).map_err(|_| stored_invalid(column))
}

fn field_type(row: &SqliteRow) -> CoreResult<FieldType> {
    let text: String = row.try_get("field_type")?;
    FieldType::from_db(&text).ok_or_else(|| stored_invalid("field type"))
}

fn field_options(row: &SqliteRow) -> CoreResult<FieldOptions> {
    serde_json::from_value(json_column(row, "options")?).map_err(|_| stored_invalid("options"))
}

pub fn options_json(options: &FieldOptions) -> String {
    serde_json::to_string(options).unwrap_or_else(|_| String::from("{}"))
}

// ------------------------------------------------------------- categorias

macro_rules! category_columns {
    () => {
        concat!(
            "c.id, c.name, c.built_in_key, c.group_key, c.template_id, c.position, ",
            "c.hidden_at, (SELECT count(*) FROM entities e WHERE e.category_id = c.id ",
            "AND e.deleted_at IS NULL) AS entity_count"
        )
    };
}

fn category_from_row(row: &SqliteRow) -> CoreResult<Category> {
    let group: String = row.try_get("group_key")?;
    let hidden_at: Option<String> = row.try_get("hidden_at")?;
    Ok(Category {
        id: row.try_get("id")?,
        name: row.try_get("name")?,
        built_in_key: row.try_get("built_in_key")?,
        group: CategoryGroup::from_db(&group).ok_or_else(|| stored_invalid("group"))?,
        template_id: row.try_get("template_id")?,
        position: count(row, "position")?,
        hidden: hidden_at.is_some(),
        entity_count: count(row, "entity_count")?,
    })
}

pub async fn categories(conn: &mut SqliteConnection) -> CoreResult<Vec<Category>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        category_columns!(),
        " FROM categories c ORDER BY c.group_key, c.position, c.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter().map(category_from_row).collect()
}

pub async fn find_category(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<Category>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        category_columns!(),
        " FROM categories c WHERE c.id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(category_from_row).transpose()
}

/// Ids das categorias do grupo, na ordem.
pub async fn category_ids(
    conn: &mut SqliteConnection,
    group: CategoryGroup,
) -> CoreResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT id FROM categories WHERE group_key = ?1 ORDER BY position, id")
            .bind(group.as_db())
            .fetch_all(conn)
            .await?,
    )
}

pub struct CategoryWrite<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub group: CategoryGroup,
    pub template_id: &'a str,
    pub position: u32,
    pub now: &'a str,
}

pub async fn insert_category(
    conn: &mut SqliteConnection,
    new: &CategoryWrite<'_>,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO categories (id, name, group_key, template_id, position, created_at, ",
        "updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)"
    ))
    .bind(new.id)
    .bind(new.name)
    .bind(new.group.as_db())
    .bind(new.template_id)
    .bind(i64::from(new.position))
    .bind(new.now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn rename_category(
    conn: &mut SqliteConnection,
    id: &str,
    name: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE categories SET name = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(name)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_category_hidden(
    conn: &mut SqliteConnection,
    id: &str,
    hidden_at: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE categories SET hidden_at = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(hidden_at)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_category_template(
    conn: &mut SqliteConnection,
    id: &str,
    template_id: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE categories SET template_id = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(template_id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_category_position(
    conn: &mut SqliteConnection,
    id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query("UPDATE categories SET position = ?2 WHERE id = ?1 AND position <> ?2")
        .bind(id)
        .bind(i64::from(position))
        .execute(conn)
        .await?;
    Ok(())
}

/// Fichas da categoria, inclusive as da lixeira.
pub async fn category_entity_total(conn: &mut SqliteConnection, id: &str) -> CoreResult<u32> {
    let total: i64 = sqlx::query_scalar("SELECT count(*) FROM entities WHERE category_id = ?1")
        .bind(id)
        .fetch_one(conn)
        .await?;
    Ok(u32::try_from(total).unwrap_or(u32::MAX))
}

pub async fn delete_category(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM categories WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

// ---------------------------------------------------------------- modelos

pub async fn template_summaries(conn: &mut SqliteConnection) -> CoreResult<Vec<TemplateSummary>> {
    let rows = sqlx::query(concat!(
        "SELECT t.id, t.name, t.built_in_key, (SELECT count(*) FROM entities e ",
        "WHERE e.template_id = t.id AND e.deleted_at IS NULL) AS entity_count ",
        "FROM templates t ORDER BY t.built_in_key IS NULL, t.name COLLATE NOCASE, t.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(TemplateSummary {
                id: row.try_get("id")?,
                name: row.try_get("name")?,
                built_in_key: row.try_get("built_in_key")?,
                entity_count: count(row, "entity_count")?,
            })
        })
        .collect()
}

/// O modelo com as seções e campos que ainda fazem parte dele.
pub async fn load_template(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<Template>> {
    let Some(row) = sqlx::query("SELECT id, name, built_in_key FROM templates WHERE id = ?1")
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?
    else {
        return Ok(None);
    };
    let section_rows = sqlx::query(concat!(
        "SELECT id, key, title, position, hidden FROM template_sections ",
        "WHERE template_id = ?1 AND removed_at IS NULL ORDER BY position, id"
    ))
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
    let field_rows = sqlx::query(concat!(
        "SELECT f.id, f.section_id, f.key, f.label, f.field_type, f.options, f.position ",
        "FROM template_fields f JOIN template_sections s ON s.id = f.section_id ",
        "WHERE s.template_id = ?1 AND s.removed_at IS NULL AND f.removed_at IS NULL ",
        "ORDER BY f.position, f.id"
    ))
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;

    let mut sections = Vec::with_capacity(section_rows.len());
    for section in &section_rows {
        let hidden: i64 = section.try_get("hidden")?;
        sections.push(TemplateSection {
            id: section.try_get("id")?,
            key: section.try_get("key")?,
            title: section.try_get("title")?,
            position: count(section, "position")?,
            hidden: hidden != 0,
            fields: Vec::new(),
        });
    }
    for field in &field_rows {
        let section_id: String = field.try_get("section_id")?;
        if let Some(section) = sections.iter_mut().find(|section| section.id == section_id) {
            section.fields.push(TemplateField {
                id: field.try_get("id")?,
                key: field.try_get("key")?,
                label: field.try_get("label")?,
                field_type: field_type(field)?,
                options: field_options(field)?,
                position: count(field, "position")?,
            });
        }
    }
    Ok(Some(Template {
        id: row.try_get("id")?,
        name: row.try_get("name")?,
        built_in_key: row.try_get("built_in_key")?,
        sections,
    }))
}

pub async fn insert_template(
    conn: &mut SqliteConnection,
    id: &str,
    name: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("INSERT INTO templates (id, name, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)")
        .bind(id)
        .bind(name)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

/// Renomeia (com `Some`) ou só marca a alteração do modelo.
pub async fn touch_template(
    conn: &mut SqliteConnection,
    id: &str,
    name: Option<&str>,
    now: &str,
) -> CoreResult<bool> {
    let done = sqlx::query(
        "UPDATE templates SET name = coalesce(?2, name), updated_at = ?3 WHERE id = ?1",
    )
    .bind(id)
    .bind(name)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(done.rows_affected() > 0)
}

/// Seção (mesmo removida) e o modelo dela.
pub struct SectionRecord {
    pub id: String,
    pub template_id: String,
    pub removed: bool,
}

pub async fn find_section(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<SectionRecord>> {
    let row = sqlx::query(
        "SELECT id, template_id, removed_at IS NOT NULL AS removed FROM template_sections WHERE id = ?1",
    )
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.map(|row| {
        Ok(SectionRecord {
            id: row.try_get("id")?,
            template_id: row.try_get("template_id")?,
            removed: row.try_get("removed")?,
        })
    })
    .transpose()
}

pub async fn section_ids(
    conn: &mut SqliteConnection,
    template_id: &str,
) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(concat!(
        "SELECT id FROM template_sections WHERE template_id = ?1 AND removed_at IS NULL ",
        "ORDER BY position, id"
    ))
    .bind(template_id)
    .fetch_all(conn)
    .await?)
}

pub struct SectionWrite<'a> {
    pub id: &'a str,
    pub template_id: &'a str,
    pub key: Option<&'a str>,
    pub title: &'a str,
    pub position: u32,
    pub hidden: bool,
}

pub async fn insert_section(conn: &mut SqliteConnection, new: &SectionWrite<'_>) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO template_sections (id, template_id, key, title, position, hidden) ",
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
    ))
    .bind(new.id)
    .bind(new.template_id)
    .bind(new.key)
    .bind(new.title)
    .bind(i64::from(new.position))
    .bind(new.hidden)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_section(
    conn: &mut SqliteConnection,
    id: &str,
    title: Option<&str>,
    hidden: Option<bool>,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE template_sections SET title = coalesce(?2, title), ",
        "hidden = coalesce(?3, hidden) WHERE id = ?1"
    ))
    .bind(id)
    .bind(title)
    .bind(hidden)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_section_position(
    conn: &mut SqliteConnection,
    id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query("UPDATE template_sections SET position = ?2 WHERE id = ?1 AND position <> ?2")
        .bind(id)
        .bind(i64::from(position))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn remove_section(conn: &mut SqliteConnection, id: &str, now: &str) -> CoreResult<()> {
    sqlx::query("UPDATE template_sections SET removed_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

/// Campo (mesmo removido), com a seção e o modelo dele.
#[derive(Debug, Clone)]
pub struct FieldRecord {
    pub id: String,
    pub section_id: String,
    pub template_id: String,
    pub label: String,
    pub field_type: FieldType,
    pub options: FieldOptions,
    /// O campo ou a seção dele saiu do modelo.
    pub removed: bool,
}

pub async fn find_field(conn: &mut SqliteConnection, id: &str) -> CoreResult<Option<FieldRecord>> {
    let row = sqlx::query(concat!(
        "SELECT f.id, f.section_id, s.template_id, f.label, f.field_type, f.options, ",
        "(f.removed_at IS NOT NULL OR s.removed_at IS NOT NULL) AS removed ",
        "FROM template_fields f JOIN template_sections s ON s.id = f.section_id WHERE f.id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.map(|row| {
        Ok(FieldRecord {
            id: row.try_get("id")?,
            section_id: row.try_get("section_id")?,
            template_id: row.try_get("template_id")?,
            label: row.try_get("label")?,
            field_type: field_type(&row)?,
            options: field_options(&row)?,
            removed: row.try_get("removed")?,
        })
    })
    .transpose()
}

pub async fn field_ids(conn: &mut SqliteConnection, section_id: &str) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(concat!(
        "SELECT id FROM template_fields WHERE section_id = ?1 AND removed_at IS NULL ",
        "ORDER BY position, id"
    ))
    .bind(section_id)
    .fetch_all(conn)
    .await?)
}

pub struct FieldWrite<'a> {
    pub id: &'a str,
    pub section_id: &'a str,
    pub key: Option<&'a str>,
    pub label: &'a str,
    pub field_type: FieldType,
    pub options: &'a FieldOptions,
    pub position: u32,
}

pub async fn insert_field(conn: &mut SqliteConnection, new: &FieldWrite<'_>) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO template_fields (id, section_id, key, label, field_type, options, position) ",
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"
    ))
    .bind(new.id)
    .bind(new.section_id)
    .bind(new.key)
    .bind(new.label)
    .bind(new.field_type.as_db())
    .bind(options_json(new.options))
    .bind(i64::from(new.position))
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_field(
    conn: &mut SqliteConnection,
    id: &str,
    label: &str,
    options: &FieldOptions,
) -> CoreResult<()> {
    sqlx::query("UPDATE template_fields SET label = ?2, options = ?3 WHERE id = ?1")
        .bind(id)
        .bind(label)
        .bind(options_json(options))
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn place_field(
    conn: &mut SqliteConnection,
    id: &str,
    section_id: &str,
    position: u32,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE template_fields SET section_id = ?2, position = ?3 ",
        "WHERE id = ?1 AND (section_id <> ?2 OR position <> ?3)"
    ))
    .bind(id)
    .bind(section_id)
    .bind(i64::from(position))
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn remove_field(conn: &mut SqliteConnection, id: &str, now: &str) -> CoreResult<()> {
    sqlx::query("UPDATE template_fields SET removed_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

// ----------------------------------------------------------------- fichas

macro_rules! entity_columns {
    () => {
        concat!(
            "e.id, e.category_id, e.template_id, e.name, e.summary, e.created_at, ",
            "e.updated_at, e.deleted_at, (SELECT json_group_array(alias) FROM (SELECT alias ",
            "FROM entity_aliases a WHERE a.entity_id = e.id ORDER BY a.position)) AS aliases, ",
            "e.image_asset_id, ",
            $crate::tags_json!("entity", "e.id"),
            " AS tags"
        )
    };
}

#[derive(Debug, Clone)]
pub struct EntityRecord {
    pub id: String,
    pub category_id: String,
    pub template_id: String,
    pub name: String,
    pub summary: String,
    pub aliases: Vec<String>,
    pub image_asset_id: Option<String>,
    pub tags: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

impl EntityRecord {
    pub fn summary(self) -> EntitySummary {
        EntitySummary {
            id: self.id,
            category_id: self.category_id,
            name: self.name,
            summary: self.summary,
            aliases: self.aliases,
            image_asset_id: self.image_asset_id,
            tags: self.tags,
            updated_at: self.updated_at,
        }
    }
}

fn entity_from_row(row: &SqliteRow) -> CoreResult<EntityRecord> {
    Ok(EntityRecord {
        id: row.try_get("id")?,
        category_id: row.try_get("category_id")?,
        template_id: row.try_get("template_id")?,
        name: row.try_get("name")?,
        summary: row.try_get("summary")?,
        aliases: string_list(row, "aliases")?,
        image_asset_id: row.try_get("image_asset_id")?,
        tags: string_list(row, "tags")?,
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
        deleted_at: row.try_get("deleted_at")?,
    })
}

/// Fichas da categoria fora da lixeira, por nome.
pub async fn live_entities(
    conn: &mut SqliteConnection,
    category_id: &str,
) -> CoreResult<Vec<EntityRecord>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        entity_columns!(),
        " FROM entities e WHERE e.category_id = ?1 AND e.deleted_at IS NULL ",
        "ORDER BY e.name COLLATE NOCASE, e.id"
    ))
    .bind(category_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(entity_from_row).collect()
}

/// Todas as fichas fora da lixeira, por nome (para escolher referências).
pub async fn all_live_entities(conn: &mut SqliteConnection) -> CoreResult<Vec<EntityRecord>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        entity_columns!(),
        " FROM entities e WHERE e.deleted_at IS NULL ORDER BY e.name COLLATE NOCASE, e.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter().map(entity_from_row).collect()
}

/// Fichas na lixeira, da excluída mais recentemente à mais antiga.
pub async fn trashed_entities(conn: &mut SqliteConnection) -> CoreResult<Vec<EntityRecord>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        entity_columns!(),
        " FROM entities e WHERE e.deleted_at IS NOT NULL ORDER BY e.deleted_at DESC, e.id"
    ))
    .fetch_all(conn)
    .await?;
    rows.iter().map(entity_from_row).collect()
}

pub async fn find_entity(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<EntityRecord>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        entity_columns!(),
        " FROM entities e WHERE e.id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(entity_from_row).transpose()
}

pub struct EntityWrite<'a> {
    pub id: &'a str,
    pub category_id: &'a str,
    pub template_id: &'a str,
    pub name: &'a str,
    pub summary: &'a str,
    pub now: &'a str,
}

pub async fn insert_entity(conn: &mut SqliteConnection, new: &EntityWrite<'_>) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO entities (id, category_id, template_id, name, summary, created_at, ",
        "updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)"
    ))
    .bind(new.id)
    .bind(new.category_id)
    .bind(new.template_id)
    .bind(new.name)
    .bind(new.summary)
    .bind(new.now)
    .execute(conn)
    .await?;
    Ok(())
}

/// Altera nome, resumo ou modelo (o que vier preenchido) e marca a ficha.
pub async fn update_entity(
    conn: &mut SqliteConnection,
    id: &str,
    name: Option<&str>,
    summary: Option<&str>,
    template_id: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "UPDATE entities SET name = coalesce(?2, name), summary = coalesce(?3, summary), ",
        "template_id = coalesce(?4, template_id), updated_at = ?5 WHERE id = ?1"
    ))
    .bind(id)
    .bind(name)
    .bind(summary)
    .bind(template_id)
    .bind(now)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_entity_deleted(
    conn: &mut SqliteConnection,
    id: &str,
    deleted_at: Option<&str>,
) -> CoreResult<()> {
    sqlx::query("UPDATE entities SET deleted_at = ?2 WHERE id = ?1")
        .bind(id)
        .bind(deleted_at)
        .execute(conn)
        .await?;
    Ok(())
}

/// Apaga de vez (apelidos, valores e histórico vão junto).
pub async fn delete_entity(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM entities WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Tira das outras fichas as referências a `id` (antes de apagá-la).
pub async fn clear_references_to(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query(concat!(
        "DELETE FROM entity_values WHERE value = json_quote(?1) AND field_id IN ",
        "(SELECT id FROM template_fields WHERE field_type = 'entity_ref')"
    ))
    .bind(id)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_aliases(
    conn: &mut SqliteConnection,
    entity_id: &str,
    aliases: &[String],
) -> CoreResult<()> {
    sqlx::query("DELETE FROM entity_aliases WHERE entity_id = ?1")
        .bind(entity_id)
        .execute(&mut *conn)
        .await?;
    for (position, alias) in aliases.iter().enumerate() {
        sqlx::query("INSERT INTO entity_aliases (entity_id, position, alias) VALUES (?1, ?2, ?3)")
            .bind(entity_id)
            .bind(i64::try_from(position).unwrap_or(i64::MAX))
            .bind(alias)
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

pub async fn entity_values(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<Vec<(String, Value)>> {
    let rows = sqlx::query(
        "SELECT field_id, value FROM entity_values WHERE entity_id = ?1 ORDER BY field_id",
    )
    .bind(entity_id)
    .fetch_all(conn)
    .await?;
    rows.iter()
        .map(|row| Ok((row.try_get("field_id")?, json_column(row, "value")?)))
        .collect()
}

pub async fn entity_value(
    conn: &mut SqliteConnection,
    entity_id: &str,
    field_id: &str,
) -> CoreResult<Option<Value>> {
    let row = sqlx::query("SELECT value FROM entity_values WHERE entity_id = ?1 AND field_id = ?2")
        .bind(entity_id)
        .bind(field_id)
        .fetch_optional(conn)
        .await?;
    row.as_ref()
        .map(|row| json_column(row, "value"))
        .transpose()
}

/// Grava o valor, ou o retira com `None`.
pub async fn set_entity_value(
    conn: &mut SqliteConnection,
    entity_id: &str,
    field_id: &str,
    value: Option<&Value>,
    now: &str,
) -> CoreResult<()> {
    match value {
        Some(value) => {
            sqlx::query(concat!(
                "INSERT INTO entity_values (entity_id, field_id, value, updated_at) ",
                "VALUES (?1, ?2, ?3, ?4) ON CONFLICT (entity_id, field_id) ",
                "DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
            ))
            .bind(entity_id)
            .bind(field_id)
            .bind(value.to_string())
            .bind(now)
            .execute(conn)
            .await?;
        }
        None => {
            sqlx::query("DELETE FROM entity_values WHERE entity_id = ?1 AND field_id = ?2")
                .bind(entity_id)
                .bind(field_id)
                .execute(conn)
                .await?;
        }
    }
    Ok(())
}

pub async fn hidden_sections(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<Vec<String>> {
    Ok(sqlx::query_scalar(
        "SELECT section_id FROM entity_hidden_sections WHERE entity_id = ?1 ORDER BY section_id",
    )
    .bind(entity_id)
    .fetch_all(conn)
    .await?)
}

pub async fn set_section_hidden_in_entity(
    conn: &mut SqliteConnection,
    entity_id: &str,
    section_id: &str,
    hidden: bool,
) -> CoreResult<()> {
    if hidden {
        sqlx::query(concat!(
            "INSERT INTO entity_hidden_sections (entity_id, section_id) VALUES (?1, ?2) ",
            "ON CONFLICT DO NOTHING"
        ))
        .bind(entity_id)
        .bind(section_id)
        .execute(conn)
        .await?;
    } else {
        sqlx::query("DELETE FROM entity_hidden_sections WHERE entity_id = ?1 AND section_id = ?2")
            .bind(entity_id)
            .bind(section_id)
            .execute(conn)
            .await?;
    }
    Ok(())
}

/// Copia apelidos, valores e seções ocultas de uma ficha para outra.
pub async fn copy_entity_contents(
    conn: &mut SqliteConnection,
    from: &str,
    to: &str,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("INSERT INTO canon_labels(entity_id,target,status) SELECT ?, target,status FROM canon_labels WHERE entity_id=?")
        .bind(to).bind(from).execute(&mut *conn).await?;
    sqlx::query(
        "INSERT INTO entity_aliases (entity_id, position, alias) \
         SELECT ?2, position, alias FROM entity_aliases WHERE entity_id = ?1",
    )
    .bind(from)
    .bind(to)
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "INSERT INTO entity_values (entity_id, field_id, value, updated_at) \
         SELECT ?2, field_id, value, ?3 FROM entity_values WHERE entity_id = ?1",
    )
    .bind(from)
    .bind(to)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "INSERT INTO entity_hidden_sections (entity_id, section_id) \
         SELECT ?2, section_id FROM entity_hidden_sections WHERE entity_id = ?1",
    )
    .bind(from)
    .bind(to)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn set_entity_image(
    conn: &mut SqliteConnection,
    id: &str,
    asset_id: Option<&str>,
    now: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE entities SET image_asset_id = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(asset_id)
        .bind(now)
        .execute(conn)
        .await?;
    Ok(())
}

// -------------------------------------------------------------- histórico

macro_rules! change_columns {
    () => {
        concat!(
            "c.id, c.entity_id, c.target, c.field_id, f.label AS field_label, c.old_value, ",
            "c.new_value, c.changed_at"
        )
    };
}

fn change_from_row(row: &SqliteRow) -> CoreResult<EntityChange> {
    let target: String = row.try_get("target")?;
    Ok(EntityChange {
        id: row.try_get("id")?,
        target: ChangeTarget::from_db(&target).ok_or_else(|| stored_invalid("change target"))?,
        field_id: row.try_get("field_id")?,
        field_label: row.try_get("field_label")?,
        old_value: optional_json_column(row, "old_value")?,
        new_value: optional_json_column(row, "new_value")?,
        changed_at: row.try_get("changed_at")?,
    })
}

/// Alterações da ficha, da mais recente à mais antiga.
pub async fn entity_changes(
    conn: &mut SqliteConnection,
    entity_id: &str,
) -> CoreResult<Vec<EntityChange>> {
    let rows = sqlx::query(concat!(
        "SELECT ",
        change_columns!(),
        " FROM entity_changes c LEFT JOIN template_fields f ON f.id = c.field_id ",
        "WHERE c.entity_id = ?1 ORDER BY c.changed_at DESC, c.id DESC"
    ))
    .bind(entity_id)
    .fetch_all(conn)
    .await?;
    rows.iter().map(change_from_row).collect()
}

/// A alteração e a ficha dela.
pub async fn find_change(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<(String, EntityChange)>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        change_columns!(),
        " FROM entity_changes c LEFT JOIN template_fields f ON f.id = c.field_id WHERE c.id = ?1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.map(|row| Ok((row.try_get("entity_id")?, change_from_row(&row)?)))
        .transpose()
}

/// A última alteração do mesmo alvo da ficha.
pub async fn last_change(
    conn: &mut SqliteConnection,
    entity_id: &str,
    target: ChangeTarget,
    field_id: Option<&str>,
) -> CoreResult<Option<EntityChange>> {
    let row = sqlx::query(concat!(
        "SELECT ",
        change_columns!(),
        " FROM entity_changes c LEFT JOIN template_fields f ON f.id = c.field_id ",
        "WHERE c.entity_id = ?1 AND c.target = ?2 AND c.field_id IS ?3 ",
        "ORDER BY c.changed_at DESC, c.id DESC LIMIT 1"
    ))
    .bind(entity_id)
    .bind(target.as_db())
    .bind(field_id)
    .fetch_optional(conn)
    .await?;
    row.as_ref().map(change_from_row).transpose()
}

pub struct ChangeWrite<'a> {
    pub id: &'a str,
    pub entity_id: &'a str,
    pub target: ChangeTarget,
    pub field_id: Option<&'a str>,
    pub old_value: Option<&'a Value>,
    pub new_value: Option<&'a Value>,
    pub changed_at: &'a str,
}

pub async fn insert_change(conn: &mut SqliteConnection, new: &ChangeWrite<'_>) -> CoreResult<()> {
    sqlx::query(concat!(
        "INSERT INTO entity_changes (id, entity_id, target, field_id, old_value, new_value, ",
        "changed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"
    ))
    .bind(new.id)
    .bind(new.entity_id)
    .bind(new.target.as_db())
    .bind(new.field_id)
    .bind(new.old_value.map(Value::to_string))
    .bind(new.new_value.map(Value::to_string))
    .bind(new.changed_at)
    .execute(conn)
    .await?;
    Ok(())
}

/// Junta uma edição à alteração anterior: muda só o valor novo e a hora.
pub async fn extend_change(
    conn: &mut SqliteConnection,
    id: &str,
    new_value: Option<&Value>,
    changed_at: &str,
) -> CoreResult<()> {
    sqlx::query("UPDATE entity_changes SET new_value = ?2, changed_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(new_value.map(Value::to_string))
        .bind(changed_at)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_change(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    sqlx::query("DELETE FROM entity_changes WHERE id = ?1")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Apaga as alterações do alvo mais antigas que `cutoff`, mas sempre guarda
/// as `keep` mais recentes.
pub async fn prune_changes(
    conn: &mut SqliteConnection,
    entity_id: &str,
    target: ChangeTarget,
    field_id: Option<&str>,
    cutoff: &str,
    keep: u32,
) -> CoreResult<()> {
    sqlx::query(concat!(
        "DELETE FROM entity_changes WHERE entity_id = ?1 AND target = ?2 AND field_id IS ?3 ",
        "AND changed_at < ?4 AND id NOT IN (SELECT id FROM entity_changes WHERE entity_id = ?1 ",
        "AND target = ?2 AND field_id IS ?3 ORDER BY changed_at DESC, id DESC LIMIT ?5)"
    ))
    .bind(entity_id)
    .bind(target.as_db())
    .bind(field_id)
    .bind(cutoff)
    .bind(i64::from(keep))
    .execute(conn)
    .await?;
    Ok(())
}
