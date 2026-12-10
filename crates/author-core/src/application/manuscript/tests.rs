use tempfile::TempDir;

use super::*;
use crate::domain::manuscript::StructureProblemKind;
use crate::error::ErrorCode;
use crate::infrastructure::project_store;

/// Um projeto real em pasta temporária, com o `project.db` migrado.
struct Fixture {
    _dir: TempDir,
    database: Arc<Database>,
    manuscript: Manuscript,
}

impl Fixture {
    async fn new() -> Self {
        let dir = TempDir::new().unwrap();
        let database = Arc::new(project_store::open(dir.path()).await.unwrap());
        Self {
            _dir: dir,
            manuscript: Manuscript::new(Arc::clone(&database)),
            database,
        }
    }

    async fn book(&self, title: &str) -> Book {
        self.manuscript
            .create_book(book_details(title))
            .await
            .unwrap()
    }

    async fn node(&self, book: &Book, kind: NodeKind, parent: Option<&str>, title: &str) -> String {
        self.manuscript
            .create_node(
                &book.id,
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

    /// A estrutura do livro como texto, um item por linha, com recuo por nível.
    async fn outline(&self, book: &Book) -> String {
        let outline = self.manuscript.outline(&book.id).await.unwrap();
        let by_id: HashMap<&str, &ManuscriptNode> = outline
            .nodes
            .iter()
            .map(|node| (node.id.as_str(), node))
            .collect();
        outline
            .nodes
            .iter()
            .map(|node| {
                let mut depth = 0;
                let mut parent = node.parent_id.as_deref();
                while let Some(id) = parent {
                    depth += 1;
                    parent = by_id[id].parent_id.as_deref();
                }
                format!("{}{}", "  ".repeat(depth), node.title)
            })
            .collect::<Vec<_>>()
            .join("\n")
    }

    async fn trash_titles(&self) -> Vec<String> {
        self.manuscript
            .trash()
            .await
            .unwrap()
            .into_iter()
            .map(|item| item.title)
            .collect()
    }

    async fn assert_structure_is_sound(&self) {
        assert_eq!(self.manuscript.check_structure().await.unwrap(), Vec::new());
    }
}

fn book_details(title: &str) -> BookDetails {
    BookDetails {
        title: title.to_owned(),
        subtitle: String::new(),
        genre: String::new(),
        description: String::new(),
        word_goal: None,
    }
}

fn titles(books: &[Book]) -> Vec<&str> {
    books.iter().map(|book| book.title.as_str()).collect()
}

fn code<T: std::fmt::Debug>(result: CoreResult<T>) -> ErrorCode {
    result.unwrap_err().code()
}

/// Um livro com duas partes, capítulos e cenas, usado em vários testes.
struct Sample {
    book: Book,
    part_one: String,
    part_two: String,
    chapter_one: String,
    chapter_two: String,
    chapter_three: String,
    scene_a: String,
    scene_b: String,
}

async fn sample(fixture: &Fixture) -> Sample {
    use NodeKind::{Chapter, Part, Scene};
    let book = fixture.book("O Farol").await;
    let part_one = fixture.node(&book, Part, None, "Parte I").await;
    let chapter_one = fixture
        .node(&book, Chapter, Some(&part_one), "Capítulo 1")
        .await;
    let scene_a = fixture
        .node(&book, Scene, Some(&chapter_one), "Cena A")
        .await;
    let scene_b = fixture
        .node(&book, Scene, Some(&chapter_one), "Cena B")
        .await;
    let chapter_two = fixture
        .node(&book, Chapter, Some(&part_one), "Capítulo 2")
        .await;
    let part_two = fixture.node(&book, Part, None, "Parte II").await;
    let chapter_three = fixture
        .node(&book, Chapter, Some(&part_two), "Capítulo 3")
        .await;
    Sample {
        book,
        part_one,
        part_two,
        chapter_one,
        chapter_two,
        chapter_three,
        scene_a,
        scene_b,
    }
}

const SAMPLE_OUTLINE: &str = "\
Parte I
  Capítulo 1
    Cena A
    Cena B
  Capítulo 2
Parte II
  Capítulo 3";

// --------------------------------------------------------------------- livros

#[tokio::test]
async fn books_are_created_in_order_trimmed_and_counted() {
    let fixture = Fixture::new().await;

    let first = fixture
        .manuscript
        .create_book(BookDetails {
            title: String::from("  O Farol  "),
            subtitle: String::from(" Livro um "),
            genre: String::from("Fantasia"),
            description: String::from("Um faroleiro."),
            word_goal: Some(80_000),
        })
        .await
        .unwrap();
    fixture.book("A Maré").await;

    assert_eq!(first.title, "O Farol");
    assert_eq!(first.subtitle, "Livro um");
    assert_eq!(first.word_goal, Some(80_000));
    assert_eq!(
        (first.part_count, first.chapter_count, first.scene_count),
        (0, 0, 0)
    );

    let chapter = fixture.node(&first, NodeKind::Chapter, None, "Um").await;
    fixture
        .node(&first, NodeKind::Scene, Some(&chapter), "a")
        .await;
    fixture
        .node(&first, NodeKind::Scene, Some(&chapter), "b")
        .await;

    let books = fixture.manuscript.books().await.unwrap();
    assert_eq!(titles(&books), ["O Farol", "A Maré"]);
    assert_eq!(
        books.iter().map(|book| book.position).collect::<Vec<_>>(),
        [0, 1]
    );
    assert_eq!(
        (
            books[0].part_count,
            books[0].chapter_count,
            books[0].scene_count
        ),
        (0, 1, 2)
    );
}

#[tokio::test]
async fn a_book_needs_a_title_and_invalid_data_changes_nothing() {
    let fixture = Fixture::new().await;

    assert_eq!(
        code(fixture.manuscript.create_book(book_details("   ")).await),
        ErrorCode::Validation
    );
    assert!(fixture.manuscript.books().await.unwrap().is_empty());

    let book = fixture.book("O Farol").await;
    assert_eq!(
        code(
            fixture
                .manuscript
                .update_book(&book.id, book_details(&"a".repeat(201)))
                .await
        ),
        ErrorCode::Validation
    );
    assert_eq!(
        titles(&fixture.manuscript.books().await.unwrap()),
        ["O Farol"]
    );
    assert_eq!(
        code(
            fixture
                .manuscript
                .update_book("missing", book_details("x"))
                .await
        ),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn books_can_be_edited_archived_and_reordered() {
    let fixture = Fixture::new().await;
    let one = fixture.book("Um").await;
    let two = fixture.book("Dois").await;
    let three = fixture.book("Três").await;

    let edited = fixture
        .manuscript
        .update_book(&two.id, book_details("Dois, revisto"))
        .await
        .unwrap();
    assert_eq!(edited.title, "Dois, revisto");

    let archived = fixture
        .manuscript
        .set_book_archived(&one.id, true)
        .await
        .unwrap();
    assert!(archived.archived_at.is_some());
    let unarchived = fixture
        .manuscript
        .set_book_archived(&one.id, false)
        .await
        .unwrap();
    assert_eq!(unarchived.archived_at, None);

    let moved = fixture.manuscript.move_book(&three.id, 0).await.unwrap();
    assert_eq!(titles(&moved), ["Três", "Um", "Dois, revisto"]);
    // Um índice além do fim leva ao fim.
    let moved = fixture.manuscript.move_book(&three.id, 99).await.unwrap();
    assert_eq!(titles(&moved), ["Um", "Dois, revisto", "Três"]);
    assert_eq!(
        moved.iter().map(|book| book.position).collect::<Vec<_>>(),
        [0, 1, 2]
    );
}

// ------------------------------------------------------------------ estrutura

#[tokio::test]
async fn outline_comes_in_reading_order() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    assert_eq!(fixture.outline(&sample.book).await, SAMPLE_OUTLINE);
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn items_can_only_be_created_where_their_kind_is_allowed() {
    use NodeKind::{Chapter, Part, Scene};
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let other_book = fixture.book("Outro").await;
    let foreign_chapter = fixture
        .node(&other_book, Chapter, None, "De outro livro")
        .await;

    let attempt = |kind, parent: Option<&str>| {
        let manuscript = &fixture.manuscript;
        let book_id = sample.book.id.clone();
        let parent_id = parent.map(str::to_owned);
        async move {
            manuscript
                .create_node(
                    &book_id,
                    NewNode {
                        kind,
                        parent_id,
                        title: String::from("recusado"),
                    },
                )
                .await
        }
    };

    for (kind, parent) in [
        (Scene, None),
        (Scene, Some(sample.part_one.as_str())),
        (Scene, Some(sample.scene_a.as_str())),
        (Part, Some(sample.part_one.as_str())),
        (Part, Some(sample.chapter_one.as_str())),
        (Chapter, Some(sample.chapter_one.as_str())),
        (Chapter, Some(sample.scene_a.as_str())),
        // Pai de outro livro.
        (Scene, Some(foreign_chapter.as_str())),
    ] {
        assert_eq!(
            code(attempt(kind, parent).await),
            ErrorCode::Validation,
            "{kind:?} dentro de {parent:?}"
        );
    }
    assert_eq!(
        code(attempt(Scene, Some("missing")).await),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(
            fixture
                .manuscript
                .create_node(
                    "missing",
                    NewNode {
                        kind: Chapter,
                        parent_id: None,
                        title: String::new()
                    }
                )
                .await
        ),
        ErrorCode::NotFound
    );

    // Nenhuma tentativa recusada deixou rastro.
    assert_eq!(fixture.outline(&sample.book).await, SAMPLE_OUTLINE);
}

#[tokio::test]
async fn chapters_can_live_at_the_top_level_and_titles_may_be_empty() {
    let fixture = Fixture::new().await;
    let book = fixture.book("Sem partes").await;

    let chapter = fixture
        .node(&book, NodeKind::Chapter, None, "  Prólogo ")
        .await;
    fixture
        .node(&book, NodeKind::Scene, Some(&chapter), "")
        .await;

    let outline = fixture.manuscript.outline(&book.id).await.unwrap();
    assert_eq!(outline.nodes[0].title, "Prólogo");
    assert_eq!(outline.nodes[1].title, "");
    assert_eq!(
        outline.nodes[1].parent_id.as_deref(),
        Some(chapter.as_str())
    );
}

#[tokio::test]
async fn title_and_summary_can_be_edited() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    let node = fixture
        .manuscript
        .update_node(
            &sample.scene_a,
            NodeDetails {
                title: String::from(" A carta "),
                summary: String::from("Ela encontra a carta.\nNinguém vê."),
            },
        )
        .await
        .unwrap();

    assert_eq!(node.title, "A carta");
    assert_eq!(node.summary, "Ela encontra a carta.\nNinguém vê.");
    assert_eq!(
        code(
            fixture
                .manuscript
                .update_node(
                    &sample.scene_a,
                    NodeDetails {
                        title: "t".repeat(201),
                        summary: String::new()
                    }
                )
                .await
        ),
        ErrorCode::Validation
    );
}

#[tokio::test]
async fn siblings_can_be_reordered() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    // Cena B antes da Cena A.
    let moved = fixture
        .manuscript
        .move_node(&sample.scene_b, Some(&sample.chapter_one), 0)
        .await
        .unwrap();
    assert_eq!(moved.position, 0);
    // Parte II antes da Parte I; os capítulos acompanham.
    fixture
        .manuscript
        .move_node(&sample.part_two, None, 0)
        .await
        .unwrap();

    assert_eq!(
        fixture.outline(&sample.book).await,
        "\
Parte II
  Capítulo 3
Parte I
  Capítulo 1
    Cena B
    Cena A
  Capítulo 2"
    );

    // Um índice além do fim leva ao fim.
    let moved = fixture
        .manuscript
        .move_node(&sample.chapter_one, Some(&sample.part_one), 99)
        .await
        .unwrap();
    assert_eq!(moved.position, 1);
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn items_can_change_parent_and_take_their_content_along() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    // Capítulo 1 (com as cenas) vai para o início da Parte II.
    fixture
        .manuscript
        .move_node(&sample.chapter_one, Some(&sample.part_two), 0)
        .await
        .unwrap();
    // Capítulo 2 sai da parte e vai para a raiz, entre as duas partes.
    fixture
        .manuscript
        .move_node(&sample.chapter_two, None, 1)
        .await
        .unwrap();
    // Cena B muda de capítulo.
    fixture
        .manuscript
        .move_node(&sample.scene_b, Some(&sample.chapter_three), 0)
        .await
        .unwrap();

    assert_eq!(
        fixture.outline(&sample.book).await,
        "\
Parte I
Capítulo 2
Parte II
  Capítulo 1
    Cena A
  Capítulo 3
    Cena B"
    );
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn moves_that_break_the_hierarchy_are_refused_and_change_nothing() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let other_book = fixture.book("Outro").await;
    let foreign_part = fixture
        .node(&other_book, NodeKind::Part, None, "De outro livro")
        .await;

    for (id, parent) in [
        // Cena na raiz ou direto em uma parte.
        (&sample.scene_a, None),
        (&sample.scene_a, Some(sample.part_one.as_str())),
        // Capítulo dentro de capítulo ou de cena.
        (&sample.chapter_two, Some(sample.chapter_one.as_str())),
        (&sample.chapter_two, Some(sample.scene_a.as_str())),
        // Parte dentro de qualquer coisa.
        (&sample.part_two, Some(sample.part_one.as_str())),
        // Dentro de si mesmo.
        (&sample.chapter_one, Some(sample.chapter_one.as_str())),
        // Para outro livro.
        (&sample.chapter_one, Some(foreign_part.as_str())),
    ] {
        assert_eq!(
            code(fixture.manuscript.move_node(id, parent, 0).await),
            ErrorCode::Validation,
            "{id} para {parent:?}"
        );
    }
    assert_eq!(
        code(fixture.manuscript.move_node("missing", None, 0).await),
        ErrorCode::NotFound
    );

    assert_eq!(fixture.outline(&sample.book).await, SAMPLE_OUTLINE);
}

// -------------------------------------------------------------------- lixeira

#[tokio::test]
async fn deleting_an_item_hides_it_with_its_content_and_nothing_is_erased() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    fixture
        .manuscript
        .delete_node(&sample.chapter_one)
        .await
        .unwrap();

    assert_eq!(
        fixture.outline(&sample.book).await,
        "\
Parte I
  Capítulo 2
Parte II
  Capítulo 3"
    );
    let trash = fixture.manuscript.trash().await.unwrap();
    assert_eq!(trash.len(), 1);
    assert_eq!(trash[0].id, sample.chapter_one);
    assert_eq!(trash[0].kind, TrashKind::Chapter);
    assert_eq!(trash[0].title, "Capítulo 1");
    assert_eq!(trash[0].book_title, "O Farol");
    assert_eq!(trash[0].parent_title.as_deref(), Some("Parte I"));
    assert_eq!(trash[0].descendant_count, 2);
    assert!(trash[0].restorable);

    // As contagens do livro ignoram a lixeira; as linhas continuam no banco.
    let book = &fixture.manuscript.books().await.unwrap()[0];
    assert_eq!(
        (book.part_count, book.chapter_count, book.scene_count),
        (2, 2, 0)
    );
    let stored: i64 = sqlx::query_scalar("SELECT count(*) FROM manuscript_nodes")
        .fetch_one(fixture.database.pool())
        .await
        .unwrap();
    assert_eq!(stored, 7);

    // Um item da lixeira não pode ser editado, movido nem excluído de novo.
    assert_eq!(
        code(fixture.manuscript.delete_node(&sample.chapter_one).await),
        ErrorCode::NotFound
    );
    assert_eq!(
        code(
            fixture
                .manuscript
                .move_node(&sample.scene_a, Some(&sample.chapter_two), 0)
                .await
        ),
        ErrorCode::NotFound
    );
    // Nem receber itens novos.
    assert_eq!(
        code(
            fixture
                .manuscript
                .create_node(
                    &sample.book.id,
                    NewNode {
                        kind: NodeKind::Scene,
                        parent_id: Some(sample.chapter_one.clone()),
                        title: String::new()
                    }
                )
                .await
        ),
        ErrorCode::NotFound
    );
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn restoring_brings_the_item_back_to_its_place_with_its_content() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    fixture
        .manuscript
        .delete_node(&sample.chapter_one)
        .await
        .unwrap();
    fixture
        .manuscript
        .restore(&sample.chapter_one)
        .await
        .unwrap();

    assert_eq!(fixture.outline(&sample.book).await, SAMPLE_OUTLINE);
    assert!(fixture.manuscript.trash().await.unwrap().is_empty());
    fixture.assert_structure_is_sound().await;

    // Restaurar o que não está na lixeira é recusado.
    assert_eq!(
        code(fixture.manuscript.restore(&sample.chapter_one).await),
        ErrorCode::Validation
    );
    assert_eq!(
        code(fixture.manuscript.restore("missing").await),
        ErrorCode::NotFound
    );
}

#[tokio::test]
async fn a_restored_item_goes_to_the_end_when_its_old_position_no_longer_exists() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    // Capítulo 2 era o segundo da Parte I; depois o primeiro também sai.
    fixture
        .manuscript
        .delete_node(&sample.chapter_two)
        .await
        .unwrap();
    fixture
        .manuscript
        .delete_node(&sample.chapter_one)
        .await
        .unwrap();
    fixture
        .manuscript
        .restore(&sample.chapter_two)
        .await
        .unwrap();

