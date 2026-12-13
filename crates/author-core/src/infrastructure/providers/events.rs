//! Uma resposta só fica completa após o terminador específico do serviço.
use super::*;

#[derive(Default)]
pub(super) struct Stream {
    pub done: bool,
    pub route: Option<String>,
    pub tokens: Option<u32>,
    stopped: bool,
}

impl Stream {
    fn usage(&mut self, count: &Value) {
        if let Some(n) = count.as_u64().and_then(|n| u32::try_from(n).ok()) {
            self.tokens = Some(n);
        }
    }
    fn route(&mut self, id: &Value) {
        if let Some(name) = id.as_str() {
            self.route = Some(name.to_owned());
        }
    }

    pub(super) fn read(
        &mut self,
        kind: ProviderKind,
        line: &[u8],
        emit: &mut impl FnMut(&str) -> Result<()>,
    ) -> Result<()> {
        let line = line.trim_ascii();
        if self.done || line.is_empty() {
            return Ok(());
        }
        let data = if kind == Ollama {
            line
        } else if let Some(data) = line.strip_prefix(b"data:") {
            data.trim_ascii()
        } else {
            return Ok(());
        };
        let v: Value = serde_json::from_slice(data).map_err(|_| ErrorCode::AiResponse)?;
        if let Some(error) = v.get("error") {
            return Err(
                match error["type"].as_str().or_else(|| error["code"].as_str()) {
                    Some("rate_limit_error" | "rate_limit_exceeded" | "insufficient_quota") => {
                        ErrorCode::AiQuota
                    }
                    _ if error["code"] == 429 => ErrorCode::AiQuota,
                    _ => ErrorCode::AiResponse,
                },
            );
        }
        let event = v["type"].as_str().unwrap_or_default();
        match kind {
            Ollama => {
                self.route(&v["model"]);
                if let Some(text) = v["message"]["content"].as_str() {
                    emit(text)?;
                }
                if v["done"] == true {
                    if v["done_reason"] != "stop" {
                        return Err(ErrorCode::AiResponse);
                    }
                    self.usage(&v["eval_count"]);
                    self.done = true;
                }
            }
            OpenAi => match event {
                "response.output_text.delta" => {
                    emit(v["delta"].as_str().ok_or(ErrorCode::AiResponse)?)?
                }
                "response.completed" if v["response"]["status"] == "completed" => {
                    self.route(&v["response"]["model"]);
                    self.usage(&v["response"]["usage"]["output_tokens"]);
                    self.done = true;
                }
                "response.failed" | "response.incomplete" | "response.refusal.delta" | "error" => {
                    return Err(ErrorCode::AiResponse);
                }
                _ => {}
            },
            Anthropic => match event {
                "message_start" => self.route(&v["message"]["model"]),
                "content_block_delta" if v["delta"]["type"] == "text_delta" => {
                    emit(v["delta"]["text"].as_str().ok_or(ErrorCode::AiResponse)?)?
                }
                "message_delta" => {
                    if v["delta"]["stop_reason"] != "end_turn" {
                        return Err(ErrorCode::AiResponse);
                    }
                    self.stopped = true;
                    self.usage(&v["usage"]["output_tokens"]);
                }
                "message_stop" if self.stopped => self.done = true,
                "message_stop" | "error" => return Err(ErrorCode::AiResponse),
                _ => {}
            },
            Gemini => {
                self.route(&v["modelVersion"]);
                self.usage(&v["usageMetadata"]["candidatesTokenCount"]);
                if !v["promptFeedback"]["blockReason"].is_null() {
                    return Err(ErrorCode::AiResponse);
                }
                let candidate = &v["candidates"][0];
                if let Some(parts) = candidate["content"]["parts"].as_array() {
                    for part in parts {
                        if part["thought"] != true
                            && let Some(text) = part["text"].as_str()
                        {
                            emit(text)?;
                        }
                    }
                }
                if let Some(reason) = candidate["finishReason"].as_str() {
                    if reason != "STOP" {
                        return Err(ErrorCode::AiResponse);
                    }
                    self.done = true;
                }
            }
            FreeLlmApi => return Err(ErrorCode::AiModel),
        }
        Ok(())
    }
}
