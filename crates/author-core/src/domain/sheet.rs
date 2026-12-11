//! Fichas de personagens e do universo (FASE 2).
//!
//! Tudo usa o mesmo motor: uma ficha pertence a uma categoria e segue um
//! modelo, feito de seções e campos tipados. O valor de cada campo é JSON,
//! conferido aqui conforme o tipo, antes de ir para o banco.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::domain::document::validate_content;
use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};

pub const NAME_MAX_CHARS: usize = 200;
pub const SUMMARY_MAX_CHARS: usize = 2_000;
pub const LABEL_MAX_CHARS: usize = 120;
pub const CATEGORY_NAME_MAX_CHARS: usize = 80;
pub const SHORT_TEXT_MAX_CHARS: usize = 500;
pub const LIST_MAX_ITEMS: usize = 100;
pub const ALIASES_MAX: usize = 50;
pub const CHOICES_MAX: usize = 100;
/// Limites das partes de uma data (o calendário confere o resto).
pub const YEAR_LIMIT: i64 = 1_000_000_000;
pub const DATE_PART_MAX: i64 = 1_000;

/// Tipo de um campo de ficha.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum FieldType {
    /// Uma linha de texto.
    ShortText,
    /// Texto com o editor (mesmo formato do manuscrito).
    LongText,
    Number,
    Boolean,
    /// Data no calendário do projeto, guardada pelas partes.
    Date,
    /// Uma das opções do campo.
    Choice,
    /// Várias opções do campo.
    MultiChoice,
    /// Lista de textos curtos.
    TextList,
    /// Outra ficha do projeto.
    EntityRef,
    /// Imagem guardada no projeto.
    Image,
}

impl FieldType {
    pub const ALL: [Self; 10] = [
        Self::ShortText,
        Self::LongText,
        Self::Number,
        Self::Boolean,
        Self::Date,
        Self::Choice,
        Self::MultiChoice,
        Self::TextList,
        Self::EntityRef,
        Self::Image,
    ];

    pub fn as_db(self) -> &'static str {
        match self {
            Self::ShortText => "short_text",
            Self::LongText => "long_text",
            Self::Number => "number",
            Self::Boolean => "boolean",
            Self::Date => "date",
            Self::Choice => "choice",
            Self::MultiChoice => "multi_choice",
            Self::TextList => "text_list",
            Self::EntityRef => "entity_ref",
            Self::Image => "image",
        }
    }

    pub fn from_db(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_db() == value)
    }
}

/// Onde a categoria aparece.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum CategoryGroup {
    Characters,
    World,
}

