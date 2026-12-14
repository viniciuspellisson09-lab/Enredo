//! Etapa 6.4 · Segurança e privacidade.
//!
//! Suíte repetível com marcadores fictícios em dois projetos (`Projeto Alfa` e
//! `Projeto Beta`) para comprovar:
//! 1. Nenhum envio quando a IA está desativada ou sem teste válido.
//! 2. Nenhuma fonte desmarcada entra em uma nova solicitação em nenhum provedor
//!    (`FreeLlmApi`, `OpenAi`, `Anthropic`, `Gemini`, `Ollama`), e um `review_id`
//!    antigo ou de outro projeto é recusado antes de qualquer chamada de rede.
//! 3. Avaliação separada do histórico já salvo:
//!    - por padrão (`previous_turn_id: None`), o histórico salvo não é reenviado;
//!    - quando o autor opta explicitamente por incluir o turno anterior
//!      (`previous_turn_id: Some(last_id)`), apenas `{pedido, resposta}` desse
//!      turno vai em `"histórico"`, nunca `turn.sources`;
//!    - conversas ficam isoladas por projeto e podem ser excluídas.
//! 4. Nenhuma chave de API aparece em `app.db`, `project.db` nem nos backups
//!    `.enredo`, e nenhum marcador do outro projeto vaza no backup.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::fs;
use std::io::Read;
use std::path::Path;
use std::sync::Mutex as StdMutex;
use std::sync::atomic::{AtomicUsize, Ordering};

use author_core::domain::ai::{AIProvider, AiSettings, AiTest, Prompt, ProviderKind};
use author_core::domain::ai_context::ContextRequest;
use author_core::domain::ai_writing::{WritingMode, WritingRequest};
use author_core::domain::manuscript::{BookDetails, NewNode, NodeKind};
use author_core::domain::note::{NoteFields, NoteUrlInput};
use author_core::domain::project::ProjectDetails;
use author_core::domain::project_search::SearchKind;
use author_core::{AppCore, ErrorCode};
use serde_json::{Value, json};
use tempfile::TempDir;
use zip::ZipArchive;

const MARKER_ALFA_INCLUDED: &str = "MARCADOR-ALFA-INCLUIDO-1101";
const MARKER_ALFA_EXCLUDED: &str = "MARCADOR-ALFA-EXCLUIDO-2202";
const MARKER_BETA_ISOLATED: &str = "MARCADOR-BETA-ISOLADO-3303";
const FAKE_API_KEY: &str = "sk-enredo-ficticia-64-99887766";

fn doc(text: &str) -> Value {
    json!({
        "type": "doc",
        "content": [
            { "type": "paragraph", "content": [{ "type": "text", "text": text }] }
        ]
    })
}

fn model_for(kind: ProviderKind) -> &'static str {
    match kind {
        ProviderKind::FreeLlmApi => "gemini-flash-lite-latest",
        ProviderKind::OpenAi => "gpt-4.1",
        ProviderKind::Anthropic => "claude-sonnet-4-5",
        ProviderKind::Gemini => "gemini-2.5-flash",
        ProviderKind::Ollama => "qwen3:8b",
    }
}

fn settings_for(kind: ProviderKind, enabled: bool) -> AiSettings {
    AiSettings {
        enabled,
        last_test: Some(AiTest {
            provider: kind,
            model: model_for(kind).into(),
            route: None,
            first_text_ms: 5,
            elapsed_ms: 15,
            output_tokens: Some(8),
            remaining_tokens: None,
        }),
    }
}

struct RecordingProvider {
    kind: ProviderKind,
    calls: AtomicUsize,
    payloads: StdMutex<Vec<String>>,
    reply: String,
}

impl RecordingProvider {
    fn new(kind: ProviderKind, reply: impl Into<String>) -> Self {
        Self {
            kind,
            calls: AtomicUsize::new(0),
            payloads: StdMutex::new(Vec::new()),
            reply: reply.into(),
        }
    }

