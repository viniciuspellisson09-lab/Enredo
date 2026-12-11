use std::sync::Arc;

use tempfile::TempDir;

use crate::application::sheets::Sheets;
use crate::domain::relationship::{
    AnchorKind, EntityRelationship, NewRelationship, NewRelationshipType, PointDetails,
    RelationshipDetails, RelationshipDirection, RelationshipTypeLabels,
};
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

    async fn relate(
        &self,
        type_id: &str,
        source: &EntitySheet,
        target: &EntitySheet,
    ) -> Vec<EntityRelationship> {
        self.sheets
            .create_relationship(
                &source.id,
                NewRelationship {
                    type_id: type_id.to_owned(),
                    source_id: source.id.clone(),
                    target_id: target.id.clone(),
                    state: String::new(),
                    intensity: None,
                },
            )
            .await
            .unwrap()
    }

    async fn pending_changes(&self) -> i64 {
        sqlx::query_scalar("SELECT counter - backed_up FROM project_changes")
            .fetch_one(self.database.pool())
            .await
            .unwrap()
    }
}

fn code(result: CoreResult<impl std::fmt::Debug>) -> ErrorCode {
    result.unwrap_err().code()
}

fn point(state: &str) -> PointDetails {
    PointDetails {
        event_id: None,
        node_id: None,
        state: state.to_owned(),
        intensity: None,
        note: String::new(),
    }
}

#[tokio::test]
async fn a_new_project_has_the_built_in_types_without_counting_as_changed() {
    let fixture = Fixture::new().await;
    sqlx::query("UPDATE project_changes SET backed_up = counter")
        .execute(fixture.database.pool())
        .await
        .unwrap();
    let types = fixture.sheets.relationship_types().await.unwrap();
    assert_eq!(types.len(), 14);
    assert_eq!(types[0].name, "Familiar");
    let mentorship = types
        .iter()
        .find(|t| t.built_in_key.as_deref() == Some("mentorship"))
        .unwrap();
    assert!(mentorship.directed);
    assert_eq!(mentorship.forward_label, "orienta");
    assert_eq!(mentorship.reverse_label.as_deref(), Some("aprende com"));
    assert!(types.iter().all(|t| t.relationship_count == 0 && !t.hidden));
    assert_eq!(fixture.pending_changes().await, 0);
}

#[tokio::test]
async fn a_relationship_reads_differently_from_each_side() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;

    let from_ines = fixture
        .relate("relationship-type-mentorship", &ines, &bento)
        .await;
    assert_eq!(from_ines.len(), 1);
    assert_eq!(from_ines[0].direction, RelationshipDirection::Outgoing);
    assert_eq!(from_ines[0].other.name, "Bento");

    let from_bento = fixture
        .sheets
        .entity_relationships(&bento.id)
        .await
        .unwrap();
    assert_eq!(from_bento.len(), 1);
    assert_eq!(from_bento[0].direction, RelationshipDirection::Incoming);
    assert_eq!(from_bento[0].other.id, ines.id);
    assert_eq!(from_bento[0].id, from_ines[0].id);

    let types = fixture.sheets.relationship_types().await.unwrap();
    let mentorship = types
        .iter()
        .find(|t| t.id == "relationship-type-mentorship")
        .unwrap();
    assert_eq!(mentorship.relationship_count, 1);
}

