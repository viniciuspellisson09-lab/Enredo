//! Adaptadores com destinos fixos. Nunca encaminhar uma falha a outro serviço.
use super::freellmapi::{FreeLlmApi, MAX_CATALOG, MAX_STREAM, check, network};
use crate::ErrorCode;
use crate::domain::ai::{AIProvider, AiTest, Prompt, ProviderKind, TEST_PROMPT};
use ProviderKind::*;
use reqwest::{Client, RequestBuilder, redirect::Policy};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

mod events;

pub enum Provider {
    Desktop(FreeLlmApi),
    Direct(Direct),
}

pub struct Direct {
    client: Client,
    base: String,
    kind: ProviderKind,
    key: Option<String>,
}

type Result<T> = std::result::Result<T, ErrorCode>;

impl Provider {
    pub fn new(kind: ProviderKind, key: Option<String>) -> Result<Self> {
        if kind == Ollama {
            if key.is_some() {
                return Err(ErrorCode::AiAuthentication);
            }
        } else {
            let secret = key.as_deref().ok_or(ErrorCode::AiAuthentication)?;
            if secret.is_empty()
                || secret.len() > 1024
                || !secret.bytes().all(|c| c.is_ascii_graphic())
            {
                return Err(ErrorCode::AiAuthentication);
            }
        }
        if kind == FreeLlmApi {
            return Ok(Self::Desktop(super::freellmapi::FreeLlmApi::new(
                key.ok_or(ErrorCode::AiAuthentication)?,
            )?));
        }
        let client = Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(6))
            .timeout(Duration::from_secs(if kind == Ollama { 240 } else { 100 }))
            .build()
            .map_err(network)?;
        Ok(Self::Direct(Direct {
            client,
            kind,
            base: kind.endpoint().to_owned(),
            key,
        }))
    }
}

impl AIProvider for Provider {
    fn kind(&self) -> ProviderKind {
        match self {
            Self::Desktop(_) => FreeLlmApi,
            Self::Direct(api) => api.kind,
        }
    }
    async fn models(&self) -> Result<Vec<String>> {
        match self {
            Self::Desktop(api) => api.models().await,
            Self::Direct(api) => api.list().await,
        }
    }
    async fn stream(
        &self,
        model: &str,
        prompt: Prompt<'_>,
        on_text: impl FnMut(&str) -> Result<()> + Send,
    ) -> Result<AiTest> {
        match self {
            Self::Desktop(api) => api.stream(model, prompt, on_text).await,
            Self::Direct(api) => api.generate(model, prompt, on_text).await,
        }
    }
}

async fn read_json(builder: RequestBuilder) -> Result<Value> {
    let mut response = check(
        builder
            .timeout(Duration::from_secs(15))
            .send()
            .await
            .map_err(network)?,
    )?;
    let mut data = Vec::new();
    while let Some(bytes) = response.chunk().await.map_err(network)? {
        if data.len() + bytes.len() > MAX_CATALOG {
            return Err(ErrorCode::AiResponse);
        }
        data.extend_from_slice(&bytes);
    }
    serde_json::from_slice(&data).map_err(|_| ErrorCode::AiResponse)
}

fn local(info: &Value) -> bool {
    info["remote_model"].is_null()
        && info["remote_host"].is_null()
        && info["details"]["remote_model"].is_null()
        && info["details"]["remote_host"].is_null()
}

impl Direct {
    fn auth(&self, builder: RequestBuilder) -> Result<RequestBuilder> {
        let Some(key) = self.key.as_deref() else {
            return if self.kind == Ollama {
                Ok(builder)
            } else {
                Err(ErrorCode::AiAuthentication)
            };
        };
        Ok(match self.kind {
            OpenAi => builder.bearer_auth(key),
            Anthropic => builder
                .header("x-api-key", key)
                .header("anthropic-version", "2023-06-01"),
            Gemini => builder.header("x-goog-api-key", key),
            _ => return Err(ErrorCode::AiAuthentication),
        })
    }

    async fn list(&self) -> Result<Vec<String>> {
        let suffix = match self.kind {
            Ollama => "/tags",
            Anthropic => "/models?limit=100",
            Gemini => "/models?pageSize=1000",
            _ => "/models",
        };
        let result =
            read_json(self.auth(self.client.get(format!("{}{suffix}", self.base)))?).await?;
        let entries = result[if matches!(self.kind, Ollama | Gemini) {
            "models"
        } else {
            "data"
        }]
        .as_array()
        .ok_or(ErrorCode::AiResponse)?;
        let mut models = Vec::new();
        for item in entries {
            let id = match self.kind {
                Ollama if local(item) && item["size"].as_u64().is_some_and(|s| s > 0) => {
                    item["name"].as_str().or_else(|| item["model"].as_str())
                }
                Gemini
                    if item["supportedGenerationMethods"]
                        .as_array()
                        .is_some_and(|methods| methods.iter().any(|v| v == "generateContent")) =>
                {
                    item["name"]
                        .as_str()
                        .and_then(|id| id.strip_prefix("models/"))
                }
                OpenAi | Anthropic => item["id"].as_str(),
                _ => None,
            };
            if let Some(name) = id
                && self.kind.accepts(name)
                && !self.key.as_ref().is_some_and(|key| name.contains(key))
            {
                models.push(name.to_owned());
            }
        }
        models.sort();
        models.dedup();
        if models.is_empty() {
            return Err(ErrorCode::AiModel);
        }
        Ok(models)
    }

