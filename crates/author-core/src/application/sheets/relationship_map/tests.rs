use std::sync::Arc;

use tempfile::TempDir;

use crate::application::manuscript::Manuscript;
use crate::application::sheets::Sheets;
use crate::domain::manuscript::{BookDetails, NewNode, NodeKind};
use crate::domain::relationship::{NewRelationship, PointDetails};
use crate::domain::relationship_map::{MapPin, MapQuery, RelationshipGraph};
use crate::domain::sheet::EntitySheet;
use crate::error::{CoreResult, ErrorCode};
use crate::infrastructure::db::Database;
use crate::infrastructure::project_store;

struct Fixture {
    _dir: TempDir,
    database: Arc<Database>,
    sheets: Sheets,
}

impl Fixture {
    async fn new() -> Self {
        let dir = TempDir::new().unwrap();
        let database = Arc::new(project_store::open(dir.path()).await.unwrap());
        Self {
            _dir: dir,
            sheets: Sheets::new(Arc::clone(&database)),
            database,
        }
    }

    async fn sheet(&self, category: &str, name: &str) -> EntitySheet {
        self.sheets.create_entity(category, name).await.unwrap()
    }

    async fn relate(&self, kind: &str, source: &EntitySheet, target: &EntitySheet) -> String {
        let list = self
            .sheets
            .create_relationship(
                &source.id,
                NewRelationship {
                    type_id: format!("relationship-type-{kind}"),
                    source_id: source.id.clone(),
                    target_id: target.id.clone(),
                    state: String::from("Geral"),
                    intensity: None,
                },
            )
            .await
            .unwrap();
        list.into_iter()
            .find(|relationship| relationship.other.id == target.id)
            .unwrap()
            .id
    }

    async fn map(&self, query: MapQuery) -> RelationshipGraph {
        self.sheets.relationship_graph(query).await.unwrap()
    }

    async fn pending_changes(&self) -> i64 {
        sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
            .fetch_one(self.database.pool())
            .await
            .unwrap()
    }
}

fn query() -> MapQuery {
    MapQuery {
        center_id: None,
        distance: 2,
        category_ids: vec![],
        type_ids: vec![],
        until_node_id: None,
    }
}

fn names(graph: &RelationshipGraph) -> Vec<&str> {
    graph.nodes.iter().map(|node| node.name.as_str()).collect()
}

fn code(result: CoreResult<impl std::fmt::Debug>) -> ErrorCode {
    result.unwrap_err().code()
}

#[tokio::test]
async fn the_map_follows_the_centre_the_filters_and_the_trash() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    let rita = fixture.sheet("category-character", "Rita").await;
    let porto = fixture.sheet("category-city", "Porto").await;
    fixture.sheet("category-character", "Sozinha").await;
    fixture.relate("friendship", &ines, &bento).await;
    fixture.relate("family", &bento, &rita).await;
    fixture.relate("born_in", &rita, &porto).await;

    let centred = |distance| MapQuery {
        center_id: Some(ines.id.clone()),
        distance,
        ..query()
    };
    assert_eq!(names(&fixture.map(centred(1)).await), ["Inês", "Bento"]);
    let two = fixture.map(centred(2)).await;
    assert_eq!(names(&two), ["Inês", "Bento", "Rita"]);
    assert_eq!(two.center_id.as_deref(), Some(ines.id.as_str()));

    let whole = fixture.map(query()).await;
    assert_eq!(names(&whole), ["Bento", "Inês", "Porto", "Rita"]);
    assert_eq!((whole.edges.len(), whole.unconnected), (3, 1));

    let characters = fixture
        .map(MapQuery {
            category_ids: vec![String::from("category-character")],
            ..query()
        })
        .await;
    assert_eq!(names(&characters), ["Bento", "Inês", "Rita"]);
    let family = fixture
        .map(MapQuery {
            type_ids: vec![String::from("relationship-type-family")],
            ..query()
        })
        .await;
    assert_eq!(names(&family), ["Bento", "Rita"]);

    // A ficha na lixeira some com os fios dela e volta com eles.
    fixture.sheets.delete_entity(&bento.id).await.unwrap();
    assert_eq!(names(&fixture.map(centred(2)).await), ["Inês"]);
    fixture.sheets.restore_entity(&bento.id).await.unwrap();
    assert_eq!(
        names(&fixture.map(centred(2)).await),
        ["Inês", "Bento", "Rita"]
    );

    // Ficha central na lixeira vale como mapa geral.
    fixture.sheets.delete_entity(&ines.id).await.unwrap();
    let without = fixture.map(centred(1)).await;
    assert_eq!(without.center_id, None);
    assert_eq!(names(&without), ["Bento", "Porto", "Rita"]);
}