    assert_eq!(
        fixture.outline(&sample.book).await,
        "\
Parte I
  Capítulo 2
Parte II
  Capítulo 3"
    );
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn an_item_cannot_return_while_the_place_it_came_from_is_in_the_trash() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    // A cena sai primeiro; depois, o capítulo dela.
    fixture
        .manuscript
        .delete_node(&sample.scene_a)
        .await
        .unwrap();
    fixture
        .manuscript
        .delete_node(&sample.chapter_one)
        .await
        .unwrap();

    let trash = fixture.manuscript.trash().await.unwrap();
    let scene = trash.iter().find(|item| item.id == sample.scene_a).unwrap();
    let chapter = trash
        .iter()
        .find(|item| item.id == sample.chapter_one)
        .unwrap();
    assert!(!scene.restorable);
    assert!(chapter.restorable);
    // Só a Cena B foi junto com o capítulo; a Cena A já estava na lixeira.
    assert_eq!(chapter.descendant_count, 1);

    assert_eq!(
        code(fixture.manuscript.restore(&sample.scene_a).await),
        ErrorCode::Validation
    );
    // Um item que foi junto com outro só volta com ele.
    assert_eq!(
        code(fixture.manuscript.restore(&sample.scene_b).await),
        ErrorCode::Validation
    );