#[tokio::test]
async fn a_relationship_needs_two_live_sheets_and_the_asking_sheet_on_one_side() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    let rita = fixture.sheet("category-character", "Rita").await;
    let new = |source: &str, target: &str| NewRelationship {
        type_id: String::from("relationship-type-friendship"),
        source_id: source.to_owned(),
        target_id: target.to_owned(),
        state: String::new(),
        intensity: None,
    };

    assert_eq!(
        code(
            fixture
                .sheets
                .create_relationship(&ines.id, new(&ines.id, &ines.id))
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .create_relationship(&rita.id, new(&ines.id, &bento.id))
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .create_relationship(&ines.id, new(&ines.id, "nenhuma"))
                .await
        ),
        ErrorCode::NotFound
    );
    let mut wrong_type = new(&ines.id, &bento.id);
    wrong_type.type_id = String::from("relationship-type-nenhum");
    assert_eq!(
        code(
            fixture
                .sheets
                .create_relationship(&ines.id, wrong_type)
                .await
        ),
        ErrorCode::NotFound
    );
    let mut too_strong = new(&ines.id, &bento.id);
    too_strong.intensity = Some(6);
    assert_eq!(
        code(
            fixture
                .sheets
                .create_relationship(&ines.id, too_strong)
                .await
        ),
        ErrorCode::Validation
    );
    fixture.sheets.delete_entity(&bento.id).await.unwrap();
    assert_eq!(
        code(
            fixture
                .sheets
                .create_relationship(&ines.id, new(&ines.id, &bento.id))
                .await
        ),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn details_are_trimmed_and_saved() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let porto = fixture.sheet("category-city", "Porto Velho").await;
    let list = fixture
        .relate("relationship-type-born_in", &ines, &porto)
        .await;

    let list = fixture
        .sheets
        .update_relationship(
            &porto.id,
            &list[0].id,
            RelationshipDetails {
                description: String::from("  Nasceu no farol. "),
                history: String::from("A mãe era faroleira.\n\nFicou até os 12."),
                intensity: Some(4),
                state: String::from(" saudade "),
            },
        )
        .await
        .unwrap();
    assert_eq!(list[0].direction, RelationshipDirection::Incoming);
    assert_eq!(list[0].description, "Nasceu no farol.");
    assert_eq!(list[0].history, "A mãe era faroleira.\n\nFicou até os 12.");
    assert_eq!(list[0].intensity, Some(4));
    assert_eq!(list[0].state, "saudade");

    // Uma ficha fora da relação não a altera.
    let rita = fixture.sheet("category-character", "Rita").await;
    assert_eq!(
        code(
            fixture
                .sheets
                .update_relationship(
                    &rita.id,
                    &list[0].id,
                    RelationshipDetails {
                        description: String::new(),
                        history: String::new(),
                        intensity: None,
                        state: String::new(),
                    },
                )
                .await
        ),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn trash_hides_the_relationships_restore_brings_them_back_and_purge_deletes_them() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    let list = fixture
        .relate("relationship-type-friendship", &ines, &bento)
        .await;
    fixture
        .sheets
        .add_relationship_point(&ines.id, &list[0].id, point("brigados"))
        .await
        .unwrap();

    fixture.sheets.delete_entity(&bento.id).await.unwrap();
    assert!(
        fixture
            .sheets
            .entity_relationships(&ines.id)
            .await
            .unwrap()
            .is_empty()
    );
    let friendship = |types: Vec<crate::domain::relationship::RelationshipType>| {
        types
            .into_iter()
            .find(|t| t.id == "relationship-type-friendship")
            .unwrap()
            .relationship_count
    };
    assert_eq!(
        friendship(fixture.sheets.relationship_types().await.unwrap()),
        0
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .delete_relationship(&ines.id, &list[0].id)
                .await
        ),
        ErrorCode::NotFound
    );

    fixture.sheets.restore_entity(&bento.id).await.unwrap();
    let back = fixture.sheets.entity_relationships(&ines.id).await.unwrap();
    assert_eq!(back.len(), 1);
    assert_eq!(back[0].points[0].state, "brigados");

    fixture.sheets.delete_entity(&bento.id).await.unwrap();
    fixture.sheets.purge_entity(&bento.id).await.unwrap();
    let left: (i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM relationships), (SELECT count(*) FROM relationship_points)",
    )
    .fetch_one(fixture.database.pool())
    .await
    .unwrap();
    assert_eq!(left, (0, 0));
}