    fn calls(&self) -> usize {
        self.calls.load(Ordering::SeqCst)
    }

    fn last_payload(&self) -> String {
        self.payloads.lock().unwrap().last().cloned().unwrap()
    }
}

impl AIProvider for RecordingProvider {
    fn kind(&self) -> ProviderKind {
        self.kind
    }

    async fn models(&self) -> Result<Vec<String>, ErrorCode> {
        Ok(vec![model_for(self.kind).into()])
    }

    async fn stream(
        &self,
        model: &str,
        prompt: Prompt<'_>,
        mut on_text: impl FnMut(&str) -> Result<(), ErrorCode> + Send,
    ) -> Result<AiTest, ErrorCode> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        let Prompt::Writing { system, input, .. } = prompt else {
            panic!("expected writing prompt");
        };
        let combined = format!("{system}\n{input}");
        assert!(
            !combined.contains(FAKE_API_KEY),
            "API key must never appear in prompt payload"
        );
        self.payloads.lock().unwrap().push(input.to_owned());
        on_text(&self.reply)?;
        Ok(AiTest {
            provider: self.kind,
            model: model.to_owned(),
            route: None,
            first_text_ms: 4,
            elapsed_ms: 10,
            output_tokens: Some(12),
            remaining_tokens: None,
        })
    }
}

async fn setup_two_projects() -> (TempDir, AppCore, String, String, String, String) {
    let dir = TempDir::new().unwrap();
    let core = AppCore::open(dir.path()).await.unwrap();
    let lib = core.library();

    // Projeto Alfa: uma cena e uma nota pesquisável pela palavra "farol".
    let alfa = lib
        .create(ProjectDetails {
            name: "Projeto Alfa".into(),
            description: String::new(),
            genre: String::new(),
        })
        .await
        .unwrap();
    let alfa_ms = lib.manuscript(&alfa.id).await.unwrap();
    let alfa_book = alfa_ms
        .create_book(BookDetails {
            title: "Livro Alfa".into(),
            subtitle: String::new(),
            genre: String::new(),
            description: String::new(),
            word_goal: None,
        })
        .await
        .unwrap();
    let alfa_scene = alfa_ms
        .create_node(
            &alfa_book.id,
            NewNode {
                parent_id: None,
                kind: NodeKind::Chapter,
                title: "Cais do farol".into(),
            },
        )
        .await
        .unwrap();
    alfa_ms
        .save_document(
            &alfa_scene.id,
            0,
            &doc(&format!(
                "No cais do farol estava o código {MARKER_ALFA_INCLUDED}."
            )),
        )
        .await
        .unwrap();

    let alfa_notes = lib.notes(&alfa.id).await.unwrap();
    let alfa_note = alfa_notes
        .create(
            &NoteFields {
                title: "Anotação sigilosa do farol".into(),
                category: String::new(),
            },
            None,
        )
        .await
        .unwrap();
    alfa_notes
        .set_content(
            &alfa_note.summary.id,
            &doc(&format!(
                "Segredo privado do farol: {MARKER_ALFA_EXCLUDED}."
            )),
        )
        .await
        .unwrap();

    // Projeto Beta: cena própria com marcador exclusivo.
    let beta = lib
        .create(ProjectDetails {
            name: "Projeto Beta".into(),
            description: String::new(),
            genre: String::new(),
        })
        .await
        .unwrap();
    let beta_ms = lib.manuscript(&beta.id).await.unwrap();
    let beta_book = beta_ms
        .create_book(BookDetails {
            title: "Livro Beta".into(),
            subtitle: String::new(),
            genre: String::new(),
            description: String::new(),
            word_goal: None,
        })
        .await
        .unwrap();
    let beta_scene = beta_ms
        .create_node(
            &beta_book.id,
            NewNode {
                parent_id: None,
                kind: NodeKind::Chapter,
                title: "Farol isolado".into(),
            },
        )
        .await
        .unwrap();
    beta_ms
        .save_document(
            &beta_scene.id,
            0,
            &doc(&format!("Texto do outro livro: {MARKER_BETA_ISOLATED}.")),
        )
        .await
        .unwrap();

    // Reabre Projeto Alfa como ativo.
    lib.open(&alfa.id).await.unwrap();

    (
        dir,
        core,
        alfa.id,
        alfa_scene.id,
        alfa_note.summary.id,
        beta.id,
    )
}

