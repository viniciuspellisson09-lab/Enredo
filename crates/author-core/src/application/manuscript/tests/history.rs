//! Histórico de versões: quando nascem, poda, visualização e restauração.

use serde_json::{Value, json};
use time::{Duration, OffsetDateTime};

use super::*;
use crate::domain::version::{DocumentVersion, VersionKind};

fn text(paragraph: &str) -> Value {
    json!({
        "type": "doc",
        "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": paragraph }] }]
    })
}

impl Fixture {
    /// Salva `paragraph` sobre a revisão atual, como se fosse no instante `at`.
    async fn save_at(&self, node_id: &str, paragraph: &str, at: OffsetDateTime) -> u32 {
        let current = self.manuscript.document(node_id).await.unwrap().revision;
        self.manuscript
            .save_document_at(node_id, current, &text(paragraph), at)
            .await
            .unwrap()
            .revision
    }

    async fn versions(&self, node_id: &str) -> Vec<DocumentVersion> {
        self.manuscript.versions(node_id).await.unwrap()
    }

    async fn version_text(&self, version_id: &str) -> Value {
        self.manuscript.version(version_id).await.unwrap().content
    }
}

fn kinds(versions: &[DocumentVersion]) -> Vec<VersionKind> {
    versions.iter().map(|version| version.kind).collect()
}

fn revisions(versions: &[DocumentVersion]) -> Vec<u32> {
    versions.iter().map(|version| version.revision).collect()
}

/// Um instante no passado, para que nenhum teste grave datas no futuro.
fn start() -> OffsetDateTime {
    OffsetDateTime::now_utc() - Duration::days(3)
}

#[tokio::test]
async fn a_text_never_saved_has_no_versions() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    assert!(fixture.versions(&sample.scene_a).await.is_empty());
    // Uma versão manual de um texto que nunca foi salvo não faz sentido.
    assert_eq!(
        code(
            fixture
                .manuscript
                .create_version(&sample.scene_a, "Ideia")
                .await
        ),
        ErrorCode::Validation
    );
}

#[tokio::test]
async fn automatic_versions_are_made_at_most_every_ten_minutes_of_editing() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let t0 = start();

    // O primeiro salvamento já guarda uma versão.
    fixture.save_at(&sample.scene_a, "Um", t0).await;
    assert_eq!(revisions(&fixture.versions(&sample.scene_a).await), [1]);

    // Dentro de 10 minutos, os salvamentos não criam versões novas.
    fixture
        .save_at(&sample.scene_a, "Um dois", t0 + Duration::minutes(4))
        .await;
    fixture
        .save_at(&sample.scene_a, "Um dois três", t0 + Duration::minutes(9))
        .await;
    assert_eq!(revisions(&fixture.versions(&sample.scene_a).await), [1]);

    // Passados 10 minutos da última versão, o próximo salvamento cria outra.
    fixture
        .save_at(
            &sample.scene_a,
            "Um dois três quatro",
            t0 + Duration::minutes(10),
        )
        .await;
    let versions = fixture.versions(&sample.scene_a).await;
    assert_eq!(revisions(&versions), [4, 1]);
    assert_eq!(kinds(&versions), [VersionKind::Auto, VersionKind::Auto]);
    assert_eq!(versions[0].word_count, 4);
    assert_eq!(
        fixture.version_text(&versions[0].id).await,
        text("Um dois três quatro")
    );
    assert_eq!(fixture.version_text(&versions[1].id).await, text("Um"));

    // Cada texto tem o seu histórico.
    assert!(fixture.versions(&sample.scene_b).await.is_empty());
}

#[tokio::test]
async fn closing_a_changed_text_keeps_its_final_state() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let t0 = start();

    fixture.save_at(&sample.scene_a, "Começo", t0).await;
    fixture
        .save_at(&sample.scene_a, "Começo e fim", t0 + Duration::minutes(2))
        .await;

    fixture
        .manuscript
        .close_document_at(&sample.scene_a, t0 + Duration::minutes(3))
        .await
        .unwrap();
    let versions = fixture.versions(&sample.scene_a).await;
    assert_eq!(revisions(&versions), [2, 1]);
    assert_eq!(
        fixture.version_text(&versions[0].id).await,
        text("Começo e fim")
    );

    // Fechar de novo, sem mudança, não repete a versão.
    fixture
        .manuscript
        .close_document(&sample.scene_a)
        .await
        .unwrap();
    assert_eq!(revisions(&fixture.versions(&sample.scene_a).await), [2, 1]);

    // Fechar um texto que nunca foi salvo não cria nada.
    fixture
        .manuscript
        .close_document(&sample.scene_b)
        .await
        .unwrap();
    assert!(fixture.versions(&sample.scene_b).await.is_empty());
}

