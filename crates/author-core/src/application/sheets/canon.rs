//! Classificação e decisões de continuidade dentro da transação do projeto ativo.
use super::{
    ChangeTarget, ChangeWrite, EntityRecord, FieldType, SqliteConnection, Value, checked_value,
    live_entity, live_field, new_id, now, sheet, store,
};
use crate::domain::ai_writing::{AiTurn, WritingMode};
use crate::domain::calendar::{Calendar, DateParts};
use crate::domain::canon::{CanonFact, CanonLabel, CanonStatus, status};
use crate::domain::project_search::SearchTarget;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::{canon_store as canon, search_store::value_text};
use crate::infrastructure::{relationship_store, timeline_store};

pub(crate) async fn classify(
    conn: &mut SqliteConnection,
    id: &str,
    target: &str,
    label: Option<CanonStatus>,
) -> CoreResult<Vec<CanonLabel>> {
    let entity = live_entity(conn, id).await?;
    let special = matches!(target, "eventStart" | "eventEnd")
        && relationship_store::is_live_event(conn, id).await?;
    if !special
        && !matches!(target, "" | "summary")
        && live_field(conn, target).await?.template_id != entity.template_id
    {
        return Err(CoreError::not_found("field", target));
    }
    canon::set(conn, id, target, label).await?;
    canon::labels(conn, id).await
}

pub(crate) async fn labels(conn: &mut SqliteConnection, id: &str) -> CoreResult<Vec<CanonLabel>> {
    live_entity(conn, id).await?;
    canon::labels(conn, id).await
}

fn display_date(calendars: &[Calendar], date: &DateParts) -> String {
    let Some(calendar) = super::timeline::calendar_of(calendars, date) else {
        return String::new();
    };
    let mut parts = Vec::new();
    if let Some(day) = date.day {
        parts.push(day.to_string());
    }
    if let Some(month) = date
        .month
        .and_then(|m| calendar.months.get(m.checked_sub(1)? as usize))
    {
        parts.push(month.name.clone());
    }
    parts.push(date.year.to_string());
    let mut text = parts.join(" de ");
    if let Some(era) = calendar
        .eras
        .iter()
        .find(|e| Some(&e.id) == date.era.as_ref())
    {
        text.push_str(&format!(" {}", era.name));
    }
    if let Some(hour) = date.hour {
        text.push_str(&format!(", {hour}h"));
        if let Some(minute) = date.minute {
            text.push_str(&format!("{minute:02}"));
        }
    }
    format!("{text} ({})", calendar.name)
}

// Só documentos que fazem a ida e volta sem perder marcas ou estrutura
// podem ser substituídos por uma proposta em texto simples.
fn paragraphs(text: &str) -> Value {
    use serde_json::json;
    let content: Vec<_> = text
        .split('\n')
        .map(|line| {
            if line.is_empty() {
                json!({"type":"paragraph"})
            } else {
                json!({"type":"paragraph","content":[{"type":"text","text":line}]})
            }
        })
        .collect();
    json!({"type":"doc","content":content})
}

/// O início de cada campo editável recebe um número C local à ficha.
/// A posição final permite excluir da proposta qualquer valor cortado.
pub(crate) struct CanonSource {
    pub body: String,
    pub facts: Vec<(usize, CanonFact)>,
}

pub(crate) async fn context(
    conn: &mut SqliteConnection,
    id: &str,
    drafts: bool,
    focus: Option<&str>,
    calendars: &mut Option<Vec<Calendar>>,
) -> CoreResult<Option<CanonSource>> {
    let labels = canon::labels(conn, id).await?;
    let entity = sheet(conn, id).await?;
    let default = status(&labels, "");
    let mut fields = Vec::new();
    let mut add = |target: &str, label: &str, value: String, editable: Option<FieldType>| {
        let current = status(&labels, target);
        if current.permitted(drafts) && !value.trim().is_empty() {
            fields.push((
                editable.is_some(),
                CanonFact {
                    document: editable == Some(FieldType::LongText),
                    target: target.into(),
                    label: label.into(),
                    value,
                    status: current,
                },
            ));
        }
    };
    let (start, end) = timeline_store::event_dates(conn, id).await?;
    if calendars.is_none()
        && (start.is_some()
            || end.is_some()
            || entity
                .template
                .sections
                .iter()
                .flat_map(|s| &s.fields)
                .any(|f| {
                    f.field_type == FieldType::Date
                        && entity.values.iter().any(|v| v.field_id == f.id)
                }))
    {
        *calendars = Some(timeline_store::calendars(conn).await?);
    }
    let calendars = calendars.as_deref().unwrap_or_default();
    for (target, label, date) in [("eventStart", "Início", start), ("eventEnd", "Fim", end)] {
        if let Some(date) = date {
            add(target, label, display_date(calendars, &date), None);
        }
    }
    add(
        "summary",
        "Resumo",
        entity.summary,
        Some(FieldType::ShortText),
    );
    add("", "Apelidos", entity.aliases.join(", "), None);
    add("", "Tags", entity.tags.join(", "), None);
    for field in entity
        .template
        .sections
        .iter()
        .flat_map(|section| &section.fields)
    {
        let Some(item) = entity.values.iter().find(|v| v.field_id == field.id) else {
            continue;
        };
        let text = match field.field_type {
            FieldType::Date => DateParts::from_value(&item.value)
                .map(|date| display_date(calendars, &date))
                .unwrap_or_default(),
            FieldType::Boolean => {
                if item.value.as_bool() == Some(true) {
                    "Sim".into()
                } else {
                    "Não".into()
                }
            }
            _ => value_text(field.field_type, &field.options, &item.value),
        };
        let editable = match field.field_type {
            FieldType::ShortText => Some(FieldType::ShortText),
            FieldType::LongText if text.len() <= 1440 && paragraphs(&text) == item.value => {
                Some(FieldType::LongText)
            }
            _ => None,
        };
        add(&field.id, &field.label, text, editable);
    }
    if !default.permitted(drafts) && fields.is_empty() {
        return Ok(None);
    }
    fields.sort_by_key(|(_, fact)| {
        (
            !focus.is_some_and(|word| fact.value.contains(word)),
            fact.status != CanonStatus::Canon,
        )
    });
    let mut body = if default.permitted(drafts) {
        format!("Ficha · {}", default.label())
    } else {
        "Campos com classificação própria".into()
    };
    let mut facts = Vec::new();
    for (editable, fact) in fields {
        let code = if editable {
            format!("C{} · ", facts.len() + 1)
        } else {
            String::new()
        };
        body.push_str(&format!(
            "\n{code}{} · {} — {}",
            fact.label,
            fact.status.label(),
            fact.value
        ));
        if editable {
            facts.push((body.len(), fact));
        }
    }
    Ok(Some(CanonSource { body, facts }))
}

