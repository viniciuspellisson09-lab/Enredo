use tempfile::TempDir;

use super::*;
use crate::application::manuscript::Manuscript;
use crate::application::sheets::Sheets;
use crate::domain::manuscript::{BookDetails, NewNode, NodeKind};
use crate::domain::plot::{
    ArcFields, ArcMark, ArcMarkKind, ArcPointFields, ArcSummary, CardKind, PlanStatus, PlotArc,
    PlotTrashKind, ThreadKind, ThreadStatus,
};
use crate::error::ErrorCode;
use crate::infrastructure::project_store;

struct Fixture {
    _dir: TempDir,
    database: Arc<Database>,
    plot: Plot,
    sheets: Sheets,
    manuscript: Manuscript,
}

impl Fixture {
    async fn new() -> Self {
        let dir = TempDir::new().unwrap();
        let database = Arc::new(project_store::open(dir.path()).await.unwrap());
        Self {
            _dir: dir,
            plot: Plot::new(Arc::clone(&database)),
            sheets: Sheets::new(Arc::clone(&database)),
            manuscript: Manuscript::new(Arc::clone(&database)),
            database,
        }
    }

    async fn thread(&self, name: &str) -> PlotThread {
        self.plot.create_thread(&fields(name, 0)).await.unwrap()
    }

    async fn character(&self, name: &str) -> String {
        self.sheets
            .create_entity("category-character", name)
            .await
            .unwrap()
            .id
    }

    async fn book(&self, title: &str) -> String {
        self.manuscript
            .create_book(BookDetails {
                title: title.to_owned(),
                subtitle: String::new(),
                genre: String::new(),
                description: String::new(),
                word_goal: None,
            })
            .await
            .unwrap()
            .id
    }

    async fn node(&self, book: &str, parent: Option<&str>, kind: NodeKind, title: &str) -> String {
        self.manuscript
            .create_node(
                book,
                NewNode {
                    kind,
                    parent_id: parent.map(str::to_owned),
                    title: title.to_owned(),
                },
            )
            .await
            .unwrap()
            .id
    }

    /// Um livro com um capítulo e uma cena; devolve (livro, capítulo, cena).
    async fn scene(&self) -> (String, String, String) {
        let book = self.book("A Casa das Marés").await;
        let chapter = self.node(&book, None, NodeKind::Chapter, "A chegada").await;
        let scene = self
            .node(&book, Some(&chapter), NodeKind::Scene, "No cais")
            .await;
        (book, chapter, scene)
    }

    async fn board(&self, starter: BoardStarter) -> Board {
        self.plot
            .create_board(&NewBoard {
                name: String::from("Estrutura"),
                description: String::new(),
                starter,
                book_id: None,
            })
            .await
            .unwrap()
    }

    async fn card(
        &self,
        board: &Board,
        column: usize,
        lane: Option<&str>,
        title: &str,
    ) -> PlotCard {
        self.plot
            .create_card(
                &board.summary.id,
                &board.columns[column].id,
                lane,
                &card_fields(title),
            )
            .await
            .unwrap()
    }

    /// Faz a última alteração parecer antiga, para a próxima não se juntar.
    async fn age_changes(&self) {
        sqlx::query("UPDATE plot_changes SET changed_at = '2000-01-01T00:00:00.000Z'")
            .execute(self.database.pool())
            .await
            .unwrap();
    }
}

fn fields(name: &str, tone: u8) -> ThreadFields {
    ThreadFields {
        name: name.to_owned(),
        description: String::new(),
        kind: ThreadKind::Subplot,
        status: ThreadStatus::Open,
        tone,
        entity_id: None,
    }
}

fn card_fields(title: &str) -> CardFields {
    CardFields {
        title: title.to_owned(),
        summary: String::new(),
        kind: CardKind::Scene,
        status: Some(PlanStatus::Idea),
    }
}

fn code(result: CoreResult<impl std::fmt::Debug>) -> ErrorCode {
    result.unwrap_err().code()
}

fn names(threads: &[PlotThread]) -> Vec<&str> {
    threads.iter().map(|thread| thread.name.as_str()).collect()
}

/// Títulos dos cartões de uma casa, na ordem.
fn cell<'a>(board: &'a Board, column: usize, lane: Option<&str>) -> Vec<&'a str> {
    let column = &board.columns[column].id;
    let mut cards: Vec<&PlotCard> = board
        .cards
        .iter()
        .filter(|card| &card.column_id == column && card.lane_id.as_deref() == lane)
        .collect();
    cards.sort_by_key(|card| card.position);
    cards.iter().map(|card| card.title.as_str()).collect()
}

