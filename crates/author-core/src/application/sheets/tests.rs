use serde_json::json;
use tempfile::TempDir;

use super::*;
use crate::domain::sheet::{CategoryGroup, ChoiceOption};
use crate::error::ErrorCode;
use crate::infrastructure::{asset_store, project_store};

/// Um projeto real em pasta temporária, com o `project.db` migrado.
struct Fixture {
    _dir: TempDir,
    database: Arc<Database>,
    sheets: Sheets,
}

impl Fixture {
    async fn new() -> Self {
        let dir = TempDir::new().unwrap();
        let database = Arc::new(project_store::open(dir.path()).await.unwrap());
        Self {
            _dir: dir,
            sheets: Sheets::new(Arc::clone(&database)),
            database,
        }
    }

    async fn character(&self, name: &str) -> EntitySheet {
        self.sheets
            .create_entity("category-character", name)
            .await
            .unwrap()
    }

    async fn custom_category(&self, name: &str) -> Category {
        self.sheets
            .create_category(NewCategory {
                name: name.to_owned(),
                group: CategoryGroup::World,
                template_id: None,
                copy_template: false,
            })
            .await
            .unwrap()
    }
}

fn value_of<'a>(sheet: &'a EntitySheet, field_id: &str) -> Option<&'a Value> {
    sheet
        .values
        .iter()
        .find(|value| value.field_id == field_id)
        .map(|value| &value.value)
}

fn code(result: CoreResult<impl std::fmt::Debug>) -> ErrorCode {
    result.unwrap_err().code()
}

fn at(minutes: i64) -> OffsetDateTime {
    OffsetDateTime::from_unix_timestamp(1_800_000_000).unwrap_or(OffsetDateTime::UNIX_EPOCH)
        + Duration::minutes(minutes)
}

#[tokio::test]
async fn a_new_project_has_the_built_in_categories_and_templates() {
    let fixture = Fixture::new().await;
    let categories = fixture.sheets.categories().await.unwrap();
    assert_eq!(categories.len(), 19);
    assert_eq!(categories[0].id, "category-character");
    assert_eq!(categories[0].group, CategoryGroup::Characters);
    assert!(
        categories[1..]
            .iter()
            .all(|c| c.group == CategoryGroup::World)
    );
    assert!(categories.iter().all(|c| c.entity_count == 0 && !c.hidden));

    let character = fixture.sheets.template("template-character").await.unwrap();
    let titles: Vec<&str> = character
        .sections
        .iter()
        .map(|s| s.title.as_str())
        .collect();
    assert_eq!(
        titles,
        [
            "Identidade",
            "Aparência",
            "Personalidade",
            "Psicologia",
            "História",
            "Narrativa",
            "Voz e comunicação"
        ]
    );
    let templates = fixture.sheets.templates().await.unwrap();
    assert_eq!(templates.len(), 19);
}

#[tokio::test]
async fn values_are_checked_saved_and_cleared() {
    let fixture = Fixture::new().await;
    let ines = fixture.character("Inês").await;
    assert_eq!(ines.template.id, "template-character");
    assert!(ines.values.is_empty());

    let sheet = fixture
        .sheets
        .set_value(
            &ines.id,
            "field-character-full_name",
            &json!("  Inês Maria  "),
        )
        .await
        .unwrap();
    assert_eq!(
        value_of(&sheet, "field-character-full_name"),
        Some(&json!("Inês Maria"))
    );
    let sheet = fixture
        .sheets
        .set_value(
            &ines.id,
            "field-character-birth_date",
            &json!({ "year": 302, "month": 3 }),
        )
        .await
        .unwrap();
    assert_eq!(sheet.values.len(), 2);

    // Tipo errado e campo de outro modelo são recusados.
    assert_eq!(
        code(
            fixture
                .sheets
                .set_value(&ines.id, "field-character-birth_date", &json!("302"))
                .await
        ),
        ErrorCode::Validation
    );
    let paragraph = json!({
        "type": "doc",
        "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Porto" }] }]
    });
    assert_eq!(
        code(
            fixture
                .sheets
                .set_value(&ines.id, "field-place-history", &paragraph)
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .set_value(&ines.id, "field-nada", &json!("x"))
                .await
        ),
        ErrorCode::NotFound
    );

    // Vazio retira o valor.
    let sheet = fixture
        .sheets
        .set_value(&ines.id, "field-character-full_name", &json!(" "))
        .await
        .unwrap();
    assert_eq!(value_of(&sheet, "field-character-full_name"), None);
}