#[tokio::test]
async fn closing_the_project_versions_every_changed_text() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let t0 = start();

    fixture.save_at(&sample.scene_a, "A1", t0).await;
    fixture
        .save_at(&sample.scene_a, "A2", t0 + Duration::minutes(1))
        .await;
    fixture.save_at(&sample.scene_b, "B1", t0).await;

    fixture.manuscript.close_all_documents().await.unwrap();

    // Só a cena A mudou depois da última versão.
    assert_eq!(revisions(&fixture.versions(&sample.scene_a).await), [2, 1]);
    assert_eq!(revisions(&fixture.versions(&sample.scene_b).await), [1]);
}

#[tokio::test]
async fn manual_versions_have_a_name_and_keep_the_saved_text() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture
        .save_at(&sample.scene_a, "Primeira ideia", start())
        .await;

    let version = fixture
        .manuscript
        .create_version(&sample.scene_a, "  Antes da revisão  ")
        .await
        .unwrap();
    assert_eq!(version.kind, VersionKind::Manual);
    assert_eq!(version.label, "Antes da revisão");
    assert_eq!(version.revision, 1);
    assert_eq!(
        fixture.version_text(&version.id).await,
        text("Primeira ideia")
    );
    assert_eq!(fixture.versions(&sample.scene_a).await[0], version);

    // Nome vazio ou longo demais é recusado, sem criar nada.
    for label in ["   ", &"x".repeat(121)] {
        assert_eq!(
            code(
                fixture
                    .manuscript
                    .create_version(&sample.scene_a, label)
                    .await
            ),
            ErrorCode::Validation
        );
    }
    assert_eq!(fixture.versions(&sample.scene_a).await.len(), 2);

    // Itens sem texto próprio ou inexistentes.
    assert_eq!(
        code(
            fixture
                .manuscript
                .create_version(&sample.chapter_one, "x")
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        code(fixture.manuscript.create_version("nao-existe", "x").await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn restoring_keeps_the_current_text_as_a_version_first() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let t0 = start();
    fixture.save_at(&sample.scene_a, "Versão antiga", t0).await;
    let old = fixture.versions(&sample.scene_a).await[0].clone();
    fixture
        .save_at(
            &sample.scene_a,
            "Versão nova e mais longa",
            t0 + Duration::minutes(1),
        )
        .await;

    let restored = fixture
        .manuscript
        .restore_version(&sample.scene_a, &old.id, 2)
        .await
        .unwrap();

    // O texto volta, com revisão nova e contagens da versão.
    assert_eq!(restored.content, text("Versão antiga"));
    assert_eq!(restored.revision, 3);
    assert_eq!(restored.word_count, 2);
    assert!(restored.intact);
    assert_eq!(
        fixture.manuscript.document(&sample.scene_a).await.unwrap(),
        restored
    );

    // O texto de antes da restauração virou uma versão, que nunca é podada.
    let versions = fixture.versions(&sample.scene_a).await;
    assert_eq!(
        kinds(&versions),
        [VersionKind::BeforeRestore, VersionKind::Auto]
    );
    assert_eq!(versions[0].revision, 2);
    assert_eq!(
        fixture.version_text(&versions[0].id).await,
        text("Versão nova e mais longa")
    );

    // Restaurar a versão de antes desfaz a restauração.
    let undone = fixture
        .manuscript
        .restore_version(&sample.scene_a, &versions[0].id, 3)
        .await
        .unwrap();
    assert_eq!(undone.content, text("Versão nova e mais longa"));
    assert_eq!(undone.revision, 4);
}

#[tokio::test]
async fn restoring_is_refused_when_the_text_changed_or_the_version_is_not_its_own() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let t0 = start();
    fixture.save_at(&sample.scene_a, "A", t0).await;
    fixture.save_at(&sample.scene_b, "B", t0).await;
    let version_a = fixture.versions(&sample.scene_a).await[0].clone();
    let version_b = fixture.versions(&sample.scene_b).await[0].clone();
    fixture
        .save_at(&sample.scene_a, "A mudou", t0 + Duration::minutes(1))
        .await;

    // A interface tinha a revisão 1, mas o texto já está na 2.
    assert_eq!(
        code(
            fixture
                .manuscript
                .restore_version(&sample.scene_a, &version_a.id, 1)
                .await
        ),
        ErrorCode::Conflict
    );
    // A versão é de outro texto, ou não existe.
    for id in [version_b.id.as_str(), "nao-existe"] {
        assert_eq!(
            code(
                fixture
                    .manuscript
                    .restore_version(&sample.scene_a, id, 2)
                    .await
            ),
            ErrorCode::NotFound
        );
    }
    // Nada mudou.
    let document = fixture.manuscript.document(&sample.scene_a).await.unwrap();
    assert_eq!((document.revision, document.content), (2, text("A mudou")));
    assert_eq!(fixture.versions(&sample.scene_a).await.len(), 1);
}

#[tokio::test]
async fn restoring_the_current_text_changes_nothing() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture.save_at(&sample.scene_a, "Igual", start()).await;
    let version = fixture.versions(&sample.scene_a).await[0].clone();

    let document = fixture
        .manuscript
        .restore_version(&sample.scene_a, &version.id, 1)
        .await
        .unwrap();
    assert_eq!(document.revision, 1);
    assert_eq!(fixture.versions(&sample.scene_a).await.len(), 1);
}

