use std::sync::Arc;

use serde_json::{Value, json};
use tempfile::TempDir;

use crate::application::sheets::Sheets;
use crate::domain::calendar::{CalendarDraft, CalendarEra, CalendarMonth, DateParts, LeapRule};
use crate::domain::relationship::NewRelationship;
use crate::domain::sheet::EntitySheet;
use crate::domain::timeline::{EventDatesInput, PeriodInput, WarningKind};
use crate::error::{CoreResult, ErrorCode};
use crate::infrastructure::db::Database;
use crate::infrastructure::project_store;

const GREGORIAN: &str = "calendar-gregorian";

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

    async fn event(&self, name: &str, start: Value, end: Option<Value>) -> EntitySheet {
        let event = self.sheet("category-event", name).await;
        self.sheets
            .set_event_dates(
                &event.id,
                EventDatesInput {
                    start: Some(date(start)),
                    end: end.map(date),
                },
            )
            .await
            .unwrap();
        event
    }

    async fn take_part(&self, event: &EntitySheet, who: &EntitySheet) {
        self.sheets
            .add_event_participant(&event.id, &who.id, "")
            .await
            .unwrap();
    }

    async fn kinds(&self) -> Vec<WarningKind> {
        let checks = self.sheets.timeline_checks().await.unwrap();
        checks
            .checks
            .iter()
            .map(|check| check.warning.kind)
            .collect()
    }
}

fn date(value: Value) -> DateParts {
    DateParts::from_value(&value).unwrap()
}

fn code(result: CoreResult<impl std::fmt::Debug>) -> ErrorCode {
    result.unwrap_err().code()
}

/// Três meses de 30 dias, duas eras para a frente, dias de 20 horas.
fn aurora_draft() -> CalendarDraft {
    CalendarDraft {
        name: String::from("Calendário da Aurora"),
        months: ["Geada", "Broto", "Colheita"]
            .map(|name| CalendarMonth {
                name: name.to_owned(),
                days: 30,
            })
            .to_vec(),
        eras: vec![
            CalendarEra {
                id: String::new(),
                name: String::from("Era do Sol"),
                abbreviation: String::from("ES"),
                backward: false,
                length_years: Some(100),
            },
            CalendarEra {
                id: String::new(),
                name: String::from("Era das Cinzas"),
                abbreviation: String::from("EC"),
                backward: false,
                length_years: None,
            },
        ],
        week_days: vec![String::from("Lua"), String::from("Fogo")],
        week_offset: 0,
        hours_per_day: 20,
        leap: LeapRule::Every {
            years: 4,
            month: 1,
            days: 1,
        },
        starts_on: date(json!({ "calendarId": GREGORIAN, "year": 1, "month": 1, "day": 1 })),
        epoch_day: 0,
    }
}

#[tokio::test]
async fn a_new_project_has_the_gregorian_calendar_and_dates_keep_their_calendar() {
    let fixture = Fixture::new().await;
    let calendars = fixture.sheets.calendars().await.unwrap();
    assert_eq!(calendars.len(), 1);
    let gregorian = &calendars[0];
    assert_eq!(gregorian.id, GREGORIAN);
    assert!(gregorian.is_default);
    assert_eq!(gregorian.months.len(), 12);
    assert_eq!(gregorian.eras.len(), 2);
    assert_eq!(gregorian.leap, LeapRule::Gregorian);

    // Um campo de data sem calendário ganha o padrão; datas que não existem são recusadas.
    let ines = fixture.sheet("category-character", "Inês").await;
    let sheet = fixture
        .sheets
        .set_value(
            &ines.id,
            "field-character-birth_date",
            &json!({ "year": 2024, "month": 2, "day": 29 }),
        )
        .await
        .unwrap();
    let stored = &sheet
        .values
        .iter()
        .find(|value| value.field_id == "field-character-birth_date")
        .unwrap()
        .value;
    assert_eq!(stored["calendarId"], json!(GREGORIAN));
    for wrong in [
        json!({ "year": 2023, "month": 2, "day": 29 }),
        json!({ "year": 2023, "month": 13 }),
        json!({ "year": 2023, "month": 1, "day": 1, "hour": 24 }),
        json!({ "calendarId": "nenhum", "year": 2023 }),
        json!({ "era": "nenhuma", "year": 2023 }),
    ] {
        assert_eq!(
            code(
                fixture
                    .sheets
                    .set_value(&ines.id, "field-character-birth_date", &wrong)
                    .await
            ),
            ErrorCode::Validation,
            "{wrong}"
        );
    }
    let calendars = fixture.sheets.calendars().await.unwrap();
    assert_eq!(calendars[0].date_count, 1);
}