#[tokio::test]
async fn references_respect_categories_and_are_cleared_on_purge() {
    let fixture = Fixture::new().await;
    let ines = fixture.character("Inês").await;
    let city = fixture
        .sheets
        .create_entity("category-city", "Porto Velho")
        .await
        .unwrap();
    let sword = fixture
        .sheets
        .create_entity("category-object", "Espada")
        .await
        .unwrap();
    let birthplace = "field-character-birthplace";

    assert_eq!(
        code(
            fixture
                .sheets
                .set_value(&ines.id, birthplace, &json!(sword.id))
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .set_value(&ines.id, birthplace, &json!("nenhuma"))
                .await
        ),
        ErrorCode::NotFound
    );
    let sheet = fixture
        .sheets
        .set_value(&ines.id, birthplace, &json!(city.id))
        .await
        .unwrap();
    assert_eq!(value_of(&sheet, birthplace), Some(&json!(city.id)));

    // Na lixeira, a referência continua; apagada de vez, some.
    fixture.sheets.delete_entity(&city.id).await.unwrap();
    let sheet = fixture.sheets.entity(&ines.id).await.unwrap();
    assert_eq!(value_of(&sheet, birthplace), Some(&json!(city.id)));
    assert_eq!(
        code(fixture.sheets.purge_entity(&ines.id).await),
        ErrorCode::NotFound
    );
    fixture.sheets.purge_entity(&city.id).await.unwrap();
    let sheet = fixture.sheets.entity(&ines.id).await.unwrap();
    assert_eq!(value_of(&sheet, birthplace), None);
    assert_eq!(
        code(fixture.sheets.entity(&city.id).await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn a_sheet_cannot_refer_to_itself() {
    let fixture = Fixture::new().await;
    let category = fixture.custom_category("Navios").await;
    let template = fixture
        .sheets
        .template(&category.template_id)
        .await
        .unwrap();
    let template = fixture
        .sheets
        .add_field(
            &template.sections[0].id,
            NewField {
                label: String::from("Navio irmão"),
                field_type: FieldType::EntityRef,
                options: FieldOptions::default(),
            },
        )
        .await
        .unwrap();
    let field = &template.sections[0].fields[1].id;
    let ship = fixture
        .sheets
        .create_entity(&category.id, "Aurora")
        .await
        .unwrap();
    assert_eq!(
        code(
            fixture
                .sheets
                .set_value(&ship.id, field, &json!(ship.id))
                .await
        ),
        ErrorCode::Validation
    );
}

#[tokio::test]
async fn removed_fields_and_other_templates_keep_their_values() {
    let fixture = Fixture::new().await;
    let ines = fixture.character("Inês").await;
    fixture
        .sheets
        .set_value(&ines.id, "field-character-hair", &json!("Ruivo"))
        .await
        .unwrap();

    let template = fixture
        .sheets
        .remove_field("field-character-hair")
        .await
        .unwrap();
    assert!(
        template
            .sections
            .iter()
            .flat_map(|section| &section.fields)
            .all(|field| field.id != "field-character-hair")
    );
    let sheet = fixture.sheets.entity(&ines.id).await.unwrap();
    assert_eq!(sheet.outside_values.len(), 1);
    assert_eq!(sheet.outside_values[0].label, "Cabelo");
    assert_eq!(sheet.outside_values[0].value, json!("Ruivo"));

    // Fora do modelo, o valor só pode ser apagado.
    assert_eq!(
        code(
            fixture
                .sheets
                .set_value(&ines.id, "field-character-hair", &json!("Loiro"))
                .await
        ),
        ErrorCode::Validation
    );

    // Trocar de modelo também não perde nada.
    let sheet = fixture
        .sheets
        .set_value(&ines.id, "field-character-full_name", &json!("Inês Maria"))
        .await
        .unwrap();
    assert_eq!(sheet.values.len(), 1);
    let sheet = fixture
        .sheets
        .change_template(&ines.id, "template-concept")
        .await
        .unwrap();
    assert!(sheet.values.is_empty());
    assert_eq!(sheet.outside_values.len(), 2);
    let sheet = fixture
        .sheets
        .change_template(&ines.id, "template-character")
        .await
        .unwrap();
    assert_eq!(sheet.values.len(), 1);

    let sheet = fixture
        .sheets
        .set_value(&ines.id, "field-character-hair", &Value::Null)
        .await
        .unwrap();
    assert!(sheet.outside_values.is_empty());
}

#[tokio::test]
async fn templates_can_be_copied_and_edited() {
    let fixture = Fixture::new().await;
    let copy = fixture
        .sheets
        .create_template("Personagem curto", Some("template-character"))
        .await
        .unwrap();
    assert_eq!(copy.sections.len(), 7);
    assert!(copy.built_in_key.is_none());
    assert_ne!(copy.sections[0].id, "section-character-identity");

    let template = fixture.sheets.add_section(&copy.id, "Magia").await.unwrap();
    let magic = template.sections[7].id.clone();
    let template = fixture.sheets.move_section(&magic, 0).await.unwrap();
    assert_eq!(template.sections[0].title, "Magia");
    assert_eq!(
        template
            .sections
            .iter()
            .map(|s| s.position)
            .collect::<Vec<_>>(),
        (0..8).collect::<Vec<_>>()
    );

    let template = fixture
        .sheets
        .add_field(
            &magic,
            NewField {
                label: String::from("Afinidade"),
                field_type: FieldType::Choice,
                options: FieldOptions {
                    choices: vec![
                        ChoiceOption {
                            id: String::new(),
                            label: String::from("Fogo"),
                        },
                        ChoiceOption {
                            id: String::new(),
                            label: String::from("Água"),
                        },
                    ],
                    categories: Vec::new(),
                },
            },
        )
        .await
        .unwrap();
    let field = template.sections[0].fields[0].clone();
    let fire = field.options.choices[0].id.clone();
    assert!(!fire.is_empty());

    // Uma opção em uso não sai do campo.
    fixture
        .sheets
        .set_category_template("category-character", &copy.id)
        .await
        .unwrap();
    let ines = fixture.character("Inês").await;
    assert_eq!(ines.template.id, copy.id);
    fixture
        .sheets
        .set_value(&ines.id, &field.id, &json!(fire))
        .await
        .unwrap();
    let only_water = FieldOptions {
        choices: vec![field.options.choices[1].clone()],
        categories: Vec::new(),
    };
    assert_eq!(
        code(
            fixture
                .sheets
                .update_field(&field.id, "Afinidade", only_water.clone())
                .await
        ),
        ErrorCode::Validation
    );
    let mut renamed = field.options.clone();
    renamed.choices[0].label = String::from("Chama");
    let template = fixture
        .sheets
        .update_field(&field.id, "Elemento", renamed)
        .await
        .unwrap();
    assert_eq!(template.sections[0].fields[0].label, "Elemento");
    assert_eq!(template.sections[0].fields[0].options.choices[0].id, fire);

    // Mover o campo para outra seção do mesmo modelo.
    let identity = template.sections[1].id.clone();
    let template = fixture
        .sheets
        .move_field(&field.id, &identity, 0)
        .await
        .unwrap();
    assert!(template.sections[0].fields.is_empty());
    assert_eq!(template.sections[1].fields[0].id, field.id);
    assert_eq!(
        code(
            fixture
                .sheets
                .move_field(&field.id, "section-character-identity", 0)
                .await
        ),
        ErrorCode::Validation
    );

    // A seção removida some do modelo; o valor fica fora do modelo.
    let template = fixture.sheets.remove_section(&identity).await.unwrap();
    assert_eq!(template.sections.len(), 7);
    let sheet = fixture.sheets.entity(&ines.id).await.unwrap();
    assert_eq!(sheet.outside_values.len(), 1);

    let template = fixture
        .sheets
        .update_section(&magic, Some("Dons"), Some(true))
        .await
        .unwrap();
    assert_eq!(template.sections[0].title, "Dons");
    assert!(template.sections[0].hidden);
    let renamed = fixture
        .sheets
        .rename_template(&copy.id, "Herói")
        .await
        .unwrap();
    assert_eq!(renamed.name, "Herói");
}

#[tokio::test]
async fn custom_categories_get_a_template_and_only_empty_ones_are_deleted() {
    let fixture = Fixture::new().await;
    let ships = fixture.custom_category("Navios").await;
    assert_eq!(ships.position, 18);
    assert!(ships.built_in_key.is_none());
    let template = fixture.sheets.template(&ships.template_id).await.unwrap();
    assert_eq!(template.name, "Navios");
    assert_eq!(
        template.sections[0].fields[0].field_type,
        FieldType::LongText
    );

    let categories = fixture.sheets.move_category(&ships.id, 0).await.unwrap();
    let world: Vec<&Category> = categories
        .iter()
        .filter(|c| c.group == CategoryGroup::World)
        .collect();
    assert_eq!(world[0].id, ships.id);
    assert_eq!(world[1].id, "category-place");

    let renamed = fixture
        .sheets
        .rename_category(&ships.id, "Embarcações")
        .await
        .unwrap();
    assert_eq!(renamed.name, "Embarcações");
    let hidden = fixture
        .sheets
        .set_category_hidden("category-planet", true)
        .await
        .unwrap();
    assert!(hidden.hidden);

    assert_eq!(
        code(fixture.sheets.delete_category("category-planet").await),
        ErrorCode::Validation
    );
    let ship = fixture
        .sheets
        .create_entity(&ships.id, "Aurora")
        .await
        .unwrap();
    fixture.sheets.delete_entity(&ship.id).await.unwrap();
    // Uma ficha na lixeira ainda segura a categoria.
    assert_eq!(
        code(fixture.sheets.delete_category(&ships.id).await),
        ErrorCode::Validation
    );
    fixture.sheets.purge_entity(&ship.id).await.unwrap();
    fixture.sheets.delete_category(&ships.id).await.unwrap();
    let categories = fixture.sheets.categories().await.unwrap();
    assert_eq!(categories.len(), 19);
    let positions: Vec<u32> = categories
        .iter()
        .filter(|c| c.group == CategoryGroup::World)
        .map(|c| c.position)
        .collect();
    assert_eq!(positions, (0..18).collect::<Vec<_>>());
}

#[tokio::test]
async fn sheets_are_listed_duplicated_trashed_and_restored() {
    let fixture = Fixture::new().await;
    let ines = fixture.character("Inês").await;
    fixture.character("bento").await;
    fixture
        .sheets
        .set_aliases(&ines.id, &[String::from("Nena"), String::from(" nena ")])
        .await
        .unwrap();
    fixture
        .sheets
        .set_value(&ines.id, "field-character-eyes", &json!("Verdes"))
        .await
        .unwrap();
    fixture
        .sheets
        .set_section_hidden(&ines.id, "section-character-voice", true)
        .await
        .unwrap();

    let copy = fixture.sheets.duplicate_entity(&ines.id).await.unwrap();
    assert_eq!(copy.name, "Inês (cópia)");
    assert_eq!(copy.aliases, ["Nena"]);
    assert_eq!(
        value_of(&copy, "field-character-eyes"),
        Some(&json!("Verdes"))
    );
    assert_eq!(copy.hidden_sections, ["section-character-voice"]);
    assert!(fixture.sheets.history(&copy.id).await.unwrap().is_empty());

    let names: Vec<String> = fixture
        .sheets
        .entities("category-character")
        .await
        .unwrap()
        .into_iter()
        .map(|entity| entity.name)
        .collect();
    assert_eq!(names, ["bento", "Inês", "Inês (cópia)"]);
    let categories = fixture.sheets.categories().await.unwrap();
    assert_eq!(categories[0].entity_count, 3);
    fixture
        .sheets
        .create_entity("category-city", "Aldeia")
        .await
        .unwrap();
    let all: Vec<String> = fixture
        .sheets
        .all_entities()
        .await
        .unwrap()
        .into_iter()
        .map(|entity| entity.name)
        .collect();
    assert_eq!(all, ["Aldeia", "bento", "Inês", "Inês (cópia)"]);

    fixture.sheets.delete_entity(&ines.id).await.unwrap();
    assert_eq!(
        fixture
            .sheets
            .entities("category-character")
            .await
            .unwrap()
            .len(),
        2
    );
    assert_eq!(
        code(fixture.sheets.rename_entity(&ines.id, "Outra").await),
        ErrorCode::NotFound
    );
    let trash = fixture.sheets.trashed_entities().await.unwrap();
    assert_eq!(trash.len(), 1);
    assert_eq!(trash[0].aliases, ["Nena"]);
    let restored = fixture.sheets.restore_entity(&ines.id).await.unwrap();
    assert_eq!(
        value_of(&restored, "field-character-eyes"),
        Some(&json!("Verdes"))
    );
    assert_eq!(
        code(fixture.sheets.restore_entity(&ines.id).await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn history_merges_quick_edits_and_restores_old_values() {
    let fixture = Fixture::new().await;
    let ines = fixture.character("Inês").await;
    let eyes = "field-character-eyes";
    for (minute, text) in [(0, "Verdes"), (4, "Verde-escuros"), (8, "Verde-musgo")] {
        fixture
            .sheets
            .set_value_at(&ines.id, eyes, &json!(text), at(minute))
            .await
            .unwrap();
    }
    let history = fixture.sheets.history(&ines.id).await.unwrap();
    assert_eq!(history.len(), 1);
    assert_eq!(history[0].old_value, None);
    assert_eq!(history[0].new_value, Some(json!("Verde-musgo")));
    assert_eq!(history[0].field_label.as_deref(), Some("Olhos"));

    // Mais de 10 minutos depois, um registro novo.
    fixture
        .sheets
        .set_value_at(&ines.id, eyes, &json!("Castanhos"), at(30))
        .await
        .unwrap();
    let history = fixture.sheets.history(&ines.id).await.unwrap();
    assert_eq!(history.len(), 2);
    assert_eq!(history[0].old_value, Some(json!("Verde-musgo")));

    // Voltar ao valor de antes da sequência apaga o registro.
    fixture
        .sheets
        .set_value_at(&ines.id, eyes, &json!("Verde-musgo"), at(32))
        .await
        .unwrap();
    assert_eq!(fixture.sheets.history(&ines.id).await.unwrap().len(), 1);

    // Restaurar volta ao valor anterior e entra no histórico.
    fixture
        .sheets
        .rename_entity(&ines.id, "Inês Maria")
        .await
        .unwrap();
    fixture
        .sheets
        .set_summary(&ines.id, "Faroleira.")
        .await
        .unwrap();
    let history = fixture.sheets.history(&ines.id).await.unwrap();
    let rename = history
        .iter()
        .find(|change| change.target == ChangeTarget::Name)
        .unwrap();
    let sheet = fixture.sheets.restore_change(&rename.id).await.unwrap();
    assert_eq!(sheet.name, "Inês");
    let field_change = history
        .iter()
        .find(|change| change.target == ChangeTarget::Field)
        .unwrap();
    let sheet = fixture
        .sheets
        .restore_change(&field_change.id)
        .await
        .unwrap();
    assert_eq!(value_of(&sheet, eyes), None);
    assert_eq!(sheet.summary, "Faroleira.");
}

#[tokio::test]
async fn history_keeps_a_year_or_the_latest_fifty_per_field() {
    let fixture = Fixture::new().await;
    let ines = fixture.character("Inês").await;
    let eyes = "field-character-eyes";
    let hair = "field-character-hair";
    fixture
        .sheets
        .set_value_at(&ines.id, hair, &json!("Ruivo"), at(0))
        .await
        .unwrap();
    // 60 edições espaçadas de 20 minutos, todas há mais de um ano.
    for step in 0..60 {
        fixture
            .sheets
            .set_value_at(&ines.id, eyes, &json!(format!("tom {step}")), at(step * 20))
            .await
            .unwrap();
    }
    let year_later = 60 * 20 + 366 * 24 * 60;
    fixture
        .sheets
        .set_value_at(&ines.id, eyes, &json!("Azuis"), at(year_later))
        .await
        .unwrap();
    let history = fixture.sheets.history(&ines.id).await.unwrap();
    let eyes_changes = history
        .iter()
        .filter(|c| c.field_id.as_deref() == Some(eyes))
        .count();
    assert_eq!(eyes_changes, 50);
    // Os registros de outro campo não entram na conta.
    let hair_changes = history
        .iter()
        .filter(|c| c.field_id.as_deref() == Some(hair))
        .count();
    assert_eq!(hair_changes, 1);
}

/// Grava um registro em `assets` direto no banco (o acervo tem testes
/// próprios; aqui só importa o tipo e a lixeira).
async fn insert_asset(fixture: &Fixture, id: &str, kind: &str, mime: &str, deleted: bool) {
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    let sha = format!("{:0>64}", id.replace('-', ""));
    let (width, height) = if mime.starts_with("image/") {
        (Some(1_i64), Some(1_i64))
    } else {
        (None, None)
    };
    sqlx::query(
        "INSERT INTO assets (id, kind, file_name, mime, sha256, byte_size, width, height, \
         name, created_at, updated_at, deleted_at) VALUES (?1, ?2, ?3 || '.' || ?4, ?5, ?3, \
         10, ?6, ?7, 'x', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', ?8)",
    )
    .bind(id)
    .bind(kind)
    .bind(&sha)
    .bind(if mime == "application/pdf" {
        "pdf"
    } else {
        "png"
    })
    .bind(mime)
    .bind(width)
    .bind(height)
    .bind(deleted.then_some("2026-12-10T00:00:00.000Z"))
    .execute(&mut *conn)
    .await
    .unwrap();
}

#[tokio::test]
async fn sheet_images_come_from_the_library_and_are_never_removed_alone() {
    let fixture = Fixture::new().await;
    let category = fixture.custom_category("Mapas").await;
    let template = fixture
        .sheets
        .template(&category.template_id)
        .await
        .unwrap();
    let template = fixture
        .sheets
        .add_field(
            &template.sections[0].id,
            NewField {
                label: String::from("Mapa"),
                field_type: FieldType::Image,
                options: FieldOptions::default(),
            },
        )
        .await
        .unwrap();
    let field = template.sections[0].fields[1].id.clone();
    insert_asset(&fixture, "a-1", "file", "image/png", false).await;
    insert_asset(&fixture, "a-2", "cover", "image/png", false).await;
    insert_asset(&fixture, "a-3", "file", "application/pdf", false).await;
    insert_asset(&fixture, "a-4", "file", "image/png", true).await;

    let map = fixture
        .sheets
        .create_entity(&category.id, "Norte")
        .await
        .unwrap();
    // Só imagens do acervo fora da lixeira: nem capa, nem documento.
    for wrong in ["a-0", "a-2", "a-3", "a-4"] {
        assert_eq!(
            code(
                fixture
                    .sheets
                    .set_value(&map.id, &field, &json!(wrong))
                    .await
            ),
            ErrorCode::NotFound,
            "{wrong}"
        );
        assert_eq!(
            code(fixture.sheets.set_image(&map.id, Some(wrong)).await),
            ErrorCode::NotFound,
            "{wrong}"
        );
    }
    fixture
        .sheets
        .set_value(&map.id, &field, &json!("a-1"))
        .await
        .unwrap();
    let sheet = fixture
        .sheets
        .set_image(&map.id, Some("a-1"))
        .await
        .unwrap();
    assert_eq!(sheet.image_asset_id.as_deref(), Some("a-1"));

    // A imagem principal não entra no histórico.
    let history = fixture.sheets.history(&map.id).await.unwrap();
    assert_eq!(history.len(), 1);

    // Capas sem uso saem; arquivos do acervo nunca saem sozinhos.
    fixture.sheets.set_image(&map.id, None).await.unwrap();
    fixture.sheets.delete_entity(&map.id).await.unwrap();
    fixture.sheets.purge_entity(&map.id).await.unwrap();
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    let removed = asset_store::remove_unused_assets(&mut conn).await.unwrap();
    assert_eq!(removed.len(), 1);
    assert!(removed[0].ends_with(".png"));
    let left: Vec<String> = sqlx::query_scalar("SELECT id FROM assets ORDER BY id")
        .fetch_all(&mut *conn)
        .await
        .unwrap();
    assert_eq!(left, ["a-1", "a-3", "a-4"]);
}

#[tokio::test]
async fn tags_are_shared_copied_with_the_sheet_and_cleaned_up() {
    let fixture = Fixture::new().await;
    let ana = fixture.character("Ana").await;
    let sheet = fixture
        .sheets
        .set_tags(
            &ana.id,
            &[
                String::from(" Família Souza "),
                String::from("família souza"),
                String::from("Ato 1"),
            ],
        )
        .await
        .unwrap();
    assert_eq!(sheet.tags, ["Ato 1", "Família Souza"]);
    // Tags não entram no histórico.
    assert!(fixture.sheets.history(&ana.id).await.unwrap().is_empty());

    insert_asset(&fixture, "a-1", "file", "image/png", false).await;
    fixture
        .sheets
        .set_image(&ana.id, Some("a-1"))
        .await
        .unwrap();
    let copy = fixture.sheets.duplicate_entity(&ana.id).await.unwrap();
    assert_eq!(copy.tags, ["Ato 1", "Família Souza"]);
    assert_eq!(copy.image_asset_id.as_deref(), Some("a-1"));
    let listed = fixture.sheets.all_entities().await.unwrap();
    assert!(listed.iter().all(|entity| entity.tags.len() == 2));

    // Uma tag sem uso some; apagar a ficha de vez tira as tags dela.
    fixture
        .sheets
        .set_tags(&copy.id, &[String::from("Ato 1")])
        .await
        .unwrap();
    fixture.sheets.delete_entity(&ana.id).await.unwrap();
    fixture.sheets.purge_entity(&ana.id).await.unwrap();
    let mut conn = fixture.database.pool().acquire().await.unwrap();
    assert_eq!(
        tag_store::all_tags(&mut conn).await.unwrap(),
        [String::from("Ato 1")]
    );

    let too_long = String::from("x").repeat(41);
    assert_eq!(
        code(fixture.sheets.set_tags(&copy.id, &[too_long]).await),
        ErrorCode::Validation
    );
}

#[tokio::test]
async fn names_and_aliases_are_validated() {
    let fixture = Fixture::new().await;
    assert_eq!(
        code(
            fixture
                .sheets
                .create_entity("category-character", "  ")
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(fixture.sheets.create_entity("category-nada", "Inês").await),
        ErrorCode::NotFound
    );
    let ines = fixture.character("Inês").await;
    let long = vec![String::from("x"); 1]
        .into_iter()
        .chain((0..60).map(|n| format!("apelido {n}")))
        .collect::<Vec<_>>();
    assert_eq!(
        code(fixture.sheets.set_aliases(&ines.id, &long).await),
        ErrorCode::Validation
    );
    let sheet = fixture
        .sheets
        .rename_entity(&ines.id, "  Inês ")
        .await
        .unwrap();
    assert_eq!(sheet.name, "Inês");
    // Nada mudou: nada entra no histórico.
    assert!(fixture.sheets.history(&ines.id).await.unwrap().is_empty());
}

#[tokio::test]
async fn world_categories_come_with_their_own_sections_and_fields() {
    let fixture = Fixture::new().await;
    for (template, expected) in [
        ("template-place", "Geografia"),
        ("template-creature", "Perigo"),
        ("template-power_system", "Regras"),
    ] {
        let template = fixture.sheets.template(template).await.unwrap();
        assert!(template.sections.len() >= 4, "{}", template.name);
        assert!(
            template
                .sections
                .iter()
                .any(|section| section.title == expected),
            "{} sem {expected}",
            template.name
        );
    }
}

#[tokio::test]
async fn a_new_category_can_start_from_its_own_copy_of_a_template() {
    let fixture = Fixture::new().await;
    let gods = fixture
        .sheets
        .create_category(NewCategory {
            name: String::from("Deuses"),
            group: CategoryGroup::Characters,
            template_id: Some(String::from("template-character")),
            copy_template: true,
        })
        .await
        .unwrap();
    assert_ne!(gods.template_id, "template-character");
    let copy = fixture.sheets.template(&gods.template_id).await.unwrap();
    let original = fixture.sheets.template("template-character").await.unwrap();
    assert_eq!(copy.name, "Deuses");
    assert_eq!(copy.sections.len(), original.sections.len());

    // Mudar a cópia não mexe no modelo de Personagem.
    fixture
        .sheets
        .add_section(&gods.template_id, "Domínios")
        .await
        .unwrap();
    let original_after = fixture.sheets.template("template-character").await.unwrap();
    assert_eq!(original_after.sections.len(), original.sections.len());

    // Sem cópia, as duas categorias dividem o mesmo modelo.
    let heroes = fixture
        .sheets
        .create_category(NewCategory {
            name: String::from("Heróis"),
            group: CategoryGroup::Characters,
            template_id: Some(String::from("template-character")),
            copy_template: false,
        })
        .await
        .unwrap();
    assert_eq!(heroes.template_id, "template-character");
}

mod scenes {
    use super::*;
    use crate::application::manuscript::Manuscript;
    use crate::domain::manuscript::{BookDetails, NewNode, NodeKind};

    async fn scene(fixture: &Fixture, text: &str) -> (Manuscript, String) {
        let manuscript = Manuscript::new(Arc::clone(&fixture.database));
        let book = manuscript
            .create_book(BookDetails {
                title: String::from("Marés"),
                subtitle: String::new(),
                genre: String::new(),
                description: String::new(),
                word_goal: None,
            })
            .await
            .unwrap();
        let chapter = manuscript
            .create_node(
                &book.id,
                NewNode {
                    kind: NodeKind::Chapter,
                    parent_id: None,
                    title: String::from("A chegada"),
                },
            )
            .await
            .unwrap();
        let content = json!({ "type": "doc", "content": [
            { "type": "paragraph", "content": [{ "type": "text", "text": text }] }
        ]});
        manuscript
            .save_document(&chapter.id, 0, &content)
            .await
            .unwrap();
        (manuscript, chapter.id)
    }

    #[tokio::test]
    async fn names_and_aliases_in_the_text_are_suggested_but_never_linked_alone() {
        let fixture = Fixture::new().await;
        let ines = fixture.character("Inês Duarte").await;
        fixture
            .sheets
            .set_aliases(&ines.id, &[String::from("Nena")])
            .await
            .unwrap();
        let porto = fixture
            .sheets
            .create_entity("category-city", "Porto Velho")
            .await
            .unwrap();
        fixture.character("Bento").await;
        let (_, scene_id) = scene(&fixture, "NENA desceu ao porto velho; o portão rangeu.").await;

        let cast = fixture.sheets.scene_cast(&scene_id).await.unwrap();
        assert!(cast.linked.is_empty());
        let suggested: Vec<&str> = cast.suggested.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(suggested, ["Inês Duarte", "Porto Velho"]);

        let cast = fixture
            .sheets
            .link_scene(&scene_id, &ines.id)
            .await
            .unwrap();
        assert_eq!(cast.linked[0].name, "Inês Duarte");
        assert_eq!(cast.suggested[0].name, "Porto Velho");
        // Ligar de novo não muda nada.
        fixture
            .sheets
            .link_scene(&scene_id, &ines.id)
            .await
            .unwrap();

        let appearances = fixture.sheets.appearances(&ines.id).await.unwrap();
        assert_eq!(appearances.len(), 1);
        assert_eq!(appearances[0].node_id, scene_id);
        assert_eq!(appearances[0].book_title, "Marés");
        assert!(
            fixture
                .sheets
                .appearances(&porto.id)
                .await
                .unwrap()
                .is_empty()
        );

        let cast = fixture
            .sheets
            .unlink_scene(&scene_id, &ines.id)
            .await
            .unwrap();
        assert!(cast.linked.is_empty());
    }

    #[tokio::test]
    async fn trashed_scenes_and_sheets_leave_the_lists_and_come_back() {
        let fixture = Fixture::new().await;
        let ines = fixture.character("Inês").await;
        let (manuscript, scene_id) = scene(&fixture, "Texto.").await;
        fixture
            .sheets
            .link_scene(&scene_id, &ines.id)
            .await
            .unwrap();

        manuscript.delete_node(&scene_id).await.unwrap();
        assert!(
            fixture
                .sheets
                .appearances(&ines.id)
                .await
                .unwrap()
                .is_empty()
        );
        assert_eq!(
            fixture
                .sheets
                .scene_cast(&scene_id)
                .await
                .unwrap_err()
                .code(),
            ErrorCode::NotFound
        );
        manuscript.restore(&scene_id).await.unwrap();
        assert_eq!(fixture.sheets.appearances(&ines.id).await.unwrap().len(), 1);

        fixture.sheets.delete_entity(&ines.id).await.unwrap();
        assert!(
            fixture
                .sheets
                .scene_cast(&scene_id)
                .await
                .unwrap()
                .linked
                .is_empty()
        );
        assert_eq!(
            fixture
                .sheets
                .link_scene(&scene_id, &ines.id)
                .await
                .unwrap_err()
                .code(),
            ErrorCode::NotFound
        );
        fixture.sheets.restore_entity(&ines.id).await.unwrap();
        assert_eq!(
            fixture
                .sheets
                .scene_cast(&scene_id)
                .await
                .unwrap()
                .linked
                .len(),
            1
        );
    }
}
