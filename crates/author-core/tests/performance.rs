//! Medições das metas de desempenho da FASE 1 (plano, seção 11), com
//! manuscritos sintéticos gerados aqui.
//!
//! Ficam fora da rodada comum (`#[ignore]`) porque só fazem sentido com
//! otimização. Para rodar:
//!
//! ```text
//! cargo test --release -p author-core --test performance -- --ignored --nocapture --test-threads=1
//! ```
//!
//! Cada medição imprime o tempo (mediana de várias execuções, depois de uma
//! de aquecimento) e falha se a meta não for cumprida.

use std::time::{Duration, Instant};

use author_core::AppCore;
use author_core::domain::manuscript::{BookDetails, ManuscriptNode, NewNode, NodeKind};
use author_core::domain::project::ProjectDetails;
use serde_json::{Value, json};
use tempfile::TempDir;

/// Sílabas do gerador. As palavras não têm sentido de propósito (o texto é
/// sintético), mas variam como num texto real, para o backup comprimir de
/// forma realista.
const SYLLABLES: [&str; 40] = [
    "ma", "re", "ca", "sa", "ven", "to", "ni", "te", "lo", "da", "pe", "dro", "a", "no", "che",
    "gou", "va", "gar", "so", "bre", "te", "lha", "an", "ti", "go", "es", "ta", "ção", "ri", "be",
    "ló", "mu", "lhe", "is", "or", "fu", "zé", "quei", "xo", "lu",
];

/// Gerador determinístico (congruencial linear), para medições repetíveis.
struct Synthetic(u64);

impl Synthetic {
    fn next(&mut self, below: usize) -> usize {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        usize::try_from(self.0 >> 33).unwrap_or_default() % below
    }

    fn word(&mut self) -> String {
        let syllables = 1 + self.next(4);
        (0..syllables)
            .map(|_| SYLLABLES[self.next(SYLLABLES.len())])
            .collect()
    }

    /// Documento do editor com `words` palavras, em parágrafos de 100.
    fn document(&mut self, words: usize) -> Value {
        let mut paragraphs = Vec::new();
        let mut left = words;
        while left > 0 {
            let size = left.min(100);
            let text: Vec<String> = (0..size).map(|_| self.word()).collect();
            paragraphs.push(json!({
                "type": "paragraph",
                "content": [{ "type": "text", "text": text.join(" ") }],
            }));
            left -= size;
        }
        json!({ "type": "doc", "content": paragraphs })
    }
}

fn details(name: &str) -> ProjectDetails {
    ProjectDetails {
        name: name.to_owned(),
        description: String::from("Manuscrito sintético para medir desempenho."),
        genre: String::new(),
    }
}

fn book(title: &str) -> BookDetails {
    BookDetails {
        title: title.to_owned(),
        subtitle: String::new(),
        genre: String::new(),
        description: String::new(),
        word_goal: None,
    }
}

fn node(kind: NodeKind, parent_id: Option<&str>, title: String) -> NewNode {
    NewNode {
        kind,
        parent_id: parent_id.map(str::to_owned),
        title,
    }
}

/// Mediana de `runs` execuções, depois de uma de aquecimento.
async fn median<F, Fut>(runs: usize, mut operation: F) -> Duration
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = ()>,
{
    operation().await;
    let mut times = Vec::with_capacity(runs);
    for _ in 0..runs {
        let started = Instant::now();
        operation().await;
        times.push(started.elapsed());
    }
    times.sort();
    times[runs / 2]
}

fn report(what: &str, took: Duration, goal: Duration) {
    println!(
        "MEDIÇÃO | {what} | {:.1} ms | meta {} ms",
        took.as_secs_f64() * 1000.0,
        goal.as_millis()
    );
    assert!(took < goal, "{what}: {took:?} passou da meta de {goal:?}");
}