#[tokio::test]
async fn author_calendars_are_created_changed_and_deleted_only_when_safe() {
    let fixture = Fixture::new().await;
    let aurora = fixture
        .sheets
        .create_calendar(aurora_draft())
        .await
        .unwrap();
    assert!(!aurora.is_default);
    assert!(aurora.eras.iter().all(|era| !era.id.is_empty()));
    let ash = aurora.eras[1].id.clone();

    let ines = fixture.sheet("category-character", "Inês").await;
    fixture
        .sheets
        .set_value(
            &ines.id,
            "field-character-birth_date",
            &json!({ "calendarId": aurora.id, "era": ash, "year": 12, "month": 3, "day": 30 }),
        )
        .await
        .unwrap();

    // Renomear um mês e acrescentar outro não afeta a data.
    let mut draft = aurora_draft();
    draft.eras = aurora.eras.clone();
    draft.months[0].name = String::from("Gelo");
    draft.months.push(CalendarMonth {
        name: String::from("Sono"),
        days: 10,
    });
    let changed = fixture
        .sheets
        .update_calendar(&aurora.id, draft.clone())
        .await
        .unwrap();
    assert_eq!(changed.months[0].name, "Gelo");
    assert_eq!(changed.date_count, 1);

    // Tirar a era em uso ou encurtar o mês da data deixaria a data fora: recusado.
    let mut without_era = draft.clone();
    without_era.eras.truncate(1);
    without_era.eras[0].length_years = None;
    assert_eq!(
        code(
            fixture
                .sheets
                .update_calendar(&aurora.id, without_era)
                .await
        ),
        ErrorCode::Validation
    );
    let mut shorter = draft.clone();
    shorter.months[2].days = 20;
    assert_eq!(
        code(fixture.sheets.update_calendar(&aurora.id, shorter).await),
        ErrorCode::Validation
    );
    // Uma era de outro calendário não entra.
    let mut foreign = draft.clone();
    foreign.eras[0].id = String::from("era-gregorian-ad");
    assert_eq!(
        code(fixture.sheets.update_calendar(&aurora.id, foreign).await),
        ErrorCode::Validation
    );
    // O gregoriano não muda nem sai.
    assert_eq!(
        code(
            fixture
                .sheets
                .update_calendar(GREGORIAN, aurora_draft())
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(fixture.sheets.delete_calendar(GREGORIAN).await),
        ErrorCode::Validation
    );

    // O padrão muda, e as datas já escritas continuam no calendário delas.
    let calendars = fixture
        .sheets
        .set_default_calendar(&aurora.id)
        .await
        .unwrap();
    assert!(calendars.iter().any(|c| c.id == aurora.id && c.is_default));
    assert!(calendars.iter().any(|c| c.id == GREGORIAN && !c.is_default));
    let storm = fixture.sheet("category-event", "Tempestade").await;
    let details = fixture
        .sheets
        .set_event_dates(
            &storm.id,
            EventDatesInput {
                start: Some(date(json!({ "year": 3 }))),
                end: None,
            },
        )
        .await
        .unwrap();
    assert_eq!(
        details.start.unwrap().calendar_id.as_deref(),
        Some(aurora.id.as_str())
    );

    // Em uso ou padrão, não sai; sem datas e sem ser o padrão, sai.
    assert_eq!(
        code(fixture.sheets.delete_calendar(&aurora.id).await),
        ErrorCode::Validation
    );
    let spare = fixture
        .sheets
        .create_calendar(aurora_draft())
        .await
        .unwrap();
    fixture.sheets.delete_calendar(&spare.id).await.unwrap();
    assert_eq!(fixture.sheets.calendars().await.unwrap().len(), 2);
}

#[tokio::test]
async fn events_keep_dates_participants_and_scenes() {
    let fixture = Fixture::new().await;
    let storm = fixture.sheet("category-event", "A tempestade").await;
    let ines = fixture.sheet("category-character", "Inês").await;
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
         ('ch-1', 'b-1', NULL, 'chapter', 'A chegada', 0, 'x', 'x'), \
         ('sc-1', 'b-1', 'ch-1', 'scene', 'No cais', 0, 'x', 'x')",
    )
    .execute(pool)
    .await
    .unwrap();

    // Só acontecimentos têm datas.
    assert_eq!(
        code(fixture.sheets.event(&ines.id).await),
        ErrorCode::Validation
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .set_event_dates(
                    &storm.id,
                    EventDatesInput {
                        start: None,
                        end: Some(date(json!({ "year": 1 }))),
                    },
                )
                .await
        ),
        ErrorCode::Validation
    );

    let details = fixture
        .sheets
        .add_event_participant(&storm.id, &ines.id, "  sobrevivente ")
        .await
        .unwrap();
    assert_eq!(details.participants[0].role, "sobrevivente");
    fixture
        .sheets
        .add_event_participant(&storm.id, &city.id, "")
        .await
        .unwrap();
    assert_eq!(
        code(
            fixture
                .sheets
                .add_event_participant(&storm.id, &ines.id, "")
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .add_event_participant(&storm.id, &storm.id, "")
                .await
        ),
        ErrorCode::Validation
    );
    let details = fixture
        .sheets
        .update_event_participant(&storm.id, &ines.id, "testemunha")
        .await
        .unwrap();
    assert_eq!(details.participants[0].role, "testemunha");

    fixture
        .sheets
        .link_event_node(&storm.id, "sc-1")
        .await
        .unwrap();
    let details = fixture
        .sheets
        .link_event_node(&storm.id, "ch-1")
        .await
        .unwrap();
    let nodes: Vec<&str> = details.nodes.iter().map(|node| node.id.as_str()).collect();
    assert_eq!(nodes, ["ch-1", "sc-1"]);
    assert_eq!(
        code(fixture.sheets.link_event_node(&storm.id, "nada").await),
        ErrorCode::NotFound
    );
    let details = fixture
        .sheets
        .unlink_event_node(&storm.id, "ch-1")
        .await
        .unwrap();
    assert_eq!(details.nodes.len(), 1);

    // A ficha na lixeira sai da lista de participantes e volta com ela.
    fixture.sheets.delete_entity(&ines.id).await.unwrap();
    assert_eq!(
        fixture
            .sheets
            .event(&storm.id)
            .await
            .unwrap()
            .participants
            .len(),
        1
    );
    fixture.sheets.restore_entity(&ines.id).await.unwrap();
    let details = fixture
        .sheets
        .remove_event_participant(&storm.id, &city.id)
        .await
        .unwrap();
    assert_eq!(details.participants.len(), 1);
    assert_eq!(details.participants[0].entity.id, ines.id);
}

