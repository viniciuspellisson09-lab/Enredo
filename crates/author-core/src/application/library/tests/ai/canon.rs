use super::*;
use crate::domain::ai_writing::AiTurn;
use crate::domain::backup::BackupCheck;
use crate::domain::canon::{CanonStatus::*, parse_report};
use crate::domain::project_search::SearchKind;
use crate::infrastructure::freellmapi::mock_server;
use serde_json::json;

const AGE: &str = "field-character-age";
const JOB: &str = "field-character-occupation";

async fn setup(f: &Fixture) -> (String, String, WritingRequest) {
    let id = f.create("Ilha").await.id;
    let lib = &f.library;
    let node = write_scene(lib, &id, "Chegada", "Iara completou 20 anos.").await;
    let sheets = lib.sheets(&id).await.unwrap();
    let entity = sheets
        .create_entity("category-character", "Iara")
        .await
        .unwrap()
        .id;
    sheets
        .set_value(&entity, AGE, &json!("18 anos"))
        .await
        .unwrap();
    sheets
        .set_value(&entity, JOB, &json!("Faroleira"))
        .await
        .unwrap();
    sheets
        .set_summary(&entity, "Esconde um segredo")
        .await
        .unwrap();
    lib.canon_set(&id, &entity, "", Some(Provisional))
        .await
        .unwrap();
    lib.canon_set(&id, &entity, AGE, Some(Canon)).await.unwrap();
    lib.canon_set(&id, &entity, JOB, Some(Deprecated))
        .await
        .unwrap();
    let mut req = request(lib, &id, &node).await;
    req.mode = WritingMode::Continuity;
    req.context.kinds.push(SearchKind::Entity);
    req.context.budget = 1536;
    req.review_id = lib.ai_context(&id, &req.context).await.unwrap().review_id;
    (id, entity, req)
}

fn report() -> Value {
    json!({"conflicts":[{"first":{"source":1,"quote":"Iara completou 20 anos."},
        "second":{"source":2,"quote":"18 anos"},"reason":"A idade difere.",
        "proposal":{"source":2,"field":1,"value":"20 anos"}}]})
}

async fn guardian(lib: &Library, id: &str, req: WritingRequest) -> AiTurn {
    let packet = json!({"choices":[{"delta":{"content":report().to_string()}}]});
    let (api, wire) = mock_server(200, "", &format!("data: {packet}\n\ndata: [DONE]\n\n"));
    let turn = lib
        .ai_write(id, &enabled(), req, &api, |_| Ok(()))
        .await
        .unwrap();
    let wire = wire.join().unwrap();
    assert!(wire.contains("C1 · Idade · Canônico — 18 anos"));
    for excluded in ["Esconde um segredo", "Faroleira", AGE, JOB] {
        assert!(!wire.contains(excluded));
    }
    assert_eq!(turn.issues.len(), 1);
    assert_eq!(turn.issues[0].accepted, None);
    turn
}

#[tokio::test]
async fn explicit_status_overrides_inheritance_and_previews_follow_opt_in() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let (id, entity, mut req) = setup(&f).await;
    let sources = lib.ai_context(&id, &req.context).await.unwrap().sources;
    assert_eq!(sources[1].facts.len(), 1);
    assert_eq!(sources[1].facts[0].target, AGE);
    assert!(!sources[1].excerpt.contains("segredo"));
    req.context.include_drafts = true;
    let draft = lib.ai_context(&id, &req.context).await.unwrap();
    assert!(
        draft.sources[1]
            .excerpt
            .contains("Provisório — Esconde um segredo")
    );
    assert!(!draft.sources[1].excerpt.contains("Faroleira"));
    req.context.include_drafts = false;
    lib.canon_set(&id, &entity, AGE, None).await.unwrap();
    assert_eq!(
        lib.ai_context(&id, &req.context)
            .await
            .unwrap()
            .sources
            .len(),
        1
    );
    let gateway = Gateway::default();
    assert_eq!(
        lib.ai_write(&id, &enabled(), req, &gateway, |_| Ok(()))
            .await
            .unwrap_err(),
        ErrorCode::AiReviewChanged
    );
    assert!(gateway.0.lock().unwrap().is_empty());
    assert!(
        lib.canon_set(&id, &entity, "field-place-climate", Some(Canon))
            .await
            .is_err()
    );
    let copy = lib
        .sheets(&id)
        .await
        .unwrap()
        .duplicate_entity(&entity)
        .await
        .unwrap();
    assert_eq!(lib.canon_labels(&id, &copy.id).await.unwrap().len(), 2);
}