impl CategoryGroup {
    pub fn as_db(self) -> &'static str {
        match self {
            Self::Characters => "characters",
            Self::World => "world",
        }
    }

    pub fn from_db(value: &str) -> Option<Self> {
        match value {
            "characters" => Some(Self::Characters),
            "world" => Some(Self::World),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Category {
    pub id: String,
    pub name: String,
    /// Chave das categorias prontas (`character`, `city`…); nula nas do autor.
    pub built_in_key: Option<String>,
    pub group: CategoryGroup,
    /// Modelo das fichas novas.
    pub template_id: String,
    pub position: u32,
    pub hidden: bool,
    /// Fichas fora da lixeira.
    pub entity_count: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NewCategory {
    pub name: String,
    pub group: CategoryGroup,
    /// Modelo a usar; sem modelo, a categoria ganha um modelo novo e curto.
    pub template_id: Option<String>,
    /// Com `template_id`: a categoria ganha uma cópia própria desse modelo,
    /// com o nome dela, em vez de dividir o mesmo modelo.
    pub copy_template: bool,
}

/// Uma opção de um campo de escolha. O id não muda quando o rótulo muda.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ChoiceOption {
    /// Vazio numa opção nova: o núcleo cria o id.
    pub id: String,
    pub label: String,
}

/// Opções de um campo. Só valem as do tipo do campo.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct FieldOptions {
    /// Escolha única ou múltipla.
    #[serde(default)]
    pub choices: Vec<ChoiceOption>,
    /// Referência a ficha: categorias aceitas (vazio = todas).
    #[serde(default)]
    pub categories: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TemplateField {
    pub id: String,
    /// Chave estável dos campos prontos (`birth_date`…); nula nos do autor.
    pub key: Option<String>,
    pub label: String,
    pub field_type: FieldType,
    pub options: FieldOptions,
    pub position: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TemplateSection {
    pub id: String,
    pub key: Option<String>,
    pub title: String,
    pub position: u32,
    /// Oculta em todas as fichas do modelo.
    pub hidden: bool,
    pub fields: Vec<TemplateField>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Template {
    pub id: String,
    pub name: String,
    pub built_in_key: Option<String>,
    pub sections: Vec<TemplateSection>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TemplateSummary {
    pub id: String,
    pub name: String,
    pub built_in_key: Option<String>,
    /// Fichas (fora da lixeira) que usam o modelo.
    pub entity_count: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NewField {
    pub label: String,
    pub field_type: FieldType,
    #[serde(default)]
    pub options: FieldOptions,
}

/// Uma ficha na lista.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EntitySummary {
    pub id: String,
    pub category_id: String,
    pub name: String,
    pub summary: String,
    pub aliases: Vec<String>,
    /// Imagem principal (um arquivo do acervo).
    pub image_asset_id: Option<String>,
    pub tags: Vec<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct FieldValue {
    pub field_id: String,
    #[cfg_attr(feature = "ts-export", ts(type = "unknown"))]
    pub value: Value,
}

/// Valor de um campo que não está mais no modelo da ficha (campo removido,
/// ou de um modelo anterior). Continua guardado até o autor apagar.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct OutsideValue {
    pub field_id: String,
    pub label: String,
    pub field_type: FieldType,
    #[cfg_attr(feature = "ts-export", ts(type = "unknown"))]
    pub value: Value,
}

/// A ficha inteira, como a tela mostra.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EntitySheet {
    pub id: String,
    pub category_id: String,
    pub name: String,
    pub summary: String,
    pub aliases: Vec<String>,
    /// Imagem principal (um arquivo do acervo).
    pub image_asset_id: Option<String>,
    pub tags: Vec<String>,
    pub template: Template,
    pub values: Vec<FieldValue>,
    /// Seções ocultas só nesta ficha.
    pub hidden_sections: Vec<String>,
    pub outside_values: Vec<OutsideValue>,
    pub created_at: String,
    pub updated_at: String,
}

/// O que mudou numa ficha.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum ChangeTarget {
    Name,
    Summary,
    Aliases,
    Field,
}

impl ChangeTarget {
    pub fn as_db(self) -> &'static str {
        match self {
            Self::Name => "name",
            Self::Summary => "summary",
            Self::Aliases => "aliases",
            Self::Field => "field",
        }
    }

    pub fn from_db(value: &str) -> Option<Self> {
        match value {
            "name" => Some(Self::Name),
            "summary" => Some(Self::Summary),
            "aliases" => Some(Self::Aliases),
            "field" => Some(Self::Field),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EntityChange {
    pub id: String,
    pub target: ChangeTarget,
    pub field_id: Option<String>,
    /// Rótulo do campo (mesmo que ele tenha saído do modelo).
    pub field_label: Option<String>,
    /// Nulo quando estava vazio.
    #[cfg_attr(feature = "ts-export", ts(type = "unknown"))]
    pub old_value: Option<Value>,
    #[cfg_attr(feature = "ts-export", ts(type = "unknown"))]
    pub new_value: Option<Value>,
    pub changed_at: String,
}

fn invalid(reason: impl Into<String>) -> CoreError {
    CoreError::Validation {
        field: "value",
        reason: reason.into(),
    }
}

pub fn validated_name(name: &str) -> CoreResult<String> {
    let name = validated_text("name", name, NAME_MAX_CHARS, false)?;
    if name.is_empty() {
        return Err(CoreError::Validation {
            field: "name",
            reason: String::from("is empty"),
        });
    }
    Ok(name)
}

pub fn validated_label(field: &'static str, label: &str, max: usize) -> CoreResult<String> {
    let label = validated_text(field, label, max, false)?;
    if label.is_empty() {
        return Err(CoreError::Validation {
            field,
            reason: String::from("is empty"),
        });
    }
    Ok(label)
}

/// Apelidos aparados, sem vazios nem repetidos (sem diferenciar maiúsculas).
pub fn validated_aliases(aliases: &[String]) -> CoreResult<Vec<String>> {
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    for alias in aliases {
        let alias = validated_text("aliases", alias, NAME_MAX_CHARS, false)?;
        if !alias.is_empty() && seen.insert(alias.to_lowercase()) {
            result.push(alias);
        }
    }
    if result.len() > ALIASES_MAX {
        return Err(CoreError::Validation {
            field: "aliases",
            reason: format!("has more than {ALIASES_MAX} aliases"),
        });
    }
    Ok(result)
}

/// Confere as opções de um campo novo ou alterado. Opções sem id ganham um
/// (`new_id`); opções de outros tipos são descartadas.
pub fn validated_options(
    field_type: FieldType,
    options: &FieldOptions,
    mut new_id: impl FnMut() -> String,
) -> CoreResult<FieldOptions> {
    match field_type {
        FieldType::Choice | FieldType::MultiChoice => {
            if options.choices.is_empty() {
                return Err(CoreError::Validation {
                    field: "options",
                    reason: String::from("a choice field needs at least one option"),
                });
            }
            if options.choices.len() > CHOICES_MAX {
                return Err(CoreError::Validation {
                    field: "options",
                    reason: format!("has more than {CHOICES_MAX} options"),
                });
            }
            let mut ids = HashSet::new();
            let mut choices = Vec::new();
            for choice in &options.choices {
                let label = validated_label("options", &choice.label, LABEL_MAX_CHARS)?;
                let id = if choice.id.is_empty() {
                    new_id()
                } else {
                    validated_label("options", &choice.id, 64)?
                };
                if !ids.insert(id.clone()) {
                    return Err(CoreError::Validation {
                        field: "options",
                        reason: format!("option `{id}` appears twice"),
                    });
                }
                choices.push(ChoiceOption { id, label });
            }
            Ok(FieldOptions {
                choices,
                categories: Vec::new(),
            })
        }
        FieldType::EntityRef => {
            let mut categories = Vec::new();
            for category in &options.categories {
                if !categories.contains(category) {
                    categories.push(validated_label("options", category, 64)?);
                }
            }
            Ok(FieldOptions {
                choices: Vec::new(),
                categories,
            })
        }
        _ => Ok(FieldOptions::default()),
    }
}

/// Uma data guardada pelas partes. Cada parte exige a anterior: dia exige
/// mês, hora exige dia.
fn validate_date(value: &Value) -> CoreResult<()> {
    let Value::Object(map) = value else {
        return Err(invalid("a date must be an object"));
    };
    for key in map.keys() {
        if !matches!(
            key.as_str(),
            "calendarId" | "era" | "year" | "month" | "day" | "hour" | "minute"
        ) {
            return Err(invalid(format!("unknown date part `{key}`")));
        }
    }
    let part = |key: &str, min: i64, max: i64| -> CoreResult<Option<i64>> {
        match map.get(key) {
            None | Some(Value::Null) => Ok(None),
            Some(value) => {
                let number = value
                    .as_i64()
                    .ok_or_else(|| invalid(format!("date part `{key}` must be an integer")))?;
                if !(min..=max).contains(&number) {
                    return Err(invalid(format!("date part `{key}` is out of range")));
                }
                Ok(Some(number))
            }
        }
    };
    let year = part("year", -YEAR_LIMIT, YEAR_LIMIT)?;
    let month = part("month", 1, DATE_PART_MAX)?;
    let day = part("day", 1, DATE_PART_MAX)?;
    let hour = part("hour", 0, DATE_PART_MAX)?;
    let minute = part("minute", 0, 59)?;
    if year.is_none() {
        return Err(invalid("a date needs a year"));
    }
    if (day.is_some() && month.is_none())
        || (hour.is_some() && day.is_none())
        || (minute.is_some() && hour.is_none())
    {
        return Err(invalid("a date part is missing"));
    }
    for key in ["calendarId", "era"] {
        match map.get(key) {
            None | Some(Value::Null) => {}
            Some(Value::String(text)) if !text.is_empty() && text.len() <= 64 => {}
            Some(_) => return Err(invalid(format!("date part `{key}` must be a short text"))),
        }
    }
    Ok(())
}

fn choice_ids(options: &FieldOptions) -> HashSet<&str> {
    options
        .choices
        .iter()
        .map(|choice| choice.id.as_str())
        .collect()
}

/// Confere um valor conforme o tipo do campo e devolve como será guardado.
/// `None` significa vazio: o valor é retirado da ficha.
///
/// Referências a fichas e imagens são conferidas aqui só pela forma; se a
/// ficha ou a imagem existe é conferido no banco.
pub fn validated_value(
    field_type: FieldType,
    options: &FieldOptions,
    value: &Value,
) -> CoreResult<Option<Value>> {
    if value.is_null() {
        return Ok(None);
    }
    let result = match field_type {
        FieldType::ShortText => {
            let text = value.as_str().ok_or_else(|| invalid("must be a text"))?;
            let text = validated_text("value", text, SHORT_TEXT_MAX_CHARS, false)?;
            (!text.is_empty()).then_some(Value::String(text))
        }
        FieldType::LongText => {
            let valid = validate_content(value)?;
            (valid.char_count > 0).then(|| value.clone())
        }
        FieldType::Number => {
            let number = value.as_f64().ok_or_else(|| invalid("must be a number"))?;
            if !number.is_finite() {
                return Err(invalid("must be a finite number"));
            }
            Some(value.clone())
        }
        FieldType::Boolean => {
            value
                .as_bool()
                .ok_or_else(|| invalid("must be true or false"))?;
            Some(value.clone())
        }
        FieldType::Date => {
            validate_date(value)?;
            Some(value.clone())
        }
        FieldType::Choice => {
            let id = value
                .as_str()
                .ok_or_else(|| invalid("must be an option id"))?;
            if !choice_ids(options).contains(id) {
                return Err(invalid(format!("`{id}` is not an option of this field")));
            }
            Some(value.clone())
        }
        FieldType::MultiChoice => {
            let items = value.as_array().ok_or_else(|| invalid("must be a list"))?;
            let known = choice_ids(options);
            let mut seen = HashSet::new();
            for item in items {
                let id = item
                    .as_str()
                    .ok_or_else(|| invalid("must list option ids"))?;
                if !known.contains(id) {
                    return Err(invalid(format!("`{id}` is not an option of this field")));
                }
                if !seen.insert(id) {
                    return Err(invalid(format!("`{id}` appears twice")));
                }
            }
            (!items.is_empty()).then(|| value.clone())
        }
        FieldType::TextList => {
            let items = value.as_array().ok_or_else(|| invalid("must be a list"))?;
            if items.len() > LIST_MAX_ITEMS {
                return Err(invalid(format!("has more than {LIST_MAX_ITEMS} items")));
            }
            let mut texts = Vec::new();
            for item in items {
                let text = item.as_str().ok_or_else(|| invalid("must list texts"))?;
                let text = validated_text("value", text, SHORT_TEXT_MAX_CHARS, false)?;
                if !text.is_empty() {
                    texts.push(Value::String(text));
                }
            }
            (!texts.is_empty()).then_some(Value::Array(texts))
        }
        FieldType::EntityRef | FieldType::Image => {
            let id = value.as_str().ok_or_else(|| invalid("must be an id"))?;
            if id.is_empty() || id.len() > 64 {
                return Err(invalid("must be an id"));
            }
            Some(value.clone())
        }
    };
    Ok(result)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn options(choices: &[(&str, &str)]) -> FieldOptions {
        FieldOptions {
            choices: choices
                .iter()
                .map(|(id, label)| ChoiceOption {
                    id: (*id).to_owned(),
                    label: (*label).to_owned(),
                })
                .collect(),
            categories: Vec::new(),
        }
    }

    fn check(field_type: FieldType, value: Value) -> CoreResult<Option<Value>> {
        validated_value(field_type, &options(&[("a", "A"), ("b", "B")]), &value)
    }

    #[test]
    fn empty_values_are_cleared() {
        for (field_type, value) in [
            (FieldType::ShortText, json!("   ")),
            (FieldType::TextList, json!(["", "  "])),
            (FieldType::MultiChoice, json!([])),
            (
                FieldType::LongText,
                json!({ "type": "doc", "content": [{ "type": "paragraph" }] }),
            ),
            (FieldType::Number, Value::Null),
        ] {
            assert_eq!(check(field_type, value).unwrap(), None, "{field_type:?}");
        }
    }

    #[test]
    fn values_are_checked_by_type() {
        assert_eq!(
            check(FieldType::ShortText, json!("  Inês ")).unwrap(),
            Some(json!("Inês"))
        );
        assert!(check(FieldType::ShortText, json!("duas\nlinhas")).is_err());
        assert!(check(FieldType::ShortText, json!(12)).is_err());
        assert!(check(FieldType::Number, json!("12")).is_err());
        assert_eq!(
            check(FieldType::Number, json!(1.5)).unwrap(),
            Some(json!(1.5))
        );
        assert!(check(FieldType::Boolean, json!(1)).is_err());
        assert_eq!(
            check(FieldType::Choice, json!("b")).unwrap(),
            Some(json!("b"))
        );
        assert!(check(FieldType::Choice, json!("z")).is_err());
        assert!(check(FieldType::MultiChoice, json!(["a", "a"])).is_err());
        assert_eq!(
            check(FieldType::TextList, json!([" um ", "", "dois"])).unwrap(),
            Some(json!(["um", "dois"]))
        );
        assert!(check(FieldType::EntityRef, json!("")).is_err());
        assert!(
            check(
                FieldType::LongText,
                json!({ "type": "doc", "content": [{ "type": "image" }] })
            )
            .is_err()
        );
    }

    #[test]
    fn dates_are_stored_by_parts_and_each_part_needs_the_previous() {
        assert!(
            check(
                FieldType::Date,
                json!({ "year": 302, "month": 3, "day": 5 })
            )
            .is_ok()
        );
        assert!(check(FieldType::Date, json!({ "year": -40, "era": "antiga" })).is_ok());
        assert!(check(FieldType::Date, json!({ "month": 3 })).is_err());
        assert!(check(FieldType::Date, json!({ "year": 1, "day": 3 })).is_err());
        assert!(check(FieldType::Date, json!({ "year": 1, "month": 0 })).is_err());
        assert!(check(FieldType::Date, json!({ "year": 1, "week": 2 })).is_err());
        assert!(check(FieldType::Date, json!("302-03-05")).is_err());
    }

    #[test]
    fn choice_options_get_ids_and_must_be_unique() {
        let mut next = 0;
        let checked = validated_options(
            FieldType::Choice,
            &options(&[("", "Alta"), ("keep", "Baixa")]),
            || {
                next += 1;
                format!("new-{next}")
            },
        )
        .unwrap();
        assert_eq!(checked.choices[0].id, "new-1");
        assert_eq!(checked.choices[1].id, "keep");
        assert!(
            validated_options(FieldType::Choice, &FieldOptions::default(), String::new).is_err()
        );
        assert!(
            validated_options(
                FieldType::MultiChoice,
                &options(&[("x", "Um"), ("x", "Dois")]),
                String::new
            )
            .is_err()
        );
        // Opções de outro tipo são descartadas.
        assert_eq!(
            validated_options(FieldType::Number, &options(&[("x", "Um")]), String::new).unwrap(),
            FieldOptions::default()
        );
    }

    #[test]
    fn aliases_are_trimmed_and_deduplicated() {
        let aliases = validated_aliases(&[
            String::from(" Nena "),
            String::from("nena"),
            String::new(),
            String::from("Inês Maria"),
        ])
        .unwrap();
        assert_eq!(aliases, ["Nena", "Inês Maria"]);
    }
}
