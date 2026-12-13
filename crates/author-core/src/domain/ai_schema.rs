//! O esquema orienta a decodificação local. A validação de cada resposta no
//! núcleo continua obrigatória, inclusive a correspondência literal das fontes.
use super::ai_writing::WritingMode;
use serde_json::{Value, json};

fn object(properties: Value, required: &[&str]) -> Value {
    json!({"type":"object","properties":properties,"required":required,"additionalProperties":false})
}
fn array(item: Value, min: usize, max: usize) -> Value {
    json!({"type":"array","items":item,"minItems":min,"maxItems":max})
}
fn nullable(schema: Value) -> Value {
    json!({"anyOf":[schema,{"type":"null"}]})
}

pub(crate) fn schema(mode: WritingMode, count: usize) -> Option<Value> {
    use WritingMode::*;
    let text = json!({"type":"string","minLength":1});
    let source = json!({"type":"integer","enum":(1..=count).collect::<Vec<_>>()});
    let quote = object(json!({"source":source,"quote":text}), &["source", "quote"]);
    let focuses = match mode {
        Analyze | Revise | Suggest => return None,
        Continuity => {
            let proposal = object(
                json!({"source":source,"field":{"type":"integer","minimum":1},"value":text}),
                &["source", "field", "value"],
            );
            let issue = object(
                json!({"first":quote,"second":quote,"reason":text,"proposal":nullable(proposal)}),
                &["first", "second", "reason", "proposal"],
            );
            return Some(object(
                json!({"conflicts":array(issue,0,5)}),
                &["conflicts"],
            ));
        }
        Narrative => vec!["pacing", "dialogue", "conflict"],
        Character => vec!["motivation", "behavior", "development"],
        Planning => vec!["arc", "chapter", "scene"],
        Research => vec!["reference"],
    };
    let suggestion = match mode {
        Planning => text.clone(),
        Research => json!({"type":"null"}),
        _ => nullable(text.clone()),
    };
    let item = object(
        json!({"focus":{"type":"string","enum":focuses},"reading":text,
        "evidence":array(quote,1,3),"suggestion":suggestion}),
        &["focus", "reading", "evidence", "suggestion"],
    );
    Some(object(
        json!({"items":array(item,0,4),"gap":nullable(text)}),
        &["items", "gap"],
    ))
}