    // Revalidar a cada envio. Uma etiqueta local pode ter sido trocada
    // por um alias de nuvem depois do teste de ativação.
    async fn verify_local(&self, model: &str) -> Result<()> {
        if !self.list().await?.iter().any(|id| id == model) {
            return Err(ErrorCode::AiModel);
        }
        let info = read_json(
            self.client
                .post(format!("{}/show", self.base))
                .json(&json!({"model":model})),
        )
        .await?;
        if !local(&info)
            || !info["model_info"]
                .as_object()
                .is_some_and(|meta| !meta.is_empty())
            || !info["capabilities"]
                .as_array()
                .is_some_and(|caps| caps.iter().any(|c| c == "completion"))
        {
            return Err(ErrorCode::AiModel);
        }
        Ok(())
    }

    fn generation(&self, model: &str, prompt: Prompt<'_>) -> Result<RequestBuilder> {
        let (system, input, limit, structured) = match prompt {
            Prompt::Test => (None, TEST_PROMPT, 128, None),
            Prompt::Writing {
                system,
                input,
                max_tokens,
                structured,
            } => (Some(system), input, max_tokens, structured),
        };
        let user = json!({"role":"user","content":input});
        let (path, body) = match self.kind {
            Ollama => {
                let mut messages = Vec::new();
                if let Some(text) = system {
                    messages.push(json!({"role":"system","content":text}));
                }
                messages.push(user);
                let mut body = json!({"model":model,"stream":true,"think":false,"messages":messages,
                    "options":{"num_ctx":4096,"num_predict":limit,"temperature":0.2}});
                if let Some(schema) = structured {
                    body["format"] = schema;
                    body["options"]["temperature"] = json!(0);
                }
                ("/chat".to_owned(), body)
            }
            OpenAi => {
                let mut body = json!({"model":model,"input":input,"stream":true,"store":false,"max_output_tokens":limit});
                if let Some(text) = system {
                    body["instructions"] = json!(text);
                }
                if structured.is_some() {
                    body["text"] = json!({"format":{"type":"json_object"}});
                }
                ("/responses".to_owned(), body)
            }
            Anthropic => {
                let mut body =
                    json!({"model":model,"messages":[user],"max_tokens":limit,"stream":true});
                if let Some(text) = system {
                    body["system"] = json!(text);
                }
                ("/messages".to_owned(), body)
            }
            Gemini => {
                let mut body = json!({"contents":[{"role":"user","parts":[{"text":input}]}],"generationConfig":{"maxOutputTokens":limit}});
                if let Some(text) = system {
                    body["systemInstruction"] = json!({"parts":[{"text":text}]});
                }
                if structured.is_some() {
                    body["generationConfig"]["responseMimeType"] = json!("application/json");
                }
                (
                    format!("/models/{model}:streamGenerateContent?alt=sse"),
                    body,
                )
            }
            _ => return Err(ErrorCode::AiModel),
        };
        self.auth(self.client.post(format!("{}{path}", self.base)).json(&body))
    }

    async fn generate(
        &self,
        model: &str,
        prompt: Prompt<'_>,
        mut consume: impl FnMut(&str) -> Result<()> + Send,
    ) -> Result<AiTest> {
        if !self.kind.accepts(model) {
            return Err(ErrorCode::AiModel);
        }
        let start = Instant::now();
        if self.kind == Ollama {
            self.verify_local(model).await?;
        }
        let mut response = check(
            self.generation(model, prompt)?
                .send()
                .await
                .map_err(network)?,
        )?;
        let mut state = events::Stream::default();
        let mut pending = Vec::new();
        let mut bytes = 0;
        let mut first = None;
        let elapsed = || start.elapsed().as_millis() as u32;
        let mut emit = |text: &str| {
            if !text.trim().is_empty() {
                first.get_or_insert_with(elapsed);
            }
            consume(text)
        };
        while let Some(chunk) = response.chunk().await.map_err(network)? {
            bytes += chunk.len();
            if bytes > MAX_STREAM {
                return Err(ErrorCode::AiResponse);
            }
            for part in chunk.split_inclusive(|&b| b == b'\n') {
                pending.extend_from_slice(part);
                if part.ends_with(b"\n") {
                    state.read(self.kind, &pending, &mut emit)?;
                    pending.clear();
                }
            }
            if state.done {
                break;
            }
        }
        if !pending.is_empty() && !state.done {
            state.read(self.kind, &pending, &mut emit)?;
        }
        if !state.done {
            return Err(ErrorCode::AiResponse);
        }
        if let Some(route) = &state.route
            && (route.len() > 200
                || route.chars().any(char::is_control)
                || self.key.as_ref().is_some_and(|key| route.contains(key))
                || (self.kind == Ollama && route != model))
        {
            return Err(ErrorCode::AiModel);
        }
        Ok(AiTest {
            provider: self.kind,
            model: model.to_owned(),
            route: state.route,
            remaining_tokens: None,
            output_tokens: state.tokens,
            first_text_ms: first.ok_or(ErrorCode::AiResponse)?,
            elapsed_ms: elapsed(),
        })
    }
}

#[cfg(test)]
mod tests;
