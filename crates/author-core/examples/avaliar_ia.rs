//! Roteiro reproduzível com dados fictícios e banco temporário. Nunca abre a biblioteca do usuário.
use author_core::AppCore;
use author_core::domain::ai::{AIProvider, AiSettings, Prompt, ProviderKind, valid_test_answer};
use author_core::domain::ai_context::ContextRequest;
use author_core::domain::ai_writing::{WritingMode, WritingRequest};
use author_core::domain::manuscript::{BookDetails, NewNode, NodeKind};
use author_core::domain::project::ProjectDetails;
use author_core::domain::project_search::SearchKind;
use author_core::infrastructure::providers::Provider;
use serde::Deserialize;
use serde_json::json;
use std::time::Instant;

#[derive(Deserialize)]
struct Case {
    mode: WritingMode,
    scene: String,
    request: String,
    companion: Option<Companion>,
}

#[derive(Deserialize)]
struct Companion {
    query: String,
    scene: String,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    let (kind, key) = match args.first().map(String::as_str) {
        Some("ollama") => (ProviderKind::Ollama, None),
        Some("freellmapi") if args.iter().any(|s| s == "--permitir-nuvem") => {
            let mut key = String::new();
            std::io::stdin().read_line(&mut key)?;
            (ProviderKind::FreeLlmApi, Some(key.trim().into()))
        }
        _ => return Err(
            "Use ollama MODELO ou freellmapi MODELO --permitir-nuvem (chave pela entrada padrão)."
                .into(),
        ),
    };
    let model = args.get(1).ok_or("Falta o modelo")?;
    let selected = args
        .iter()
        .find_map(|s| s.strip_prefix("--casos="))
        .map(|s| {
            s.split(',')
                .map(str::parse::<usize>)
                .collect::<Result<Vec<_>, _>>()
        })
        .transpose()?
        .unwrap_or_default();
    if selected.iter().any(|n| !(1..=30).contains(n)) {
        return Err("Use números de caso de 1 a 30".into());
    }
    let api = Provider::new(kind, key).map_err(|e| format!("{e:?}"))?;
    if !api
        .models()
        .await
        .map_err(|e| format!("{e:?}"))?
        .contains(model)
    {
        return Err("Modelo ausente do catálogo".into());
    }
    let mut answer = String::new();
    let test = api
        .stream(model, Prompt::Test, |s| {
            answer.push_str(s);
            Ok(())
        })
        .await
        .map_err(|e| format!("{e:?}"))?;
    if !valid_test_answer(&answer) {
        return Err("Teste fictício sem confirmação".into());
    }
    println!("{}", json!({"test":test}));
    let settings = AiSettings {
        enabled: true,
        last_test: Some(test),
    };
    let dir = tempfile::tempdir()?;
    let core = AppCore::open(dir.path()).await?;
    let lib = core.library();
    let id = lib
        .create(ProjectDetails {
            name: "Avaliação".into(),
            genre: String::new(),
            description: String::new(),
        })
        .await?
        .id;
    let ms = lib.manuscript(&id).await?;
    let book = ms
        .create_book(BookDetails {
            title: "Amostras".into(),
            subtitle: String::new(),
            genre: String::new(),
            description: String::new(),
            word_goal: None,
        })
        .await?;
    let mut cases: Vec<Case> =
        serde_json::from_str(include_str!("../tests/fixtures/writing.pt-BR.json"))?;
    cases.extend(serde_json::from_str::<Vec<Case>>(include_str!(
        "../tests/fixtures/editorial.pt-BR.json"
    ))?);
    if cases.len() != 30 {
        return Err("Esperados trinta casos".into());
    }
    let mut failed = 0;
    for (i, case) in cases.into_iter().enumerate() {
        let number = i + 1;
        if !selected.is_empty() && !selected.contains(&number) {
            continue;
        }
        let node = ms
            .create_node(
                &book.id,
                NewNode {
                    kind: NodeKind::Chapter,
                    parent_id: None,
                    title: format!("Caso {number}"),
                },
            )
            .await?;
        let content = json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":case.scene}]}]});
        ms.save_document(&node.id, 0, &content).await?;
        // Outra origem pesquisável. O marcador não existe nas outras cenas.
        let pair = case.companion.is_some();
        if let Some(companion) = &case.companion {
            let extra = ms
                .create_node(
                    &book.id,
                    NewNode {
                        kind: NodeKind::Chapter,
                        parent_id: None,
                        title: "Livro de bordo".into(),
                    },
                )
                .await?;
            let other = json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":companion.scene}]}]});
            ms.save_document(&extra.id, 0, &other).await?;
        }
        let context = ContextRequest {
            node_id: Some(node.id.clone()),
            selection: Some(case.scene),
            include_current: true,
            include_drafts: false,
            kinds: if pair { vec![SearchKind::Node] } else { vec![] },
            query: case.companion.map_or_else(String::new, |extra| extra.query),
            excluded: vec![],
            budget: 1536,
        };
        let review = lib.ai_context(&id, &context).await?;
        let count = review.sources.len();
        if count != 1 + usize::from(pair) || review.sources.iter().any(|s| s.truncated) {
            return Err(format!("Fontes inesperadas no caso {number}").into());
        }
        let request = WritingRequest {
            provider: kind,
            model: model.clone(),
            context,
            review_id: review.review_id,
            conversation_id: None,
            previous_turn_id: None,
            mode: case.mode,
            instruction: case.request,
        };
        let mut row =
            json!({"case":number,"sources":count,"mode":case.mode,"provider":kind,"model":model});
        let start = Instant::now();
        let result = lib
            .ai_write(&id, &settings, request, &api, |_| Ok(()))
            .await;
        row["totalMs"] = json!(start.elapsed().as_millis());
        match result {
            Ok(turn) => {
                row["metrics"] = json!(turn.metrics);
                row["issues"] = json!(turn.issues.len());
                if let Some(report) = &turn.editorial {
                    row["items"] = json!(report.items.len());
                }
                if args.iter().any(|s| s == "--leituras") {
                    row["reading"] = json!(turn.answer);
                    row["evidence"] = json!(turn.editorial);
                    row["conflicts"] = json!(turn.issues);
                }
            }
            Err(code) => {
                row["error"] = json!(code);
                failed += 1;
            }
        }
        println!("{row}");
        let doc = ms.document(&node.id).await?;
        if doc.revision != 1 || doc.content != content {
            return Err("A passagem mudou".into());
        }
    }
    core.close().await;
    if let Some(path) = args.iter().find_map(|s| s.strip_prefix("--capitu=")) {
        use sha2::{Digest, Sha256};
        let bytes = std::fs::read(path)?;
        if format!("{:x}", Sha256::digest(&bytes))
            != "5c8b88cf5a8e1f9670e02b86f0397594a5483391ec1d5b9bd1bcd7173fecba01"
        {
            return Err("Arquivo CAPITU diferente da versão de referência".into());
        }
        for (key, mark) in [(5, '?'), (138, '!')] {
            let line = std::str::from_utf8(&bytes)?
                .lines()
                .nth(key)
                .ok_or("Caso ausente")?;
            let item: serde_json::Value = serde_json::from_str(line)?;
            if item["key"] != key {
                return Err("Chave inesperada no CAPITU".into());
            }
            let mut output = String::new();
            let prompt = Prompt::Writing {
                system: "Responda em português brasileiro.",
                input: item["prompt"].as_str().ok_or("Pedido ausente")?,
                structured: None,
                max_tokens: 1024,
            };
            let mut result = json!({"capitu":key});
            match api
                .stream(model, prompt, |part| {
                    output.push_str(part);
                    Ok(())
                })
                .await
            {
                Ok(metrics) => {
                    result["metrics"] = json!(metrics);
                    result["constraintPassed"] =
                        json!(!output.trim().is_empty() && !output.contains(mark));
                }
                Err(code) => {
                    result["error"] = json!(code);
                    failed += 1;
                }
            }
            println!("{result}");
        }
    }
    if failed > 0 {
        return Err(format!("{failed} casos sem resposta válida").into());
    }
    Ok(())
}