#[tokio::test]
async fn a_tampered_version_is_not_restored() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let t0 = start();
    fixture.save_at(&sample.scene_a, "Original", t0).await;
    let version = fixture.versions(&sample.scene_a).await[0].clone();
    fixture
        .save_at(&sample.scene_a, "Atual", t0 + Duration::minutes(1))
        .await;
    sqlx::query("UPDATE document_versions SET content = ?1 WHERE id = ?2")
        .bind(text("Adulterado").to_string())
        .bind(&version.id)
        .execute(fixture.database.pool())
        .await
        .unwrap();

    assert_eq!(
        code(
            fixture
                .manuscript
                .restore_version(&sample.scene_a, &version.id, 2)
                .await
        ),
        ErrorCode::Validation
    );
    let document = fixture.manuscript.document(&sample.scene_a).await.unwrap();
    assert_eq!(document.content, text("Atual"));
}

#[tokio::test]
async fn old_automatic_versions_are_thinned_out_and_named_ones_stay() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let t0 = OffsetDateTime::now_utc() - Duration::days(120);
    // Começo de uma hora cheia, para que as três versões caiam na mesma hora.
    let t1 = (OffsetDateTime::now_utc() - Duration::days(2))
        .replace_minute(1)
        .unwrap()
        .replace_second(0)
        .unwrap()
        .replace_nanosecond(0)
        .unwrap();

    // Três versões automáticas há 120 dias. Cada uma é podada em relação ao
    // instante em que foi criada, então todas ficam por ora.
    fixture.save_at(&sample.scene_a, "v1", t0).await;
    fixture
        .save_at(&sample.scene_a, "v2", t0 + Duration::minutes(10))
        .await;
    fixture
        .save_at(&sample.scene_a, "v3", t0 + Duration::minutes(20))
        .await;
    assert_eq!(fixture.versions(&sample.scene_a).await.len(), 3);

    // Uma versão nova, 118 dias depois, leva embora as de mais de 90 dias.
    fixture.save_at(&sample.scene_a, "v4", t1).await;
    fixture
        .save_at(&sample.scene_a, "v5", t1 + Duration::minutes(10))
        .await;
    fixture
        .save_at(&sample.scene_a, "v6", t1 + Duration::minutes(20))
        .await;
    assert_eq!(
        revisions(&fixture.versions(&sample.scene_a).await),
        [6, 5, 4]
    );

    // Uma versão com nome, de data antiga, não é podada.
    let manual = fixture
        .manuscript
        .create_version(&sample.scene_a, "Marco")
        .await
        .unwrap();
    sqlx::query("UPDATE document_versions SET created_at = ?1 WHERE id = ?2")
        .bind(to_iso_utc(t0))
        .bind(&manual.id)
        .execute(fixture.database.pool())
        .await
        .unwrap();

    // A poda de abertura do projeto alcança textos parados: das três de
    // 2 dias atrás fica só a mais nova daquela hora.
    fixture.manuscript.prune_all_versions().await.unwrap();
    let versions = fixture.versions(&sample.scene_a).await;
    assert_eq!(kinds(&versions), [VersionKind::Auto, VersionKind::Manual]);
    assert_eq!(revisions(&versions), [6, 6]);
}

#[tokio::test]
async fn versions_follow_the_text_when_a_chapter_gains_scenes() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture
        .save_at(&sample.chapter_two, "Texto do capítulo", start())
        .await;
    let before = fixture.versions(&sample.chapter_two).await;
    assert_eq!(before.len(), 1);

    let scene = fixture
        .node(
            &sample.book,
            NodeKind::Scene,
            Some(&sample.chapter_two),
            "Primeira",
        )
        .await;

    assert_eq!(fixture.versions(&scene).await, before);
    assert!(fixture.versions(&sample.chapter_two).await.is_empty());
}

#[tokio::test]
async fn versions_survive_reopening_and_go_away_only_with_their_text() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    fixture.save_at(&sample.scene_a, "Guardado", start()).await;

    fixture
        .manuscript
        .delete_node(&sample.scene_a)
        .await
        .unwrap();
    let trash = fixture.manuscript.trash().await.unwrap();
    fixture.manuscript.restore(&trash[0].id).await.unwrap();
    assert_eq!(fixture.versions(&sample.scene_a).await.len(), 1);

    fixture
        .manuscript
        .delete_node(&sample.scene_a)
        .await
        .unwrap();
    fixture.manuscript.empty_trash().await.unwrap();
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM document_versions")
        .fetch_one(fixture.database.pool())
        .await
        .unwrap();
    assert_eq!(rows, 0);
}