#[tokio::test]
async fn threads_are_created_ordered_edited_and_kept_in_the_trash() {
    let fixture = Fixture::new().await;
    let ines = fixture.character("Inês").await;
    let main = fixture
        .plot
        .create_thread(&ThreadFields {
            kind: ThreadKind::Main,
            description: String::from("Quem fica com a casa."),
            ..fields("  A herança ", 3)
        })
        .await
        .unwrap();
    assert_eq!(main.name, "A herança");
    assert_eq!(main.position, 0);
    fixture.thread("O farol").await;
    let arc = fixture
        .plot
        .create_thread(&ThreadFields {
            kind: ThreadKind::Character,
            entity_id: Some(ines.clone()),
            ..fields("Inês volta a pintar", 5)
        })
        .await
        .unwrap();
    assert_eq!(
        arc.entity.as_ref().map(|entity| entity.name.as_str()),
        Some("Inês")
    );

    assert_eq!(
        code(fixture.plot.create_thread(&fields("x", 8)).await),
        ErrorCode::Validation
    );
    assert_eq!(
        code(fixture.plot.create_thread(&fields(" ", 0)).await),
        ErrorCode::Validation
    );
    let missing = ThreadFields {
        entity_id: Some(String::from("nada")),
        ..fields("Sem ficha", 0)
    };
    assert_eq!(
        code(fixture.plot.create_thread(&missing).await),
        ErrorCode::NotFound
    );

    let moved = fixture.plot.move_thread(&arc.id, 0).await.unwrap();
    assert_eq!(
        names(&moved),
        ["Inês volta a pintar", "A herança", "O farol"]
    );

    // A ficha na lixeira some da linha e volta com ela.
    fixture.sheets.delete_entity(&ines).await.unwrap();
    let threads = fixture.plot.threads().await.unwrap();
    assert!(threads[0].entity.is_none());
    fixture.sheets.restore_entity(&ines).await.unwrap();
    assert!(fixture.plot.threads().await.unwrap()[0].entity.is_some());

    fixture.plot.delete_thread(&main.id).await.unwrap();
    assert_eq!(
        names(&fixture.plot.threads().await.unwrap()),
        ["Inês volta a pintar", "O farol"]
    );
    let trash = fixture.plot.trash().await.unwrap();
    assert_eq!(trash.len(), 1);
    assert_eq!(trash[0].kind, PlotTrashKind::Thread);
    assert_eq!(
        code(fixture.plot.update_thread(&main.id, &fields("x", 0)).await),
        ErrorCode::NotFound
    );

    let restored = fixture.plot.restore_thread(&main.id).await.unwrap();
    assert_eq!(restored.position, 2);
    assert_eq!(restored.description, "Quem fica com a casa.");
    fixture.plot.delete_thread(&main.id).await.unwrap();
    fixture.plot.purge_thread(&main.id).await.unwrap();
    assert!(fixture.plot.trash().await.unwrap().is_empty());
    assert_eq!(
        code(fixture.plot.restore_thread(&main.id).await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn a_scene_keeps_its_plan_and_its_threads() {
    let fixture = Fixture::new().await;
    let (_, chapter, scene) = fixture.scene().await;
    let ines = fixture.character("Inês").await;
    let heritage = fixture.thread("A herança").await;
    let lighthouse = fixture.thread("O farol").await;

    let empty = fixture.plot.scene_plan(&scene).await.unwrap();
    assert_eq!(empty.status, None);
    assert!(empty.goal.is_empty() && empty.threads.is_empty());

    let plan = fixture
        .plot
        .set_scene_plan(
            &scene,
            &ScenePlanFields {
                status: Some(PlanStatus::Draft),
                pov_entity_id: Some(ines.clone()),
                goal: String::from(" Chegar antes da maré "),
                conflict: String::from("O barco atrasa."),
                outcome: String::new(),
            },
        )
        .await
        .unwrap();
    assert_eq!(plan.status, Some(PlanStatus::Draft));
    assert_eq!(plan.goal, "Chegar antes da maré");
    assert_eq!(plan.pov.as_ref().map(|pov| pov.name.as_str()), Some("Inês"));

    let plan = fixture
        .plot
        .set_scene_threads(
            &scene,
            &[
                lighthouse.id.clone(),
                heritage.id.clone(),
                lighthouse.id.clone(),
            ],
        )
        .await
        .unwrap();
    let threads: Vec<&str> = plan
        .threads
        .iter()
        .map(|thread| thread.name.as_str())
        .collect();
    assert_eq!(threads, ["O farol", "A herança"]);
    assert_eq!(
        fixture.plot.threads().await.unwrap()[0].scene_count,
        1,
        "a herança conta a cena"
    );

    // Uma linha na lixeira some da cena e volta com tudo.
    fixture.plot.delete_thread(&lighthouse.id).await.unwrap();
    let plan = fixture.plot.scene_plan(&scene).await.unwrap();
    assert_eq!(plan.threads.len(), 1);
    // Trocar as linhas não apaga a marca da que está na lixeira.
    fixture.plot.set_scene_threads(&scene, &[]).await.unwrap();
    fixture.plot.restore_thread(&lighthouse.id).await.unwrap();
    let plan = fixture.plot.scene_plan(&scene).await.unwrap();
    let threads: Vec<&str> = plan
        .threads
        .iter()
        .map(|thread| thread.name.as_str())
        .collect();
    assert_eq!(threads, ["O farol"]);

    // Só cenas fora da lixeira têm planejamento.
    assert_eq!(
        code(fixture.plot.scene_plan(&chapter).await),
        ErrorCode::NotFound
    );
    fixture.manuscript.delete_node(&scene).await.unwrap();
    assert_eq!(
        code(fixture.plot.scene_plan(&scene).await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn text_changes_are_kept_merged_and_can_be_restored() {
    let fixture = Fixture::new().await;
    let (_, _, scene) = fixture.scene().await;
    let thread = fixture.thread("A herança").await;
    let mut edited = fields("A herança da casa", 0);
    fixture
        .plot
        .update_thread(&thread.id, &edited)
        .await
        .unwrap();
    edited.name = String::from("A herança da avó");
    fixture
        .plot
        .update_thread(&thread.id, &edited)
        .await
        .unwrap();
    let changes = fixture
        .plot
        .changes(PlotTarget::Thread, &thread.id)
        .await
        .unwrap();
    assert_eq!(changes.len(), 1, "edições seguidas viram um registro");
    assert_eq!(changes[0].old_value, Some(Value::from("A herança")));
    assert_eq!(changes[0].new_value, Some(Value::from("A herança da avó")));

    // Voltar ao valor de antes apaga o registro.
    fixture
        .plot
        .update_thread(&thread.id, &fields("A herança", 0))
        .await
        .unwrap();
    assert!(
        fixture
            .plot
            .changes(PlotTarget::Thread, &thread.id)
            .await
            .unwrap()
            .is_empty()
    );

    fixture
        .plot
        .update_thread(&thread.id, &edited)
        .await
        .unwrap();
    fixture.age_changes().await;
    let restore = fixture
        .plot
        .changes(PlotTarget::Thread, &thread.id)
        .await
        .unwrap()[0]
        .id
        .clone();
    fixture.plot.restore_change(&restore).await.unwrap();
    assert_eq!(fixture.plot.threads().await.unwrap()[0].name, "A herança");
    assert_eq!(
        fixture
            .plot
            .changes(PlotTarget::Thread, &thread.id)
            .await
            .unwrap()
            .len(),
        2
    );

    let plan = |goal: &str| ScenePlanFields {
        status: None,
        pov_entity_id: None,
        goal: goal.to_owned(),
        conflict: String::new(),
        outcome: String::new(),
    };
    fixture
        .plot
        .set_scene_plan(&scene, &plan("Fugir"))
        .await
        .unwrap();
    fixture.age_changes().await;
    fixture
        .plot
        .set_scene_plan(&scene, &plan(""))
        .await
        .unwrap();
    let changes = fixture
        .plot
        .changes(PlotTarget::Scene, &scene)
        .await
        .unwrap();
    assert_eq!(changes.len(), 2);
    assert_eq!(changes[0].new_value, None);
    fixture.plot.restore_change(&changes[0].id).await.unwrap();
    assert_eq!(fixture.plot.scene_plan(&scene).await.unwrap().goal, "Fugir");
}

#[tokio::test]
async fn boards_start_from_a_structure_or_from_the_chapters() {
    let fixture = Fixture::new().await;
    let acts = fixture.board(BoardStarter::ThreeActs).await;
    let columns: Vec<&str> = acts
        .columns
        .iter()
        .map(|column| column.name.as_str())
        .collect();
    assert_eq!(columns, ["Ato I", "Ato II", "Ato III"]);
    assert!(acts.lanes.is_empty() && acts.cards.is_empty());
    assert_eq!(fixture.board(BoardStarter::Blank).await.columns.len(), 1);

    let book = fixture.book("Livro").await;
    let part = fixture.node(&book, None, NodeKind::Part, "Parte um").await;
    fixture
        .node(&book, Some(&part), NodeKind::Chapter, "Um")
        .await;
    fixture
        .node(&book, Some(&part), NodeKind::Chapter, "")
        .await;
    fixture.node(&book, None, NodeKind::Chapter, "Três").await;
    let chapters = fixture
        .plot
        .create_board(&NewBoard {
            name: String::from("Capítulos"),
            description: String::new(),
            starter: BoardStarter::Chapters,
            book_id: Some(book.clone()),
        })
        .await
        .unwrap();
    let columns: Vec<&str> = chapters
        .columns
        .iter()
        .map(|column| column.name.as_str())
        .collect();
    assert_eq!(columns, ["Um", "Capítulo 2", "Três"]);

    let without_book = NewBoard {
        name: String::from("x"),
        description: String::new(),
        starter: BoardStarter::Chapters,
        book_id: None,
    };
    assert_eq!(
        code(fixture.plot.create_board(&without_book).await),
        ErrorCode::Validation
    );

    let boards = fixture.plot.boards().await.unwrap();
    assert_eq!(boards.len(), 3);
    let moved = fixture
        .plot
        .move_board(&chapters.summary.id, 0)
        .await
        .unwrap();
    assert_eq!(moved[0].name, "Capítulos");

    fixture.plot.delete_board(&acts.summary.id).await.unwrap();
    assert_eq!(fixture.plot.boards().await.unwrap().len(), 2);
    assert_eq!(
        code(fixture.plot.board(&acts.summary.id).await),
        ErrorCode::NotFound
    );
    let back = fixture.plot.restore_board(&acts.summary.id).await.unwrap();
    assert_eq!(back.summary.position, 2);
    fixture.plot.delete_board(&acts.summary.id).await.unwrap();
    fixture.plot.purge_board(&acts.summary.id).await.unwrap();
    assert!(fixture.plot.trash().await.unwrap().is_empty());
}

#[tokio::test]
async fn columns_and_lanes_are_the_authors_own() {
    let fixture = Fixture::new().await;
    let heritage = fixture.thread("A herança").await;
    let lighthouse = fixture.thread("O farol").await;
    let board = fixture.board(BoardStarter::ThreeActs).await;
    let id = board.summary.id.clone();

    let board = fixture.plot.add_column(&id, "Epílogo").await.unwrap();
    assert_eq!(board.columns.len(), 4);
    let epilogue = board.columns[3].id.clone();
    let board = fixture.plot.rename_column(&epilogue, "Coda").await.unwrap();
    assert_eq!(board.columns[3].name, "Coda");
    let board = fixture.plot.move_column(&epilogue, 0).await.unwrap();
    let columns: Vec<&str> = board
        .columns
        .iter()
        .map(|column| column.name.as_str())
        .collect();
    assert_eq!(columns, ["Coda", "Ato I", "Ato II", "Ato III"]);

    let board = fixture.plot.add_lane(&id, &heritage.id).await.unwrap();
    let board_lane = board.lanes[0].id.clone();
    let board = fixture.plot.add_lane(&id, &lighthouse.id).await.unwrap();
    assert_eq!(board.lanes.len(), 2);
    assert_eq!(
        code(fixture.plot.add_lane(&id, &heritage.id).await),
        ErrorCode::Validation,
        "uma faixa por linha"
    );
    let board = fixture.plot.move_lane(&board.lanes[1].id, 0).await.unwrap();
    assert_eq!(board.lanes[0].thread.name, "O farol");

    // Cartões na faixa e em "sem linha"; tirar a faixa leva os dela para o fim de "sem linha".
    fixture.card(&board, 1, None, "Solto").await;
    fixture
        .card(&board, 1, Some(&board_lane), "Testamento")
        .await;
    fixture.card(&board, 1, Some(&board_lane), "Cartório").await;
    let board = fixture.plot.remove_lane(&board_lane).await.unwrap();
    assert_eq!(board.lanes.len(), 1);
    assert_eq!(cell(&board, 1, None), ["Solto", "Testamento", "Cartório"]);

    // Tirar uma coluna leva os cartões dela para outra do mesmo quadro.
    let other = fixture.board(BoardStarter::Blank).await;
    let first = board.columns[1].id.clone();
    let target = board.columns[2].id.clone();
    fixture.card(&board, 2, None, "Já estava").await;
    assert_eq!(
        code(
            fixture
                .plot
                .delete_column(&first, &other.columns[0].id)
                .await
        ),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(fixture.plot.delete_column(&first, &first).await),
        ErrorCode::Validation
    );
    let board = fixture.plot.delete_column(&first, &target).await.unwrap();
    assert_eq!(board.columns.len(), 3);
    assert_eq!(
        cell(&board, 1, None),
        ["Já estava", "Solto", "Testamento", "Cartório"]
    );
    assert!(
        board
            .columns
            .iter()
            .enumerate()
            .all(|(index, column)| column.position as usize == index)
    );
}

#[tokio::test]
async fn cards_move_between_cells_and_cite_scenes_sheets_and_threads() {
    let fixture = Fixture::new().await;
    let (_, _, scene) = fixture.scene().await;
    let ines = fixture.character("Inês").await;
    let tomas = fixture.character("Tomás").await;
    let heritage = fixture.thread("A herança").await;
    let board = fixture.board(BoardStarter::ThreeActs).await;
    let board = fixture
        .plot
        .add_lane(&board.summary.id, &heritage.id)
        .await
        .unwrap();
    let lane = board.lanes[0].id.clone();

    let a = fixture.card(&board, 0, None, "A").await;
    let b = fixture.card(&board, 0, None, "B").await;
    fixture.card(&board, 0, None, "C").await;
    assert_eq!((a.position, b.position), (0, 1));
    assert_eq!(
        code(
            fixture
                .plot
                .create_card(
                    &board.summary.id,
                    &board.columns[0].id,
                    None,
                    &card_fields(" ")
                )
                .await
        ),
        ErrorCode::Validation
    );

    // Mover para outra casa fecha o buraco na de origem.
    let moved = fixture
        .plot
        .move_card(
            &a.id,
            &CardPlace {
                column_id: board.columns[1].id.clone(),
                lane_id: Some(lane.clone()),
                index: 0,
            },
        )
        .await
        .unwrap();
    assert_eq!(cell(&moved, 0, None), ["B", "C"]);
    assert_eq!(cell(&moved, 1, Some(&lane)), ["A"]);
    let moved = fixture
        .plot
        .move_card(
            &b.id,
            &CardPlace {
                column_id: board.columns[0].id.clone(),
                lane_id: None,
                index: 9,
            },
        )
        .await
        .unwrap();
    assert_eq!(cell(&moved, 0, None), ["C", "B"]);
    let positions: Vec<u32> = moved
        .cards
        .iter()
        .filter(|card| card.column_id == board.columns[0].id)
        .map(|card| card.position)
        .collect();
    assert_eq!(positions, [0, 1]);

    // A situação de um cartão com cena é a da cena.
    let card = fixture
        .plot
        .set_card_scene(&a.id, Some(&scene))
        .await
        .unwrap();
    assert_eq!(
        card.scene.as_ref().map(|scene| scene.title.as_str()),
        Some("No cais")
    );
    assert_eq!(card.status, None);
    fixture
        .plot
        .set_scene_plan(
            &scene,
            &ScenePlanFields {
                status: Some(PlanStatus::Revision),
                pov_entity_id: None,
                goal: String::new(),
                conflict: String::new(),
                outcome: String::new(),
            },
        )
        .await
        .unwrap();
    let card = fixture
        .plot
        .update_card(
            &a.id,
            &CardFields {
                summary: String::from("Ela chega."),
                kind: CardKind::Twist,
                status: Some(PlanStatus::Done),
                ..card_fields("A chegada")
            },
        )
        .await
        .unwrap();
    assert_eq!(card.status, Some(PlanStatus::Revision));
    assert_eq!(card.kind, CardKind::Twist);
    let card = fixture.plot.set_card_scene(&a.id, None).await.unwrap();
    assert_eq!(
        card.status,
        Some(PlanStatus::Idea),
        "volta a situação do cartão"
    );

    let card = fixture
        .plot
        .set_card_entities(&a.id, &[tomas.clone(), ines.clone()])
        .await
        .unwrap();
    let cited: Vec<&str> = card
        .entities
        .iter()
        .map(|entity| entity.name.as_str())
        .collect();
    assert_eq!(cited, ["Tomás", "Inês"]);
    let card = fixture
        .plot
        .set_card_threads(&a.id, std::slice::from_ref(&heritage.id))
        .await
        .unwrap();
    assert_eq!(card.threads.len(), 1);
    assert_eq!(fixture.plot.threads().await.unwrap()[0].card_count, 1);
    assert_eq!(
        code(
            fixture
                .plot
                .set_card_entities(&a.id, &[String::from("nada")])
                .await
        ),
        ErrorCode::NotFound
    );

    // Ficha e cena na lixeira somem do cartão e voltam com ele.
    fixture.sheets.delete_entity(&tomas).await.unwrap();
    fixture
        .plot
        .set_card_scene(&a.id, Some(&scene))
        .await
        .unwrap();
    fixture.manuscript.delete_node(&scene).await.unwrap();
    let card = fixture.plot.card(&a.id).await.unwrap();
    assert_eq!(card.entities.len(), 1);
    assert!(card.scene.is_none());
    fixture.sheets.restore_entity(&tomas).await.unwrap();
    assert_eq!(fixture.plot.card(&a.id).await.unwrap().entities.len(), 2);

    // Lixeira dos cartões: volta para o fim da casa onde estava.
    fixture.plot.delete_card(&b.id).await.unwrap();
    let board_now = fixture.plot.board(&board.summary.id).await.unwrap();
    assert_eq!(cell(&board_now, 0, None), ["C"]);
    assert_eq!(board_now.summary.card_count, 2);
    let trash = fixture.plot.trash().await.unwrap();
    assert_eq!(trash[0].board_name.as_deref(), Some("Estrutura"));
    fixture.card(&board, 0, None, "D").await;
    fixture.plot.restore_card(&b.id).await.unwrap();
    let board_now = fixture.plot.board(&board.summary.id).await.unwrap();
    assert_eq!(cell(&board_now, 0, None), ["C", "D", "B"]);
    fixture.plot.delete_card(&b.id).await.unwrap();
    fixture.plot.purge_card(&b.id).await.unwrap();
    assert_eq!(code(fixture.plot.card(&b.id).await), ErrorCode::NotFound);

    // Uma faixa de outro quadro não serve.
    let other = fixture.board(BoardStarter::Blank).await;
    let other = fixture
        .plot
        .add_lane(&other.summary.id, &heritage.id)
        .await
        .unwrap();
    assert_eq!(
        code(
            fixture
                .plot
                .move_card(
                    &a.id,
                    &CardPlace {
                        column_id: board.columns[0].id.clone(),
                        lane_id: Some(other.lanes[0].id.clone()),
                        index: 0,
                    },
                )
                .await
        ),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn a_purged_thread_leaves_its_cards_in_no_lane() {
    let fixture = Fixture::new().await;
    let heritage = fixture.thread("A herança").await;
    let board = fixture.board(BoardStarter::Blank).await;
    let board = fixture
        .plot
        .add_lane(&board.summary.id, &heritage.id)
        .await
        .unwrap();
    let lane = board.lanes[0].id.clone();
    fixture.card(&board, 0, None, "Solto").await;
    fixture.card(&board, 0, Some(&lane), "Na faixa").await;

    // Na lixeira, a faixa some e o cartão aparece sem linha.
    fixture.plot.delete_thread(&heritage.id).await.unwrap();
    let hidden = fixture.plot.board(&board.summary.id).await.unwrap();
    assert!(hidden.lanes.is_empty());
    assert_eq!(
        hidden
            .cards
            .iter()
            .filter(|card| card.lane_id.is_none())
            .count(),
        2
    );
    fixture.plot.restore_thread(&heritage.id).await.unwrap();
    let back = fixture.plot.board(&board.summary.id).await.unwrap();
    assert_eq!(cell(&back, 0, Some(&lane)), ["Na faixa"]);

    fixture.plot.delete_thread(&heritage.id).await.unwrap();
    fixture.plot.purge_thread(&heritage.id).await.unwrap();
    let purged = fixture.plot.board(&board.summary.id).await.unwrap();
    assert!(purged.lanes.is_empty());
    assert_eq!(cell(&purged, 0, None), ["Solto", "Na faixa"]);
}

#[tokio::test]
async fn a_board_in_the_trash_takes_its_cards_along() {
    let fixture = Fixture::new().await;
    let board = fixture.board(BoardStarter::Blank).await;
    let card = fixture.card(&board, 0, None, "A").await;
    fixture.plot.delete_board(&board.summary.id).await.unwrap();
    assert_eq!(
        code(fixture.plot.update_card(&card.id, &card_fields("B")).await),
        ErrorCode::NotFound
    );
    let trash = fixture.plot.trash().await.unwrap();
    assert_eq!(trash.len(), 1, "só o quadro aparece na lixeira");
    fixture.plot.restore_board(&board.summary.id).await.unwrap();
    assert_eq!(fixture.plot.card(&card.id).await.unwrap().title, "A");
}

#[tokio::test]
async fn planning_counts_as_a_change_to_the_project() {
    let fixture = Fixture::new().await;
    let pending = async || -> i64 {
        sqlx::query_scalar("SELECT counter FROM project_changes")
            .fetch_one(fixture.database.pool())
            .await
            .unwrap()
    };
    let before = pending().await;
    fixture.thread("A herança").await;
    assert!(pending().await > before);
}

#[tokio::test]
async fn storyboard_plans_and_thread_uses_follow_the_manuscript() {
    let fixture = Fixture::new().await;
    let (book, chapter, first) = fixture.scene().await;
    let second = fixture
        .node(&book, Some(&chapter), NodeKind::Scene, "Na escada")
        .await;
    let quiet = fixture
        .node(&book, Some(&chapter), NodeKind::Scene, "Sem planos")
        .await;
    let heritage = fixture.thread("A herança").await;
    let pov = fixture.character("Inês").await;

    fixture
        .plot
        .set_scene_threads(&second, std::slice::from_ref(&heritage.id))
        .await
        .unwrap();
    fixture
        .plot
        .set_scene_threads(&first, std::slice::from_ref(&heritage.id))
        .await
        .unwrap();
    fixture
        .plot
        .set_scene_plan(
            &first,
            &ScenePlanFields {
                status: Some(PlanStatus::Draft),
                pov_entity_id: Some(pov.clone()),
                goal: String::from("Chegar"),
                conflict: String::new(),
                outcome: String::new(),
            },
        )
        .await
        .unwrap();

    let plans = fixture.plot.book_plans(&book).await.unwrap();
    assert_eq!(plans.len(), 2, "a cena sem nada gravado fica de fora");
    let first_plan = plans.iter().find(|plan| plan.node_id == first).unwrap();
    assert_eq!(first_plan.status, Some(PlanStatus::Draft));
    assert_eq!(first_plan.pov.as_ref().unwrap().id, pov);
    assert_eq!(first_plan.threads[0].id, heritage.id);
    assert!(plans.iter().all(|plan| plan.node_id != quiet));

    // Na linha, as cenas seguem a ordem do manuscrito, não a ordem da marcação.
    let board = fixture.board(BoardStarter::ThreeActs).await;
    fixture
        .plot
        .add_lane(&board.summary.id, &heritage.id)
        .await
        .unwrap();
    let lane = fixture.plot.board(&board.summary.id).await.unwrap().lanes[0]
        .id
        .clone();
    let card = fixture.card(&board, 1, Some(&lane), "O testamento").await;
    fixture.card(&board, 0, None, "Sem linha").await;
    let uses = fixture.plot.thread_uses(&heritage.id).await.unwrap();
    let scenes: Vec<_> = uses.scenes.iter().map(|scene| scene.id.as_str()).collect();
    assert_eq!(scenes, [first.as_str(), second.as_str()]);
    assert_eq!(uses.cards.len(), 1);
    assert_eq!(uses.cards[0].id, card.id);
    assert_eq!(uses.cards[0].board_name, "Estrutura");

    // Mover a segunda cena para antes da primeira muda a ordem na linha.
    fixture
        .manuscript
        .move_node(&second, Some(&chapter), 0)
        .await
        .unwrap();
    let uses = fixture.plot.thread_uses(&heritage.id).await.unwrap();
    assert_eq!(uses.scenes[0].id, second);

    // Cena na lixeira some; livro inexistente dá NOT_FOUND.
    fixture.manuscript.delete_node(&first).await.unwrap();
    assert_eq!(fixture.plot.book_plans(&book).await.unwrap().len(), 1);
    assert_eq!(
        fixture
            .plot
            .thread_uses(&heritage.id)
            .await
            .unwrap()
            .scenes
            .len(),
        1
    );
    let missing = fixture.plot.book_plans("missing").await.unwrap_err();
    assert_eq!(missing.code(), ErrorCode::NotFound);
}

#[tokio::test]
async fn a_card_becomes_a_scene_with_its_plan_threads_and_cast() {
    let fixture = Fixture::new().await;
    let (book, chapter, existing) = fixture.scene().await;
    let heritage = fixture.thread("A herança").await;
    let lighthouse = fixture.thread("O farol").await;
    let ines = fixture.character("Inês").await;
    let board = fixture.board(BoardStarter::ThreeActs).await;
    fixture
        .plot
        .add_lane(&board.summary.id, &heritage.id)
        .await
        .unwrap();
    let lane = fixture.plot.board(&board.summary.id).await.unwrap().lanes[0]
        .id
        .clone();
    let card = fixture.card(&board, 0, Some(&lane), "O testamento").await;
    fixture
        .plot
        .update_card(
            &card.id,
            &CardFields {
                title: String::from("O testamento"),
                summary: String::from("Inês lê o testamento."),
                kind: CardKind::Reveal,
                status: Some(PlanStatus::Draft),
            },
        )
        .await
        .unwrap();
    fixture
        .plot
        .set_card_threads(&card.id, std::slice::from_ref(&lighthouse.id))
        .await
        .unwrap();
    fixture
        .plot
        .set_card_entities(&card.id, std::slice::from_ref(&ines))
        .await
        .unwrap();

    let linked = fixture
        .plot
        .create_card_scene(&card.id, &chapter)
        .await
        .unwrap();
    let scene = linked.scene.clone().unwrap();
    assert_eq!(scene.title, "O testamento");
    assert_eq!(scene.book_id, book);
    assert_eq!(linked.status, Some(PlanStatus::Draft));

    let outline = fixture.manuscript.outline(&book).await.unwrap();
    let created = outline
        .nodes
        .iter()
        .find(|node| node.id == scene.id)
        .unwrap();
    assert_eq!(created.parent_id.as_deref(), Some(chapter.as_str()));
    assert_eq!(created.position, 1, "a cena entra no fim do capítulo");
    assert_eq!(created.summary, "Inês lê o testamento.");
    assert!(outline.nodes.iter().any(|node| node.id == existing));

    let plan = fixture.plot.scene_plan(&scene.id).await.unwrap();
    assert_eq!(plan.status, Some(PlanStatus::Draft));
    let threads: Vec<_> = plan
        .threads
        .iter()
        .map(|thread| thread.name.as_str())
        .collect();
    assert_eq!(
        threads,
        ["A herança", "O farol"],
        "a linha da faixa vem primeiro"
    );
    let cast = fixture.sheets.scene_cast(&scene.id).await.unwrap();
    assert_eq!(cast.linked[0].id, ines);

    // Um cartão que já aponta para uma cena não cria outra; capítulo errado dá NOT_FOUND.
    let again = fixture
        .plot
        .create_card_scene(&card.id, &chapter)
        .await
        .unwrap_err();
    assert_eq!(again.code(), ErrorCode::Validation);
    let other = fixture.card(&board, 1, None, "Outro").await;
    let wrong = fixture
        .plot
        .create_card_scene(&other.id, &existing)
        .await
        .unwrap_err();
    assert_eq!(wrong.code(), ErrorCode::NotFound);
}

fn arc_fields(name: &str, entity: Option<&str>, thread: Option<&str>) -> ArcFields {
    ArcFields {
        name: name.to_owned(),
        description: String::new(),
        entity_id: entity.map(str::to_owned),
        thread_id: thread.map(str::to_owned),
    }
}

fn point(state: &str, tension: u8, mark: Option<(ArcMarkKind, &str)>) -> ArcPointFields {
    ArcPointFields {
        state: state.to_owned(),
        tension,
        note: String::new(),
        mark: mark.map(|(kind, id)| ArcMark {
            kind,
            id: id.to_owned(),
        }),
    }
}

fn states(arc: &PlotArc) -> Vec<&str> {
    arc.points
        .iter()
        .map(|point| point.state.as_str())
        .collect()
}

#[tokio::test]
async fn arc_points_follow_the_book_and_keep_the_free_ones_in_place() {
    let fixture = Fixture::new().await;
    let book = fixture.book("A Casa das Marés").await;
    let chapter = fixture
        .node(&book, None, NodeKind::Chapter, "A chegada")
        .await;
    let first = fixture
        .node(&book, Some(&chapter), NodeKind::Scene, "No cais")
        .await;
    let second = fixture
        .node(&book, Some(&chapter), NodeKind::Scene, "A casa")
        .await;
    let ines = fixture.character("Inês").await;

    let arc = fixture
        .plot
        .create_arc(&arc_fields("A desconfiança", Some(&ines), None))
        .await
        .unwrap();
    assert_eq!(arc.summary.entity.as_ref().unwrap().name, "Inês");
    let id = arc.summary.id.clone();

    // Ponto da segunda cena antes do da primeira: a ordem do livro vence.
    fixture
        .plot
        .add_point(
            &id,
            &point("Abre a porta", 4, Some((ArcMarkKind::Scene, &second))),
            None,
        )
        .await
        .unwrap();
    fixture
        .plot
        .add_point(&id, &point("Sonha com o mar", 1, None), None)
        .await
        .unwrap();
    let arc = fixture
        .plot
        .add_point(
            &id,
            &point("Chega desconfiada", 2, Some((ArcMarkKind::Scene, &first))),
            None,
        )
        .await
        .unwrap();
    assert_eq!(
        states(&arc),
        ["Chega desconfiada", "Sonha com o mar", "Abre a porta"]
    );
    assert!(arc.points[0].in_book_order);
    assert!(!arc.points[1].in_book_order);
    assert_eq!(arc.summary.point_count, 3);

    // Um ponto livre vai para onde o autor pôs.
    let free = arc.points[1].id.clone();
    let arc = fixture.plot.move_point(&free, 0).await.unwrap();
    assert_eq!(
        states(&arc),
        ["Sonha com o mar", "Chega desconfiada", "Abre a porta"]
    );

    // Mover as cenas no manuscrito reordena o arco.
    fixture
        .manuscript
        .move_node(&second, Some(&chapter), 0)
        .await
        .unwrap();
    let arc = fixture.plot.arc(&id).await.unwrap();
    assert_eq!(
        states(&arc),
        ["Sonha com o mar", "Abre a porta", "Chega desconfiada"]
    );

    // Cartão que aponta para uma cena também segue o livro.
    let board = fixture.board(BoardStarter::Blank).await;
    let card = fixture.card(&board, 0, None, "A carta").await;
    fixture
        .plot
        .set_card_scene(&card.id, Some(&first))
        .await
        .unwrap();
    let arc = fixture
        .plot
        .add_point(
            &id,
            &point("Lê a carta", 5, Some((ArcMarkKind::Card, &card.id))),
            Some(0),
        )
        .await
        .unwrap();
    // Na mesma cena, vale a ordem do autor (o cartão entrou antes).
    assert_eq!(
        states(&arc),
        [
            "Abre a porta",
            "Sonha com o mar",
            "Lê a carta",
            "Chega desconfiada"
        ]
    );
    let card_scene = arc.points[2]
        .card
        .as_ref()
        .and_then(|card| card.scene.as_ref());
    assert_eq!(
        card_scene.map(|scene| scene.id.as_str()),
        Some(first.as_str())
    );

    // Marca na lixeira esconde o ponto; ela volta, ele volta.
    fixture.manuscript.delete_node(&second).await.unwrap();
    let arc = fixture.plot.arc(&id).await.unwrap();
    assert!(!states(&arc).contains(&"Abre a porta"));
    assert_eq!(arc.summary.point_count, 3);
    fixture.manuscript.restore(&second).await.unwrap();
    assert_eq!(fixture.plot.arc(&id).await.unwrap().points.len(), 4);

    // Marcas inválidas.
    let bad = fixture
        .plot
        .add_point(&id, &point("x", 3, Some((ArcMarkKind::Event, &ines))), None)
        .await;
    assert_eq!(code(bad), ErrorCode::NotFound);
    let bad = fixture
        .plot
        .add_point(&id, &point("x", 9, None), None)
        .await;
    assert_eq!(code(bad), ErrorCode::Validation);

    // Acontecimento é uma ficha da categoria Acontecimento.
    let event = fixture
        .sheets
        .create_entity("category-event", "O naufrágio")
        .await
        .unwrap()
        .id;
    let arc = fixture
        .plot
        .add_point(
            &id,
            &point("Perde o pai", 5, Some((ArcMarkKind::Event, &event))),
            None,
        )
        .await
        .unwrap();
    assert_eq!(
        arc.points.last().unwrap().event.as_ref().unwrap().name,
        "O naufrágio"
    );

    // Apagar a cena de vez tira só a marca: o ponto fica livre.
    fixture.manuscript.delete_node(&second).await.unwrap();
    fixture.manuscript.purge(&second).await.unwrap();
    let arc = fixture.plot.arc(&id).await.unwrap();
    let opened = arc
        .points
        .iter()
        .find(|p| p.state == "Abre a porta")
        .unwrap();
    assert!(opened.scene.is_none());
    assert!(!opened.in_book_order);

    // Editar e apagar um ponto.
    let mut fields = point("Abre a porta, com medo", 3, None);
    fields.note = String::from("Primeira vez que ri.");
    let arc = fixture
        .plot
        .update_point(&opened.id, &fields)
        .await
        .unwrap();
    let edited = arc.points.iter().find(|p| p.id == opened.id).unwrap();
    assert_eq!(edited.tension, 3);
    assert_eq!(edited.note, "Primeira vez que ri.");
    let arc = fixture.plot.delete_point(&opened.id).await.unwrap();
    assert_eq!(arc.points.len(), 4);
}

#[tokio::test]
async fn arcs_belong_to_a_sheet_or_a_thread_and_go_to_the_trash() {
    let fixture = Fixture::new().await;
    let ines = fixture.character("Inês").await;
    let heritage = fixture.thread("A herança").await;
    let plot = &fixture.plot;

    let both = plot
        .create_arc(&arc_fields("x", Some(&ines), Some(&heritage.id)))
        .await;
    assert_eq!(code(both), ErrorCode::Validation);
    let missing = plot
        .create_arc(&arc_fields("x", Some("missing"), None))
        .await;
    assert_eq!(code(missing), ErrorCode::NotFound);

    let of_ines = plot
        .create_arc(&arc_fields("Inês aprende a confiar", Some(&ines), None))
        .await
        .unwrap();
    let of_thread = plot
        .create_arc(&arc_fields("A herança aperta", None, Some(&heritage.id)))
        .await
        .unwrap();
    let list = plot.move_arc(&of_thread.summary.id, 0).await.unwrap();
    assert_eq!(list[0].name, "A herança aperta");

    // A linha mostra os arcos dela; a ficha, os dela e os das linhas dela.
    let uses = plot.thread_uses(&heritage.id).await.unwrap();
    assert_eq!(uses.arcs[0].name, "A herança aperta");
    assert_eq!(plot.entity_arcs(&ines).await.unwrap().len(), 1);
    let mut thread_fields = fields("A herança", 0);
    thread_fields.entity_id = Some(ines.clone());
    plot.update_thread(&heritage.id, &thread_fields)
        .await
        .unwrap();
    assert_eq!(plot.entity_arcs(&ines).await.unwrap().len(), 2);

    // Assunto na lixeira: o arco some e volta com ele.
    fixture.sheets.delete_entity(&ines).await.unwrap();
    assert_eq!(names_of(&plot.arcs().await.unwrap()), ["A herança aperta"]);
    assert_eq!(
        code(plot.arc(&of_ines.summary.id).await),
        ErrorCode::NotFound
    );
    fixture.sheets.restore_entity(&ines).await.unwrap();
    assert_eq!(plot.arcs().await.unwrap().len(), 2);

    // Lixeira do planejamento, restaurar e apagar de vez.
    plot.delete_arc(&of_ines.summary.id).await.unwrap();
    let trash = plot.trash().await.unwrap();
    assert_eq!(trash[0].kind, PlotTrashKind::Arc);
    assert_eq!(trash[0].title, "Inês aprende a confiar");
    let restored = plot.restore_arc(&of_ines.summary.id).await.unwrap();
    assert_eq!(restored.summary.position, 1);
    plot.delete_arc(&of_ines.summary.id).await.unwrap();
    plot.purge_arc(&of_ines.summary.id).await.unwrap();
    assert!(plot.trash().await.unwrap().is_empty());

    // Linha apagada de vez: o arco fica sem assunto até o autor escolher outro.
    plot.delete_thread(&heritage.id).await.unwrap();
    assert!(plot.arcs().await.unwrap().is_empty());
    plot.purge_thread(&heritage.id).await.unwrap();
    let orphan = plot.arc(&of_thread.summary.id).await.unwrap();
    assert!(orphan.summary.thread.is_none() && orphan.summary.entity.is_none());
    let renamed = plot
        .update_arc(
            &of_thread.summary.id,
            &arc_fields("A herança de Inês", Some(&ines), None),
        )
        .await
        .unwrap();
    assert_eq!(renamed.summary.entity.unwrap().name, "Inês");

    // Histórico do nome, com restauração.
    let changes = plot
        .changes(PlotTarget::Arc, &of_thread.summary.id)
        .await
        .unwrap();
    assert_eq!(changes.len(), 1);
    plot.restore_change(&changes[0].id).await.unwrap();
    assert_eq!(
        plot.arc(&of_thread.summary.id).await.unwrap().summary.name,
        "A herança aperta"
    );
}

fn names_of(arcs: &[ArcSummary]) -> Vec<&str> {
    arcs.iter().map(|arc| arc.name.as_str()).collect()
}

#[tokio::test]
async fn plot_search_and_scene_cards_follow_edits_trash_restore_and_purge() {
    use crate::application::project_search::ProjectSearch;
    use crate::domain::project_search::SearchTarget;

    let f = Fixture::new().await;
    let search = ProjectSearch::new(f.database.clone());
    let (_, _, scene) = f.scene().await;
    let thread = f.thread("Dívida").await;
    let board = f.board(BoardStarter::Blank).await;
    let id = &board.summary.id;
    let card = f.card(&board, 0, None, "Fuga").await;
    f.plot.set_card_scene(&card.id, Some(&scene)).await.unwrap();
    f.plot
        .set_scene_threads(&scene, std::slice::from_ref(&thread.id))
        .await
        .unwrap();
    let request = crate::domain::ai_context::ContextRequest {
        node_id: Some(scene.clone()),
        selection: None,
        include_drafts: false,
        include_current: false,
        kinds: vec![
            crate::domain::project_search::SearchKind::Thread,
            crate::domain::project_search::SearchKind::Card,
        ],
        query: String::new(),
        excluded: vec![],
        budget: 512,
    };
    let context = search.context(&request).await.unwrap();
    assert_eq!(context.sources.len(), 2);
    assert_eq!(context.sources[0].hit.title, "Dívida");
    assert_eq!(context.sources[1].hit.title, "Fuga");
    assert_eq!(
        search.search("DIVIDA").await.unwrap()[0].target,
        SearchTarget::Thread {
            thread_id: thread.id.clone()
        }
    );
    assert_eq!(
        search.search("fug").await.unwrap()[0].target,
        SearchTarget::Card {
            board_id: id.clone(),
            card_id: card.id.clone()
        }
    );
    f.plot
        .update_thread(
            &thread.id,
            &ThreadFields {
                description: "Perdão".into(),
                ..fields("Segredo", 2)
            },
        )
        .await
        .unwrap();
    f.plot
        .update_card(
            &card.id,
            &CardFields {
                summary: "Perdão".into(),
                ..card_fields("Volta")
            },
        )
        .await
        .unwrap();
    f.plot
        .update_board(
            id,
            &BoardFields {
                name: "Final".into(),
                description: String::new(),
            },
        )
        .await
        .unwrap();
    assert!(search.search("divida").await.unwrap().is_empty());
    assert!(search.search("fuga").await.unwrap().is_empty());
    let hits = search.search("perdao").await.unwrap();
    assert_eq!(hits.len(), 2);
    assert!(
        hits.iter()
            .any(|hit| hit.title == "Volta" && hit.context == "Final")
    );
    assert!(
        hits.iter()
            .all(|hit| hit.snippet.iter().any(|part| part.hit))
    );
    let cast = f.sheets.scene_cast(&scene).await.unwrap();
    assert_eq!(cast.cards[0].id, card.id);
    assert_eq!(cast.cards[0].board_name, "Final");
    f.plot.delete_thread(&thread.id).await.unwrap();
    f.plot.delete_card(&card.id).await.unwrap();
    assert!(search.search("perdao").await.unwrap().is_empty());
    assert!(search.context(&request).await.unwrap().sources.is_empty());
    assert!(f.sheets.scene_cast(&scene).await.unwrap().cards.is_empty());
    f.plot.restore_card(&card.id).await.unwrap();
    assert_eq!(search.search("perdao").await.unwrap().len(), 1);
    f.plot.delete_board(id).await.unwrap();
    search.rebuild().await.unwrap();
    assert!(search.search("perdao").await.unwrap().is_empty());
    assert!(f.sheets.scene_cast(&scene).await.unwrap().cards.is_empty());
    f.plot.restore_board(id).await.unwrap();
    f.plot.restore_thread(&thread.id).await.unwrap();
    assert_eq!(f.sheets.scene_cast(&scene).await.unwrap(), cast);
    assert_eq!(search.search("perdao").await.unwrap().len(), 2);
    search.rebuild().await.unwrap();
    assert_eq!(search.search("perdao").await.unwrap().len(), 2);

    f.manuscript.delete_node(&scene).await.unwrap();
    assert!(f.plot.card(&card.id).await.unwrap().scene.is_none());
    f.manuscript.restore(&scene).await.unwrap();
    assert_eq!(f.sheets.scene_cast(&scene).await.unwrap(), cast);
    f.manuscript.delete_node(&scene).await.unwrap();
    f.manuscript.purge(&scene).await.unwrap();
    assert!(f.plot.card(&card.id).await.unwrap().scene.is_none());
    assert_eq!(search.search("perdao").await.unwrap().len(), 2);
    f.plot.delete_board(id).await.unwrap();
    f.plot.purge_board(id).await.unwrap();
    f.plot.delete_thread(&thread.id).await.unwrap();
    f.plot.purge_thread(&thread.id).await.unwrap();
    search.refresh().await.unwrap();
    let indexed: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM search_docs WHERE kind IN ('card','thread')")
            .fetch_one(f.database.pool())
            .await
            .unwrap();
    assert_eq!(indexed, 0);
}
