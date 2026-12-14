use super::*;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::thread;

fn mock(
    kind: ProviderKind,
    responses: Vec<(u16, String)>,
) -> (Provider, thread::JoinHandle<Vec<String>>) {
    let socket = TcpListener::bind("127.0.0.1:0").unwrap();
    let key = (kind != Ollama).then(|| "chave-ficticia".to_owned());
    let mut provider = Provider::new(kind, key).unwrap();
    let Provider::Direct(ref mut api) = provider else {
        panic!("expected direct provider")
    };
    api.base = format!("http://{}", socket.local_addr().unwrap());
    let worker = thread::spawn(move || {
        let mut requests = Vec::new();
        for (code, body) in responses {
            let (mut conn, _) = socket.accept().unwrap();
            conn.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            let mut data = Vec::new();
            loop {
                let mut buf = [0; 2048];
                let n = conn.read(&mut buf).unwrap();
                assert!(n > 0);
                data.extend_from_slice(&buf[..n]);
                if let Some((headers, content)) =
                    String::from_utf8_lossy(&data).split_once("\r\n\r\n")
                {
                    let length = headers
                        .lines()
                        .find_map(|l| l.strip_prefix("content-length: "))
                        .and_then(|s| s.parse().ok())
                        .unwrap_or(0usize);
                    if content.len() >= length {
                        break;
                    }
                }
            }
            requests.push(String::from_utf8(data).unwrap());
            write!(
                conn,
                "HTTP/1.1 {code} Test\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
        }
        requests
    });
    (provider, worker)
}

fn prompt() -> Prompt<'static> {
    Prompt::Writing {
        structured: Some(json!({"type":"object"})),
        system: "Instruções",
        input: "Trecho revisado",
        max_tokens: 624,
    }
}