#[tokio::test]
async fn deleting_a_relationship_keeps_both_sheets() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    let list = fixture
        .relate("relationship-type-rivalry", &ines, &bento)
        .await;

    let list = fixture
        .sheets
        .delete_relationship(&bento.id, &list[0].id)
        .await
        .unwrap();
    assert!(list.is_empty());
    assert!(fixture.sheets.entity(&ines.id).await.is_ok());
    assert!(fixture.sheets.entity(&bento.id).await.is_ok());
}

#[tokio::test]
async fn points_keep_their_order_and_anchors() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    let storm = fixture.sheet("category-event", "A grande tempestade").await;
    let city = fixture.sheet("category-city", "Porto Velho").await;
    let pool = fixture.database.pool();
    sqlx::query(
        "INSERT INTO books (id, title, position, created_at, updated_at) \
         VALUES ('b-1', 'O Farol', 0, 'x', 'x')",
    )
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO manuscript_nodes (id, book_id, parent_id, kind, title, position, \
         created_at, updated_at) VALUES \
         ('part-1', 'b-1', NULL, 'part', 'Primeira parte', 0, 'x', 'x'), \
         ('ch-1', 'b-1', 'part-1', 'chapter', 'A chegada', 0, 'x', 'x'), \
         ('sc-1', 'b-1', 'ch-1', 'scene', 'No cais', 0, 'x', 'x'), \
         ('ch-2', 'b-1', 'part-1', 'chapter', 'A partida', 1, 'x', 'x')",
    )
    .execute(pool)
    .await
    .unwrap();

    let anchors = fixture.sheets.relationship_anchors().await.unwrap();
    let ids: Vec<&str> = anchors.iter().map(|a| a.id.as_str()).collect();
    assert_eq!(ids, [storm.id.as_str(), "ch-1", "sc-1", "ch-2"]);
    assert_eq!(anchors[0].kind, AnchorKind::Event);
    assert_eq!(anchors[1].group, "O Farol");

    let list = fixture
        .relate("relationship-type-friendship", &ines, &bento)
        .await;
    let relationship = list[0].id.clone();
    let mut first = point("amigos de infância");
    first.event_id = Some(storm.id.clone());
    first.intensity = Some(5);
    fixture
        .sheets
        .add_relationship_point(&ines.id, &relationship, first)
        .await
        .unwrap();
    let mut second = point("afastados");
    second.node_id = Some(String::from("ch-2"));
    let list = fixture
        .sheets
        .add_relationship_point(&bento.id, &relationship, second)
        .await
        .unwrap();
    let points = &list[0].points;
    assert_eq!(points.len(), 2);
    assert_eq!(
        points[0].anchor.as_ref().unwrap().label,
        "A grande tempestade"
    );
    assert_eq!(points[1].anchor.as_ref().unwrap().label, "A partida");

    // Só acontecimentos e capítulos ou cenas valem como marco.
    let mut wrong = point("x");
    wrong.event_id = Some(city.id.clone());
    assert_eq!(
        code(
            fixture
                .sheets
                .add_relationship_point(&ines.id, &relationship, wrong)
                .await
        ),
        ErrorCode::NotFound
    );
    let mut part = point("x");
    part.node_id = Some(String::from("part-1"));
    assert_eq!(
        code(
            fixture
                .sheets
                .add_relationship_point(&ines.id, &relationship, part)
                .await
        ),
        ErrorCode::NotFound
    );

    let second_id = points[1].id.clone();
    let list = fixture
        .sheets
        .move_relationship_point(&ines.id, &second_id, 0)
        .await
        .unwrap();
    assert_eq!(list[0].points[0].state, "afastados");

    let mut changed = point("reconciliados");
    changed.intensity = Some(3);
    let list = fixture
        .sheets
        .update_relationship_point(&ines.id, &second_id, changed)
        .await
        .unwrap();
    assert_eq!(list[0].points[0].state, "reconciliados");
    assert!(list[0].points[0].anchor.is_none());

    // Apagar de vez o acontecimento tira o marco, não o ponto.
    fixture.sheets.delete_entity(&storm.id).await.unwrap();
    fixture.sheets.purge_entity(&storm.id).await.unwrap();
    let list = fixture.sheets.entity_relationships(&ines.id).await.unwrap();
    assert_eq!(list[0].points.len(), 2);
    assert!(list[0].points[1].anchor.is_none());

    let list = fixture
        .sheets
        .remove_relationship_point(&ines.id, &second_id)
        .await
        .unwrap();
    assert_eq!(list[0].points.len(), 1);
    assert_eq!(list[0].points[0].state, "amigos de infância");
}