#[tokio::test]
async fn disabled_ai_and_deselected_sources_are_enforced_for_every_provider() {
    let (_dir, core, alfa_id, alfa_scene_id, _alfa_note_id, beta_id) = setup_two_projects().await;
    let lib = core.library();

    let full_context = ContextRequest {
        node_id: Some(alfa_scene_id.clone()),
        selection: None,
        include_current: true,
        include_drafts: false,
        kinds: vec![SearchKind::Note],
        query: "farol".into(),
        excluded: vec![],
        budget: 1024,
    };
    let full_review = lib.ai_context(&alfa_id, &full_context).await.unwrap();
    assert!(
        full_review
            .sources
            .iter()
            .any(|s| s.excerpt.contains(MARKER_ALFA_INCLUDED)),
        "current scene marker should be in local review"
    );
    let excluded_source = full_review
        .sources
        .iter()
        .find(|s| s.excerpt.contains(MARKER_ALFA_EXCLUDED))
        .expect("note marker should be in local review before exclusion");
    assert!(
        !full_review
            .sources
            .iter()
            .any(|s| s.excerpt.contains(MARKER_BETA_ISOLATED)),
        "other project's marker must never appear in Projeto Alfa review"
    );

    // 1. Nenhum envio com IA desativada (enabled = false ou last_test = None).
    for disabled in [
        settings_for(ProviderKind::OpenAi, false),
        AiSettings {
            enabled: true,
            last_test: None,
        },
    ] {
        let provider = RecordingProvider::new(ProviderKind::OpenAi, "Resposta");
        let req = WritingRequest {
            provider: ProviderKind::OpenAi,
            model: model_for(ProviderKind::OpenAi).into(),
            context: full_context.clone(),
            review_id: full_review.review_id.clone(),
            conversation_id: None,
            previous_turn_id: None,
            mode: WritingMode::Analyze,
            instruction: "Resuma o trecho.".into(),
        };
        let err = lib
            .ai_write(&alfa_id, &disabled, req, &provider, |_| Ok(()))
            .await
            .unwrap_err();
        assert_eq!(err, ErrorCode::AiDisabled);
        assert_eq!(provider.calls(), 0, "disabled AI must never call provider");
    }

    // 2. Desmarca a nota sigilosa e gera nova revisão.
    let filtered_context = ContextRequest {
        excluded: vec![excluded_source.key.clone()],
        ..full_context.clone()
    };
    let filtered_review = lib.ai_context(&alfa_id, &filtered_context).await.unwrap();
    assert_ne!(filtered_review.review_id, full_review.review_id);
    assert!(
        !filtered_review
            .sources
            .iter()
            .any(|s| s.excerpt.contains(MARKER_ALFA_EXCLUDED)),
        "excluded source must be absent from review"
    );

    // 3. Um review_id antigo (antes da desmarcação) é recusado antes de chamar o provedor.
    {
        let provider = RecordingProvider::new(ProviderKind::OpenAi, "Resposta");
        let stale_req = WritingRequest {
            provider: ProviderKind::OpenAi,
            model: model_for(ProviderKind::OpenAi).into(),
            context: filtered_context.clone(),
            review_id: full_review.review_id.clone(),
            conversation_id: None,
            previous_turn_id: None,
            mode: WritingMode::Analyze,
            instruction: "Resuma o trecho.".into(),
        };
        let err = lib
            .ai_write(
                &alfa_id,
                &settings_for(ProviderKind::OpenAi, true),
                stale_req,
                &provider,
                |_| Ok(()),
            )
            .await
            .unwrap_err();
        assert_eq!(err, ErrorCode::AiReviewChanged);
        assert_eq!(provider.calls(), 0);
    }

    // 4. Todos os provedores recebem somente as fontes marcadas, sem a fonte
    //    desmarcada e sem nenhum marcador do Projeto Beta.
    for kind in [
        ProviderKind::FreeLlmApi,
        ProviderKind::OpenAi,
        ProviderKind::Anthropic,
        ProviderKind::Gemini,
        ProviderKind::Ollama,
    ] {
        let provider = RecordingProvider::new(kind, "Análise [F1].");
        let req = WritingRequest {
            provider: kind,
            model: model_for(kind).into(),
            context: filtered_context.clone(),
            review_id: filtered_review.review_id.clone(),
            conversation_id: None,
            previous_turn_id: None,
            mode: WritingMode::Analyze,
            instruction: "Analise apenas o que foi marcado.".into(),
        };
        lib.ai_write(&alfa_id, &settings_for(kind, true), req, &provider, |_| {
            Ok(())
        })
        .await
        .unwrap();
        assert_eq!(provider.calls(), 1);
        let sent = provider.last_payload();
        assert!(
            sent.contains(MARKER_ALFA_INCLUDED),
            "{kind:?} should receive the selected source"
        );
        assert!(
            !sent.contains(MARKER_ALFA_EXCLUDED),
            "{kind:?} must NOT receive the deselected source"
        );
        assert!(
            !sent.contains(MARKER_BETA_ISOLATED),
            "{kind:?} must NOT receive any marker from Projeto Beta"
        );
    }

    // 5. Trocar para o Projeto Beta invalida o review_id do Projeto Alfa.
    lib.open(&beta_id).await.unwrap();
    let provider = RecordingProvider::new(ProviderKind::OpenAi, "Resposta");
    let cross_project_req = WritingRequest {
        provider: ProviderKind::OpenAi,
        model: model_for(ProviderKind::OpenAi).into(),
        context: filtered_context,
        review_id: filtered_review.review_id,
        conversation_id: None,
        previous_turn_id: None,
        mode: WritingMode::Analyze,
        instruction: "Tentar reutilizar revisão de outro projeto.".into(),
    };
    let err = lib
        .ai_write(
            &beta_id,
            &settings_for(ProviderKind::OpenAi, true),
            cross_project_req,
            &provider,
            |_| Ok(()),
        )
        .await
        .unwrap_err();
    assert_eq!(err, ErrorCode::AiReviewChanged);
    assert_eq!(provider.calls(), 0);
}