    // O capítulo volta com a Cena B; a Cena A continua na lixeira, agora restaurável.
    fixture
        .manuscript
        .restore(&sample.chapter_one)
        .await
        .unwrap();
    assert_eq!(
        fixture.outline(&sample.book).await,
        "\
Parte I
  Capítulo 1
    Cena B
  Capítulo 2
Parte II
  Capítulo 3"
    );
    let trash = fixture.manuscript.trash().await.unwrap();
    assert_eq!(trash.len(), 1);
    assert!(trash[0].restorable);

    fixture.manuscript.restore(&sample.scene_a).await.unwrap();
    assert_eq!(fixture.outline(&sample.book).await, SAMPLE_OUTLINE);
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn deleting_a_book_takes_its_structure_and_restoring_brings_everything_back() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let other = fixture.book("Outro").await;
    fixture
        .node(&other, NodeKind::Chapter, None, "Intacto")
        .await;
    // Um item excluído antes do livro continua sendo um item próprio da lixeira.
    fixture
        .manuscript
        .delete_node(&sample.chapter_three)
        .await
        .unwrap();

    fixture
        .manuscript
        .delete_book(&sample.book.id)
        .await
        .unwrap();

    let books = fixture.manuscript.books().await.unwrap();
    assert_eq!(titles(&books), ["Outro"]);
    assert_eq!(books[0].position, 0);
    assert_eq!(
        code(fixture.manuscript.outline(&sample.book.id).await),
        ErrorCode::NotFound
    );
    let trash = fixture.manuscript.trash().await.unwrap();
    let book = trash
        .iter()
        .find(|item| item.kind == TrashKind::Book)
        .unwrap();
    assert_eq!(book.title, "O Farol");
    assert_eq!(book.descendant_count, 6);
    let chapter = trash
        .iter()
        .find(|item| item.id == sample.chapter_three)
        .unwrap();
    assert!(!chapter.restorable, "o livro dele está na lixeira");