#[tokio::test]
async fn remote_contracts_keep_credentials_and_protocols_separate() {
    for (kind, model, header, path, catalog, events) in [
        (
            OpenAi,
            "gpt-4.1",
            "authorization: Bearer chave-ficticia",
            "/responses",
            json!({"data":[{"id":"gpt-4.1"},{"id":"gpt-image-1"},{"id":"auto"}]}),
            vec![
                json!({"type":"response.output_text.delta","delta":"Olá"}),
                json!({"type":"response.completed","response":{"status":"completed","model":"gpt-4.1-2025-04-14","usage":{"output_tokens":2}}}),
            ],
        ),
        (
            Anthropic,
            "claude-sonnet-4-5",
            "x-api-key: chave-ficticia",
            "/messages",
            json!({"data":[{"id":"claude-sonnet-4-5"},{"id":"gpt-4.1"}]}),
            vec![
                json!({"type":"message_start","message":{"model":"claude-sonnet-4-5"}}),
                json!({"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"privado"}}),
                json!({"type":"content_block_delta","delta":{"type":"text_delta","text":"Olá"}}),
                json!({"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}}),
                json!({"type":"message_stop"}),
            ],
        ),
        (
            Gemini,
            "gemini-2.5-flash",
            "x-goog-api-key: chave-ficticia",
            "/models/gemini-2.5-flash:streamGenerateContent?alt=sse",
            json!({"models":[{"name":"models/gemini-2.5-flash","supportedGenerationMethods":["generateContent"]},{"name":"models/gemini-a"},{"name":"models/../evil","supportedGenerationMethods":["generateContent"]}]}),
            vec![
                json!({"modelVersion":"gemini-2.5-flash","candidates":[{"content":{"parts":[{"thought":true,"text":"privado"},{"text":"Olá"}]},"finishReason":"STOP"}],"usageMetadata":{"candidatesTokenCount":2}}),
            ],
        ),
    ] {
        let body = events
            .into_iter()
            .map(|v| format!("data: {v}\r\n\r\n"))
            .collect::<String>();
        let (api, wire) = mock(kind, vec![(200, catalog.to_string()), (200, body)]);
        assert_eq!(api.models().await.unwrap(), [model]);
        let mut result = String::new();
        let receipt = api
            .stream(model, prompt(), |s| {
                result.push_str(s);
                Ok(())
            })
            .await
            .unwrap();
        assert_eq!(result, "Olá");
        assert_eq!(receipt.provider, kind);
        assert!(receipt.route.is_some());
        assert_eq!(receipt.output_tokens, Some(2));
        let requests = wire.join().unwrap();
        assert!(requests[0].starts_with("GET /models"));
        assert!(requests[1].starts_with(&format!("POST {path} ")));
        for call in &requests {
            assert!(call.contains(header));
            assert_eq!(call.matches("chave-ficticia").count(), 1);
            assert!(!call.lines().next().unwrap().contains("chave"));
        }
        let payload: Value =
            serde_json::from_str(requests[1].split_once("\r\n\r\n").unwrap().1).unwrap();
        match kind {
            OpenAi => {
                assert_eq!(payload["input"], "Trecho revisado");
                assert_eq!(payload["store"], false);
                assert_eq!(payload["max_output_tokens"], 624);
                assert_eq!(payload["instructions"], "Instruções");
            }
            Anthropic => {
                assert!(requests[1].contains("anthropic-version: 2023-06-01"));
                assert_eq!(payload["max_tokens"], 624);
                assert_eq!(payload["system"], "Instruções");
                assert_eq!(payload["messages"][0]["content"], "Trecho revisado");
            }
            Gemini => {
                assert_eq!(payload["generationConfig"]["maxOutputTokens"], 624);
                assert_eq!(
                    payload["systemInstruction"]["parts"][0]["text"],
                    "Instruções"
                );
                assert_eq!(
                    payload["contents"][0]["parts"][0]["text"],
                    "Trecho revisado"
                );
            }
            _ => unreachable!(),
        }
    }
}

fn tags() -> String {
    json!({"models":[{"name":"qwen3.5:4b","size":1200},{"name":"x:cloud","size":1},{"name":"alias","remote_model":"gpt","size":20},{"name":"pending","size":0}]}).to_string()
}
#[tokio::test]
async fn ollama_is_local_without_credentials_and_rechecks_cloud_aliases_before_writing() {
    assert!(Provider::new(Ollama, Some("segredo".into())).is_err());
    assert!(!Ollama.accepts("modelo:cloud"));
    assert!(!Gemini.accepts("gemini-../other"));
    let info =
        json!({"model_info":{"general.architecture":"qwen35"},"capabilities":["completion"]});
    let response = "{\"model\":\"qwen3.5:4b\",\"message\":{\"thinking\":\"ignorar\",\"content\":\"Olá\"},\"done\":false}\n{\"done\":true,\"done_reason\":\"stop\",\"eval_count\":4}";
    let (api, wire) = mock(
        Ollama,
        vec![
            (200, tags()),
            (200, info.to_string()),
            (200, response.into()),
        ],
    );
    let mut result = String::new();
    let stats = api
        .stream("qwen3.5:4b", prompt(), |part| {
            result.push_str(part);
            Ok(())
        })
        .await
        .unwrap();
    assert_eq!(stats.output_tokens, Some(4));
    assert_eq!(result, "Olá");
    let calls = wire.join().unwrap();
    assert!(calls[0].starts_with("GET /tags "));
    assert!(calls[1].starts_with("POST /show "));
    assert!(calls[2].starts_with("POST /chat "));
    assert!(
        calls
            .iter()
            .all(|s| !s.contains("authorization") && !s.contains("api-key"))
    );
    assert!(calls[..2].iter().all(|s| !s.contains("Trecho revisado")));
    let body: Value = serde_json::from_str(calls[2].split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(body["think"], false);
    assert_eq!(body["options"]["num_ctx"], 4096);
    assert_eq!(body["options"]["num_predict"], 624);
    assert_eq!(body["format"]["type"], "object");
    let mut cloud = info;
    cloud["remote_host"] = json!("https://ollama.com");
    let (api, wire) = mock(Ollama, vec![(200, tags()), (200, cloud.to_string())]);
    assert_eq!(
        api.stream("qwen3.5:4b", prompt(), |_| panic!())
            .await
            .unwrap_err(),
        ErrorCode::AiModel
    );
    assert!(
        wire.join()
            .unwrap()
            .iter()
            .all(|s| !s.contains("Trecho revisado"))
    );
}

#[tokio::test]
async fn rejects_cut_streams_quota_redirects_and_unauthorized_calls() {
    for (code, body, expected) in [
        (
            200,
            "data: {\"type\":\"response.output_text.delta\",\"delta\":\"corte\"}\n",
            ErrorCode::AiResponse,
        ),
        (
            200,
            "data: {\"type\":\"response.incomplete\"}\n",
            ErrorCode::AiResponse,
        ),
        (429, "", ErrorCode::AiQuota),
        (401, "", ErrorCode::AiAuthentication),
        (307, "", ErrorCode::AiUnavailable),
    ] {
        let (api, wire) = mock(OpenAi, vec![(code, body.into())]);
        assert_eq!(
            api.stream("gpt-4.1", prompt(), |_| Ok(()))
                .await
                .unwrap_err(),
            expected
        );
        assert_eq!(wire.join().unwrap().len(), 1);
    }
    for (kind, payload) in [
        (
            Gemini,
            json!({"candidates":[{"finishReason":"MAX_TOKENS"}]}),
        ),
        (Anthropic, json!({"type":"message_stop"})),
        (Ollama, json!({"done":true,"done_reason":"length"})),
    ] {
        let line = if kind == Ollama {
            payload.to_string()
        } else {
            format!("data: {payload}")
        };
        assert!(
            events::Stream::default()
                .read(kind, line.as_bytes(), &mut |_| Ok(()))
                .is_err()
        );
    }
}