#[tokio::test]
async fn rejects_invented_quotes_unreviewed_fields_and_injected_decisions() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let (id, _, req) = setup(&f).await;
    let review = lib.ai_context(&id, &req.context).await.unwrap();
    for (pointer, value) in [
        ("/first/source", json!(0)),
        ("/second/source", json!(99)),
        ("/second/quote", json!("21 anos")),
        ("/proposal/field", json!(2)),
        ("/proposal/source", json!(1)),
        ("/proposal/value", json!("")),
    ] {
        let mut bad = report();
        *bad["conflicts"][0].pointer_mut(pointer).unwrap() = value;
        assert_eq!(
            parse_report(&bad.to_string(), &review.sources).unwrap_err(),
            ErrorCode::AiResponse
        );
    }
    let mut forged = report();
    forged["conflicts"][0]["accepted"] = json!(true);
    assert!(parse_report(&forged.to_string(), &review.sources).is_err());
    assert!(
        parse_report(r#"{"conflicts":[]}"#, &review.sources)
            .unwrap()
            .is_empty()
    );
    assert_eq!(
        lib.ai_write(&id, &enabled(), req, &Gateway::default(), |_| Ok(()))
            .await
            .unwrap_err(),
        ErrorCode::AiResponse
    );
    assert!(lib.ai_conversations(&id).await.unwrap().is_empty());
}

#[tokio::test]
async fn applies_once_with_history_restores_pending_proposal_and_rejects_cross_project() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let (id, entity, req) = setup(&f).await;
    let turn = guardian(lib, &id, req).await;
    let sheets = lib.sheets(&id).await.unwrap();
    let age = async || {
        sheets
            .entity(&entity)
            .await
            .unwrap()
            .values
            .into_iter()
            .find(|v| v.field_id == AGE)
            .unwrap()
            .value
    };
    assert_eq!(age().await, "18 anos");
    let backup = lib.create_backup(&id).await.unwrap();
    let changed = lib.canon_decide(&id, &turn.id, 0, true).await.unwrap();
    assert_eq!(changed.issues[0].accepted, Some(true));
    assert_eq!(age().await, "20 anos");
    assert!(
        sheets
            .history(&entity)
            .await
            .unwrap()
            .iter()
            .any(|change| change.old_value == Some(json!("18 anos"))
                && change.new_value == Some(json!("20 anos")))
    );
    assert!(lib.canon_decide(&id, &turn.id, 0, true).await.is_err());
    let BackupCheck::Valid { token, .. } = lib.check_backup(&backup.file_name).await.unwrap()
    else {
        panic!("invalid backup")
    };
    let copy = lib.restore_backup(&token, "Outra ilha").await.unwrap();
    lib.open(&copy.id).await.unwrap();
    assert!(lib.canon_decide(&id, &turn.id, 0, false).await.is_err());
    let restored = lib
        .ai_history(&copy.id, &turn.conversation_id)
        .await
        .unwrap();
    assert_eq!(restored[0].issues[0].accepted, None);
    assert_eq!(restored[0].sources[1].facts[0].value, "18 anos");
    assert_eq!(lib.canon_labels(&copy.id, &entity).await.unwrap().len(), 3);
    assert_eq!(
        lib.canon_decide(&copy.id, &turn.id, 0, false)
            .await
            .unwrap()
            .issues[0]
            .accepted,
        Some(false)
    );
    assert!(lib.canon_decide(&copy.id, &turn.id, 0, true).await.is_err());
    lib.open(&id).await.unwrap();
    assert_eq!(
        lib.ai_history(&id, &turn.conversation_id).await.unwrap()[0].issues[0].accepted,
        Some(true)
    );
}

