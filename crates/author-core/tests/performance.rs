//! Medições das metas de desempenho das fases 1 a 3 e 5, com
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
//! de aquecimento) e verifica a meta quando definida.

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

// ------------------------------------------------------------------ FASE 2

/// Nome sintético com inicial maiúscula (fichas).
fn title_case(word: &str) -> String {
    let mut chars = word.chars();
    chars
        .next()
        .map(|first| first.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

/// Metas da FASE 2 (plano, seção 14), num só projeto sintético: 1.000
/// personagens, 2.000 acontecimentos datados, 5.000 relações e 1.000.000 de
/// palavras no manuscrito.
#[tokio::test]
#[ignore = "medição de desempenho: rodar com --release"]
async fn world_of_1000_sheets_meets_the_phase_2_and_3_goals() {
    use author_core::domain::calendar::DateParts;
    use author_core::domain::relationship::NewRelationship;
    use author_core::domain::timeline::EventDatesInput;

    let data = TempDir::new().unwrap();
    let core = AppCore::open(data.path()).await.unwrap();
    let project = core
        .library()
        .create(details("Sintético: mundo"))
        .await
        .unwrap();
    let manuscript = core.library().manuscript(&project.id).await.unwrap();
    let sheets = core.library().sheets(&project.id).await.unwrap();
    let mut synthetic = Synthetic(23);
    let built = Instant::now();
    let mut step = Instant::now();
    let phase = |step: &mut Instant, what: &str| {
        println!(
            "MEDIÇÃO | montar: {what} | {:.1} s | sem meta",
            step.elapsed().as_secs_f64()
        );
        *step = Instant::now();
    };

    // 1.000.000 de palavras: 40 capítulos com 5 cenas de 5.000 palavras.
    let book = manuscript.create_book(book("Livro")).await.unwrap();
    let mut scenes = Vec::new();
    for chapter_number in 1..=40 {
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
            scenes.push(scene.id);
        }
    }
    assert_eq!(manuscript.books().await.unwrap()[0].word_count, 1_000_000);

    phase(&mut step, "manuscrito");
    // 1.000 personagens com resumo e um apelido.
    let mut people = Vec::new();
    for number in 0..1_000 {
        let name = format!("{} {number}", title_case(&synthetic.word()));
        let sheet = sheets
            .create_entity("category-character", &name)
            .await
            .unwrap();
        let summary: Vec<String> = (0..30).map(|_| synthetic.word()).collect();
        sheets
            .set_summary(&sheet.id, &summary.join(" "))
            .await
            .unwrap();
        sheets
            .set_aliases(&sheet.id, &[title_case(&synthetic.word())])
            .await
            .unwrap();
        people.push((sheet.id, name));
    }

    phase(&mut step, "personagens");
    // 2.000 acontecimentos datados, de 1800 a 1999.
    for number in 0..2_000 {
        let event = sheets
            .create_entity("category-event", &format!("Acontecimento {number}"))
            .await
            .unwrap();
        let start = DateParts {
            calendar_id: None,
            era: None,
            year: 1_800 + i64::try_from(synthetic.next(200)).unwrap(),
            month: Some(1 + u32::try_from(synthetic.next(12)).unwrap()),
            day: Some(1 + u32::try_from(synthetic.next(28)).unwrap()),
            hour: None,
            minute: None,
        };
        sheets
            .set_event_dates(
                &event.id,
                EventDatesInput {
                    start: Some(start),
                    end: None,
                },
            )
            .await
            .unwrap();
    }

    phase(&mut step, "acontecimentos");
    // 5.000 relações entre os personagens, com tipos prontos variados.
    let types = sheets.relationship_types().await.unwrap();
    let mut made = 0;
    while made < 5_000 {
        let source = &people[synthetic.next(people.len())].0;
        let target = &people[synthetic.next(people.len())].0;
        if source == target {
            continue;
        }
        sheets
            .create_relationship(
                source,
                NewRelationship {
                    type_id: types[synthetic.next(types.len())].id.clone(),
                    source_id: source.clone(),
                    target_id: target.clone(),
                    state: String::new(),
                    intensity: None,
                },
            )
            .await
            .unwrap();
        made += 1;
    }
    phase(&mut step, "relações");
    // Cada personagem aparece numa cena.
    for (index, (id, _)) in people.iter().enumerate() {
        sheets
            .link_scene(&scenes[index % scenes.len()], id)
            .await
            .unwrap();
    }
    println!(
        "MEDIÇÃO | montar o mundo sintético | {:.1} s | sem meta",
        built.elapsed().as_secs_f64()
    );

    // Abrir uma ficha: a ficha, as relações e onde aparece (o que a tela pede).
    let (probe_id, probe_name) = people[500].clone();
    let open = median(9, || async {
        let sheet = sheets.entity(&probe_id).await.unwrap();
        assert_eq!(sheet.name, probe_name);
        sheets.entity_relationships(&probe_id).await.unwrap();
        assert_eq!(sheets.appearances(&probe_id).await.unwrap().len(), 1);
    })
    .await;
    report(
        "abrir ficha num mundo de 1.000 fichas (núcleo)",
        open,
        Duration::from_millis(150),
    );

    // O painel "Nesta cena": ligadas e sugestões (5.000 palavras contra os
    // nomes e apelidos de 3.000 fichas). Mesma meta de abrir uma ficha.
    let cast = median(9, || async {
        let cast = sheets.scene_cast(&scenes[0]).await.unwrap();
        assert_eq!(cast.linked.len(), 5);
    })
    .await;
    report(
        "painel \"Nesta cena\" com 3.000 fichas (núcleo)",
        cast,
        Duration::from_millis(150),
    );

    // A lista é filtrada na tela; o núcleo entrega a categoria inteira.
    let list = median(9, || async {
        let all = sheets.entities("category-character").await.unwrap();
        assert_eq!(all.len(), 1_000);
        let filtered = all.iter().filter(|e| e.name.contains("5")).count();
        assert!(filtered > 0);
    })
    .await;
    report(
        "listar 1.000 fichas com filtro (núcleo)",
        list,
        Duration::from_millis(200),
    );

    let timeline = median(9, || async {
        let timeline = sheets.timeline(None).await.unwrap();
        assert_eq!(timeline.events.len(), 2_000);
    })
    .await;
    report(
        "cronologia com 2.000 acontecimentos (núcleo)",
        timeline,
        Duration::from_millis(300),
    );

    // Ao abrir o projeto, o índice é montado em segundo plano, em lotes. As
    // gravações do autor continuam entrando entre um lote e outro.
    let building = core.library().search(&project.id).await.unwrap();
    let started = Instant::now();
    let background = tokio::spawn(async move { building.refresh_in_background().await });
    let mut slowest = Duration::ZERO;
    for (person, _) in people.iter().take(5) {
        tokio::time::sleep(Duration::from_millis(300)).await;
        let edit = Instant::now();
        sheets
            .set_summary(person, "Resumo novo durante a montagem")
            .await
            .unwrap();
        slowest = slowest.max(edit.elapsed());
    }
    background.await.unwrap().unwrap();
    println!(
        "MEDIÇÃO | montar o índice inteiro da busca | {:.1} ms | sem meta",
        started.elapsed().as_secs_f64() * 1000.0
    );
    report(
        "gravar uma ficha enquanto o índice é montado (a mais lenta de 5)",
        slowest,
        Duration::from_millis(300),
    );
    let search = core.library().search(&project.id).await.unwrap();
    assert!(!search.search(&probe_name).await.unwrap().is_empty());
    let rare = median(9, || async {
        let hits = search.search(&probe_name).await.unwrap();
        assert_eq!(hits[0].title, probe_name);
    })
    .await;
    report(
        "busca de um nome no projeto inteiro",
        rare,
        Duration::from_millis(300),
    );
    // Uma sílaba comum: o pior caso, com muitos candidatos.
    let common = median(9, || async {
        assert!(!search.search("ma").await.unwrap().is_empty());
    })
    .await;
    report(
        "busca de um começo de palavra comum",
        common,
        Duration::from_millis(300),
    );
    // Depois de uma edição, a busca refaz só o que mudou.
    let edited = median(9, || async {
        sheets
            .set_summary(&probe_id, "Guardiã do farol apagado")
            .await
            .unwrap();
        assert!(!search.search("farol apagado").await.unwrap().is_empty());
    })
    .await;
    report(
        "editar uma ficha e buscar de novo",
        edited,
        Duration::from_millis(300),
    );

    let started = Instant::now();
    let backup = core.library().create_backup(&project.id).await.unwrap();
    let took = started.elapsed();
    println!(
        "MEDIÇÃO | tamanho do backup do mundo sintético | {:.1} MB",
        backup.size_bytes as f64 / 1_000_000.0
    );
    report(
        "backup do mundo sintético (1.000.000 de palavras)",
        took,
        Duration::from_secs(15),
    );

    // FASE 3. Reaproveita o mundo montado acima. A preparação fica fora das medianas.
    use author_core::domain::plot::{
        ArcFields, ArcMark, ArcMarkKind, ArcPointFields, BoardStarter, CardFields, CardKind,
        NewBoard, ThreadFields, ThreadKind, ThreadStatus,
    };
    use author_core::domain::relationship_map::MapQuery;

    let person = probe_id.as_str();
    let plot = core.library().plot(&project.id).await.unwrap();
    let thread = plot
        .create_thread(&ThreadFields {
            name: "O retorno".into(),
            description: String::new(),
            kind: ThreadKind::Main,
            status: ThreadStatus::Open,
            tone: 0,
            entity_id: Some(person.into()),
        })
        .await
        .unwrap();
    let board = plot
        .create_board(&NewBoard {
            name: "Três atos".into(),
            description: String::new(),
            starter: BoardStarter::ThreeActs,
            book_id: None,
        })
        .await
        .unwrap();
    let board = plot.add_lane(&board.summary.id, &thread.id).await.unwrap();
    let arc = plot
        .create_arc(&ArcFields {
            name: "Mudança".into(),
            description: String::new(),
            entity_id: Some(person.into()),
            thread_id: None,
        })
        .await
        .unwrap();
    let events = sheets.timeline(None).await.unwrap().events;
    assert_eq!(scenes.len(), 200);
    for (i, scene) in scenes.iter().enumerate() {
        // Acontecimentos em ordem inversa garantem avisos de verdade.
        sheets
            .link_event_node(&events[events.len() - 1 - i].id, scene)
            .await
            .unwrap();
        plot.set_scene_threads(scene, std::slice::from_ref(&thread.id))
            .await
            .unwrap();
        let card = plot
            .create_card(
                &board.summary.id,
                &board.columns[i % 3].id,
                Some(&board.lanes[0].id),
                &CardFields {
                    title: format!("Etapa {i}"),
                    summary: "O retorno ao porto".into(),
                    kind: CardKind::Scene,
                    status: None,
                },
            )
            .await
            .unwrap();
        plot.set_card_scene(&card.id, Some(scene)).await.unwrap();
        if i % 4 == 0 {
            plot.add_point(
                &arc.summary.id,
                &ArcPointFields {
                    state: format!("Estado {i}"),
                    note: String::new(),
                    tension: 3,
                    mark: Some(ArcMark {
                        kind: ArcMarkKind::Card,
                        id: card.id,
                    }),
                },
                None,
            )
            .await
            .unwrap();
        }
    }

    let storyboard = median(9, || async {
        assert_eq!(manuscript.outline(&book.id).await.unwrap().nodes.len(), 240);
        assert_eq!(plot.book_plans(&book.id).await.unwrap().len(), scenes.len());
    })
    .await;
    report(
        "Storyboard com 200 cenas (núcleo)",
        storyboard,
        Duration::from_millis(300),
    );
    let cards = median(9, || async {
        let loaded = plot.board(&board.summary.id).await.unwrap();
        assert_eq!(loaded.cards.len(), scenes.len());
        assert!(loaded.cards.iter().all(|card| card.scene.is_some()));
    })
    .await;
    report(
        "quadro com 200 cartões (núcleo)",
        cards,
        Duration::from_millis(300),
    );
    let open_arc = median(9, || async {
        let loaded = plot.arc(&arc.summary.id).await.unwrap();
        assert_eq!(loaded.points.len(), 50);
        assert!(loaded.points.iter().all(|point| point.in_book_order));
    })
    .await;
    report(
        "arco com 50 pontos (núcleo)",
        open_arc,
        Duration::from_millis(150),
    );

    let query = |center_id| MapQuery {
        center_id,
        distance: 2,
        category_ids: vec!["category-character".into()],
        type_ids: vec![],
        until_node_id: None,
    };
    let local = median(9, || async {
        let map = sheets
            .relationship_graph(query(Some(person.to_owned())))
            .await
            .unwrap();
        assert_eq!(map.center_id.as_deref(), Some(person));
        assert!(map.nodes.iter().any(|node| node.distance == Some(2)));
    })
    .await;
    report(
        "mapa a dois passos (núcleo)",
        local,
        Duration::from_millis(500),
    );
    let general = median(9, || async {
        let map = sheets.relationship_graph(query(None)).await.unwrap();
        assert_eq!(map.nodes.len() + map.unconnected as usize, 1_000);
        assert_eq!(map.edges.len(), 5_000);
    })
    .await;
    report(
        "mapa geral com 1.000 fichas e 5.000 relações (núcleo)",
        general,
        Duration::from_millis(1_500),
    );

    let ruler = median(9, || async {
        let timeline = sheets.timeline(None).await.unwrap();
        assert_eq!(timeline.events.len(), 2_000);
        assert!(!timeline.marks.is_empty());
        assert!(
            timeline
                .events
                .iter()
                .any(|event| event.thread_ids.contains(&thread.id))
        );
    })
    .await;
    report(
        "régua com 2.000 acontecimentos (núcleo)",
        ruler,
        Duration::from_millis(300),
    );
    let checks = median(9, || async {
        assert!(sheets.timeline_checks().await.unwrap().open_notices > 0);
    })
    .await;
    report(
        "verificação temporal com 2.000 acontecimentos (núcleo)",
        checks,
        Duration::from_secs(1),
    );
    core.close().await;
}

/// Linha de base da 5.1, sem meta de latência antes de medir no Windows.
#[tokio::test]
#[ignore = "medição de desempenho: rodar com --release"]
async fn publication_preserves_a_book_of_100000_words() {
    use author_core::application::library::PublicationTarget;
    use author_core::domain::publication::PublicationOptions;

    let data = TempDir::new().unwrap();
    let core = AppCore::open(data.path()).await.unwrap();
    let lib = core.library();
    let id = lib.create(details("Edição longa")).await.unwrap().id;
    let ms = lib.manuscript(&id).await.unwrap();
    let book = ms.create_book(book("Litoral")).await.unwrap();
    let mut synthetic = Synthetic(15);
    let mut expected = String::from("Litoral");
    for n in 1..=50 {
        let chapter = ms
            .create_node(
                &book.id,
                node(NodeKind::Chapter, None, format!("Capítulo {n}")),
            )
            .await
            .unwrap();
        let doc = synthetic.document(2_000);
        ms.save_document(&chapter.id, 0, &doc).await.unwrap();
        expected.push_str("\n\n");
        expected.push_str(&chapter.title);
        for paragraph in doc["content"].as_array().unwrap() {
            expected.push_str("\n\n");
            expected.push_str(paragraph["content"][0]["text"].as_str().unwrap());
        }
    }
    expected.push('\n');
    let options = PublicationOptions {
        book_id: book.id,
        chapters: None,
        scene_titles: false,
        opening: None,
        closing: None,
    };
    let proof = lib.publication_preview(&id, &options).await.unwrap();
    assert_eq!(proof.words, 100_000);
    assert!(proof.text == expected);
    let path = data.path().join("Publicação.txt");
    let read = median(5, || async {
        let preview = lib.publication_preview(&id, &options).await.unwrap();
        assert_eq!(preview.review_id, proof.review_id);
    })
    .await;
    let write = median(5, || async {
        let destination = PublicationTarget::selected(&path).unwrap();
        assert!(
            lib.export_txt(&id, &options, &proof.review_id, destination, true, || false)
                .await
                .unwrap()
        );
    })
    .await;
    assert!(std::fs::read(path).unwrap() == expected.as_bytes());
    println!(
        "MEDIÇÃO | Publicar 100.000 palavras | prévia {read:?} | TXT {write:?} | {} bytes",
        expected.len()
    );
    let start = std::time::Instant::now();
    let pdf = lib
        .prepare_pdf(
            &id,
            &options,
            &proof.review_id,
            author_core::domain::publication::PdfOutput::Interior,
        )
        .await
        .unwrap();
    let elapsed = start.elapsed();
    let dest = data.path().join("Miolo.pdf");
    let target = PublicationTarget::selected_pdf(&dest).unwrap();
    let start = std::time::Instant::now();
    assert!(
        lib.export_proof(&id, &options, &pdf, target, false, || false)
            .await
            .unwrap()
    );
    let write = start.elapsed();
    assert!(std::fs::read(dest).unwrap() == pdf.bytes());
    println!(
        "MEDIÇÃO | PDF de 100.000 palavras | {} páginas | composição {elapsed:?} | gravação {write:?} | {} bytes",
        proof.print.total_pages,
        pdf.bytes().len()
    );
    use author_core::domain::publication::{ReadingFormat, ReadingOptions};
    for format in [ReadingFormat::Epub, ReadingFormat::Docx] {
        let start = std::time::Instant::now();
        let (digital, proof) = lib
            .prepare_reading(
                &id,
                &options,
                ReadingOptions {
                    language: "pt-BR".into(),
                    cover_description: None,
                },
                format,
            )
            .await
            .unwrap();
        let proof = proof.unwrap();
        let elapsed = start.elapsed();
        assert_eq!(digital.words, 100_000);
        assert_eq!(digital.spine.len(), 51);
        let dest = data
            .path()
            .join("Litoral")
            .with_extension(format.extension());
        let target = match format {
            ReadingFormat::Docx => PublicationTarget::selected_docx(&dest),
            ReadingFormat::Epub => PublicationTarget::selected_epub(&dest),
        }
        .unwrap();
        let start = std::time::Instant::now();
        assert!(
            lib.export_proof(&id, &options, &proof, target, false, || false)
                .await
                .unwrap()
        );
        let write = start.elapsed();
        assert!(std::fs::read(dest).unwrap() == proof.bytes());
        println!(
            "MEDIÇÃO | {} de 100.000 palavras | composição {elapsed:?} | gravação {write:?} | {} bytes",
            format.extension().to_uppercase(),
            proof.bytes().len()
        );
    }
    core.close().await;
}

/// Perfil da Etapa 6.2: 1 execução fria + 5 aquecidas, mediana, pior tempo e
/// bytes para inicialização, abertura, salvamento, busca, troca de projeto,
/// prévia, exportações (TXT, PDF, EPUB, DOCX) e backup.
#[tokio::test]
#[ignore = "medição de desempenho: rodar com --release"]
#[allow(clippy::unwrap_used)]
async fn stage_6_2_cold_and_warm_profile() {
    use author_core::application::library::PublicationTarget;
    use author_core::domain::publication::{
        PdfOutput, PublicationOptions, ReadingFormat, ReadingOptions,
    };

    async fn profile<F, Fut>(label: &str, mut op: F) -> (Duration, Duration, Duration, u64)
    where
        F: FnMut() -> Fut,
        Fut: std::future::Future<Output = u64>,
    {
        let cold_start = Instant::now();
        let mut last_bytes = op().await;
        let cold = cold_start.elapsed();

        let mut warm = Vec::with_capacity(5);
        for _ in 0..5 {
            let start = Instant::now();
            last_bytes = op().await;
            warm.push(start.elapsed());
        }
        warm.sort();
        let med = warm[2];
        let worst = warm[4];
        println!(
            "FASE 6.2 | {label} | fria {:.2} ms | mediana(5) {:.2} ms | pior {:.2} ms | {last_bytes} bytes",
            cold.as_secs_f64() * 1000.0,
            med.as_secs_f64() * 1000.0,
            worst.as_secs_f64() * 1000.0,
        );
        (cold, med, worst, last_bytes)
    }

    // 1. Inicialização do núcleo (AppCore::open).
    let boot_dir = TempDir::new().unwrap();
    profile("inicialização (AppCore::open)", || async {
        let core = AppCore::open(boot_dir.path()).await.unwrap();
        let list = core.library().list().await.unwrap();
        core.close().await;
        serde_json::to_vec(&list).unwrap().len() as u64
    })
    .await;

    // Preparar obra A (100.000 palavras: 50 capítulos de 2.000 palavras + 1 cena de 5.000 palavras)
    // e obra B (para medir troca de projeto).
    let data = TempDir::new().unwrap();
    let core = AppCore::open(data.path()).await.unwrap();
    let lib = core.library();
    let proj_a = lib.create(details("Obra 6.2 A")).await.unwrap().id;
    let proj_b = lib.create(details("Obra 6.2 B")).await.unwrap().id;
    let ms_a = lib.manuscript(&proj_a).await.unwrap();
    let book_a = ms_a.create_book(book("Litoral")).await.unwrap();
    let mut synthetic = Synthetic(62);
    let mut first_chapter_id = String::new();
    for n in 1..=50 {
        let ch = ms_a
            .create_node(
                &book_a.id,
                node(NodeKind::Chapter, None, format!("Capítulo {n}")),
            )
            .await
            .unwrap();
        let doc = synthetic.document(2_000);
        ms_a.save_document(&ch.id, 0, &doc).await.unwrap();
        if n == 1 {
            first_chapter_id = ch.id;
        }
    }
    let ch_5k = ms_a
        .create_node(
            &book_a.id,
            node(NodeKind::Chapter, None, String::from("Cena longa")),
        )
        .await
        .unwrap();
    let doc_5k_a = synthetic.document(5_000);
    let doc_5k_b = synthetic.document(5_000);
    let rev = std::cell::Cell::new(
        ms_a.save_document(&ch_5k.id, 0, &doc_5k_a)
            .await
            .unwrap()
            .revision,
    );

    // 2. Abertura de texto de 5.000 palavras.
    let (_, open_med, _, _) = profile("abrir texto (5.000 palavras)", || async {
        let doc = ms_a.document(&ch_5k.id).await.unwrap();
        assert_eq!(doc.word_count, 5_000);
        serde_json::to_vec(&doc.content).unwrap().len() as u64
    })
    .await;
    assert!(open_med < Duration::from_millis(300));

    // 3. Salvamento de texto de 5.000 palavras (alternando para sempre gravar).
    let mut toggle = false;
    let ms_ref = &ms_a;
    let rev_ref = &rev;
    let ch_5k_id = &ch_5k.id;
    let (_, save_med, _, _) = profile("salvar texto (5.000 palavras)", || {
        toggle = !toggle;
        let payload = if toggle { &doc_5k_b } else { &doc_5k_a };
        async move {
            let saved = ms_ref
                .save_document(ch_5k_id, rev_ref.get(), payload)
                .await
                .unwrap();
            rev_ref.set(saved.revision);
            serde_json::to_vec(payload).unwrap().len() as u64
        }
    })
    .await;
    assert!(save_med < Duration::from_millis(100));

    // 4. Busca no projeto (105.000 palavras indexadas).
    let search_svc = lib.search(&proj_a).await.unwrap();
    profile("busca no projeto (105.000 palavras)", || async {
        let hits = search_svc.search("mare").await.unwrap();
        assert!(!hits.is_empty());
        serde_json::to_vec(&hits).unwrap().len() as u64
    })
    .await;

    // 5. Troca de projeto (A -> B -> A).
    profile("troca de projeto (A → B → A)", || async {
        lib.open(&proj_b).await.unwrap();
        lib.open(&proj_a).await.unwrap();
        let ms = lib.manuscript(&proj_a).await.unwrap();
        let doc = ms.document(&first_chapter_id).await.unwrap();
        serde_json::to_vec(&doc.content).unwrap().len() as u64
    })
    .await;

    // 6. Prévia de publicação (105.000 palavras).
    let options = PublicationOptions {
        book_id: book_a.id.clone(),
        chapters: None,
        scene_titles: false,
        opening: None,
        closing: None,
    };
    let proof = lib.publication_preview(&proj_a, &options).await.unwrap();
    profile("prévia de publicação (105.000 palavras)", || async {
        let p = lib.publication_preview(&proj_a, &options).await.unwrap();
        assert_eq!(p.review_id, proof.review_id);
        p.text.len() as u64
    })
    .await;

    // 7. Exportação TXT.
    let txt_path = data.path().join("etapa62.txt");
    profile("exportação TXT (105.000 palavras)", || async {
        let target = PublicationTarget::selected(&txt_path).unwrap();
        assert!(
            lib.export_txt(&proj_a, &options, &proof.review_id, target, true, || false)
                .await
                .unwrap()
        );
        std::fs::metadata(&txt_path).unwrap().len()
    })
    .await;
    assert_eq!(std::fs::read(&txt_path).unwrap(), proof.text.as_bytes());

    // 8. Exportação PDF (composição + gravação).
    let pdf_path = data.path().join("etapa62.pdf");
    profile("exportação PDF (105.000 palavras)", || async {
        let prepared = lib
            .prepare_pdf(&proj_a, &options, &proof.review_id, PdfOutput::Interior)
            .await
            .unwrap();
        let target = PublicationTarget::selected_pdf(&pdf_path).unwrap();
        assert!(
            lib.export_proof(&proj_a, &options, &prepared, target, true, || false)
                .await
                .unwrap()
        );
        prepared.bytes().len() as u64
    })
    .await;
    assert!(std::fs::read(&pdf_path).unwrap().starts_with(b"%PDF-"));

    // 9 e 10. Exportação EPUB e DOCX (composição + gravação).
    for (label, format, ext) in [
        (
            "exportação EPUB (105.000 palavras)",
            ReadingFormat::Epub,
            "epub",
        ),
        (
            "exportação DOCX (105.000 palavras)",
            ReadingFormat::Docx,
            "docx",
        ),
    ] {
        let dest = data.path().join(format!("etapa62.{ext}"));
        profile(label, || async {
            let (_digital, prepared) = lib
                .prepare_reading(
                    &proj_a,
                    &options,
                    ReadingOptions {
                        language: "pt-BR".into(),
                        cover_description: None,
                    },
                    format,
                )
                .await
                .unwrap();
            let prepared = prepared.unwrap();
            let target = match format {
                ReadingFormat::Epub => PublicationTarget::selected_epub(&dest),
                ReadingFormat::Docx => PublicationTarget::selected_docx(&dest),
            }
            .unwrap();
            assert!(
                lib.export_proof(&proj_a, &options, &prepared, target, true, || false)
                    .await
                    .unwrap()
            );
            prepared.bytes().len() as u64
        })
        .await;
        assert!(std::fs::read(&dest).unwrap().starts_with(b"PK\x03\x04"));
    }

    // 11. Backup .enredo (105.000 palavras).
    profile("backup .enredo (105.000 palavras)", || async {
        let entry = lib.create_backup(&proj_a).await.unwrap();
        entry.size_bytes
    })
    .await;

    core.close().await;
}
