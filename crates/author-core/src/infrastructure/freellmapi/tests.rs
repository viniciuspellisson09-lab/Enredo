use super::*;
use std::{
    io::{Read, Write},
    net::TcpListener,
    thread,
};

const ID: &str = "gemini-flash-lite-latest";
const KEY: &str = "freellmapi-ficticia";

pub(crate) fn server(
    status: u16,
    headers: &str,
    body: &str,
) -> (FreeLlmApi, thread::JoinHandle<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let mut api = FreeLlmApi::new(KEY.into()).unwrap();
    api.base = format!("http://{}/v1", listener.local_addr().unwrap());
    let reply = format!(
        "HTTP/1.1 {status} Test\r\n{headers}Connection: close\r\nContent-Length: {}\r\n\r\n{body}",
        body.len()
    );
    let handle = thread::spawn(move || {
        let (mut socket, _) = listener.accept().unwrap();
        socket
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut request = Vec::new();
        let mut bytes = [0; 1024];
        loop {
            let n = socket.read(&mut bytes).unwrap();
            assert!(n > 0);
            request.extend_from_slice(&bytes[..n]);
            let text = String::from_utf8_lossy(&request);
            if let Some((head, body)) = text.split_once("\r\n\r\n") {
                let size = head
                    .lines()
                    .find_map(|line| line.strip_prefix("content-length: "))
                    .map(|size| size.parse::<usize>().unwrap())
                    .unwrap_or(0);
                if body.len() >= size {
                    break;
                }
            }
        }
        socket.write_all(reply.as_bytes()).unwrap();
        String::from_utf8(request).unwrap()
    });
    (api, handle)
}

#[tokio::test]
async fn authenticated_catalog_filters_virtual_and_unrelated_ids() {
    let (api, request) = server(
        200,
        "",
        r#"{"data":[{"id":"auto"},{"id":"gemma"},{"id":"gemini-flash-lite-latest"},
        {"id":"gemini-3.1-flash-lite","execution_status":"needsKey"},
        {"id":"gemini-3.5-flash-lite","execution_status":"exhausted"},
        {"id":"gemini-flash-lite-latest","execution_status":"ready"}]}"#,
    );
    assert_eq!(api.models().await.unwrap(), [ID]);
    let request = request.join().unwrap();
    assert!(request.starts_with("GET /v1/models "));
    assert!(request.contains(&format!("authorization: Bearer {KEY}")));
}

#[tokio::test]
async fn reports_exhausted_catalog_before_sending_a_prompt() {
    let (api, request) = server(
        200,
        "",
        r#"{"data":[{"id":"gemini-flash-lite-latest","execution_status":"exhausted"}]}"#,
    );
    assert_eq!(api.models().await, Err(ErrorCode::AiQuota));
    request.join().unwrap();
}

#[tokio::test]
async fn receives_text_metrics_and_actual_route() {
    let body = concat!(
        ": keepalive\r\n\r\n",
        "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\"}}]}\n\n",
        "data: {\"choices\":[{\"delta\":{\"content\":\"Lu\"}}]}\r\n\r\n",
        "data: {\"choices\":[{\"delta\":{\"content\":\"me\"}}]}\n\n",
        "data: [DONE]\n\n"
    );
    let (api, request) = server(
        200,
        "X-Routed-Via: google/gemini-3.1-flash-lite\r\nX-RateLimit-Remaining-Tokens: 500\r\n",
        body,
    );
    let mut output = Vec::new();
    let test = api
        .stream(ID, Prompt::Test, |s| {
            output.push(s.to_owned());
            Ok(())
        })
        .await
        .unwrap();
    assert_eq!(output, ["Lu", "me"]);
    assert_eq!(test.model, ID);
    assert_eq!(test.route.as_deref(), Some("google/gemini-3.1-flash-lite"));
    assert_eq!(test.remaining_tokens, Some(500));
    assert!(test.elapsed_ms >= test.first_text_ms);
    let request = request.join().unwrap();
    assert!(request.starts_with("POST /v1/chat/completions "));
    let json: Value = serde_json::from_str(request.split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(json["model"], ID);
    assert_eq!(json["stream"], true);
    assert_eq!(
        json["messages"],
        json!([{"role":"user","content":TEST_PROMPT}])
    );
}

#[tokio::test]
async fn never_follows_redirects_or_forwards_raw_errors() {
    for (status, code) in [
        (401, ErrorCode::AiAuthentication),
        (429, ErrorCode::AiQuota),
        (503, ErrorCode::AiUnavailable),
        (504, ErrorCode::AiTimeout),
        (302, ErrorCode::AiUnavailable),
    ] {
        let (api, request) = server(status, "Location: http://127.0.0.1:1/\r\n", KEY);
        assert_eq!(api.models().await, Err(code));
        request.join().unwrap();
    }
}

#[tokio::test]
async fn rejects_unfinished_empty_or_misdirected_streams() {
    for (headers, body, code) in [
        ("", "data: [DONE]\n\n", ErrorCode::AiResponse),
        (
            "",
            "data: {\"choices\":[{\"delta\":{\"content\":\"incompleto\"}}]}\n\n",
            ErrorCode::AiResponse,
        ),
        (
            "",
            "data: {\"error\":{\"code\":429}}\n\n",
            ErrorCode::AiQuota,
        ),
        ("X-Routed-Via: vendor/different\r\n", "", ErrorCode::AiModel),
        ("", "data: {bad}\n\n", ErrorCode::AiResponse),
    ] {
        let (api, request) = server(200, headers, body);
        assert_eq!(api.stream(ID, Prompt::Test, |_| Ok(())).await, Err(code));
        request.join().unwrap();
    }
}

#[tokio::test]
async fn writing_uses_distinct_roles_and_the_calculated_output_budget() {
    let (api, request) = server(
        200,
        "",
        "data: {\"choices\":[{\"delta\":{\"content\":\"Olá\"}}]}\n\ndata: [DONE]\n\n",
    );
    let prompt = Prompt::Writing {
        structured: None,
        system: "Regras",
        input: "Trechos",
        max_tokens: 768,
    };
    api.stream(ID, prompt, |_| Ok(())).await.unwrap();
    let request = request.join().unwrap();
    let body: Value = serde_json::from_str(request.split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(body["max_tokens"], 768);
    assert_eq!(
        body["messages"],
        json!([
            {"role":"system","content":"Regras"},
            {"role":"user","content":"Trechos"}
        ])
    );
}
