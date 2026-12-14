//! Exercita o contrato PT-BR com respostas fictícias, não a qualidade do modelo.
use super::*;
use crate::domain::ai_writing::AiTurn;
use crate::domain::backup::BackupCheck;
use crate::domain::editorial::EditorialReport;
use crate::domain::note::NoteFields;
use crate::domain::project_search::SearchKind;
use crate::infrastructure::freellmapi::mock_server;
use serde::Deserialize;
use serde_json::json;

#[derive(Deserialize)]
struct Scenario {
    mode: WritingMode,
    scene: String,
    request: String,
    response: Value,
}

async fn exchange(
    lib: &Library,
    id: &str,
    req: WritingRequest,
    response: &Value,
) -> (AiTurn, Value) {
    let event = |part: &str| json!({"choices":[{"delta":{"content":part}}]});
    let first = event("```json\n");
    let rest = event(&format!("{response}\n```"));
    let (api, wire) = mock_server(
        200,
        "",
        &format!("data: {first}\n\ndata: {rest}\n\ndata: [DONE]\n\n"),
    );
    let turn = lib
        .ai_write(id, &enabled(), req, &api, |_| panic!("unverified JSON"))
        .await
        .unwrap();
    let wire = wire.join().unwrap();
    let body: Value = serde_json::from_str(wire.split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(body["model"], MODEL);
    assert!(
        body["messages"][0]["content"]
            .as_str()
            .unwrap()
            .contains("português brasileiro")
    );
    let input: Value =
        serde_json::from_str(body["messages"][1]["content"].as_str().unwrap()).unwrap();
    assert!(
        input["formato"]
            .as_str()
            .unwrap()
            .contains("citações literais")
    );
    assert_eq!(serde_json::to_value(&turn.editorial).unwrap(), *response);
    assert!(turn.issues.is_empty());
    assert!(!turn.answer.is_empty());
    assert!(!turn.answer.contains("```"));
    (turn, input)
}

#[tokio::test]
async fn twenty_portuguese_scenarios_use_the_expected_role_and_never_edit_the_scene() {
    let cases: Vec<Scenario> = serde_json::from_str(include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/fixtures/editorial.pt-BR.json"
    )))
    .unwrap();
    let f = Fixture::new().await;
    let lib = &f.library;
    let id = f.create("Leituras").await.id;
    let mut conversation = None;
    for (mode, role) in [
        (WritingMode::Narrative, "Analista narrativo"),
        (WritingMode::Character, "Consultor de personagens"),
        (WritingMode::Planning, "Planejador"),
        (WritingMode::Research, "Pesquisador"),
    ] {
        let subset: Vec<_> = cases.iter().filter(|s| s.mode == mode).collect();
        assert_eq!(subset.len(), 5);
        assert!(subset.iter().any(|s| s.response["items"] == json!([])));
        for case in subset {
            let node = write_scene(lib, &id, "Passagem", &case.scene).await;
            let mut req = request(lib, &id, &node).await;
            req.instruction = case.request.clone();
            req.mode = mode;
            req.conversation_id = conversation;
            let (turn, input) = exchange(lib, &id, req, &case.response).await;
            let task = input["tarefa"].as_str().unwrap();
            assert!(task.starts_with(role));
            assert_eq!(input["pedido"], case.request);
            assert_eq!(input["fontes"][0]["trecho"], case.scene);
            assert_eq!(input["fontes"].as_array().unwrap().len(), 1);
            assert!(input["histórico"].is_null());
            if let Some(focus) = case.response["items"][0]["focus"].as_str() {
                assert!(task.contains(focus));
            }
            assert!(lib.canon_decide(&id, &turn.id, 0, true).await.is_err());
            let doc = lib
                .manuscript(&id)
                .await
                .unwrap()
                .document(&node)
                .await
                .unwrap();
            assert_eq!(doc.revision, 1);
            assert_eq!(doc.content["content"][0]["content"][0]["text"], case.scene);
            conversation = Some(turn.conversation_id);
        }
    }
    let backup = lib.create_backup(&id).await.unwrap();
    let BackupCheck::Valid { token, .. } = lib.check_backup(&backup.file_name).await.unwrap()
    else {
        panic!("invalid backup")
    };
    let copy = lib
        .restore_backup(&token, "Leituras restauradas")
        .await
        .unwrap();
    lib.open(&copy.id).await.unwrap();
    let history = lib
        .ai_history(&copy.id, &conversation.unwrap())
        .await
        .unwrap();
    assert_eq!(history.len(), cases.len());
    for (turn, case) in history.iter().zip(cases) {
        assert_eq!(turn.mode, case.mode);
        assert_eq!(turn.sources[0].excerpt, case.scene);
        assert_eq!(
            serde_json::to_value(&turn.editorial).unwrap(),
            case.response
        );
    }
}