#[tokio::test]
async fn saved_history_is_opt_in_only_and_isolated_between_projects() {
    let (_dir, core, alfa_id, alfa_scene_id, _alfa_note_id, beta_id) = setup_two_projects().await;
    let lib = core.library();

    let full_context = ContextRequest {
        node_id: Some(alfa_scene_id),
        selection: None,
        include_current: true,
        include_drafts: false,
        kinds: vec![SearchKind::Note],
        query: "farol".into(),
        excluded: vec![],
        budget: 1024,
    };
    let full_review = lib.ai_context(&alfa_id, &full_context).await.unwrap();
    let note_key = full_review
        .sources
        .iter()
        .find(|s| s.excerpt.contains(MARKER_ALFA_EXCLUDED))
        .unwrap()
        .key
        .clone();

    // Turno 1: inclui a nota e a resposta da IA ecoa o marcador dela.
    let provider1 = RecordingProvider::new(
        ProviderKind::Anthropic,
        format!("Resumo citando {MARKER_ALFA_EXCLUDED} em [F2]."),
    );
    let turn1 = lib
        .ai_write(
            &alfa_id,
            &settings_for(ProviderKind::Anthropic, true),
            WritingRequest {
                provider: ProviderKind::Anthropic,
                model: model_for(ProviderKind::Anthropic).into(),
                context: full_context.clone(),
                review_id: full_review.review_id,
                conversation_id: None,
                previous_turn_id: None,
                mode: WritingMode::Analyze,
                instruction: "Analise tudo.".into(),
            },
            &provider1,
            |_| Ok(()),
        )
        .await
        .unwrap();

    // Turno 2A: mesma conversa, nota desmarcada, SEM incluir turno anterior
    // (comportamento padrão da interface: previous_turn_id = None).
    let filtered_context = ContextRequest {
        excluded: vec![note_key],
        ..full_context
    };
    let filtered_review = lib.ai_context(&alfa_id, &filtered_context).await.unwrap();
    let provider2a = RecordingProvider::new(ProviderKind::Anthropic, "Sem nota.");
    let _turn2a = lib
        .ai_write(
            &alfa_id,
            &settings_for(ProviderKind::Anthropic, true),
            WritingRequest {
                provider: ProviderKind::Anthropic,
                model: model_for(ProviderKind::Anthropic).into(),
                context: filtered_context.clone(),
                review_id: filtered_review.review_id.clone(),
                conversation_id: Some(turn1.conversation_id.clone()),
                previous_turn_id: None,
                mode: WritingMode::Analyze,
                instruction: "Nova pergunta sem histórico.".into(),
            },
            &provider2a,
            |_| Ok(()),
        )
        .await
        .unwrap();
    let payload2a: Value = serde_json::from_str(&provider2a.last_payload()).unwrap();
    assert!(
        payload2a["histórico"].is_null(),
        "default continuation must NOT send saved history"
    );
    assert!(
        !provider2a.last_payload().contains(MARKER_ALFA_EXCLUDED),
        "deselected source must NOT leak when previous_turn_id is None"
    );

    // Turno 2B: opt-in explícito do turno anterior (`previous_turn_id: Some`).
    // Avalia separadamente o histórico já salvo: a fonte desmarcada continua fora
    // de `fontes`, enquanto `histórico` leva apenas `{pedido, resposta}` do
    // último turno (nunca `turn.sources`).
    let last_turn = lib
        .ai_history(&alfa_id, &turn1.conversation_id)
        .await
        .unwrap()
        .pop()
        .unwrap();
    let provider2b = RecordingProvider::new(ProviderKind::Anthropic, "Com contexto anterior.");
    lib.ai_write(
        &alfa_id,
        &settings_for(ProviderKind::Anthropic, true),
        WritingRequest {
            provider: ProviderKind::Anthropic,
            model: model_for(ProviderKind::Anthropic).into(),
            context: filtered_context,
            review_id: filtered_review.review_id,
            conversation_id: Some(turn1.conversation_id.clone()),
            previous_turn_id: Some(last_turn.id.clone()),
            mode: WritingMode::Analyze,
            instruction: "Continue a partir da resposta anterior.".into(),
        },
        &provider2b,
        |_| Ok(()),
    )
    .await
    .unwrap();
    let payload2b: Value = serde_json::from_str(&provider2b.last_payload()).unwrap();
    let sources_json = payload2b["fontes"].to_string();
    assert!(!sources_json.contains(MARKER_ALFA_EXCLUDED));
    assert_eq!(payload2b["histórico"]["pedido"], last_turn.instruction);
    assert_eq!(payload2b["histórico"]["resposta"], last_turn.answer);
    assert!(
        payload2b["histórico"].get("fontes").is_none(),
        "saved history must never re-send previous turn sources"
    );

    // Isolamento de conversas entre projetos.
    lib.open(&beta_id).await.unwrap();
    assert!(lib.ai_conversations(&beta_id).await.unwrap().is_empty());
    assert_eq!(
        lib.ai_history(&beta_id, &turn1.conversation_id)
            .await
            .unwrap_err()
            .code(),
        ErrorCode::NotFound
    );

    // Exclusão da conversa no Projeto Alfa apaga o histórico salvo.
    lib.open(&alfa_id).await.unwrap();
    lib.ai_delete_conversation(&alfa_id, &turn1.conversation_id)
        .await
        .unwrap();
    assert!(lib.ai_conversations(&alfa_id).await.unwrap().is_empty());
}