#[tokio::test]
#[ignore = "medição de desempenho: rodar com --release"]
async fn text_of_5000_words_opens_in_300_ms_and_saves_in_100_ms() {
    let data = TempDir::new().unwrap();
    let core = AppCore::open(data.path()).await.unwrap();
    let project = core
        .library()
        .create(details("Sintético: texto"))
        .await
        .unwrap();
    let manuscript = core.library().manuscript(&project.id).await.unwrap();
    let book = manuscript.create_book(book("Livro")).await.unwrap();
    let chapter = manuscript
        .create_node(&book.id, node(NodeKind::Chapter, None, String::from("Um")))
        .await
        .unwrap();

    let mut synthetic = Synthetic(7);
    let content = synthetic.document(5_000);
    let saved = manuscript
        .save_document(&chapter.id, 0, &content)
        .await
        .unwrap();
    assert_eq!(saved.word_count, 5_000);

    let open = median(9, || async {
        let document = manuscript.document(&chapter.id).await.unwrap();
        assert_eq!(document.word_count, 5_000);
    })
    .await;
    report(
        "abrir texto de 5.000 palavras (núcleo)",
        open,
        Duration::from_millis(300),
    );

    // Cada salvamento parte da revisão anterior, como o editor faz.
    let first_revision = saved.revision;
    let mut revision = first_revision;
    let versions = [synthetic.document(5_000), synthetic.document(5_000)];
    let save = median(9, || {
        let base = revision;
        revision += 1;
        let content = &versions[usize::try_from(base % 2).unwrap()];
        let manuscript = &manuscript;
        let chapter_id = chapter.id.clone();
        async move {
            let saved = manuscript
                .save_document(&chapter_id, base, content)
                .await
                .unwrap();
            assert_eq!(saved.revision, base + 1);
        }
    })
    .await;
    assert_eq!(
        manuscript.document(&chapter.id).await.unwrap().revision,
        first_revision + 10
    );
    report(
        "salvar texto de 5.000 palavras (núcleo)",
        save,
        Duration::from_millis(100),
    );
    core.close().await;
}

#[tokio::test]
#[ignore = "medição de desempenho: rodar com --release"]
async fn outline_of_a_book_with_1000_nodes_opens_in_200_ms() {
    let data = TempDir::new().unwrap();
    let core = AppCore::open(data.path()).await.unwrap();
    let project = core
        .library()
        .create(details("Sintético: estrutura"))
        .await
        .unwrap();
    let manuscript = core.library().manuscript(&project.id).await.unwrap();
    let book = manuscript.create_book(book("Livro")).await.unwrap();

    // 50 capítulos com 19 cenas cada: 1.000 itens.
    for chapter_number in 1..=50 {
        let chapter: ManuscriptNode = manuscript
            .create_node(
                &book.id,
                node(
                    NodeKind::Chapter,
                    None,
                    format!("Capítulo {chapter_number}"),
                ),
            )
            .await
            .unwrap();
        for scene_number in 1..=19 {
            manuscript
                .create_node(
                    &book.id,
                    node(
                        NodeKind::Scene,
                        Some(&chapter.id),
                        format!("Cena {chapter_number}.{scene_number}"),
                    ),
                )
                .await
                .unwrap();
        }
    }

    let took = median(9, || async {
        let outline = manuscript.outline(&book.id).await.unwrap();
        assert_eq!(outline.nodes.len(), 1_000);
    })
    .await;
    report(
        "abrir estrutura de livro com 1.000 itens (núcleo)",
        took,
        Duration::from_millis(200),
    );
    core.close().await;
}

#[tokio::test]
#[ignore = "medição de desempenho: rodar com --release"]
async fn backup_of_a_500000_word_project_takes_less_than_10_s() {
    let data = TempDir::new().unwrap();
    let core = AppCore::open(data.path()).await.unwrap();
    let project = core
        .library()
        .create(details("Sintético: backup"))
        .await
        .unwrap();
    let manuscript = core.library().manuscript(&project.id).await.unwrap();
    let book = manuscript.create_book(book("Livro")).await.unwrap();

    // 20 capítulos com 5 cenas de 5.000 palavras: 500.000 palavras.
    let mut synthetic = Synthetic(11);
    for chapter_number in 1..=20 {
        let chapter = manuscript
            .create_node(
                &book.id,
                node(
                    NodeKind::Chapter,
                    None,
                    format!("Capítulo {chapter_number}"),
                ),
            )
            .await
            .unwrap();
        for scene_number in 1..=5 {
            let scene = manuscript
                .create_node(
                    &book.id,
                    node(
                        NodeKind::Scene,
                        Some(&chapter.id),
                        format!("Cena {scene_number}"),
                    ),
                )
                .await
                .unwrap();
            manuscript
                .save_document(&scene.id, 0, &synthetic.document(5_000))
                .await
                .unwrap();
        }
    }
    let books = manuscript.books().await.unwrap();
    assert_eq!(books[0].word_count, 500_000);

    let started = Instant::now();
    let backup = core.library().create_backup(&project.id).await.unwrap();
    let took = started.elapsed();
    println!(
        "MEDIÇÃO | tamanho do backup de 500.000 palavras | {:.1} MB",
        backup.size_bytes as f64 / 1_000_000.0
    );
    report(
        "backup de projeto com 500.000 palavras",
        took,
        Duration::from_secs(10),
    );
    core.close().await;
}