    fixture.manuscript.restore(&sample.book.id).await.unwrap();

    assert_eq!(
        titles(&fixture.manuscript.books().await.unwrap()),
        ["Outro", "O Farol"]
    );
    assert_eq!(
        fixture.outline(&sample.book).await,
        "\
Parte I
  Capítulo 1
    Cena A
    Cena B
  Capítulo 2
Parte II"
    );
    assert_eq!(fixture.trash_titles().await, ["Capítulo 3"]);
    assert_eq!(fixture.outline(&other).await, "Intacto");
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn purging_erases_only_what_is_in_the_trash() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    // Itens visíveis não podem ser apagados de vez.
    assert_eq!(
        code(fixture.manuscript.purge(&sample.chapter_one).await),
        ErrorCode::Validation
    );
    assert_eq!(
        code(fixture.manuscript.purge(&sample.book.id).await),
        ErrorCode::Validation
    );
    assert_eq!(
        code(fixture.manuscript.purge("missing").await),
        ErrorCode::NotFound
    );

    fixture
        .manuscript
        .delete_node(&sample.scene_a)
        .await
        .unwrap();
    fixture
        .manuscript
        .delete_node(&sample.chapter_one)
        .await
        .unwrap();
    // Apagar o capítulo leva junto a cena que já estava na lixeira.
    fixture.manuscript.purge(&sample.chapter_one).await.unwrap();