#[tokio::test]
async fn stale_or_deleted_target_cannot_be_replaced() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let (id, entity, req) = setup(&f).await;
    let turn = guardian(lib, &id, req).await;
    let sheets = lib.sheets(&id).await.unwrap();
    lib.canon_set(&id, &entity, AGE, Some(Proposal))
        .await
        .unwrap();
    assert_eq!(
        code_of(lib.canon_decide(&id, &turn.id, 0, true).await),
        ErrorCode::CanonChanged
    );
    lib.canon_set(&id, &entity, AGE, Some(Canon)).await.unwrap();
    sheets
        .set_value(&entity, AGE, &json!("19 anos"))
        .await
        .unwrap();
    assert_eq!(
        code_of(lib.canon_decide(&id, &turn.id, 0, true).await),
        ErrorCode::CanonChanged
    );
    assert!(
        sheets
            .entity(&entity)
            .await
            .unwrap()
            .values
            .iter()
            .any(|v| v.field_id == AGE && v.value == "19 anos")
    );
    sheets.delete_entity(&entity).await.unwrap();
    assert!(lib.canon_decide(&id, &turn.id, 0, true).await.is_err());
    assert_eq!(
        lib.ai_history(&id, &turn.conversation_id).await.unwrap()[0].issues[0].accepted,
        None
    );
}

#[tokio::test]
async fn phase_3_8_project_migrates_unclassified_and_restores_without_losing_data() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let folder = f.library_dir().join("old-book");
    std::fs::create_dir(&folder).unwrap();
    let migrations = f.dir.path().join("phase-3-8");
    std::fs::create_dir(&migrations).unwrap();
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("migrations/project");
    for entry in std::fs::read_dir(path).unwrap() {
        let entry = entry.unwrap();
        let name = entry.file_name();
        if name.to_string_lossy().ends_with(".sql") && name.to_string_lossy().as_ref() < "0022_" {
            std::fs::copy(entry.path(), migrations.join(name)).unwrap();
        }
    }
    let before = Migrator::new(migrations.as_path()).await.unwrap();
    assert_eq!(before.iter().last().unwrap().version, 21);
    let db = Database::open_with_migrator(&folder.join(PROJECT_DATABASE_FILE), &before)
        .await
        .unwrap();
    for sql in [
        "INSERT INTO project_meta (id,name,format_version,created_with,created_at,updated_at) VALUES ('old-book','Ilha',1,'0.1.0','2026-12-10T10:00:00.000Z','2026-12-10T10:00:00.000Z')",
        "INSERT INTO entities (id,category_id,template_id,name,summary,created_at,updated_at) VALUES ('e','category-character','template-character','Iara','Filha única','x','x')",
        "INSERT INTO entity_values(entity_id,field_id,value,updated_at) VALUES ('e','field-character-age',json_quote('18 anos'),'x')",
    ] {
        sqlx::query(sql).execute(db.pool()).await.unwrap();
    }
    db.close().await;
    assert_eq!(lib.reconcile().await.unwrap().registered, 1);
    lib.open("old-book").await.unwrap();
    assert_eq!(
        std::fs::read_dir(folder.join("backups")).unwrap().count(),
        1
    );
    let context = ContextRequest {
        node_id: None,
        selection: None,
        include_current: false,
        include_drafts: false,
        kinds: vec![SearchKind::Entity],
        query: "Iara".into(),
        budget: 1024,
        excluded: vec![],
    };
    let review = lib.ai_context("old-book", &context).await.unwrap();
    assert_eq!(review.sources[0].facts.len(), 2);
    assert!(
        review.sources[0]
            .facts
            .iter()
            .all(|fact| fact.status == Unclassified)
    );
    assert!(lib.canon_labels("old-book", "e").await.unwrap().is_empty());
    lib.canon_set("old-book", "e", "", Some(Canon))
        .await
        .unwrap();
    let backup = lib.create_backup("old-book").await.unwrap();
    let BackupCheck::Valid { token, .. } = lib.check_backup(&backup.file_name).await.unwrap()
    else {
        panic!("invalid backup")
    };
    let restored = lib.restore_backup(&token, "Ilha antiga").await.unwrap();
    lib.open(&restored.id).await.unwrap();
    let sheet = lib
        .sheets(&restored.id)
        .await
        .unwrap()
        .entity("e")
        .await
        .unwrap();
    assert_eq!(sheet.summary, "Filha única");
    assert_eq!(sheet.values[0].value, "18 anos");
    assert_eq!(
        lib.canon_labels(&restored.id, "e").await.unwrap()[0].status,
        Canon
    );
}

