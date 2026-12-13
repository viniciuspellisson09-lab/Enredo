//! FreeLLMAPI Desktop. O destino nunca vem da janela.
use crate::ErrorCode;
use crate::domain::ai::{AIProvider, AiTest, Prompt, TEST_PROMPT, is_flash_lite};
use reqwest::{Client, Response, redirect::Policy};
use serde::Deserialize;
use serde_json::{Value, json};
use std::time::{Duration, Instant};

pub const DESKTOP_URL: &str = crate::domain::ai::ProviderKind::FreeLlmApi.endpoint();
pub(super) const MAX_CATALOG: usize = 4 * 1024 * 1024;
pub(super) const MAX_STREAM: usize = 512 * 1024;

pub struct FreeLlmApi {
    client: Client,
    base: String,
    key: String,
}

pub(super) fn network(error: reqwest::Error) -> ErrorCode {
    if error.is_timeout() {
        ErrorCode::AiTimeout
    } else {
        ErrorCode::AiUnavailable
    }
}

pub(super) fn check(response: Response) -> Result<Response, ErrorCode> {
    match response.status().as_u16() {
        200 => Ok(response),
        401 | 403 => Err(ErrorCode::AiAuthentication),
        402 | 429 => Err(ErrorCode::AiQuota),
        408 | 504 => Err(ErrorCode::AiTimeout),
        400 | 404 | 422 => Err(ErrorCode::AiModel),
        _ => Err(ErrorCode::AiUnavailable),
    }
}

impl FreeLlmApi {
    /// Só para o WebDriver, com seu próprio cofre e uma credencial sintética.
    #[cfg(debug_assertions)]
    pub fn for_e2e(key: String, port: u16) -> Result<Self, ErrorCode> {
        if key != "freellmapi-enredo-e2e" {
            return Err(ErrorCode::AiAuthentication);
        }
        let mut api = Self::new(key)?;
        api.base = format!("http://127.0.0.1:{port}/v1");
        Ok(api)
    }

    pub fn new(key: String) -> Result<Self, ErrorCode> {
        if key.is_empty() || key.len() > 1024 || !key.bytes().all(|b| b.is_ascii_graphic()) {
            return Err(ErrorCode::AiAuthentication);
        }
        let client = Client::builder()
            .redirect(Policy::none())
            .no_proxy()
            .connect_timeout(Duration::from_secs(3))
            .timeout(Duration::from_secs(40))
            .build()
            .map_err(network)?;
        Ok(Self {
            client,
            base: DESKTOP_URL.to_owned(),
            key,
        })
    }
}

#[derive(Deserialize)]
struct Catalog {
    data: Vec<Model>,
}
#[derive(Deserialize)]
struct Model {
    id: String,
    execution_status: Option<String>,
}

impl AIProvider for FreeLlmApi {
    async fn models(&self) -> Result<Vec<String>, ErrorCode> {
        let mut response = check(
            self.client
                .get(format!("{}/models", self.base))
                .bearer_auth(&self.key)
                .timeout(Duration::from_secs(10))
                .send()
                .await
                .map_err(network)?,
        )?;
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(network)? {
            if bytes.len() + chunk.len() > MAX_CATALOG {
                return Err(ErrorCode::AiResponse);
            }
            bytes.extend_from_slice(&chunk);
        }
        let catalog: Catalog = serde_json::from_slice(&bytes).map_err(|_| ErrorCode::AiResponse)?;
        let mut ids = Vec::new();
        let mut exhausted = false;
        for model in catalog.data {
            if !is_flash_lite(&model.id) || model.id.contains(&self.key) {
                continue;
            }
            // Instalações anteriores ao campo execution_status ainda podem
            // confirmar o ID no teste com a frase fictícia.
            match model.execution_status.as_deref() {
                Some("ready") | None => ids.push(model.id),
                Some("exhausted") => exhausted = true,
                _ => {}
            }
        }
        ids.sort();
        ids.dedup();
        if ids.is_empty() {
            return Err(if exhausted {
                ErrorCode::AiQuota
            } else {
                ErrorCode::AiModel
            });
        }
        Ok(ids)
    }