#[tokio::test]
async fn author_types_are_created_edited_hidden_and_deleted_when_unused() {
    let fixture = Fixture::new().await;
    let created = fixture
        .sheets
        .create_relationship_type(NewRelationshipType {
            name: String::from(" Tutela "),
            directed: true,
            forward_label: String::from("protege"),
            reverse_label: Some(String::from("está sob a proteção de")),
        })
        .await
        .unwrap();
    assert_eq!(created.name, "Tutela");
    assert_eq!(created.position, 14);
    assert!(created.built_in_key.is_none());

    let updated = fixture
        .sheets
        .update_relationship_type(
            &created.id,
            RelationshipTypeLabels {
                name: String::from("Proteção"),
                forward_label: String::from("cuida de"),
                reverse_label: Some(String::from("recebe cuidado de")),
            },
        )
        .await
        .unwrap();
    assert!(updated.directed);
    assert_eq!(updated.forward_label, "cuida de");

    let hidden = fixture
        .sheets
        .set_relationship_type_hidden(&created.id, true)
        .await
        .unwrap();
    assert!(hidden.hidden);

    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    let list = fixture.relate(&created.id, &ines, &bento).await;
    assert_eq!(
        code(fixture.sheets.delete_relationship_type(&created.id).await),
        ErrorCode::Validation
    );
    // Nem com a ficha na lixeira.
    fixture.sheets.delete_entity(&bento.id).await.unwrap();
    assert_eq!(
        code(fixture.sheets.delete_relationship_type(&created.id).await),
        ErrorCode::Validation
    );
    fixture.sheets.restore_entity(&bento.id).await.unwrap();
    fixture
        .sheets
        .delete_relationship(&ines.id, &list[0].id)
        .await
        .unwrap();
    fixture
        .sheets
        .delete_relationship_type(&created.id)
        .await
        .unwrap();

    assert_eq!(
        code(
            fixture
                .sheets
                .delete_relationship_type("relationship-type-friendship")
                .await
        ),
        ErrorCode::Validation
    );
}

#[tokio::test]
async fn a_type_without_direction_ignores_the_second_label() {
    let fixture = Fixture::new().await;
    let created = fixture
        .sheets
        .create_relationship_type(NewRelationshipType {
            name: String::from("Vizinhança"),
            directed: false,
            forward_label: String::from("é vizinho de"),
            reverse_label: Some(String::from("ignorado")),
        })
        .await
        .unwrap();
    assert!(!created.directed);
    assert!(created.reverse_label.is_none());
    assert_eq!(
        code(
            fixture
                .sheets
                .create_relationship_type(NewRelationshipType {
                    name: String::from("Tutela"),
                    directed: true,
                    forward_label: String::from("protege"),
                    reverse_label: None,
                })
                .await
        ),
        ErrorCode::Validation
    );
}

#[tokio::test]
async fn a_duplicated_sheet_does_not_copy_relationships() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    let bento = fixture.sheet("category-character", "Bento").await;
    fixture
        .relate("relationship-type-friendship", &ines, &bento)
        .await;
    let copy = fixture.sheets.duplicate_entity(&ines.id).await.unwrap();
    assert!(
        fixture
            .sheets
            .entity_relationships(&copy.id)
            .await
            .unwrap()
            .is_empty()
    );
}