#[tokio::test]
async fn researcher_combines_only_reviewed_excerpts_and_never_reuses_old_evidence() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let id = f.create("Farol").await.id;
    let node = write_scene(
        lib,
        &id,
        "Embarque",
        "Iara embarcou no Aurora. Final sigiloso.",
    )
    .await;
    let notes = lib.notes(&id).await.unwrap();
    let mut excluded = Vec::new();
    for (title, text) in [
        ("Registro", "O Aurora partiu ao meio-dia."),
        ("Rascunho", "Aurora secreto."),
    ] {
        let note = notes
            .create(
                &NoteFields {
                    title: title.into(),
                    category: String::new(),
                },
                None,
            )
            .await
            .unwrap();
        notes.set_content(&note.summary.id, &json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":text}]}]})).await.unwrap();
        if title == "Rascunho" {
            excluded.push(format!("note:{}", note.summary.id));
        }
    }
    let mut req = request(lib, &id, &node).await;
    req.mode = WritingMode::Research;
    req.context.selection = Some("Iara embarcou no Aurora.".into());
    req.context.kinds = vec![SearchKind::Note];
    req.context.query = "Aurora".into();
    req.context.excluded = excluded;
    req.instruction = "Quando partiu a embarcação de Iara?".into();
    req.review_id = lib.ai_context(&id, &req.context).await.unwrap().review_id;
    let answer = json!({"items":[{"focus":"reference","reading":"A embarcação partiu ao meio-dia.",
        "suggestion":null,"evidence":[{"source":1,"quote":"Iara embarcou no Aurora."},
        {"source":2,"quote":"O Aurora partiu ao meio-dia."}]}],"gap":null});
    let (turn, input) = exchange(lib, &id, req, &answer).await;
    assert_eq!(input["fontes"].as_array().unwrap().len(), 2);
    assert_eq!(input["fontes"][1]["título"], "Registro");
    for secret in ["Final sigiloso", "Aurora secreto", "Rascunho"] {
        assert!(!input.to_string().contains(secret));
    }
    let mut follow = request(lib, &id, &node).await;
    follow.mode = WritingMode::Research;
    follow.conversation_id = Some(turn.conversation_id.clone());
    follow.previous_turn_id = Some(turn.id);
    follow.instruction = "Confirme o horário.".into();
    let review = lib.ai_context(&id, &follow.context).await.unwrap();
    assert!(EditorialReport::parse(&answer.to_string(), follow.mode, &review.sources).is_err());
    let (_, input) = exchange(
        lib,
        &id,
        follow,
        &json!({"items":[],"gap":"Falta uma fonte com o horário."}),
    )
    .await;
    assert_eq!(input["histórico"]["resposta"], turn.answer);
    assert!(!input.to_string().contains("O Aurora partiu ao meio-dia."));
    assert!(!input.to_string().contains("Registro"));
}

#[tokio::test]
async fn rejects_wrong_modes_forged_quotes_edits_and_empty_reports_before_saving() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let id = f.create("Porto").await.id;
    let node = write_scene(lib, &id, "Maré", "A água subiu.").await;
    let mut req = request(lib, &id, &node).await;
    req.mode = WritingMode::Research;
    let sources = lib.ai_context(&id, &req.context).await.unwrap().sources;
    let parse = |report: Value, mode| EditorialReport::parse(&report.to_string(), mode, &sources);
    let item = json!({"focus":"reference","reading":"A água subiu.","suggestion":null,
        "evidence":[{"source":1,"quote":"A água subiu."}]});
    for (path, bad) in [
        ("/focus", json!("arc")),
        ("/reading", json!("Inventado [F99]")),
        ("/reading", json!(" ")),
        ("/reading", json!("a".repeat(501))),
        ("/suggestion", json!("Editar o capítulo.")),
        ("/evidence", json!([])),
        ("/evidence/0/source", json!(0)),
        ("/evidence/0/source", json!(9)),
        ("/evidence/0/quote", json!("A água desceu.")),
        ("/evidence/0/quote", json!(" ")),
    ] {
        let mut invalid = item.clone();
        *invalid.pointer_mut(path).unwrap() = bad;
        assert!(parse(json!({"items":[invalid]}), req.mode).is_err());
    }
    let mut injected = item.clone();
    injected["proposal"] = json!({"accepted":true});
    let mut planning = item.clone();
    planning["focus"] = json!("scene");
    assert!(parse(json!({"items":[planning]}), WritingMode::Planning).is_err());
    for report in [
        json!({"items":[injected]}),
        json!({"items":[],"gap":" "}),
        json!({"items":[]}),
        json!({"items":vec![item.clone();5]}),
        json!({"items":[item],"url":"https://example.org"}),
    ] {
        assert!(parse(report, req.mode).is_err());
    }
    assert_eq!(
        lib.ai_write(&id, &enabled(), req, &Gateway::default(), |_| panic!(
            "partial"
        ))
        .await
        .unwrap_err(),
        ErrorCode::AiResponse
    );
    assert!(lib.ai_conversations(&id).await.unwrap().is_empty());
}