#[tokio::test]
async fn the_timeline_orders_converts_and_groups_events() {
    let fixture = Fixture::new().await;
    let aurora = fixture
        .sheets
        .create_calendar(aurora_draft())
        .await
        .unwrap();
    let later = fixture
        .event(
            "Fundação do farol",
            json!({ "year": 1890, "month": 6, "day": 1 }),
            None,
        )
        .await;
    let earlier = fixture
        .event(
            "Naufrágio",
            json!({ "era": "era-gregorian-bc", "year": 30 }),
            None,
        )
        .await;
    let same_a = fixture
        .event("Festa", json!({ "year": 1900, "month": 1, "day": 1 }), None)
        .await;
    let same_b = fixture
        .event("Eclipse", json!({ "year": 1900 }), None)
        .await;
    let other_calendar = fixture
        .event(
            "Chegada dos barcos",
            json!({ "calendarId": aurora.id, "year": 3, "month": 1, "day": 1 }),
            None,
        )
        .await;
    let undated_b = fixture.sheet("category-event", "Boato").await;
    let undated_a = fixture.sheet("category-event", "Agouro").await;

    let timeline = fixture.sheets.timeline(None).await.unwrap();
    let names: Vec<&str> = timeline
        .events
        .iter()
        .map(|event| event.name.as_str())
        .collect();
    // Aurora começa no dia 0 da linha comum (1º/1/1): o ano 3 vem logo depois.
    assert_eq!(
        names,
        [
            "Naufrágio",
            "Chegada dos barcos",
            "Fundação do farol",
            "Eclipse",
            "Festa"
        ]
    );
    // "1900" e "1º/1/1900" começam juntos: simultâneos.
    let slots: Vec<u32> = timeline.events.iter().map(|event| event.slot).collect();
    assert_eq!(slots, [0, 1, 2, 3, 3]);
    let ids = [
        &earlier.id,
        &other_calendar.id,
        &later.id,
        &same_b.id,
        &same_a.id,
    ];
    assert!(
        timeline
            .events
            .iter()
            .zip(ids)
            .all(|(event, id)| &event.id == id)
    );
    // A data de outro calendário também aparece escrita no gregoriano.
    let barcos = &timeline.events[1];
    let shown = barcos.start_shown.as_ref().unwrap();
    assert_eq!(shown.calendar_id.as_deref(), Some(GREGORIAN));
    assert_eq!(
        (shown.year, shown.month.is_some(), shown.day.is_some()),
        (1, true, true)
    );
    assert_eq!(barcos.start.as_ref().unwrap().year, 3);
    // Pedindo a linha no calendário da Aurora, o Naufrágio vira um ano dela.
    let there = fixture.sheets.timeline(Some(&aurora.id)).await.unwrap();
    assert_eq!(there.calendar_id, aurora.id);
    let naufragio = there.events[0].start_shown.as_ref().unwrap();
    assert_eq!(naufragio.calendar_id.as_deref(), Some(aurora.id.as_str()));
    assert_eq!(naufragio.month, None);

    // Sem data: em ordem alfabética até o autor mexer.
    let undated: Vec<&str> = timeline
        .undated
        .iter()
        .map(|event| event.name.as_str())
        .collect();
    assert_eq!(undated, ["Agouro", "Boato"]);
    fixture
        .sheets
        .move_undated_event(&undated_b.id, 0)
        .await
        .unwrap();
    let timeline = fixture.sheets.timeline(None).await.unwrap();
    let undated: Vec<&str> = timeline
        .undated
        .iter()
        .map(|event| event.id.as_str())
        .collect();
    assert_eq!(undated, [undated_b.id.as_str(), undated_a.id.as_str()]);
    assert_eq!(
        code(fixture.sheets.move_undated_event(&later.id, 0).await),
        ErrorCode::Validation
    );

    // Na lixeira, some da linha do tempo.
    fixture.sheets.delete_entity(&same_b.id).await.unwrap();
    assert_eq!(fixture.sheets.timeline(None).await.unwrap().events.len(), 4);
    // Duplicar leva as datas.
    let copy = fixture.sheets.duplicate_entity(&later.id).await.unwrap();
    let details = fixture.sheets.event(&copy.id).await.unwrap();
    assert_eq!(details.start.unwrap().year, 1890);
}

