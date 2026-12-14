//! Fichas de personagens e do universo de um projeto aberto (FASE 2).
//!
//! Categorias, modelos e fichas usam o mesmo motor. Cada operação roda numa
//! transação de escrita só. Nada que o autor escreveu se perde por mudança de
//! modelo: um campo ou seção removido sai do modelo, mas os valores ficam
//! guardados e aparecem na ficha como "fora do modelo".
//!
//! Histórico: cada mudança de nome, resumo, apelidos ou campo vira um
//! registro com o valor anterior e o novo. Edições seguidas do mesmo alvo em
//! menos de 10 minutos viram um registro só. Ficam os registros dos últimos
//! 12 meses, ou os 50 mais recentes de cada alvo, o que for maior.

use std::collections::HashSet;
use std::sync::Arc;

use serde_json::Value;
use sqlx::{Sqlite, SqliteConnection, Transaction};
use time::{Duration, OffsetDateTime};

use crate::domain::asset::AssetGroup;
use crate::domain::id::new_id;
use crate::domain::note::validated_tags;
use crate::domain::sheet::{
    CATEGORY_NAME_MAX_CHARS, Category, ChangeTarget, EntityChange, EntitySheet, EntitySummary,
    FieldOptions, FieldType, FieldValue, LABEL_MAX_CHARS, NewCategory, NewField, OutsideValue,
    SUMMARY_MAX_CHARS, Template, TemplateSummary, validated_aliases, validated_label,
    validated_name, validated_options, validated_value,
};
use crate::domain::text::validated_text;
use crate::domain::timestamp::{parse_iso_utc, to_iso_utc};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::db::Database;
use crate::infrastructure::file_store;
use crate::infrastructure::sheet_store::{
    self as store, CategoryWrite, ChangeWrite, EntityRecord, EntityWrite, FieldRecord, FieldWrite,
    SectionWrite,
};
use crate::infrastructure::tag_store::{self, TagTarget};

/// Edições do mesmo alvo dentro deste intervalo viram um registro só.
pub const HISTORY_MERGE_WINDOW: Duration = Duration::minutes(10);
/// Registros mais novos que isto ficam sempre.
pub const HISTORY_KEEP_FOR: Duration = Duration::days(365);
/// Registros mais recentes de cada alvo que ficam sempre.
pub const HISTORY_KEEP_LATEST: u32 = 50;

/// Título da seção que toda categoria nova ganha.
const DEFAULT_SECTION_TITLE: &str = "Geral";
const DEFAULT_FIELD_LABEL: &str = "Descrição";
const COPY_SUFFIX: &str = " (cópia)";

pub struct Sheets {
    database: Arc<Database>,
}

impl Sheets {
    pub fn new(database: Arc<Database>) -> Self {
        Self { database }
    }

