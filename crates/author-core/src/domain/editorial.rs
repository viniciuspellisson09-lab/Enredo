//! Leituras literárias são somente consultivas. Os números de fonte pertencem
//! a uma única revisão e cada citação precisa existir no recorte enviado.
use crate::ErrorCode;
use crate::domain::ai_context::ContextSource;
use crate::domain::ai_writing::{WritingMode, json_body};
use crate::domain::canon::Evidence;
use crate::domain::text::validated_text;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum EditorialFocus {
    Pacing,
    Dialogue,
    Conflict,
    Motivation,
    Behavior,
    Development,
    Arc,
    Chapter,
    Scene,
    Reference,
}

impl EditorialFocus {
    fn mode(self) -> WritingMode {
        match self {
            Self::Pacing | Self::Dialogue | Self::Conflict => WritingMode::Narrative,
            Self::Motivation | Self::Behavior | Self::Development => WritingMode::Character,
            Self::Arc | Self::Chapter | Self::Scene => WritingMode::Planning,
            Self::Reference => WritingMode::Research,
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EditorialItem {
    pub focus: EditorialFocus,
    pub reading: String,
    pub suggestion: Option<String>,
    pub evidence: Vec<Evidence>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct EditorialReport {
    pub items: Vec<EditorialItem>,
    pub gap: Option<String>,
}

impl WritingMode {
    pub(crate) fn editorial_task(self) -> Option<&'static str> {
        Some(match self {
            Self::Narrative => {
                "Analista narrativo. Examine o efeito do ritmo (pacing), das falas e do subtexto (dialogue) e do conflito entre personagens (conflict). Localize mudanças concretas. Se sugerir ajustes, preserve a voz e não reescreva a cena."
            }
            Self::Character => {
                "Consultor de personagens. Relacione desejos, receios e motivações (motivation) às escolhas observáveis (behavior) e ao desenvolvimento (development). Marque interpretações como hipóteses. Sugira como testar uma motivação em cena sem criar fatos na ficha."
            }
            Self::Planning => {
                "Planejador. Identifique a função dramática e o encadeamento de cenas (scene), capítulos (chapter) e arcos (arc). Para cada leitura, preencha suggestion com um ajuste concreto de ordem, preparação ou consequência e seu efeito. Preserve os fatos. Não afirme ter alterado o plano."
            }
            Self::Research => {
                "Pesquisador. Responda à pergunta só com referências internas (reference) dos recortes atuais. Agrupe trechos complementares e aponte divergências e incertezas. Não use a web, conhecimento externo ou o histórico como fonte. Não invente fatos. Use suggestion nulo."
            }
            Self::Analyze | Self::Revise | Self::Suggest | Self::Continuity => return None,
        })
    }
}

/// O exemplo precisa ser válido para o modo pedido. Em planejamento, por
/// exemplo, toda observação deve vir acompanhada de uma alternativa.
pub(crate) fn format_for(mode: WritingMode) -> String {
    let (focus, suggestion) = match mode {
        WritingMode::Narrative => ("pacing", None),
        WritingMode::Character => ("motivation", None),
        WritingMode::Planning => ("arc", Some("ajuste e efeito esperado")),
        WritingMode::Research => ("reference", None),
        _ => return String::new(),
    };
    let example = serde_json::json!({
        "items": [{
            "focus":focus, "reading":"leitura", "suggestion":suggestion,
            "evidence":[{"source":1,"quote":"trecho exato"}]
        }],
        "gap":null
    });
    format!(
        "Responda em PT-BR, só JSON. Exemplo {example}. Priorize um ou dois itens concisos, no máximo quatro. Evite repetições. Em focus use um dos códigos entre parênteses na tarefa. Por item, reading até 500 caracteres, suggestion até 400 ou null conforme a tarefa e 1 a 3 citações literais de até 240 caracteres do campo trecho. source é o número de F. Não escreva [F1] no texto. Se faltar evidência, explique o que falta em gap (até 400 caracteres). Sem apoio algum, devolva items vazio e gap preenchido."
    )
}

fn prose(value: &str, max: usize) -> bool {
    !value.trim().is_empty()
        && value.chars().count() <= max
        && validated_text("editorial", value, max, true).is_ok()
        && !value
            .split("[F")
            .skip(1)
            .any(|s| s.starts_with(|c: char| c.is_ascii_digit()))
}

impl EditorialItem {
    fn valid(&self, mode: WritingMode, sources: &[ContextSource]) -> bool {
        self.focus.mode() == mode
            && prose(&self.reading, 500)
            && self.suggestion.as_deref().is_none_or(|s| prose(s, 400))
            && !(mode == WritingMode::Research && self.suggestion.is_some())
            && !(mode == WritingMode::Planning && self.suggestion.is_none())
            && (1..=3).contains(&self.evidence.len())
            && self.evidence.iter().enumerate().all(|(i, e)| {
                e.valid(sources, 240)
                    && !self.evidence[..i]
                        .iter()
                        .any(|previous| previous.source == e.source && previous.quote == e.quote)
            })
    }
}

impl EditorialReport {
    pub(crate) fn parse(
        raw: &str,
        mode: WritingMode,
        sources: &[ContextSource],
    ) -> Result<Self, ErrorCode> {
        let report: Self =
            serde_json::from_str(json_body(raw)).map_err(|_| ErrorCode::AiResponse)?;
        if mode.editorial_task().is_none()
            || report.items.len() > 4
            || (report.items.is_empty() && report.gap.is_none())
            || report.gap.as_deref().is_some_and(|s| !prose(s, 400))
            || report.items.iter().any(|item| !item.valid(mode, sources))
        {
            return Err(ErrorCode::AiResponse);
        }
        Ok(report)
    }

    /// Texto exibido na prévia de reenvio. A troca anterior não inclui as
    /// citações nem os identificadores que podem mudar entre revisões.
    pub(crate) fn summary(&self) -> String {
        let mut lines = Vec::new();
        for item in &self.items {
            lines.push(item.reading.clone());
            if let Some(suggestion) = &item.suggestion {
                lines.push(format!("Sugestão — {suggestion}"));
            }
        }
        if let Some(gap) = &self.gap {
            lines.push(format!("A confirmar — {gap}"));
        }
        lines.join("\n")
    }
}