#[tokio::test]
async fn periods_cover_events() {
    let fixture = Fixture::new().await;
    let war = fixture
        .sheets
        .create_period(PeriodInput {
            name: String::from("  Guerra das Marés "),
            description: String::new(),
            start: date(json!({ "year": 1800 })),
            end: Some(date(json!({ "year": 1810 }))),
        })
        .await
        .unwrap();
    assert_eq!(war.name, "Guerra das Marés");
    let open = fixture
        .sheets
        .create_period(PeriodInput {
            name: String::from("Era do vapor"),
            description: String::from("Navios a vapor no estuário."),
            start: date(json!({ "year": 1805, "month": 3 })),
            end: None,
        })
        .await
        .unwrap();
    let battle = fixture
        .event("Batalha", json!({ "year": 1806 }), None)
        .await;
    let peace = fixture.event("Paz", json!({ "year": 1850 }), None).await;

    let timeline = fixture.sheets.timeline(None).await.unwrap();
    let names: Vec<&str> = timeline
        .periods
        .iter()
        .map(|period| period.name.as_str())
        .collect();
    assert_eq!(names, ["Guerra das Marés", "Era do vapor"]);
    let covering = |id: &str| {
        timeline
            .events
            .iter()
            .find(|event| event.id == id)
            .unwrap()
            .period_ids
            .clone()
    };
    assert_eq!(covering(&battle.id), [war.id.clone(), open.id.clone()]);
    assert_eq!(covering(&peace.id), vec![open.id.clone()]);

    fixture
        .sheets
        .update_period(
            &war.id,
            PeriodInput {
                name: String::from("Guerra"),
                description: String::new(),
                start: date(json!({ "year": 1800 })),
                end: Some(date(json!({ "year": 1801 }))),
            },
        )
        .await
        .unwrap();
    assert_eq!(
        fixture.sheets.timeline(None).await.unwrap().events[0].period_ids,
        [open.id]
    );
    fixture.sheets.delete_period(&war.id).await.unwrap();
    assert_eq!(
        code(fixture.sheets.delete_period(&war.id).await),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(
            fixture
                .sheets
                .create_period(PeriodInput {
                    name: String::new(),
                    description: String::new(),
                    start: date(json!({ "year": 1 })),
                    end: None,
                })
                .await
        ),
        ErrorCode::Validation
    );
}

