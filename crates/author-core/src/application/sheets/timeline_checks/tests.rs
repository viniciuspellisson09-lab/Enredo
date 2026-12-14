use std::sync::Arc;

use serde_json::{Value, json};
use tempfile::TempDir;

use crate::application::manuscript::Manuscript;
use crate::application::plot::Plot;
use crate::application::sheets::Sheets;
use crate::domain::calendar::DateParts;
use crate::domain::manuscript::{BookDetails, ManuscriptNode, NewNode, NodeKind};
use crate::domain::plot::{ThreadFields, ThreadKind, ThreadStatus};
use crate::domain::relationship::{NewRelationship, PointDetails};
use crate::domain::sheet::EntitySheet;
use crate::domain::timeline::{
    CheckSeverity, EventDatesInput, LaneKind, TimelineChecks, TimelineViewInput, WarningKind,
};
use crate::error::{CoreResult, ErrorCode};
use crate::infrastructure::db::Database;
use crate::infrastructure::project_store;

struct Fixture {
    _dir: TempDir,
    database: Arc<Database>,
    sheets: Sheets,
    manuscript: Manuscript,
    plot: Plot,
}

impl Fixture {
    async fn new() -> Self {
        let dir = TempDir::new().unwrap();
        let database = Arc::new(project_store::open(dir.path()).await.unwrap());
        Self {
            _dir: dir,
            sheets: Sheets::new(Arc::clone(&database)),
            manuscript: Manuscript::new(Arc::clone(&database)),
            plot: Plot::new(Arc::clone(&database)),
            database,
        }
    }

    async fn sheet(&self, category: &str, name: &str) -> EntitySheet {
        self.sheets.create_entity(category, name).await.unwrap()
    }

    async fn event(&self, name: &str, start: Value) -> EntitySheet {
        let event = self.sheet("category-event", name).await;
        self.sheets
            .set_event_dates(
                &event.id,
                EventDatesInput {
                    start: Some(DateParts::from_value(&start).unwrap()),
                    end: None,
                },
            )
            .await
            .unwrap();
        event
    }

    async fn book(&self) -> String {
        self.manuscript
            .create_book(BookDetails {
                title: String::from("Marés"),
                subtitle: String::new(),
                genre: String::new(),
                description: String::new(),
                word_goal: None,
            })
            .await
            .unwrap()
            .id
    }

    async fn node(
        &self,
        book: &str,
        kind: NodeKind,
        parent: Option<&str>,
        title: &str,
    ) -> ManuscriptNode {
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
    }

    async fn checks(&self) -> TimelineChecks {
        self.sheets.timeline_checks().await.unwrap()
    }

    async fn pending_changes(&self) -> i64 {
        sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
            .fetch_one(self.database.pool())
            .await
            .unwrap()
    }
}

fn kinds(checks: &TimelineChecks) -> Vec<WarningKind> {
    checks
        .checks
        .iter()
        .map(|check| check.warning.kind)
        .collect()
}

fn code(result: CoreResult<impl std::fmt::Debug>) -> ErrorCode {
    result.unwrap_err().code()
}

