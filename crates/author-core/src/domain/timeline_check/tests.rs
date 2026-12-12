use std::collections::HashMap;

use super::*;
use crate::domain::calendar::fixtures::{gregorian, invented};
use crate::domain::manuscript::NodeKind;
use crate::domain::relationship::AnchorKind;

fn scene(id: &str) -> RelationshipAnchor {
    RelationshipAnchor {
        kind: AnchorKind::Node,
        id: id.to_owned(),
        label: id.to_owned(),
        group: String::from("Livro"),
        node_kind: Some(NodeKind::Scene),
        book_id: Some(String::from("livro")),
    }
}

fn timed(id: &str, book: &str, time: Option<i64>) -> TimedNode {
    TimedNode {
        anchor: scene(id),
        book_id: book.to_owned(),
        time,
    }
}

fn entity(id: &str) -> RelatedEntity {
    RelatedEntity {
        id: id.to_owned(),
        name: id.to_owned(),
        category_id: String::from("category-event"),
    }
}

fn parts(year: i64, month: Option<u32>, day: Option<u32>, era: Option<&str>) -> DateParts {
    DateParts {
        calendar_id: None,
        era: era.map(str::to_owned),
        year,
        month,
        day,
        hour: None,
        minute: None,
    }
}

#[test]
fn a_flashback_is_a_notice_against_the_scene_that_went_furthest() {
    let nodes = [
        timed("a", "livro", Some(100)),
        timed("sem-data", "livro", None),
        timed("b", "livro", Some(300)),
        timed("c", "livro", Some(200)),
        timed("d", "livro", Some(300)),
        timed("e", "livro", Some(400)),
    ];
    let warnings = scenes_out_of_order(&nodes);
    assert_eq!(warnings.len(), 1);
    assert_eq!(warnings[0].key, "sceneOutOfOrder:c:b");
    assert_eq!(warnings[0].kind.severity(), CheckSeverity::Notice);
    let ids: Vec<&str> = warnings[0].scenes.iter().map(|s| s.id.as_str()).collect();
    assert_eq!(ids, ["c", "b"]);
}

#[test]
fn each_book_keeps_its_own_order() {
    let nodes = [
        timed("a", "um", Some(500)),
        timed("b", "dois", Some(100)),
        timed("c", "dois", Some(50)),
    ];
    let warnings = scenes_out_of_order(&nodes);
    assert_eq!(warnings.len(), 1);
    assert_eq!(warnings[0].key, "sceneOutOfOrder:c:b");
}

#[test]
fn relationship_moments_that_go_back_are_conflicts() {
    let relationship = RelationshipPoints {
        id: String::from("r"),
        source: entity("ines"),
        target: entity("bento"),
        points: vec![
            (
                String::from("p1"),
                PointMark::Event(entity("naufragio"), 200),
            ),
            (String::from("p2"), PointMark::Node(scene("cap-2"), 2)),
            (String::from("p3"), PointMark::None),
            (String::from("p4"), PointMark::Event(entity("festa"), 100)),
            (String::from("p5"), PointMark::Node(scene("cap-1"), 1)),
            (
                String::from("p6"),
                PointMark::Event(entity("tempestade"), 200),
            ),
        ],
    };
    let warnings = relationship_out_of_order(&relationship);
    let keys: Vec<&str> = warnings.iter().map(|w| w.key.as_str()).collect();
    assert_eq!(
        keys,
        ["relationshipOutOfOrder:r:p4", "relationshipOutOfOrder:r:p5"]
    );
    assert_eq!(
        warnings[0].event.as_ref().map(|e| e.id.as_str()),
        Some("festa")
    );
    assert_eq!(
        warnings[0].other_event.as_ref().map(|e| e.id.as_str()),
        Some("naufragio")
    );
    assert_eq!(
        warnings[0].entity.as_ref().map(|e| e.id.as_str()),
        Some("ines")
    );
    assert_eq!(
        warnings[1]
            .scenes
            .iter()
            .map(|s| s.id.as_str())
            .collect::<Vec<_>>(),
        ["cap-1", "cap-2"]
    );
    assert_eq!(warnings[0].kind.severity(), CheckSeverity::Conflict);
}

#[test]
fn marks_set_aside_what_the_author_meant_and_count_the_rest() {
    let notice = scenes_out_of_order(&[timed("a", "l", Some(2)), timed("b", "l", Some(1))]);
    let conflict = TimelineWarning::new(WarningKind::BeforeBirth, &["ines", "festa"]);
    let other = TimelineWarning::new(WarningKind::AfterDeath, &["ines", "festa"]);
    let mut ignored = HashMap::new();
    ignored.insert(
        conflict.key.clone(),
        IgnoredCheck {
            reason: String::from("É um fantasma"),
            at: String::from("2026-12-12T00:00:00.000Z"),
        },
    );
    let mut all = notice;
    all.push(conflict);
    all.push(other);
    let checks = with_marks(all, &ignored);
    let order: Vec<WarningKind> = checks.checks.iter().map(|c| c.warning.kind).collect();
    assert_eq!(
        order,
        [
            WarningKind::AfterDeath,
            WarningKind::SceneOutOfOrder,
            WarningKind::BeforeBirth
        ]
    );
    assert_eq!(checks.open_conflicts, 1);
    assert_eq!(checks.open_notices, 1);
    assert_eq!(
        checks.checks[2].ignored.as_ref().map(|i| i.reason.as_str()),
        Some("É um fantasma")
    );
}

