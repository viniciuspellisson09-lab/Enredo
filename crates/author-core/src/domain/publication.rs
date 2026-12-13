//! Edição transitória. Apenas os campos públicos do livro chegam aos formatos.
use super::manuscript::NodeKind;
use crate::error::{CoreError, CoreResult};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ChapterRange {
    pub first: String,
    pub last: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PublicationOptions {
    pub book_id: String,
    pub chapters: Option<ChapterRange>,
    pub scene_titles: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PublicationSection {
    pub id: String,
    pub kind: NodeKind,
    pub title: String,
    pub empty: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct PublicationPreview {
    pub review_id: String,
    pub text: String,
    pub sections: Vec<PublicationSection>,
    pub omitted_chapters: u32,
    pub words: u32,
    pub can_export: bool,
}

/// Texto validado do editor, com sua estrutura. O contexto de pesquisa, os
/// comentários e as informações de planejamento não fazem parte da edição.
pub(crate) struct Section {
    pub item: PublicationSection,
    pub document: Option<Value>,
}

pub(crate) struct Edition {
    pub title: Option<(String, String)>,
    pub sections: Vec<Section>,
    pub omitted: u32,
    pub words: u32,
    pub review_id: String,
}

impl Edition {
    pub(crate) fn txt(self, scene_titles: bool) -> CoreResult<PublicationPreview> {
        let mut blocks = Vec::new();
        if let Some((title, subtitle)) = self.title {
            blocks.push(if subtitle.is_empty() {
                title
            } else {
                format!("{title}\n{subtitle}")
            });
        }
        let mut sections: Vec<PublicationSection> = Vec::new();
        let mut chapter = None;
        let mut has_scene = false;
        let mut can_export = false;
        let mut chapter_number = 0;
        for section in self.sections {
            let mut item = section.item;
            match item.kind {
                NodeKind::Part => {
                    chapter = None;
                    if !item.title.is_empty() {
                        blocks.push(item.title.clone());
                    }
                }
                NodeKind::Chapter => {
                    chapter = Some(sections.len());
                    chapter_number += 1;
                    has_scene = false;
                    blocks.push(if item.title.is_empty() {
                        format!("Capítulo {chapter_number}")
                    } else {
                        item.title.clone()
                    });
                }
                NodeKind::Scene => {
                    if !item.empty
                        && let Some(index) = chapter
                    {
                        sections[index].empty = false;
                    }
                    if scene_titles && !item.title.is_empty() {
                        blocks.push(item.title.clone());
                    } else if has_scene && !item.empty {
                        blocks.push("* * *".to_owned());
                    }
                    has_scene |= !item.empty;
                }
            }
            if let Some(doc) = section.document {
                can_export |= !item.empty;
                let body = render(&doc)?;
                if !body.is_empty() {
                    blocks.push(body);
                }
            }
            // Uma parte é apenas um cabeçalho. Os avisos referem-se ao texto.
            if item.kind == NodeKind::Part {
                item.empty = false;
            }
            sections.push(item);
        }
        let mut text = blocks.join("\n\n");
        if !text.is_empty() {
            text.push('\n');
        }
        Ok(PublicationPreview {
            review_id: self.review_id,
            text,
            sections,
            omitted_chapters: self.omitted,
            words: self.words,
            can_export,
        })
    }
}

fn children(value: &Value) -> &[Value] {
    value["content"].as_array().map_or(&[], Vec::as_slice)
}

pub(crate) fn has_prose(value: &Value) -> bool {
    value["text"].as_str().is_some_and(|s| !s.trim().is_empty())
        || children(value).iter().any(has_prose)
}

// O documento já foi validado pelo mesmo esquema usado no salvamento.
// Falhar explicitamente se o editor passar a admitir outro tipo de bloco.
fn render(value: &Value) -> CoreResult<String> {
    let kind = value["type"]
        .as_str()
        .ok_or(CoreError::PublicationContent)?;
    let content = children(value);
    match kind {
        "text" => Ok(value["text"]
            .as_str()
            .ok_or(CoreError::PublicationContent)?
            .to_owned()),
        "hardBreak" => Ok("\n".into()),
        "sceneBreak" => Ok("* * *".into()),
        "paragraph" | "heading" => content.iter().map(render).collect(),
        "doc" | "listItem" | "blockquote" => {
            let body = content
                .iter()
                .map(render)
                .collect::<CoreResult<Vec<_>>>()?
                .join(if kind == "listItem" { "\n" } else { "\n\n" });
            if kind == "blockquote" {
                Ok(body
                    .split('\n')
                    .map(|s| format!("> {s}"))
                    .collect::<Vec<_>>()
                    .join("\n"))
            } else {
                Ok(body)
            }
        }
        "bulletList" | "orderedList" => {
            let start = value["attrs"]["start"].as_u64().unwrap_or(1);
            let mut lines = Vec::new();
            for (i, child) in content.iter().enumerate() {
                let bullet = if kind == "orderedList" {
                    let ordinal = start
                        .checked_add(i as u64)
                        .ok_or(CoreError::PublicationContent)?;
                    format!("{ordinal}. ")
                } else {
                    "• ".to_owned()
                };
                let indent = " ".repeat(bullet.chars().count());
                let body = render(child)?.replace('\n', &format!("\n{indent}"));
                lines.push(format!("{bullet}{body}"));
            }
            Ok(lines.join("\n"))
        }
        _ => Err(CoreError::PublicationContent),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn all_editor_blocks_keep_their_text_without_comment_metadata() {
        let source: Value = serde_json::from_str(include_str!(
            "../../tests/fixtures/editor-all-features.json"
        ))
        .unwrap();
        crate::domain::document::validate_content(&source).unwrap();
        let output = render(&source).unwrap();
        assert!(output.contains("Capítulo um\n\nUma parte"));
        assert!(output.contains("Texto com negrito"));
        assert!(output.contains("• ") && output.contains("> "));
        assert!(!output.contains("comment"));
        let nested = serde_json::json!({"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"água"}]}]});
        let list = serde_json::json!({"type":"bulletList","content":[nested]});
        let para = serde_json::json!({"type":"paragraph","content":[{"type":"text","text":"Pão"},{"type":"hardBreak"},{"type":"text","text":"café"}]});
        let item = serde_json::json!({"type":"listItem","content":[para,list]});
        let special = serde_json::json!({"type":"doc","content":[{"type":"orderedList","attrs":{"start":3},"content":[item]},{"type":"sceneBreak"}]});
        assert_eq!(
            render(&special).unwrap(),
            "3. Pão\n   café\n   • água\n\n* * *"
        );
        assert!(render(&serde_json::json!({"type":"unsupported"})).is_err());
    }
}