#[tokio::test]
async fn conflicts_are_warnings() {
    let fixture = Fixture::new().await;
    let ines = fixture.sheet("category-character", "Inês").await;
    fixture
        .sheets
        .set_value(
            &ines.id,
            "field-character-birth_date",
            &json!({ "year": 1880 }),
        )
        .await
        .unwrap();
    fixture
        .sheets
        .set_value(
            &ines.id,
            "field-character-death_date",
            &json!({ "year": 1950 }),
        )
        .await
        .unwrap();

    // Antes de nascer e depois de morrer.
    let old = fixture
        .event("Fundação", json!({ "year": 1870 }), None)
        .await;
    fixture.take_part(&old, &ines).await;
    let late = fixture
        .event("Centenário", json!({ "year": 1990 }), None)
        .await;
    fixture.take_part(&late, &ines).await;
    // No ano do nascimento não há aviso: a data cobre o ano todo.
    let birth_year = fixture
        .event("Batizado", json!({ "year": 1880, "month": 5 }), None)
        .await;
    fixture.take_part(&birth_year, &ines).await;
    // Fim antes do começo.
    fixture
        .event(
            "Ao contrário",
            json!({ "year": 1900 }),
            Some(json!({ "year": 1899 })),
        )
        .await;
    let mut kinds = fixture.kinds().await;
    kinds.sort_by_key(|kind| format!("{kind:?}"));
    assert_eq!(
        kinds,
        [
            WarningKind::AfterDeath,
            WarningKind::BeforeBirth,
            WarningKind::EndBeforeStart
        ]
    );

    // Dois lugares ao mesmo tempo, a menos que um fique no outro.
    let porto = fixture.sheet("category-city", "Porto Velho").await;
    let farol = fixture.sheet("category-place", "Farol da Ponta").await;
    let ilha = fixture.sheet("category-place", "Ilha Rasa").await;
    let at_porto = fixture
        .event("Feira", json!({ "year": 1920, "month": 4, "day": 2 }), None)
        .await;
    fixture.take_part(&at_porto, &ines).await;
    fixture.take_part(&at_porto, &porto).await;
    let at_farol = fixture
        .event(
            "Vigília",
            json!({ "year": 1920, "month": 4, "day": 1 }),
            Some(json!({ "year": 1920, "month": 4, "day": 3 })),
        )
        .await;
    fixture.take_part(&at_farol, &ines).await;
    fixture.take_part(&at_farol, &farol).await;
    let at_ilha = fixture
        .event(
            "Resgate",
            json!({ "year": 1920, "month": 4, "day": 2, "hour": 9 }),
            None,
        )
        .await;
    fixture.take_part(&at_ilha, &ines).await;
    fixture.take_part(&at_ilha, &ilha).await;
    let checks = fixture.sheets.timeline_checks().await.unwrap();
    let clashes: Vec<(String, String)> = checks
        .checks
        .iter()
        .map(|check| &check.warning)
        .filter(|warning| warning.kind == WarningKind::TwoPlacesAtOnce)
        .map(|warning| {
            let mut pair = [
                warning.event.as_ref().unwrap().name.clone(),
                warning.other_event.as_ref().unwrap().name.clone(),
            ];
            pair.sort();
            assert_eq!(warning.entity.as_ref().unwrap().id, ines.id);
            (pair[0].clone(), pair[1].clone())
        })
        .collect();
    assert_eq!(clashes.len(), 3);

    // O farol fica em Porto Velho: Feira e Vigília deixam de conflitar.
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
    let kinds = fixture.kinds().await;
    let clashes = kinds
        .iter()
        .filter(|kind| **kind == WarningKind::TwoPlacesAtOnce)
        .count();
    assert_eq!(clashes, 2);

    // Uma data que não cabe mais no calendário aparece como aviso.
    sqlx::query("UPDATE event_dates SET start_value = ?1 WHERE entity_id = ?2")
        .bind(json!({ "calendarId": GREGORIAN, "year": 1700, "month": 2, "day": 30 }).to_string())
        .bind(&old.id)
        .execute(fixture.database.pool())
        .await
        .unwrap();
    assert!(
        fixture
            .kinds()
            .await
            .contains(&WarningKind::OutsideCalendar)
    );
}