    async fn stream(
        &self,
        model: &str,
        prompt: Prompt<'_>,
        mut on_text: impl FnMut(&str) -> Result<(), ErrorCode> + Send,
    ) -> Result<AiTest, ErrorCode> {
        if !is_flash_lite(model) {
            return Err(ErrorCode::AiModel);
        }
        let (messages, max_tokens) = match prompt {
            Prompt::Test => (json!([{"role":"user","content":TEST_PROMPT}]), 128),
            Prompt::Writing {
                structured: _,
                system,
                input,
                max_tokens,
            } => (
                json!([{"role":"system","content":system},{"role":"user","content":input}]),
                max_tokens,
            ),
        };
        let start = Instant::now();
        let elapsed = || start.elapsed().as_millis() as u32;
        let mut response = check(
            self.client
                .post(format!("{}/chat/completions", self.base))
                .bearer_auth(&self.key)
                .json(&json!({
                    "model":model,"stream":true,"max_tokens":max_tokens,
                    "messages":messages
                }))
                .send()
                .await
                .map_err(network)?,
        )?;
        let headers = response.headers();
        let route = headers
            .get("x-routed-via")
            .map(|v| v.to_str().map(str::to_owned))
            .transpose()
            .map_err(|_| ErrorCode::AiResponse)?;
        if let Some(id) = &route
            && (!is_flash_lite(id) || id.contains(&self.key))
        {
            return Err(ErrorCode::AiModel);
        }
        let remaining_tokens = headers
            .get("x-ratelimit-remaining-tokens")
            .and_then(|v| v.to_str().ok()?.parse().ok());
        let mut first_text_ms = None;
        let mut line = Vec::new();
        let mut total = 0;
        while let Some(chunk) = response.chunk().await.map_err(network)? {
            total += chunk.len();
            if total > MAX_STREAM {
                return Err(ErrorCode::AiResponse);
            }
            // Guardar bytes até a quebra de linha, inclusive quando uma letra
            // acentuada vem dividida entre dois pacotes HTTP.
            for &byte in chunk.iter() {
                if byte != b'\n' {
                    line.push(byte);
                    continue;
                }
                match event(&line)? {
                    Event::Done => {
                        return Ok(AiTest {
                            provider: self.kind(),
                            output_tokens: None,
                            model: model.to_owned(),
                            route,
                            first_text_ms: first_text_ms.ok_or(ErrorCode::AiResponse)?,
                            elapsed_ms: elapsed(),
                            remaining_tokens,
                        });
                    }
                    Event::Text(text) => {
                        if !text.trim().is_empty() {
                            first_text_ms.get_or_insert_with(elapsed);
                        }
                        on_text(&text)?;
                    }
                    Event::Skip => {}
                }
                line.clear();
            }
        }
        // Conexão interrompida, mesmo se já havia texto visível.
        Err(ErrorCode::AiResponse)
    }
}

enum Event {
    Skip,
    Text(String),
    Done,
}

fn event(line: &[u8]) -> Result<Event, ErrorCode> {
    let Some(data) = line.strip_prefix(b"data:") else {
        return Ok(Event::Skip);
    };
    if data.trim_ascii() == b"[DONE]" {
        return Ok(Event::Done);
    }
    let value: Value = serde_json::from_slice(data).map_err(|_| ErrorCode::AiResponse)?;
    if let Some(err) = value.get("error") {
        return Err(match err["code"].as_str() {
            Some("rate_limit_exceeded" | "insufficient_quota" | "429") => ErrorCode::AiQuota,
            _ if err["code"] == 429 => ErrorCode::AiQuota,
            _ => ErrorCode::AiResponse,
        });
    }
    let choice = &value["choices"][0];
    if matches!(
        choice["finish_reason"].as_str(),
        Some("length" | "content_filter" | "error")
    ) {
        return Err(ErrorCode::AiResponse);
    }
    Ok(match choice["delta"]["content"].as_str() {
        Some(text) if !text.is_empty() => Event::Text(text.to_owned()),
        _ => Event::Skip,
    })
}

#[cfg(test)]
mod tests;

#[cfg(test)]
pub(crate) use tests::server as mock_server;