    async fn write(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin_with("BEGIN IMMEDIATE").await?)
    }

    async fn read(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin().await?)
    }

    // ------------------------------------------------------- categorias

    /// Todas as categorias, ocultas inclusive, agrupadas e na ordem.
    pub async fn categories(&self) -> CoreResult<Vec<Category>> {
        let mut tx = self.read().await?;
        store::categories(&mut tx).await
    }

    /// Cria uma categoria no fim do grupo. Sem modelo, ganha um modelo novo
    /// com o nome dela, uma seção e um campo de descrição.
    pub async fn create_category(&self, new: NewCategory) -> CoreResult<Category> {
        let name = validated_label("name", &new.name, CATEGORY_NAME_MAX_CHARS)?;
        let now = now();
        let mut tx = self.write().await?;
        let template_id = match new.template_id {
            Some(id) if new.copy_template => {
                let source = existing_template(&mut tx, &id).await?;
                copy_template(&mut tx, &source, &name, &now).await?
            }
            Some(id) => {
                existing_template(&mut tx, &id).await?;
                id
            }
            None => {
                let template_id = new_id();
                store::insert_template(&mut tx, &template_id, &name, &now).await?;
                let section_id = new_id();
                store::insert_section(
                    &mut tx,
                    &SectionWrite {
                        id: &section_id,
                        template_id: &template_id,
                        key: None,
                        title: DEFAULT_SECTION_TITLE,
                        position: 0,
                        hidden: false,
                    },
                )
                .await?;
                store::insert_field(
                    &mut tx,
                    &FieldWrite {
                        id: &new_id(),
                        section_id: &section_id,
                        key: None,
                        label: DEFAULT_FIELD_LABEL,
                        field_type: FieldType::LongText,
                        options: &FieldOptions::default(),
                        position: 0,
                    },
                )
                .await?;
                template_id
            }
        };
        let id = new_id();
        let position = position_after(store::category_ids(&mut tx, new.group).await?.len());
        store::insert_category(
            &mut tx,
            &CategoryWrite {
                id: &id,
                name: &name,
                group: new.group,
                template_id: &template_id,
                position,
                now: &now,
            },
        )
        .await?;
        let category = existing_category(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(category)
    }

    pub async fn rename_category(&self, id: &str, name: &str) -> CoreResult<Category> {
        let name = validated_label("name", name, CATEGORY_NAME_MAX_CHARS)?;
        let mut tx = self.write().await?;
        existing_category(&mut tx, id).await?;
        store::rename_category(&mut tx, id, &name, &now()).await?;
        let category = existing_category(&mut tx, id).await?;
        tx.commit().await?;
        Ok(category)
    }

    /// Oculta (ou mostra de novo) uma categoria. As fichas continuam lá.
    pub async fn set_category_hidden(&self, id: &str, hidden: bool) -> CoreResult<Category> {
        let now = now();
        let mut tx = self.write().await?;
        existing_category(&mut tx, id).await?;
        let hidden_at = hidden.then_some(now.as_str());
        store::set_category_hidden(&mut tx, id, hidden_at, &now).await?;
        let category = existing_category(&mut tx, id).await?;
        tx.commit().await?;
        Ok(category)
    }

    /// Troca o modelo das fichas novas da categoria. As fichas que já
    /// existem continuam no modelo delas.
    pub async fn set_category_template(&self, id: &str, template_id: &str) -> CoreResult<Category> {
        let mut tx = self.write().await?;
        existing_category(&mut tx, id).await?;
        existing_template(&mut tx, template_id).await?;
        store::set_category_template(&mut tx, id, template_id, &now()).await?;
        let category = existing_category(&mut tx, id).await?;
        tx.commit().await?;
        Ok(category)
    }

    /// Move a categoria para a posição `index` do grupo dela.
    pub async fn move_category(&self, id: &str, index: u32) -> CoreResult<Vec<Category>> {
        let mut tx = self.write().await?;
        let category = existing_category(&mut tx, id).await?;
        let mut order = store::category_ids(&mut tx, category.group).await?;
        order.retain(|other| other != id);
        insert_at(&mut order, id, index);
        for (position, other) in order.iter().enumerate() {
            store::set_category_position(&mut tx, other, position_after(position)).await?;
        }
        let categories = store::categories(&mut tx).await?;
        tx.commit().await?;
        Ok(categories)
    }

    /// Exclui uma categoria criada pelo autor, só se não tiver ficha nenhuma
    /// (nem na lixeira). As prontas podem ser ocultadas, não excluídas.
    pub async fn delete_category(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        let category = existing_category(&mut tx, id).await?;
        if category.built_in_key.is_some() {
            return Err(CoreError::Validation {
                field: "category",
                reason: String::from("a built-in category can be hidden, not deleted"),
            });
        }
        if store::category_entity_total(&mut tx, id).await? > 0 {
            return Err(CoreError::Validation {
                field: "category",
                reason: String::from("the category still has sheets"),
            });
        }
        store::delete_category(&mut tx, id).await?;
        let order = store::category_ids(&mut tx, category.group).await?;
        for (position, other) in order.iter().enumerate() {
            store::set_category_position(&mut tx, other, position_after(position)).await?;
        }
        tx.commit().await?;
        Ok(())
    }

    // ----------------------------------------------------------- modelos

    pub async fn templates(&self) -> CoreResult<Vec<TemplateSummary>> {
        let mut tx = self.read().await?;
        store::template_summaries(&mut tx).await
    }

    pub async fn template(&self, id: &str) -> CoreResult<Template> {
        let mut tx = self.read().await?;
        existing_template(&mut tx, id).await
    }

    /// Cria um modelo vazio ou, com `copy_from`, uma cópia de outro modelo
    /// (seções e campos atuais, com ids novos).
    pub async fn create_template(
        &self,
        name: &str,
        copy_from: Option<&str>,
    ) -> CoreResult<Template> {
        let name = validated_label("name", name, LABEL_MAX_CHARS)?;
        let mut tx = self.write().await?;
        let source = match copy_from {
            Some(source) => Some(existing_template(&mut tx, source).await?),
            None => None,
        };
        let id = match &source {
            Some(source) => copy_template(&mut tx, source, &name, &now()).await?,
            None => {
                let id = new_id();
                store::insert_template(&mut tx, &id, &name, &now()).await?;
                id
            }
        };
        let template = existing_template(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(template)
    }

    pub async fn rename_template(&self, id: &str, name: &str) -> CoreResult<Template> {
        let name = validated_label("name", name, LABEL_MAX_CHARS)?;
        let mut tx = self.write().await?;
        if !store::touch_template(&mut tx, id, Some(&name), &now()).await? {
            return Err(CoreError::not_found("template", id));
        }
        let template = existing_template(&mut tx, id).await?;
        tx.commit().await?;
        Ok(template)
    }

    /// Acrescenta uma seção no fim do modelo.
    pub async fn add_section(&self, template_id: &str, title: &str) -> CoreResult<Template> {
        let title = validated_label("title", title, LABEL_MAX_CHARS)?;
        let mut tx = self.write().await?;
        existing_template(&mut tx, template_id).await?;
        let position = position_after(store::section_ids(&mut tx, template_id).await?.len());
        store::insert_section(
            &mut tx,
            &SectionWrite {
                id: &new_id(),
                template_id,
                key: None,
                title: &title,
                position,
                hidden: false,
            },
        )
        .await?;
        self.finish_template_change(tx, template_id).await
    }

    /// Muda o título ou oculta/mostra a seção em todas as fichas do modelo.
    pub async fn update_section(
        &self,
        id: &str,
        title: Option<&str>,
        hidden: Option<bool>,
    ) -> CoreResult<Template> {
        let title = title
            .map(|title| validated_label("title", title, LABEL_MAX_CHARS))
            .transpose()?;
        let mut tx = self.write().await?;
        let section = live_section(&mut tx, id).await?;
        store::update_section(&mut tx, id, title.as_deref(), hidden).await?;
        self.finish_template_change(tx, &section.template_id).await
    }

    pub async fn move_section(&self, id: &str, index: u32) -> CoreResult<Template> {
        let mut tx = self.write().await?;
        let section = live_section(&mut tx, id).await?;
        let mut order = store::section_ids(&mut tx, &section.template_id).await?;
        order.retain(|other| other != id);
        insert_at(&mut order, id, index);
        for (position, other) in order.iter().enumerate() {
            store::set_section_position(&mut tx, other, position_after(position)).await?;
        }
        self.finish_template_change(tx, &section.template_id).await
    }

    /// Tira a seção do modelo. Os valores dos campos dela continuam nas
    /// fichas, como valores fora do modelo.
    pub async fn remove_section(&self, id: &str) -> CoreResult<Template> {
        let now = now();
        let mut tx = self.write().await?;
        let section = live_section(&mut tx, id).await?;
        store::remove_section(&mut tx, id, &now).await?;
        let order = store::section_ids(&mut tx, &section.template_id).await?;
        for (position, other) in order.iter().enumerate() {
            store::set_section_position(&mut tx, other, position_after(position)).await?;
        }
        self.finish_template_change(tx, &section.template_id).await
    }

    /// Acrescenta um campo no fim da seção.
    pub async fn add_field(&self, section_id: &str, new: NewField) -> CoreResult<Template> {
        let label = validated_label("label", &new.label, LABEL_MAX_CHARS)?;
        let options = validated_options(new.field_type, &new.options, new_id)?;
        let mut tx = self.write().await?;
        let section = live_section(&mut tx, section_id).await?;
        check_categories(&mut tx, &options).await?;
        let position = position_after(store::field_ids(&mut tx, section_id).await?.len());
        store::insert_field(
            &mut tx,
            &FieldWrite {
                id: &new_id(),
                section_id,
                key: None,
                label: &label,
                field_type: new.field_type,
                options: &options,
                position,
            },
        )
        .await?;
        self.finish_template_change(tx, &section.template_id).await
    }

    /// Muda o rótulo e as opções de um campo. O tipo não muda. Uma opção de
    /// escolha só pode sair se nenhuma ficha a usa.
    pub async fn update_field(
        &self,
        id: &str,
        label: &str,
        options: FieldOptions,
    ) -> CoreResult<Template> {
        let label = validated_label("label", label, LABEL_MAX_CHARS)?;
        let mut tx = self.write().await?;
        let field = live_field(&mut tx, id).await?;
        let options = validated_options(field.field_type, &options, new_id)?;
        check_categories(&mut tx, &options).await?;
        if matches!(field.field_type, FieldType::Choice | FieldType::MultiChoice) {
            let kept: HashSet<&str> = options.choices.iter().map(|c| c.id.as_str()).collect();
            let removed: Vec<&str> = field
                .options
                .choices
                .iter()
                .map(|choice| choice.id.as_str())
                .filter(|choice| !kept.contains(choice))
                .collect();
            if !removed.is_empty() && choice_in_use(&mut tx, id, &removed).await? {
                return Err(CoreError::Validation {
                    field: "options",
                    reason: String::from("an option still in use cannot be removed"),
                });
            }
        }
        store::update_field(&mut tx, id, &label, &options).await?;
        self.finish_template_change(tx, &field.template_id).await
    }

    /// Move o campo para a posição `index` de uma seção do mesmo modelo.
    pub async fn move_field(&self, id: &str, section_id: &str, index: u32) -> CoreResult<Template> {
        let mut tx = self.write().await?;
        let field = live_field(&mut tx, id).await?;
        let target = live_section(&mut tx, section_id).await?;
        if target.template_id != field.template_id {
            return Err(CoreError::Validation {
                field: "sectionId",
                reason: String::from("a field can only move inside its template"),
            });
        }
        let mut order = store::field_ids(&mut tx, section_id).await?;
        order.retain(|other| other != id);
        insert_at(&mut order, id, index);
        for (position, other) in order.iter().enumerate() {
            store::place_field(&mut tx, other, section_id, position_after(position)).await?;
        }
        if field.section_id != section_id {
            let rest = store::field_ids(&mut tx, &field.section_id).await?;
            for (position, other) in rest.iter().enumerate() {
                store::place_field(&mut tx, other, &field.section_id, position_after(position))
                    .await?;
            }
        }
        self.finish_template_change(tx, &field.template_id).await
    }

    /// Tira o campo do modelo; os valores continuam nas fichas.
    pub async fn remove_field(&self, id: &str) -> CoreResult<Template> {
        let now = now();
        let mut tx = self.write().await?;
        let field = live_field(&mut tx, id).await?;
        store::remove_field(&mut tx, id, &now).await?;
        let rest = store::field_ids(&mut tx, &field.section_id).await?;
        for (position, other) in rest.iter().enumerate() {
            store::place_field(&mut tx, other, &field.section_id, position_after(position)).await?;
        }
        self.finish_template_change(tx, &field.template_id).await
    }

    async fn finish_template_change(
        &self,
        mut tx: Transaction<'static, Sqlite>,
        template_id: &str,
    ) -> CoreResult<Template> {
        store::touch_template(&mut tx, template_id, None, &now()).await?;
        let template = existing_template(&mut tx, template_id).await?;
        tx.commit().await?;
        Ok(template)
    }

    // ------------------------------------------------------------ fichas

    /// Fichas da categoria fora da lixeira, por nome.
    pub async fn entities(&self, category_id: &str) -> CoreResult<Vec<EntitySummary>> {
        let mut tx = self.read().await?;
        existing_category(&mut tx, category_id).await?;
        let records = store::live_entities(&mut tx, category_id).await?;
        Ok(records.into_iter().map(EntityRecord::summary).collect())
    }

    /// Todas as fichas fora da lixeira, de todas as categorias, por nome.
    pub async fn all_entities(&self) -> CoreResult<Vec<EntitySummary>> {
        let mut tx = self.read().await?;
        let records = store::all_live_entities(&mut tx).await?;
        Ok(records.into_iter().map(EntityRecord::summary).collect())
    }

    /// Cria uma ficha com o modelo atual da categoria.
    pub async fn create_entity(&self, category_id: &str, name: &str) -> CoreResult<EntitySheet> {
        let name = validated_name(name)?;
        let mut tx = self.write().await?;
        let category = existing_category(&mut tx, category_id).await?;
        let id = new_id();
        store::insert_entity(
            &mut tx,
            &EntityWrite {
                id: &id,
                category_id,
                template_id: &category.template_id,
                name: &name,
                summary: "",
                now: &now(),
            },
        )
        .await?;
        let sheet = sheet(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(sheet)
    }

    /// A ficha inteira (também na lixeira, para a tela poder mostrá-la).
    pub async fn entity(&self, id: &str) -> CoreResult<EntitySheet> {
        let mut tx = self.read().await?;
        sheet(&mut tx, id).await
    }

    pub async fn rename_entity(&self, id: &str, name: &str) -> CoreResult<EntitySheet> {
        let name = validated_name(name)?;
        self.change_entity(id, OffsetDateTime::now_utc(), async |tx, entity, at| {
            if entity.name == name {
                return Ok(());
            }
            store::update_entity(tx, id, Some(&name), None, None, at).await?;
            let (old, new) = (
                Value::from(entity.name.as_str()),
                Value::from(name.as_str()),
            );
            record_change(tx, id, ChangeTarget::Name, None, Some(&old), Some(&new), at).await
        })
        .await
    }

    pub async fn set_summary(&self, id: &str, summary: &str) -> CoreResult<EntitySheet> {
        let summary = validated_text("summary", summary, SUMMARY_MAX_CHARS, true)?;
        self.change_entity(id, OffsetDateTime::now_utc(), async |tx, entity, at| {
            if entity.summary == summary {
                return Ok(());
            }
            store::update_entity(tx, id, None, Some(&summary), None, at).await?;
            let old = (!entity.summary.is_empty()).then(|| Value::from(entity.summary.as_str()));
            let new = (!summary.is_empty()).then(|| Value::from(summary.as_str()));
            record_change(
                tx,
                id,
                ChangeTarget::Summary,
                None,
                old.as_ref(),
                new.as_ref(),
                at,
            )
            .await
        })
        .await
    }

    pub async fn set_aliases(&self, id: &str, aliases: &[String]) -> CoreResult<EntitySheet> {
        let aliases = validated_aliases(aliases)?;
        self.change_entity(id, OffsetDateTime::now_utc(), async |tx, entity, at| {
            if entity.aliases == aliases {
                return Ok(());
            }
            store::set_aliases(tx, id, &aliases).await?;
            store::update_entity(tx, id, None, None, None, at).await?;
            let old = list_value(&entity.aliases);
            let new = list_value(&aliases);
            record_change(
                tx,
                id,
                ChangeTarget::Aliases,
                None,
                old.as_ref(),
                new.as_ref(),
                at,
            )
            .await
        })
        .await
    }

    /// Grava o valor de um campo. `null` (ou um valor vazio) retira o valor.
    pub async fn set_value(
        &self,
        id: &str,
        field_id: &str,
        value: &Value,
    ) -> CoreResult<EntitySheet> {
        self.set_value_at(id, field_id, value, OffsetDateTime::now_utc())
            .await
    }

    pub(crate) async fn set_value_at(
        &self,
        id: &str,
        field_id: &str,
        value: &Value,
        at: OffsetDateTime,
    ) -> CoreResult<EntitySheet> {
        self.change_entity(id, at, async |tx, entity, now| {
            let field = store::find_field(tx, field_id)
                .await?
                .ok_or_else(|| CoreError::not_found("field", field_id))?;
            let value = checked_value(tx, &field, entity, value).await?;
            if field.template_id != entity.template_id || field.removed {
                // Fora do modelo, um valor só pode ser apagado.
                if value.is_some() {
                    return Err(CoreError::Validation {
                        field: "fieldId",
                        reason: String::from("the field is not part of the sheet's template"),
                    });
                }
            }
            let old = store::entity_value(tx, id, field_id).await?;
            if old == value {
                return Ok(());
            }
            store::set_entity_value(tx, id, field_id, value.as_ref(), now).await?;
            store::update_entity(tx, id, None, None, None, now).await?;
            record_change(
                tx,
                id,
                ChangeTarget::Field,
                Some(field_id),
                old.as_ref(),
                value.as_ref(),
                now,
            )
            .await
        })
        .await
    }

    /// Oculta (ou mostra) uma seção só nesta ficha.
    pub async fn set_section_hidden(
        &self,
        id: &str,
        section_id: &str,
        hidden: bool,
    ) -> CoreResult<EntitySheet> {
        let mut tx = self.write().await?;
        let entity = live_entity(&mut tx, id).await?;
        let section = live_section(&mut tx, section_id).await?;
        if section.template_id != entity.template_id {
            return Err(CoreError::not_found("section", section_id));
        }
        store::set_section_hidden_in_entity(&mut tx, id, section_id, hidden).await?;
        let sheet = sheet(&mut tx, id).await?;
        tx.commit().await?;
        Ok(sheet)
    }

    /// Passa a ficha para outro modelo. Valores de campos que não estão no
    /// modelo novo ficam guardados, fora do modelo.
    pub async fn change_template(&self, id: &str, template_id: &str) -> CoreResult<EntitySheet> {
        let mut tx = self.write().await?;
        live_entity(&mut tx, id).await?;
        existing_template(&mut tx, template_id).await?;
        store::update_entity(&mut tx, id, None, None, Some(template_id), &now()).await?;
        let sheet = sheet(&mut tx, id).await?;
        tx.commit().await?;
        Ok(sheet)
    }

    /// Cria uma cópia da ficha (sem o histórico).
    pub async fn duplicate_entity(&self, id: &str) -> CoreResult<EntitySheet> {
        let now = now();
        let mut tx = self.write().await?;
        let entity = live_entity(&mut tx, id).await?;
        let name = copy_name(&entity.name);
        let copy = new_id();
        store::insert_entity(
            &mut tx,
            &EntityWrite {
                id: &copy,
                category_id: &entity.category_id,
                template_id: &entity.template_id,
                name: &name,
                summary: &entity.summary,
                now: &now,
            },
        )
        .await?;
        store::copy_entity_contents(&mut tx, id, &copy, &now).await?;
        store::set_entity_image(&mut tx, &copy, entity.image_asset_id.as_deref(), &now).await?;
        tag_store::copy_tags(&mut tx, TagTarget::Entity, id, &copy).await?;
        crate::infrastructure::timeline_store::copy_event_dates(&mut tx, id, &copy, &now).await?;
        let sheet = sheet(&mut tx, &copy).await?;
        tx.commit().await?;
        Ok(sheet)
    }

    /// Manda a ficha para a lixeira do projeto.
    pub async fn delete_entity(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        live_entity(&mut tx, id).await?;
        store::set_entity_deleted(&mut tx, id, Some(&now())).await?;
        tx.commit().await?;
        Ok(())
    }

    pub async fn trashed_entities(&self) -> CoreResult<Vec<EntitySummary>> {
        let mut tx = self.read().await?;
        let records = store::trashed_entities(&mut tx).await?;
        Ok(records.into_iter().map(EntityRecord::summary).collect())
    }

    pub async fn restore_entity(&self, id: &str) -> CoreResult<EntitySheet> {
        let mut tx = self.write().await?;
        trashed_entity(&mut tx, id).await?;
        store::set_entity_deleted(&mut tx, id, None).await?;
        let sheet = sheet(&mut tx, id).await?;
        tx.commit().await?;
        Ok(sheet)
    }

    /// Apaga de vez uma ficha da lixeira. As referências a ela em outras
    /// fichas ficam vazias.
    pub async fn purge_entity(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        trashed_entity(&mut tx, id).await?;
        store::clear_references_to(&mut tx, id).await?;
        tag_store::remove_target(&mut tx, TagTarget::Entity, id).await?;
        store::delete_entity(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }

    /// Troca as tags da ficha. Tags não entram no histórico.
    pub async fn set_tags(&self, id: &str, tags: &[String]) -> CoreResult<EntitySheet> {
        let tags = validated_tags(tags)?;
        self.change_entity(id, OffsetDateTime::now_utc(), async |tx, entity, at| {
            if entity.tags != tags {
                tag_store::set_tags(tx, TagTarget::Entity, id, &tags, at).await?;
                store::update_entity(tx, id, None, None, None, at).await?;
            }
            Ok(())
        })
        .await
    }

    /// Escolhe (ou tira, com `None`) a imagem principal da ficha: uma imagem
    /// do acervo fora da lixeira. A imagem principal não entra no histórico.
    pub async fn set_image(&self, id: &str, asset_id: Option<&str>) -> CoreResult<EntitySheet> {
        self.change_entity(id, OffsetDateTime::now_utc(), async |tx, entity, at| {
            if entity.image_asset_id.as_deref() == asset_id {
                return Ok(());
            }
            if let Some(asset_id) = asset_id {
                live_image(tx, asset_id).await?;
            }
            store::set_entity_image(tx, id, asset_id, at).await
        })
        .await
    }

    // --------------------------------------------------------- histórico

    /// Alterações da ficha, da mais recente à mais antiga.
    pub async fn history(&self, id: &str) -> CoreResult<Vec<EntityChange>> {
        let mut tx = self.read().await?;
        existing_entity(&mut tx, id).await?;
        store::entity_changes(&mut tx, id).await
    }

    /// Volta o alvo de uma alteração ao valor de antes dela. A volta também
    /// entra no histórico.
    pub async fn restore_change(&self, change_id: &str) -> CoreResult<EntitySheet> {
        let (entity_id, change) = {
            let mut tx = self.read().await?;
            store::find_change(&mut tx, change_id)
                .await?
                .ok_or_else(|| CoreError::not_found("change", change_id))?
        };
        let old = change.old_value.clone().unwrap_or(Value::Null);
        match change.target {
            ChangeTarget::Name => {
                let name = old.as_str().unwrap_or_default().to_owned();
                self.rename_entity(&entity_id, &name).await
            }
            ChangeTarget::Summary => {
                let summary = old.as_str().unwrap_or_default().to_owned();
                self.set_summary(&entity_id, &summary).await
            }
            ChangeTarget::Aliases => {
                let aliases: Vec<String> = serde_json::from_value(old).unwrap_or_default();
                self.set_aliases(&entity_id, &aliases).await
            }
            ChangeTarget::Field => {
                let field_id = change.field_id.unwrap_or_default();
                self.set_value(&entity_id, &field_id, &old).await
            }
        }
    }

    /// Roda `change` numa transação, com a ficha fora da lixeira, e devolve a
    /// ficha atualizada.
    async fn change_entity(
        &self,
        id: &str,
        at: OffsetDateTime,
        change: impl AsyncFnOnce(&mut SqliteConnection, &EntityRecord, &str) -> CoreResult<()>,
    ) -> CoreResult<EntitySheet> {
        let now = to_iso_utc(at);
        let mut tx = self.write().await?;
        let entity = live_entity(&mut tx, id).await?;
        change(&mut tx, &entity, &now).await?;
        let sheet = sheet(&mut tx, id).await?;
        tx.commit().await?;
        Ok(sheet)
    }
}

fn now() -> String {
    to_iso_utc(OffsetDateTime::now_utc())
}

fn position_after(len: usize) -> u32 {
    u32::try_from(len).unwrap_or(u32::MAX)
}

fn insert_at(order: &mut Vec<String>, id: &str, index: u32) {
    let index = usize::try_from(index)
        .unwrap_or(usize::MAX)
        .min(order.len());
    order.insert(index, id.to_owned());
}

fn copy_name(name: &str) -> String {
    let limit = crate::domain::sheet::NAME_MAX_CHARS - COPY_SUFFIX.chars().count();
    let base: String = name.chars().take(limit).collect();
    format!("{}{COPY_SUFFIX}", base.trim_end())
}

fn list_value(items: &[String]) -> Option<Value> {
    (!items.is_empty()).then(|| Value::from(items.to_vec()))
}

async fn existing_category(conn: &mut SqliteConnection, id: &str) -> CoreResult<Category> {
    store::find_category(conn, id)
        .await?
        .ok_or_else(|| CoreError::not_found("category", id))
}

/// Cópia de um modelo, com outro nome: as mesmas seções e campos (com as
/// mesmas chaves), ids novos. Os valores das fichas não vão junto.
async fn copy_template(
    tx: &mut SqliteConnection,
    source: &Template,
    name: &str,
    now: &str,
) -> CoreResult<String> {
    let id = new_id();
    store::insert_template(tx, &id, name, now).await?;
    for section in &source.sections {
        let section_id = new_id();
        store::insert_section(
            tx,
            &SectionWrite {
                id: &section_id,
                template_id: &id,
                key: section.key.as_deref(),
                title: &section.title,
                position: section.position,
                hidden: section.hidden,
            },
        )
        .await?;
        for field in &section.fields {
            store::insert_field(
                tx,
                &FieldWrite {
                    id: &new_id(),
                    section_id: &section_id,
                    key: field.key.as_deref(),
                    label: &field.label,
                    field_type: field.field_type,
                    options: &field.options,
                    position: field.position,
                },
            )
            .await?;
        }
    }
    Ok(id)
}

async fn existing_template(conn: &mut SqliteConnection, id: &str) -> CoreResult<Template> {
    store::load_template(conn, id)
        .await?
        .ok_or_else(|| CoreError::not_found("template", id))
}

async fn live_section(conn: &mut SqliteConnection, id: &str) -> CoreResult<store::SectionRecord> {
    store::find_section(conn, id)
        .await?
        .filter(|section| !section.removed)
        .ok_or_else(|| CoreError::not_found("section", id))
}

async fn live_field(conn: &mut SqliteConnection, id: &str) -> CoreResult<FieldRecord> {
    store::find_field(conn, id)
        .await?
        .filter(|field| !field.removed)
        .ok_or_else(|| CoreError::not_found("field", id))
}

async fn existing_entity(conn: &mut SqliteConnection, id: &str) -> CoreResult<EntityRecord> {
    store::find_entity(conn, id)
        .await?
        .ok_or_else(|| CoreError::not_found("entity", id))
}

async fn live_entity(conn: &mut SqliteConnection, id: &str) -> CoreResult<EntityRecord> {
    existing_entity(conn, id)
        .await
        .ok()
        .filter(|entity| entity.deleted_at.is_none())
        .ok_or_else(|| CoreError::not_found("entity", id))
}

async fn trashed_entity(conn: &mut SqliteConnection, id: &str) -> CoreResult<EntityRecord> {
    existing_entity(conn, id)
        .await
        .ok()
        .filter(|entity| entity.deleted_at.is_some())
        .ok_or_else(|| CoreError::not_found("entity", id))
}

/// As categorias citadas por um campo de referência precisam existir.
async fn check_categories(conn: &mut SqliteConnection, options: &FieldOptions) -> CoreResult<()> {
    for category in &options.categories {
        existing_category(conn, category).await?;
    }
    Ok(())
}

async fn choice_in_use(
    conn: &mut SqliteConnection,
    field_id: &str,
    removed: &[&str],
) -> CoreResult<bool> {
    let values =
        sqlx::query_scalar::<_, String>("SELECT value FROM entity_values WHERE field_id = ?1")
            .bind(field_id)
            .fetch_all(conn)
            .await?;
    Ok(values.iter().any(|text| {
        let value: Value = serde_json::from_str(text).unwrap_or(Value::Null);
        match value {
            Value::String(id) => removed.contains(&id.as_str()),
            Value::Array(items) => items
                .iter()
                .any(|item| item.as_str().is_some_and(|id| removed.contains(&id))),
            _ => false,
        }
    }))
}

/// Confere o valor pelo tipo e, para referências e imagens, no banco.
async fn checked_value(
    conn: &mut SqliteConnection,
    field: &FieldRecord,
    entity: &EntityRecord,
    value: &Value,
) -> CoreResult<Option<Value>> {
    let value = validated_value(field.field_type, &field.options, value)?;
    if field.field_type == FieldType::Date
        && let Some(date) = &value
    {
        return Ok(Some(timeline::checked_date_value(conn, date).await?));
    }
    let Some(id) = value.as_ref().and_then(Value::as_str) else {
        return Ok(value);
    };
    match field.field_type {
        FieldType::EntityRef => {
            if id == entity.id {
                return Err(CoreError::Validation {
                    field: "value",
                    reason: String::from("a sheet cannot refer to itself"),
                });
            }
            let target = live_entity(conn, id).await?;
            let categories = &field.options.categories;
            if !categories.is_empty() && !categories.contains(&target.category_id) {
                return Err(CoreError::Validation {
                    field: "value",
                    reason: String::from("the sheet is not in an accepted category"),
                });
            }
        }
        FieldType::Image => live_image(conn, id).await?,
        _ => {}
    }
    Ok(value)
}

/// Uma imagem do acervo fora da lixeira.
async fn live_image(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    match file_store::find_asset(conn, id).await? {
        Some(asset) if asset.is_live_file() && asset.summary.group == AssetGroup::Image => Ok(()),
        _ => Err(CoreError::not_found("asset", id)),
    }
}

/// Guarda a alteração no histórico, juntando-a à anterior do mesmo alvo se
/// ela tem menos de 10 minutos, e apaga o que passou do prazo.
async fn record_change(
    conn: &mut SqliteConnection,
    entity_id: &str,
    target: ChangeTarget,
    field_id: Option<&str>,
    old_value: Option<&Value>,
    new_value: Option<&Value>,
    now: &str,
) -> CoreResult<()> {
    let at = parse_iso_utc(now).unwrap_or_else(OffsetDateTime::now_utc);
    let last = store::last_change(conn, entity_id, target, field_id).await?;
    let recent = last.filter(|last| {
        parse_iso_utc(&last.changed_at)
            .is_some_and(|then| at - then < HISTORY_MERGE_WINDOW && then <= at)
    });
    match recent {
        Some(last) if last.old_value.as_ref() == new_value => {
            // Voltou ao que era antes da sequência de edições.
            store::delete_change(conn, &last.id).await?;
        }
        Some(last) => store::extend_change(conn, &last.id, new_value, now).await?,
        None => {
            store::insert_change(
                conn,
                &ChangeWrite {
                    id: &new_id(),
                    entity_id,
                    target,
                    field_id,
                    old_value,
                    new_value,
                    changed_at: now,
                },
            )
            .await?;
        }
    }
    let cutoff = to_iso_utc(at - HISTORY_KEEP_FOR);
    store::prune_changes(
        conn,
        entity_id,
        target,
        field_id,
        &cutoff,
        HISTORY_KEEP_LATEST,
    )
    .await
}

/// Monta a ficha inteira a partir do banco.
async fn sheet(conn: &mut SqliteConnection, id: &str) -> CoreResult<EntitySheet> {
    let entity = existing_entity(conn, id).await?;
    let template = existing_template(conn, &entity.template_id).await?;
    let in_template: HashSet<&str> = template
        .sections
        .iter()
        .flat_map(|section| &section.fields)
        .map(|field| field.id.as_str())
        .collect();
    let mut values = Vec::new();
    let mut outside_values = Vec::new();
    for (field_id, value) in store::entity_values(conn, id).await? {
        if in_template.contains(field_id.as_str()) {
            values.push(FieldValue { field_id, value });
        } else if let Some(field) = store::find_field(conn, &field_id).await? {
            outside_values.push(OutsideValue {
                field_id,
                label: field.label,
                field_type: field.field_type,
                value,
            });
        }
    }
    let hidden_sections = store::hidden_sections(conn, id).await?;
    Ok(EntitySheet {
        id: entity.id,
        category_id: entity.category_id,
        name: entity.name,
        summary: entity.summary,
        aliases: entity.aliases,
        image_asset_id: entity.image_asset_id,
        tags: entity.tags,
        template,
        values,
        hidden_sections,
        outside_values,
        created_at: entity.created_at,
        updated_at: entity.updated_at,
    })
}

pub(crate) mod canon;
mod relationship_map;
mod relationships;
mod scenes;
mod timeline;
mod timeline_checks;

#[cfg(test)]
mod tests;