#[test]
fn reasons_are_required_and_short() {
    assert_eq!(
        validated_reason("  Flashback de propósito ").unwrap(),
        "Flashback de propósito"
    );
    assert!(validated_reason("   ").is_err());
    assert!(validated_reason(&"a".repeat(501)).is_err());
}

#[test]
fn ruler_marks_years_with_a_round_step_and_eras_before_the_current_one() {
    let calendar = gregorian();
    let from = calendar
        .place(&parts(1890, Some(3), Some(5), Some("ad")))
        .span
        .start;
    let to = calendar
        .place(&parts(1895, None, None, Some("ad")))
        .span
        .end;
    let marks = ruler_marks(&calendar, from, to);
    let labels: Vec<&str> = marks.iter().map(|m| m.label.as_str()).collect();
    assert_eq!(labels, ["1891", "1892", "1893", "1894", "1895"]);
    assert!(marks.iter().all(|m| m.level == MarkLevel::Year));
    assert!(marks.windows(2).all(|pair| pair[0].day < pair[1].day));

    // Três mil anos: passo de 5, alinhado; antes de Cristo leva a era.
    let from = calendar
        .place(&parts(1003, None, None, Some("bc")))
        .span
        .start;
    let to = calendar
        .place(&parts(2000, None, None, Some("ad")))
        .span
        .end;
    let marks = ruler_marks(&calendar, from, to);
    assert!(marks.len() <= 600);
    assert_eq!(marks[0].label, "1000 a.C.");
    let labels: Vec<&str> = marks.iter().map(|m| m.label.as_str()).collect();
    assert!(labels.contains(&"1900"), "{labels:?}");
    assert!(marks.windows(2).all(|pair| pair[0].day < pair[1].day));
}

#[test]
fn ruler_marks_months_and_days_in_short_spans() {
    let calendar = gregorian();
    let from = calendar
        .place(&parts(1890, Some(11), None, Some("ad")))
        .span
        .start;
    let to = calendar
        .place(&parts(1891, Some(2), None, Some("ad")))
        .span
        .end;
    let labels: Vec<String> = ruler_marks(&calendar, from, to)
        .into_iter()
        .map(|m| m.label)
        .collect();
    assert_eq!(
        labels,
        ["Novembro", "Dezembro", "Janeiro 1891", "Fevereiro"]
    );

    let from = calendar
        .place(&parts(1890, Some(3), Some(30), Some("ad")))
        .span
        .start;
    let to = calendar
        .place(&parts(1890, Some(4), Some(2), Some("ad")))
        .span
        .end;
    let labels: Vec<String> = ruler_marks(&calendar, from, to)
        .into_iter()
        .map(|m| m.label)
        .collect();
    assert_eq!(labels, ["30", "31", "1 Abril", "2"]);
}

#[test]
fn ruler_marks_follow_an_invented_calendar_and_its_eras() {
    let calendar = invented();
    let from = calendar
        .place(&parts(98, None, None, Some("sol")))
        .span
        .start;
    let to = calendar
        .place(&parts(3, None, None, Some("cinza")))
        .span
        .end;
    let labels: Vec<String> = ruler_marks(&calendar, from, to)
        .into_iter()
        .map(|m| m.label)
        .collect();
    assert_eq!(labels, ["98 ES", "99 ES", "100 ES", "1", "2", "3"]);

    let from = calendar
        .place(&parts(5, Some(2), None, Some("cinza")))
        .span
        .start;
    let to = calendar
        .place(&parts(6, Some(1), None, Some("cinza")))
        .span
        .end;
    let labels: Vec<String> = ruler_marks(&calendar, from, to)
        .into_iter()
        .map(|m| m.label)
        .collect();
    assert_eq!(labels, ["Broto", "Colheita", "Geada 6"]);
}

#[test]
fn ruler_marks_never_write_a_year_zero() {
    let calendar = gregorian();
    let from = calendar
        .place(&parts(1500, None, None, Some("bc")))
        .span
        .start;
    let to = calendar
        .place(&parts(1500, None, None, Some("ad")))
        .span
        .end;
    let marks = ruler_marks(&calendar, from, to);
    assert!(marks.iter().all(|m| m.label != "0" && m.label != "0 a.C."));
    assert!(marks.windows(2).all(|pair| pair[0].day < pair[1].day));
    assert!(marks.iter().any(|m| m.label == "5 a.C." || m.label == "1"));
}