    assert!(fixture.manuscript.trash().await.unwrap().is_empty());
    assert_eq!(
        code(fixture.manuscript.restore(&sample.chapter_one).await),
        ErrorCode::NotFound
    );
    assert_eq!(
        fixture.outline(&sample.book).await,
        "\
Parte I
  Capítulo 2
Parte II
  Capítulo 3"
    );
    fixture.assert_structure_is_sound().await;
}

#[tokio::test]
async fn emptying_the_trash_erases_books_and_items_but_nothing_visible() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let doomed = fixture.book("Abandonado").await;
    let doomed_chapter = fixture
        .node(&doomed, NodeKind::Chapter, None, "Rascunho")
        .await;
    fixture
        .node(&doomed, NodeKind::Scene, Some(&doomed_chapter), "Cena")
        .await;

    fixture
        .manuscript
        .delete_node(&sample.part_two)
        .await
        .unwrap();
    fixture
        .manuscript
        .delete_node(&sample.scene_b)
        .await
        .unwrap();
    fixture.manuscript.delete_book(&doomed.id).await.unwrap();

    assert_eq!(fixture.manuscript.empty_trash().await.unwrap(), 3);

    assert!(fixture.manuscript.trash().await.unwrap().is_empty());
    assert_eq!(
        titles(&fixture.manuscript.books().await.unwrap()),
        ["O Farol"]
    );
    assert_eq!(
        fixture.outline(&sample.book).await,
        "\
Parte I
  Capítulo 1
    Cena A
  Capítulo 2"
    );
    let stored: i64 = sqlx::query_scalar("SELECT count(*) FROM manuscript_nodes")
        .fetch_one(fixture.database.pool())
        .await
        .unwrap();
    assert_eq!(stored, 4);
    // Esvaziar uma lixeira vazia não faz nada.
    assert_eq!(fixture.manuscript.empty_trash().await.unwrap(), 0);
    fixture.assert_structure_is_sound().await;
}