#[tokio::test]
async fn a_calendar_starts_on_a_gregorian_day_and_week_days_show() {
    let fixture = Fixture::new().await;
    let mut draft = aurora_draft();
    draft.starts_on = date(json!({ "calendarId": GREGORIAN, "year": 1500, "month": 4, "day": 22 }));
    let aurora = fixture.sheets.create_calendar(draft.clone()).await.unwrap();
    assert_eq!(
        (
            aurora.starts_on.year,
            aurora.starts_on.month,
            aurora.starts_on.day
        ),
        (1500, Some(4), Some(22))
    );
    let landing = fixture
        .event(
            "Desembarque",
            json!({ "calendarId": aurora.id, "year": 1, "month": 1, "day": 1 }),
            None,
        )
        .await;
    let timeline = fixture.sheets.timeline(None).await.unwrap();
    let event = timeline.events.iter().find(|e| e.id == landing.id).unwrap();
    let shown = event.start_shown.as_ref().unwrap();
    assert_eq!(
        (shown.year, shown.month, shown.day),
        (1500, Some(4), Some(22))
    );
    // 22 de abril de 1500 (gregoriano proléptico) foi um domingo.
    assert_eq!(event.start_week_day.as_deref(), Some("Domingo"));
    // Na própria Aurora, a semana dela.
    let there = fixture.sheets.timeline(Some(&aurora.id)).await.unwrap();
    assert_eq!(there.events[0].start_week_day.as_deref(), Some("Lua"));

    // Um calendário não pode começar numa data dele mesmo.
    let mut own = draft;
    own.starts_on = date(json!({ "calendarId": aurora.id, "year": 1 }));
    assert_eq!(
        code(fixture.sheets.update_calendar(&aurora.id, own).await),
        ErrorCode::Validation
    );
}