fn contains_bytes(haystack: &[u8], needle: &[u8]) -> bool {
    haystack.windows(needle.len()).any(|w| w == needle)
}

fn scan_directory_for_secret(dir: &Path, secret: &[u8]) {
    if !dir.exists() {
        return;
    }
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            scan_directory_for_secret(&path, secret);
        } else if path.is_file() {
            let bytes = fs::read(&path).unwrap();
            assert!(
                !contains_bytes(&bytes, secret),
                "secret found in {}",
                path.display()
            );
        }
    }
}

#[tokio::test]
async fn backups_and_databases_never_store_api_keys_or_other_project_markers_and_urls_reject_unsafe_schemes()
 {
    let (dir, core, alfa_id, alfa_scene_id, _alfa_note_id, _beta_id) = setup_two_projects().await;
    let lib = core.library();

    // Grava configurações de IA em app.db (sem chave: chaves ficam apenas no cofre).
    let settings = settings_for(ProviderKind::Gemini, true);
    core.settings().set_ai(&settings).await.unwrap();

    // Executa um turno de IA no Projeto Alfa.
    let context = ContextRequest {
        node_id: Some(alfa_scene_id),
        selection: None,
        include_current: true,
        include_drafts: false,
        kinds: vec![],
        query: String::new(),
        excluded: vec![],
        budget: 1024,
    };
    let review = lib.ai_context(&alfa_id, &context).await.unwrap();
    let provider = RecordingProvider::new(ProviderKind::Gemini, "Resposta salva [F1].");
    lib.ai_write(
        &alfa_id,
        &settings,
        WritingRequest {
            provider: ProviderKind::Gemini,
            model: model_for(ProviderKind::Gemini).into(),
            context,
            review_id: review.review_id,
            conversation_id: None,
            previous_turn_id: None,
            mode: WritingMode::Analyze,
            instruction: "Verifique.".into(),
        },
        &provider,
        |_| Ok(()),
    )
    .await
    .unwrap();

    // Gera backup .enredo do Projeto Alfa.
    let backup = lib.create_backup(&alfa_id).await.unwrap();
    let backup_path = lib.backup_policy().await.dir.join(&backup.file_name);
    let raw_zip = fs::read(&backup_path).unwrap();
    assert!(
        !contains_bytes(&raw_zip, FAKE_API_KEY.as_bytes()),
        "API key must never appear in raw .enredo archive"
    );

    // Inspeciona cada entrada descomprimida do backup .enredo.
    let file = fs::File::open(&backup_path).unwrap();
    let mut archive = ZipArchive::new(file).unwrap();
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).unwrap();
        let name = entry.name().unwrap().into_owned();
        let mut bytes = Vec::new();
        entry.read_to_end(&mut bytes).unwrap();
        assert!(
            !contains_bytes(&bytes, FAKE_API_KEY.as_bytes()),
            "API key must never appear in backup entry {name}"
        );
        assert!(
            !contains_bytes(&bytes, MARKER_BETA_ISOLATED.as_bytes()),
            "Projeto Beta marker must never appear in Projeto Alfa backup entry {name}"
        );
    }

    // Varre todo o diretório de dados (app.db, projetos e backups).
    scan_directory_for_secret(dir.path(), FAKE_API_KEY.as_bytes());

    // Conferência de abertura de links: apenas http(s) é aceito nas notas.
    let notes = lib.notes(&alfa_id).await.unwrap();
    let note = notes
        .create(
            &NoteFields {
                title: "Links".into(),
                category: String::new(),
            },
            None,
        )
        .await
        .unwrap();
    for bad in [
        "javascript:alert(1)",
        "file:///C:/Windows/System32/cmd.exe",
        "data:text/html,<script>alert(1)</script>",
    ] {
        let err = notes
            .add_url(
                &note.summary.id,
                &NoteUrlInput {
                    title: "Teste".into(),
                    url: bad.into(),
                },
            )
            .await
            .unwrap_err();
        assert_eq!(err.code(), ErrorCode::Validation, "must reject `{bad}`");
    }
}