#[tokio::test]
async fn dates_are_readable_but_neither_partial_nor_formatted_fields_are_writable() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let (id, entity, req) = setup(&f).await;
    let sheets = lib.sheets(&id).await.unwrap();
    let date = "field-character-birth_date";
    let face = "field-character-face";
    let hair = "field-character-physical_traits";
    for field in [date, face, hair, "summary"] {
        lib.canon_set(&id, &entity, field, Some(Canon))
            .await
            .unwrap();
    }
    sheets
        .set_value(&entity, date, &json!({"year":2001,"month":1,"day":6}))
        .await
        .unwrap();
    sheets.set_value(&entity,face,&json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Cicatriz","marks":[{"type":"bold"}]}]}]})).await.unwrap();
    sheets.set_value(&entity,hair,&json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Cabelo azul"}]}]})).await.unwrap();
    let sources = lib.ai_context(&id, &req.context).await.unwrap().sources;
    assert!(sources[1].excerpt.contains("2001"));
    assert!(sources[1].excerpt.contains("Cicatriz"));
    assert!(
        !sources[1]
            .facts
            .iter()
            .any(|fact| fact.target == face || fact.target == date)
    );
    assert!(
        sources[1]
            .facts
            .iter()
            .any(|fact| fact.document && fact.target == hair)
    );
    sheets
        .set_summary(&entity, &"a".repeat(1900))
        .await
        .unwrap();
    let sources = lib.ai_context(&id, &req.context).await.unwrap().sources;
    assert!(sources[1].truncated);
    assert!(sources[1].facts.is_empty());
}

#[tokio::test]
async fn failed_decision_rolls_back_the_sheet_and_history_together() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let (id, entity, req) = setup(&f).await;
    let turn = guardian(lib, &id, req).await;
    let sheets = lib.sheets(&id).await.unwrap();
    let prior = sheets.history(&entity).await.unwrap();
    {
        let open = lib.open.lock().await;
        let pool = open.as_ref().unwrap().database.pool();
        sqlx::query("CREATE TRIGGER block_decision BEFORE UPDATE ON ai_turns BEGIN SELECT RAISE(ABORT,'test'); END;").execute(pool).await.unwrap();
    }
    assert_eq!(
        code_of(lib.canon_decide(&id, &turn.id, 0, true).await),
        ErrorCode::Database
    );
    assert_eq!(sheets.history(&entity).await.unwrap(), prior);
    assert!(
        sheets
            .entity(&entity)
            .await
            .unwrap()
            .values
            .iter()
            .any(|v| v.field_id == AGE && v.value == "18 anos")
    );
    assert_eq!(
        lib.ai_history(&id, &turn.conversation_id).await.unwrap()[0].issues[0].accepted,
        None
    );
}

#[tokio::test]
async fn old_turns_without_canon_metadata_can_still_be_read() {
    let f = Fixture::new().await;
    let lib = &f.library;
    let (id, _, req) = setup(&f).await;
    let mut old = serde_json::to_value(guardian(lib, &id, req).await).unwrap();
    old["mode"] = json!("analyze");
    old.as_object_mut().unwrap().remove("issues");
    old.as_object_mut().unwrap().remove("editorial");
    for source in old["sources"].as_array_mut().unwrap() {
        source.as_object_mut().unwrap().remove("facts");
    }
    let restored: AiTurn = serde_json::from_value(old).unwrap();
    assert!(restored.issues.is_empty());
    assert!(restored.editorial.is_none());
    assert!(restored.sources.iter().all(|src| src.facts.is_empty()));
}