async fn apply(
    conn: &mut SqliteConnection,
    entity: &EntityRecord,
    fact: &CanonFact,
    value: &str,
    at: &str,
) -> CoreResult<()> {
    let id = &entity.id;
    let field = &fact.target;
    if status(&canon::labels(conn, id).await?, field) != fact.status || !fact.status.permitted(true)
    {
        return Err(CoreError::CanonChanged);
    }
    let (old, next, kind) = if fact.document {
        (
            paragraphs(&fact.value),
            paragraphs(value),
            FieldType::LongText,
        )
    } else {
        (
            Value::from(fact.value.as_str()),
            Value::from(value),
            FieldType::ShortText,
        )
    };
    let (target, field_id) = if field == "summary" {
        if fact.document || entity.summary != fact.value {
            return Err(CoreError::CanonChanged);
        }
        store::update_entity(conn, id, None, Some(value), None, at).await?;
        (ChangeTarget::Summary, None)
    } else {
        let record = live_field(conn, field).await?;
        if record.template_id != entity.template_id
            || record.label != fact.label
            || record.field_type != kind
            || store::entity_value(conn, id, field).await?.as_ref() != Some(&old)
            || checked_value(conn, &record, entity, &next).await?.as_ref() != Some(&next)
        {
            return Err(CoreError::CanonChanged);
        }
        store::set_entity_value(conn, id, field, Some(&next), at).await?;
        store::update_entity(conn, id, None, None, None, at).await?;
        (ChangeTarget::Field, Some(field.as_str()))
    };
    // Não fundir a aprovação com a edição manual anterior. O histórico deve
    // conseguir restaurar exatamente o valor exibido durante a revisão.
    store::insert_change(
        conn,
        &ChangeWrite {
            id: &new_id(),
            entity_id: id,
            target,
            field_id,
            old_value: Some(&old),
            new_value: Some(&next),
            changed_at: at,
        },
    )
    .await
}

pub(crate) async fn decide(
    conn: &mut SqliteConnection,
    turn_id: &str,
    index: u32,
    accept: bool,
) -> CoreResult<AiTurn> {
    let mut turn = canon::turn(conn, turn_id).await?;
    let issue = turn
        .issues
        .get_mut(index as usize)
        .ok_or(CoreError::CanonChanged)?;
    if turn.mode != WritingMode::Continuity || turn.id != turn_id || issue.accepted.is_some() {
        return Err(CoreError::CanonChanged);
    }
    let at = now();
    if accept {
        if !issue.finding.valid(&turn.sources) {
            return Err(CoreError::CanonChanged);
        }
        let proposal = issue
            .finding
            .proposal
            .as_ref()
            .ok_or(CoreError::CanonChanged)?;
        let (source, fact) = proposal
            .target(&turn.sources)
            .ok_or(CoreError::CanonChanged)?;
        let SearchTarget::Entity { entity_id, .. } = &source.hit.target else {
            return Err(CoreError::CanonChanged);
        };
        let entity = live_entity(conn, entity_id).await?;
        if source.hit.title != entity.name {
            return Err(CoreError::CanonChanged);
        }
        apply(conn, &entity, fact, &proposal.value, &at).await?;
    }
    issue.accepted = Some(accept);
    issue.decided_at = Some(at);
    canon::save_decision(conn, turn_id, &turn).await?;
    Ok(turn)
}