// ---------------------------------------------------------------- verificação

#[tokio::test]
async fn structure_check_reports_rows_that_break_the_rules() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;

    // Gravações feitas por fora do núcleo, como em um banco adulterado.
    sqlx::query(
        "INSERT INTO manuscript_nodes (id, book_id, parent_id, kind, position, created_at, updated_at) \
         VALUES ('bad-chapter', ?1, ?2, 'chapter', 7, 'x', 'x')",
    )
    .bind(&sample.book.id)
    .bind(&sample.chapter_two)
    .execute(fixture.database.pool())
    .await
    .unwrap();

    let problems = fixture.manuscript.check_structure().await.unwrap();
    let found: Vec<_> = problems
        .iter()
        .map(|problem| (problem.kind, problem.node_id.as_str()))
        .collect();
    assert_eq!(
        found,
        [
            (StructureProblemKind::InvalidPlacement, "bad-chapter"),
            (StructureProblemKind::PositionOutOfSequence, "bad-chapter"),
        ]
    );
}

#[tokio::test]
async fn the_database_itself_refuses_the_most_dangerous_shapes() {
    let fixture = Fixture::new().await;
    let sample = sample(&fixture).await;
    let insert = |id: &'static str, parent: Option<&'static str>, kind: &'static str| {
        let pool = fixture.database.pool().clone();
        let book_id = sample.book.id.clone();
        async move {
            sqlx::query(
                "INSERT INTO manuscript_nodes (id, book_id, parent_id, kind, position, created_at, updated_at) \
                 VALUES (?1, ?2, ?3, ?4, 0, 'x', 'x')",
            )
            .bind(id)
            .bind(book_id)
            .bind(parent)
            .bind(kind)
            .execute(&pool)
            .await
        }
    };

    assert!(
        insert("self", Some("self"), "chapter").await.is_err(),
        "pai de si mesmo"
    );
    assert!(
        insert("scene", None, "scene").await.is_err(),
        "cena na raiz"
    );
    assert!(
        insert("ghost", Some("nowhere"), "scene").await.is_err(),
        "pai inexistente"
    );
    assert!(
        insert("weird", None, "document").await.is_err(),
        "tipo desconhecido"
    );
    // Um livro com itens não pode ser apagado por baixo deles.
    assert!(
        sqlx::query("DELETE FROM books WHERE id = ?1")
            .bind(&sample.book.id)
            .execute(fixture.database.pool())
            .await
            .is_err()
    );
}

#[tokio::test]
async fn structure_survives_closing_and_reopening_the_project() {
    let dir = TempDir::new().unwrap();
    let database = Arc::new(project_store::open(dir.path()).await.unwrap());
    let fixture = Fixture {
        _dir: TempDir::new().unwrap(),
        manuscript: Manuscript::new(Arc::clone(&database)),
        database,
    };
    let sample = sample(&fixture).await;
    fixture
        .manuscript
        .delete_node(&sample.scene_b)
        .await
        .unwrap();
    fixture.database.close().await;

    let reopened = Arc::new(project_store::open(dir.path()).await.unwrap());
    let manuscript = Manuscript::new(Arc::clone(&reopened));
    let outline = manuscript.outline(&sample.book.id).await.unwrap();
    assert_eq!(
        outline
            .nodes
            .iter()
            .map(|node| node.title.as_str())
            .collect::<Vec<_>>(),
        [
            "Parte I",
            "Capítulo 1",
            "Cena A",
            "Capítulo 2",
            "Parte II",
            "Capítulo 3"
        ]
    );
    assert_eq!(manuscript.trash().await.unwrap().len(), 1);
    reopened.close().await;
}

mod comments;
mod documents;
mod goals;
mod history;
mod search;