#[tokio::test]
async fn until_a_chapter_relationships_start_and_change_with_their_evolution() {
    let fixture = Fixture::new().await;
    let manuscript = Manuscript::new(Arc::clone(&fixture.database));
    let book = manuscript
        .create_book(BookDetails {
            title: String::from("Marés"),
            subtitle: String::new(),
            genre: String::new(),
            description: String::new(),
            word_goal: None,
        })
        .await
        .unwrap();
    let node = |kind, parent: Option<String>, title: &str| NewNode {
        kind,
        parent_id: parent,
        title: title.to_owned(),
    };
    let one = manuscript
        .create_node(&book.id, node(NodeKind::Chapter, None, "Um"))
        .await
        .unwrap();
    let two = manuscript
        .create_node(&book.id, node(NodeKind::Chapter, None, "Dois"))
        .await
        .unwrap();
    let pier = manuscript
        .create_node(
            &book.id,
            node(NodeKind::Scene, Some(two.id.clone()), "Cais"),
        )
        .await
        .unwrap();
    let three = manuscript
        .create_node(&book.id, node(NodeKind::Chapter, None, "Três"))
        .await
        .unwrap();

    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    let rita = fixture.sheet("category-character", "Rita").await;
    let met = fixture.relate("friendship", &ines, &bento).await;
    fixture.relate("family", &ines, &rita).await;
    for (anchor, state) in [(&pier.id, "Conhecem-se"), (&three.id, "Brigam")] {
        fixture
            .sheets
            .add_relationship_point(
                &ines.id,
                &met,
                PointDetails {
                    event_id: None,
                    node_id: Some(anchor.clone()),
                    state: state.to_owned(),
                    intensity: Some(4),
                    note: String::new(),
                },
            )
            .await
            .unwrap();
    }
    let until = |id: &str| MapQuery {
        until_node_id: Some(id.to_owned()),
        ..query()
    };

    let first = fixture.map(until(&one.id)).await;
    assert_eq!(names(&first), ["Inês", "Rita"]);
    assert_eq!(first.not_yet, 1);
    assert_eq!(first.until.as_ref().unwrap().title, "Um");

    // A cena do capítulo Dois conta como parte dele.
    let second = fixture.map(until(&two.id)).await;
    let friendship = second.edges.iter().find(|edge| edge.id == met).unwrap();
    assert_eq!(friendship.state, "Conhecem-se");
    assert_eq!(friendship.intensity, Some(4));
    let third = fixture.map(until(&three.id)).await;
    assert_eq!(
        third
            .edges
            .iter()
            .find(|edge| edge.id == met)
            .unwrap()
            .state,
        "Brigam"
    );

    // Só capítulos recortam; uma cena vale como "sem recorte".
    let scene = fixture.map(until(&pier.id)).await;
    assert!(scene.until.is_none());
    assert_eq!(
        scene
            .edges
            .iter()
            .find(|edge| edge.id == met)
            .unwrap()
            .state,
        "Geral"
    );
}

#[tokio::test]
async fn saved_maps_keep_filters_and_pinned_places() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(fixture.database.pool())
        .await
        .unwrap();

    let centred = MapQuery {
        center_id: Some(ines.id.clone()),
        distance: 1,
        type_ids: vec![String::from("relationship-type-family")],
        ..query()
    };
    let pin = |entity: &EntitySheet, x: f64| MapPin {
        entity_id: entity.id.clone(),
        x,
        y: -20.0,
    };
    let map = fixture
        .sheets
        .create_saved_map(" Família ", centred.clone(), vec![pin(&ines, 0.0)])
        .await
        .unwrap();
    assert_eq!(map.name, "Família");
    assert_eq!(map.query, centred);
    assert_eq!(map.pins, [pin(&ines, 0.0)]);
    assert!(fixture.pending_changes().await > 0);

    let map = fixture
        .sheets
        .pin_on_map(&map.id, pin(&bento, 50.5))
        .await
        .unwrap();
    assert_eq!(map.pins.len(), 2);
    let map = fixture
        .sheets
        .pin_on_map(&map.id, pin(&bento, 80.0))
        .await
        .unwrap();
    assert_eq!(map.pins[map.pins.len() - 1].x.max(map.pins[0].x), 80.0);
    let map = fixture
        .sheets
        .unpin_on_map(&map.id, &ines.id)
        .await
        .unwrap();
    assert_eq!(map.pins, [pin(&bento, 80.0)]);

    // Ficha na lixeira: a posição some e volta com ela.
    fixture.sheets.delete_entity(&bento.id).await.unwrap();
    assert!(
        fixture
            .sheets
            .saved_map(&map.id)
            .await
            .unwrap()
            .pins
            .is_empty()
    );
    fixture.sheets.restore_entity(&bento.id).await.unwrap();
    assert_eq!(
        fixture.sheets.saved_map(&map.id).await.unwrap().pins.len(),
        1
    );

    let renamed = fixture
        .sheets
        .update_saved_map(&map.id, "Casa", query())
        .await
        .unwrap();
    assert_eq!(
        (renamed.name.as_str(), renamed.query.center_id),
        ("Casa", None)
    );
    assert_eq!(fixture.sheets.saved_maps().await.unwrap().len(), 1);

    assert_eq!(
        code(
            fixture
                .sheets
                .update_saved_map(
                    &map.id,
                    "Casa",
                    MapQuery {
                        distance: 3,
                        ..query()
                    }
                )
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .create_saved_map(
                    "Outro",
                    MapQuery {
                        center_id: Some(String::from("nada")),
                        ..query()
                    },
                    vec![],
                )
                .await
        ),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .pin_on_map(
                    &map.id,
                    MapPin {
                        x: f64::INFINITY,
                        ..pin(&ines, 0.0)
                    }
                )
                .await
        ),
        ErrorCode::Validation
    );

    fixture.sheets.delete_saved_map(&map.id).await.unwrap();
    assert!(fixture.sheets.saved_maps().await.unwrap().is_empty());
    assert_eq!(
        code(fixture.sheets.saved_map(&map.id).await),
        ErrorCode::NotFound
    );
    // As fichas continuam.
    assert!(fixture.sheets.entity(&ines.id).await.is_ok());
}