#[tokio::test]
async fn a_scene_before_its_events_in_time_is_a_notice_that_can_be_meant() {
    let fixture = Fixture::new().await;
    let book = fixture.book().await;
    let one = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let storm = fixture
        .node(&book, NodeKind::Scene, Some(&one.id), "A tempestade")
        .await;
    let childhood = fixture
        .node(&book, NodeKind::Scene, Some(&one.id), "Infância")
        .await;
    let wreck = fixture.event("O naufrágio", json!({ "year": 1920 })).await;
    let birth = fixture.event("Nascimento", json!({ "year": 1890 })).await;
    fixture
        .sheets
        .link_event_node(&wreck.id, &storm.id)
        .await
        .unwrap();
    fixture
        .sheets
        .link_event_node(&birth.id, &childhood.id)
        .await
        .unwrap();

    let checks = fixture.checks().await;
    assert_eq!(kinds(&checks), [WarningKind::SceneOutOfOrder]);
    let check = &checks.checks[0];
    assert_eq!(check.severity, CheckSeverity::Notice);
    let scenes: Vec<&str> = check
        .warning
        .scenes
        .iter()
        .map(|s| s.label.as_str())
        .collect();
    assert_eq!(scenes, ["Infância", "A tempestade"]);
    assert_eq!((checks.open_conflicts, checks.open_notices), (0, 1));

    // Marcar como intencional pede motivo e conta como alteração.
    let key = check.warning.key.clone();
    assert_eq!(
        code(fixture.sheets.ignore_timeline_check(&key, "  ").await),
        ErrorCode::Validation
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .ignore_timeline_check("sceneOutOfOrder:x:y", "Motivo")
                .await
        ),
        ErrorCode::NotFound
    );
    let before = fixture.pending_changes().await;
    let checks = fixture
        .sheets
        .ignore_timeline_check(&key, "Flashback da infância")
        .await
        .unwrap();
    assert_eq!(checks.open_notices, 0);
    assert_eq!(
        checks.checks[0].ignored.as_ref().map(|i| i.reason.as_str()),
        Some("Flashback da infância")
    );
    assert!(fixture.pending_changes().await > before);

    // Com a cena na lixeira o aviso some; volta marcado quando ela volta.
    fixture.manuscript.delete_node(&childhood.id).await.unwrap();
    assert!(fixture.checks().await.checks.is_empty());
    fixture.manuscript.restore(&childhood.id).await.unwrap();
    assert!(fixture.checks().await.checks[0].ignored.is_some());

    let checks = fixture.sheets.restore_timeline_check(&key).await.unwrap();
    assert_eq!(checks.open_notices, 1);
    assert_eq!(
        code(fixture.sheets.restore_timeline_check(&key).await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn relationship_moments_out_of_order_are_conflicts() {
    let fixture = Fixture::new().await;
    let book = fixture.book().await;
    let one = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let two = fixture.node(&book, NodeKind::Chapter, None, "Dois").await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    let wreck = fixture.event("O naufrágio", json!({ "year": 1920 })).await;
    let feast = fixture.event("A festa", json!({ "year": 1910 })).await;
    let list = fixture
        .sheets
        .create_relationship(
            &ines.id,
            NewRelationship {
                type_id: String::from("relationship-type-friendship"),
                source_id: ines.id.clone(),
                target_id: bento.id.clone(),
                state: String::new(),
                intensity: None,
            },
        )
        .await
        .unwrap();
    let relationship = list[0].id.clone();
    let point = |event: Option<&str>, node: Option<&str>| PointDetails {
        event_id: event.map(str::to_owned),
        node_id: node.map(str::to_owned),
        state: String::new(),
        intensity: None,
        note: String::new(),
    };
    for details in [
        point(Some(&wreck.id), None),
        point(None, Some(&two.id)),
        point(Some(&feast.id), None),
        point(None, Some(&one.id)),
    ] {
        fixture
            .sheets
            .add_relationship_point(&ines.id, &relationship, details)
            .await
            .unwrap();
    }

    let checks = fixture.checks().await;
    assert_eq!(
        kinds(&checks),
        [
            WarningKind::RelationshipOutOfOrder,
            WarningKind::RelationshipOutOfOrder
        ]
    );
    assert_eq!(checks.open_conflicts, 2);
    let first = &checks.checks[0].warning;
    assert_eq!(
        first.relationship_id.as_deref(),
        Some(relationship.as_str())
    );
    assert_eq!(
        first.event.as_ref().map(|e| e.name.as_str()),
        Some("A festa")
    );
    assert_eq!(
        first.other_event.as_ref().map(|e| e.name.as_str()),
        Some("O naufrágio")
    );
    assert_eq!(first.entity.as_ref().map(|e| e.name.as_str()), Some("Inês"));
    assert_eq!(
        first.other_entity.as_ref().map(|e| e.name.as_str()),
        Some("Bento")
    );
    let labels: Vec<&str> = checks.checks[1]
        .warning
        .scenes
        .iter()
        .map(|s| s.label.as_str())
        .collect();
    assert_eq!(labels, ["Um", "Dois"]);

    // Com a outra ponta na lixeira, a relação sai da verificação.
    fixture.sheets.delete_entity(&bento.id).await.unwrap();
    assert!(fixture.checks().await.checks.is_empty());
}

#[tokio::test]
async fn the_timeline_carries_the_ruler_data() {
    let fixture = Fixture::new().await;
    let book = fixture.book().await;
    let one = fixture.node(&book, NodeKind::Chapter, None, "Um").await;
    let scene = fixture
        .node(&book, NodeKind::Scene, Some(&one.id), "Cais")
        .await;
    let porto = fixture.sheet("category-city", "Porto Velho").await;
    let farol = fixture.sheet("category-place", "O farol").await;
    fixture
        .sheets
        .create_relationship(
            &farol.id,
            NewRelationship {
                type_id: String::from("relationship-type-located_in"),
                source_id: farol.id.clone(),
                target_id: porto.id.clone(),
                state: String::new(),
                intensity: None,
            },
        )
        .await
        .unwrap();
    let wreck = fixture
        .event("O naufrágio", json!({ "year": 1920, "month": 3, "day": 5 }))
        .await;
    fixture.event("A festa", json!({ "year": 1890 })).await;
    fixture
        .sheets
        .add_event_participant(&wreck.id, &farol.id, "")
        .await
        .unwrap();
    fixture
        .sheets
        .link_event_node(&wreck.id, &one.id)
        .await
        .unwrap();
    let thread = fixture
        .plot
        .create_thread(&ThreadFields {
            name: String::from("A herança"),
            description: String::new(),
            kind: ThreadKind::Main,
            status: ThreadStatus::Open,
            tone: 0,
            entity_id: None,
        })
        .await
        .unwrap();
    fixture
        .plot
        .set_scene_threads(&scene.id, std::slice::from_ref(&thread.id))
        .await
        .unwrap();

    let timeline = fixture.sheets.timeline(None).await.unwrap();
    let wreck_row = timeline.events.iter().find(|e| e.id == wreck.id).unwrap();
    assert!(wreck_row.end_day >= wreck_row.start_day);
    assert!((wreck_row.end_day - wreck_row.start_day - (1.0 - 1.0 / 1440.0)).abs() < 1e-6);
    assert_eq!(wreck_row.place_ids, [farol.id.clone(), porto.id.clone()]);
    assert_eq!(wreck_row.thread_ids, std::slice::from_ref(&thread.id));
    assert_eq!(
        timeline.marks.first().map(|m| m.label.as_str()),
        Some("1890")
    );
    assert!(timeline.marks.iter().any(|m| m.label == "1920"));
}

#[tokio::test]
async fn ruler_views_keep_lanes_of_one_kind_and_follow_the_trash() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    let porto = fixture.sheet("category-city", "Porto Velho").await;
    let input = |kind, lanes: &[&str]| TimelineViewInput {
        name: String::from("Família"),
        lane_kind: kind,
        lane_ids: lanes.iter().map(|id| (*id).to_owned()).collect(),
    };
    let view = fixture
        .sheets
        .create_timeline_view(input(
            LaneKind::Character,
            &[&bento.id, &ines.id, &bento.id],
        ))
        .await
        .unwrap();
    assert_eq!(view.lane_ids, [bento.id.clone(), ines.id.clone()]);
    assert_eq!(
        code(
            fixture
                .sheets
                .create_timeline_view(input(LaneKind::Character, &[&porto.id]))
                .await
        ),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .create_timeline_view(input(LaneKind::Place, &[&ines.id]))
                .await
        ),
        ErrorCode::NotFound
    );
    let mut empty = input(LaneKind::Place, &[]);
    empty.name = String::from("  ");
    assert_eq!(
        code(fixture.sheets.create_timeline_view(empty).await),
        ErrorCode::Validation
    );

    let places = fixture
        .sheets
        .update_timeline_view(&view.id, input(LaneKind::Place, &[&porto.id]))
        .await
        .unwrap();
    assert_eq!(
        (places.lane_kind, places.lane_ids.len()),
        (LaneKind::Place, 1)
    );

    fixture.sheets.delete_entity(&porto.id).await.unwrap();
    assert!(
        fixture.sheets.timeline_views().await.unwrap()[0]
            .lane_ids
            .is_empty()
    );
    fixture.sheets.restore_entity(&porto.id).await.unwrap();
    assert_eq!(
        fixture.sheets.timeline_views().await.unwrap()[0].lane_ids,
        std::slice::from_ref(&porto.id)
    );

    fixture.sheets.delete_timeline_view(&view.id).await.unwrap();
    assert!(fixture.sheets.timeline_views().await.unwrap().is_empty());
    assert_eq!(
        code(fixture.sheets.delete_timeline_view(&view.id).await),
        ErrorCode::NotFound
    );
}
