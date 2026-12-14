//! Persistência de edições de publicação por livro no banco do projeto.
use crate::domain::publication::{
    EDITION_SCHEMA_VERSION, EditorialElement, EditorialElementKind, EditorialTexts,
    PublicationEdition, PublicationEditionInput, PublicationLayout, PublicationTemplate,
    normalize_elements, validate_element_list,
};
use crate::error::{CoreError, CoreResult};
use serde::{Deserialize, Serialize};
use sqlx::{Row, SqliteConnection};

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct EditionPayload {
    opening: Vec<EditorialElement>,
    closing: Vec<EditorialElement>,
    texts: EditorialTexts,
    #[serde(default)]
    layout: Option<PublicationLayout>,
    #[serde(default)]
    cover: Option<crate::domain::publication::CoverSpec>,
}

pub async fn find_edition(
    conn: &mut SqliteConnection,
    book_id: &str,
) -> CoreResult<Option<PublicationEdition>> {
    let row = sqlx::query(
        "SELECT schema_version, template, author, scene_titles, cover_asset_id, payload
         FROM publication_editions
         WHERE book_id = ?",
    )
    .bind(book_id)
    .fetch_optional(&mut *conn)
    .await?;

    let Some(row) = row else {
        return Ok(None);
    };

    let schema_version: i64 = row.try_get("schema_version")?;
    if schema_version != i64::from(EDITION_SCHEMA_VERSION) {
        return Err(CoreError::PublicationContent);
    }
    let template_raw: String = row.try_get("template")?;
    let author: String = row.try_get("author")?;
    let scene_titles: i64 = row.try_get("scene_titles")?;
    let cover_asset_id: Option<String> = row.try_get("cover_asset_id")?;
    let payload_raw: String = row.try_get("payload")?;

    let template = PublicationTemplate::parse(&template_raw)?;
    let mut payload: EditionPayload =
        serde_json::from_str(&payload_raw).map_err(|_| CoreError::PublicationContent)?;
    validate_element_list(&payload.opening, true).map_err(|_| CoreError::PublicationContent)?;
    validate_element_list(&payload.closing, false).map_err(|_| CoreError::PublicationContent)?;
    normalize_elements(&mut payload.opening, &EditorialElementKind::OPENING);
    normalize_elements(&mut payload.closing, &EditorialElementKind::CLOSING);

    let layout = payload
        .layout
        .unwrap_or_else(|| PublicationLayout::for_template(template));
    layout
        .validate()
        .map_err(|_| CoreError::PublicationContent)?;

    Ok(Some(PublicationEdition {
        book_id: book_id.to_owned(),
        schema_version: EDITION_SCHEMA_VERSION,
        template,
        author,
        scene_titles: scene_titles != 0,
        cover_asset_id,
        cover: payload.cover,
        opening: payload.opening,
        closing: payload.closing,
        texts: payload.texts,
        layout,
    }))
}

pub async fn save_edition(
    conn: &mut SqliteConnection,
    book_id: &str,
    input: PublicationEditionInput,
    now: &str,
) -> CoreResult<PublicationEdition> {
    input.validate()?;
    let input = input.normalized();

    let back = input
        .cover
        .as_ref()
        .and_then(|c| c.back.as_ref())
        .and_then(|p| p.crop.as_ref())
        .map(|c| c.asset_id.as_str());
    for asset_id in input.cover_asset_id.as_deref().into_iter().chain(back) {
        let exists = sqlx::query(
            "SELECT 1 FROM assets WHERE id = ? AND kind = 'file' AND deleted_at IS NULL
            AND mime IN ('image/png', 'image/jpeg', 'image/webp')",
        )
        .bind(asset_id)
        .fetch_optional(&mut *conn)
        .await?
        .is_some();
        if !exists {
            return Err(author_print::PrintError::Image.into());
        }
    }

    let payload = EditionPayload {
        opening: input.opening.clone(),
        closing: input.closing.clone(),
        texts: input.texts.clone(),
        layout: Some(input.layout.clone()),
        cover: input.cover.clone(),
    };
    let payload_json =
        serde_json::to_string(&payload).map_err(|_| CoreError::PublicationContent)?;

    sqlx::query(
        "INSERT INTO publication_editions (
            book_id, schema_version, template, author, scene_titles, cover_asset_id, payload, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(book_id) DO UPDATE SET
            schema_version = excluded.schema_version,
            template = excluded.template,
            author = excluded.author,
            scene_titles = excluded.scene_titles,
            cover_asset_id = excluded.cover_asset_id,
            payload = excluded.payload,
            updated_at = excluded.updated_at",
    )
    .bind(book_id)
    .bind(i64::from(EDITION_SCHEMA_VERSION))
    .bind(input.template.as_str())
    .bind(&input.author)
    .bind(i64::from(input.scene_titles))
    .bind(&input.cover_asset_id)
    .bind(&payload_json)
    .bind(now)
    .execute(&mut *conn)
    .await?;

    Ok(PublicationEdition {
        book_id: book_id.to_owned(),
        schema_version: EDITION_SCHEMA_VERSION,
        template: input.template,
        author: input.author,
        scene_titles: input.scene_titles,
        cover_asset_id: input.cover_asset_id,
        cover: input.cover,
        opening: input.opening,
        closing: input.closing,
        texts: input.texts,
        layout: input.layout,
    })
}
