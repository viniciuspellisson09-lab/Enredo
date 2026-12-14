//! Livros e a estrutura do manuscrito: partes, capítulos e cenas.
//!
//! Cada livro tem uma árvore única (decisão D6). As regras de quem pode ficar
//! dentro de quem vivem aqui, sem SQL, e são as mesmas usadas ao alterar a
//! árvore e ao conferir uma árvore já gravada ([`check_structure`]).

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::domain::project::{DESCRIPTION_MAX_CHARS, GENRE_MAX_CHARS};
use crate::domain::text::validated_text;
use crate::error::{CoreError, CoreResult};

pub const TITLE_MAX_CHARS: usize = 200;
pub const SUMMARY_MAX_CHARS: usize = 2000;

/// Tipo de um item da estrutura.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum NodeKind {
    Part,
    Chapter,
    Scene,
}

impl NodeKind {
    pub const ALL: [Self; 3] = [Self::Part, Self::Chapter, Self::Scene];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Part => "part",
            Self::Chapter => "chapter",
            Self::Scene => "scene",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_str() == value)
    }

    /// Diz se um item deste tipo pode ficar dentro de `parent` (`None` é a
    /// raiz do livro).
    ///
    /// - parte: só na raiz;
    /// - capítulo: na raiz ou dentro de uma parte;
    /// - cena: só dentro de um capítulo.
    pub fn can_be_inside(self, parent: Option<Self>) -> bool {
        matches!(
            (self, parent),
            (Self::Part | Self::Chapter, None)
                | (Self::Chapter, Some(Self::Part))
                | (Self::Scene, Some(Self::Chapter))
        )
    }
}

/// Dados de um livro informados pelo autor.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BookDetails {
    pub title: String,
    pub subtitle: String,
    pub genre: String,
    pub description: String,
    /// Meta de palavras do livro; nula quando não há meta.
    #[serde(default)]
    pub word_goal: Option<u32>,
}

/// Maior meta de palavras aceita para um livro.
pub const BOOK_WORD_GOAL_MAX: u32 = 10_000_000;

impl BookDetails {
    pub fn validated(self) -> CoreResult<Self> {
        Ok(Self {
            title: required(validated_text(
                "title",
                &self.title,
                TITLE_MAX_CHARS,
                false,
            )?)?,
            subtitle: validated_text("subtitle", &self.subtitle, TITLE_MAX_CHARS, false)?,
            genre: validated_text("genre", &self.genre, GENRE_MAX_CHARS, false)?,
            description: validated_text(
                "description",
                &self.description,
                DESCRIPTION_MAX_CHARS,
                true,
            )?,
            word_goal: validated_goal("wordGoal", self.word_goal, BOOK_WORD_GOAL_MAX)?,
        })
    }
}

/// Maior meta diária de palavras aceita para um projeto.
pub const DAILY_WORD_GOAL_MAX: u32 = 100_000;

/// Progresso de escrita do dia, no relógio de quem usa.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct WritingProgress {
    /// Data local, `AAAA-MM-DD`.
    pub day: String,
    /// Palavras escritas no dia: a soma das diferenças de cada salvamento.
    /// Fica negativa num dia em que mais se cortou do que se escreveu.
    pub words_today: i32,
    /// Meta diária do projeto, se houver.
    pub daily_goal: Option<u32>,
}

/// Uma meta de palavras: ausente, ou de 1 até `max`.
pub fn validated_goal(field: &'static str, goal: Option<u32>, max: u32) -> CoreResult<Option<u32>> {
    match goal {
        Some(goal) if !(1..=max).contains(&goal) => Err(CoreError::Validation {
            field,
            reason: format!("must be between 1 and {max}"),
        }),
        goal => Ok(goal),
    }
}

fn required(title: String) -> CoreResult<String> {
    if title.is_empty() {
        return Err(CoreError::Validation {
            field: "title",
            reason: String::from("must not be empty"),
        });
    }
    Ok(title)
}

/// Um livro do projeto, com o tamanho da sua estrutura.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct Book {
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub genre: String,
    pub description: String,
    pub position: u32,
    /// Preenchido quando o livro está arquivado.
    pub archived_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    /// Quantos itens de cada tipo o livro tem, fora da lixeira.
    pub part_count: u32,
    pub chapter_count: u32,
    pub scene_count: u32,
    /// Palavras dos textos do livro, fora da lixeira.
    pub word_count: u32,
    /// Meta de palavras do livro, se houver.
    pub word_goal: Option<u32>,
    /// Arquivo da capa (`<sha256>.<ext>`), para pedir a imagem com `cover_get`.
    pub cover: Option<String>,
}

/// Título e resumo de um item da estrutura. O título pode ficar vazio: a
/// interface mostra um nome genérico para itens sem título.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NodeDetails {
    pub title: String,
    pub summary: String,
}

impl NodeDetails {
    pub fn validated(self) -> CoreResult<Self> {
        Ok(Self {
            title: validated_text("title", &self.title, TITLE_MAX_CHARS, false)?,
            summary: validated_text("summary", &self.summary, SUMMARY_MAX_CHARS, true)?,
        })
    }
}

/// Pedido de criação de um item.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct NewNode {
    pub kind: NodeKind,
    /// Onde o item entra; `None` é a raiz do livro. Ele vai para o fim.
    pub parent_id: Option<String>,
    pub title: String,
}

/// Um item da estrutura que não está na lixeira.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ManuscriptNode {
    pub id: String,
    pub book_id: String,
    pub parent_id: Option<String>,
    pub kind: NodeKind,
    pub title: String,
    pub summary: String,
    /// Ordem entre os irmãos, a partir de zero.
    pub position: u32,
    pub created_at: String,
    pub updated_at: String,
    /// Palavras do texto do próprio item. Zero para quem não tem texto:
    /// partes e capítulos divididos em cenas.
    pub word_count: u32,
}

/// Um livro com a sua estrutura. `nodes` vem na ordem de leitura: cada item
/// é seguido pelos seus filhos.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct BookOutline {
    pub book: Book,
    pub nodes: Vec<ManuscriptNode>,
}

/// Tipo de um item da lixeira.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum TrashKind {
    Book,
    Part,
    Chapter,
    Scene,
}

impl From<NodeKind> for TrashKind {
    fn from(kind: NodeKind) -> Self {
        match kind {
            NodeKind::Part => Self::Part,
            NodeKind::Chapter => Self::Chapter,
            NodeKind::Scene => Self::Scene,
        }
    }
}

/// Um item excluído pelo autor, com o que saiu junto com ele.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct TrashItem {
    pub id: String,
    pub kind: TrashKind,
    pub title: String,
    pub deleted_at: String,
    /// Livro a que o item pertence (o próprio, quando o item é um livro).
    pub book_id: String,
    pub book_title: String,
    /// Onde o item estava, quando não era na raiz do livro.
    pub parent_title: Option<String>,
    /// Itens que foram para a lixeira junto com este e voltam com ele.
    pub descendant_count: u32,
    /// `false` quando o lugar de origem também está na lixeira: é preciso
    /// restaurar antes o livro, a parte ou o capítulo a que o item pertence.
    pub restorable: bool,
}

/// Um item gravado, como o verificador de estrutura o enxerga.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredNode {
    pub id: String,
    pub book_id: String,
    pub parent_id: Option<String>,
    /// O tipo como está gravado; pode não ser um tipo conhecido.
    pub kind: String,
    pub position: i64,
    pub deleted: bool,
    /// Se há um texto gravado para o item.
    pub has_text: bool,
}

/// Tipo de problema encontrado pelo verificador de estrutura.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub enum StructureProblemKind {
    /// O livro do item não existe.
    MissingBook,
    /// O item aponta para um pai que não existe.
    MissingParent,
    /// O item e o pai estão em livros diferentes.
    ParentInAnotherBook,
    /// O tipo do item não pode ficar onde ele está.
    InvalidPlacement,
    /// O tipo gravado não é parte, capítulo nem cena.
    UnknownKind,
    /// Seguindo os pais do item, volta-se a ele.
    Cycle,
    /// O item está visível, mas o pai está na lixeira.
    ParentInTrash,
    /// Dois itens visíveis disputam a mesma posição, ou há um salto na ordem.
    PositionOutOfSequence,
    /// O item tem texto próprio, mas não é uma folha: é uma parte, ou um
    /// capítulo que também tem cenas visíveis.
    TextOutsideLeaf,
    /// O texto gravado não confere com o hash guardado junto com ele.
    TextIntegrity,
}

/// Um problema na estrutura gravada de um projeto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct StructureProblem {
    pub kind: StructureProblemKind,
    pub node_id: String,
}

/// Confere uma estrutura gravada contra as regras da árvore. Não altera nada.
///
/// `book_ids` são os livros existentes (inclusive os da lixeira); `nodes`,
/// todos os itens gravados (inclusive os da lixeira).
pub fn check_structure(book_ids: &HashSet<String>, nodes: &[StoredNode]) -> Vec<StructureProblem> {
    let by_id: HashMap<&str, &StoredNode> =
        nodes.iter().map(|node| (node.id.as_str(), node)).collect();
    let mut problems = Vec::new();
    let mut report = |kind, node: &StoredNode| {
        problems.push(StructureProblem {
            kind,
            node_id: node.id.clone(),
        });
    };

    for node in nodes {
        if !book_ids.contains(&node.book_id) {
            report(StructureProblemKind::MissingBook, node);
        }

        let kind = NodeKind::parse(&node.kind);
        if kind.is_none() {
            report(StructureProblemKind::UnknownKind, node);
        }

        let parent = match &node.parent_id {
            None => None,
            Some(parent_id) => match by_id.get(parent_id.as_str()) {
                Some(parent) => Some(*parent),
                None => {
                    report(StructureProblemKind::MissingParent, node);
                    continue;
                }
            },
        };

        if let Some(parent) = parent {
            if parent.book_id != node.book_id {
                report(StructureProblemKind::ParentInAnotherBook, node);
            }
            if parent.deleted && !node.deleted {
                report(StructureProblemKind::ParentInTrash, node);
            }
        }

        if let Some(kind) = kind {
            let parent_kind = parent.map(|parent| NodeKind::parse(&parent.kind));
            let allowed = match parent_kind {
                None => kind.can_be_inside(None),
                Some(Some(parent_kind)) => kind.can_be_inside(Some(parent_kind)),
                // Pai de tipo desconhecido: o problema já foi apontado no pai.
                Some(None) => true,
            };
            if !allowed {
                report(StructureProblemKind::InvalidPlacement, node);
            }
        }

        if has_cycle(node, &by_id) {
            report(StructureProblemKind::Cycle, node);
        }
    }

    // Só as folhas têm texto: uma cena, ou um capítulo sem cenas visíveis.
    let with_visible_children: HashSet<&str> = nodes
        .iter()
        .filter(|node| !node.deleted)
        .filter_map(|node| node.parent_id.as_deref())
        .collect();
    for node in nodes.iter().filter(|node| node.has_text && !node.deleted) {
        let is_part = NodeKind::parse(&node.kind) == Some(NodeKind::Part);
        if is_part || with_visible_children.contains(node.id.as_str()) {
            report(StructureProblemKind::TextOutsideLeaf, node);
        }
    }

    // Entre irmãos visíveis, as posições formam a sequência 0, 1, 2…
    let mut siblings: HashMap<(&str, Option<&str>), Vec<&StoredNode>> = HashMap::new();
    for node in nodes.iter().filter(|node| !node.deleted) {
        siblings
            .entry((node.book_id.as_str(), node.parent_id.as_deref()))
            .or_default()
            .push(node);
    }
    let mut groups: Vec<_> = siblings.into_values().collect();
    groups.sort_by(|left, right| left[0].id.cmp(&right[0].id));
    for mut group in groups {
        group.sort_by(|left, right| {
            left.position
                .cmp(&right.position)
                .then_with(|| left.id.cmp(&right.id))
        });
        for (expected, node) in group.into_iter().enumerate() {
            if i64::try_from(expected).ok() != Some(node.position) {
                report(StructureProblemKind::PositionOutOfSequence, node);
            }
        }
    }

    problems
}

/// Segue os pais de `node`; há ciclo se o caminho volta a ele.
fn has_cycle(node: &StoredNode, by_id: &HashMap<&str, &StoredNode>) -> bool {
    let mut seen = HashSet::new();
    let mut current = node.parent_id.as_deref();
    while let Some(id) = current {
        if id == node.id {
            return true;
        }
        if !seen.insert(id) {
            // Ciclo mais acima, que não passa por este item: é apontado nos
            // itens que fazem parte dele.
            return false;
        }
        current = by_id.get(id).and_then(|parent| parent.parent_id.as_deref());
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn node(id: &str, parent: Option<&str>, kind: &str, position: i64) -> StoredNode {
        StoredNode {
            id: id.to_owned(),
            book_id: String::from("book"),
            parent_id: parent.map(str::to_owned),
            kind: kind.to_owned(),
            position,
            deleted: false,
            has_text: false,
        }
    }

    fn books() -> HashSet<String> {
        HashSet::from([String::from("book"), String::from("other")])
    }

    fn kinds(problems: &[StructureProblem]) -> Vec<(StructureProblemKind, &str)> {
        problems
            .iter()
            .map(|problem| (problem.kind, problem.node_id.as_str()))
            .collect()
    }

    #[test]
    fn placement_rules_match_the_hierarchy_of_the_specification() {
        use NodeKind::{Chapter, Part, Scene};

        assert!(Part.can_be_inside(None));
        assert!(Chapter.can_be_inside(None));
        assert!(Chapter.can_be_inside(Some(Part)));
        assert!(Scene.can_be_inside(Some(Chapter)));

        assert!(!Scene.can_be_inside(None));
        assert!(!Scene.can_be_inside(Some(Part)));
        assert!(!Scene.can_be_inside(Some(Scene)));
        assert!(!Part.can_be_inside(Some(Part)));
        assert!(!Part.can_be_inside(Some(Chapter)));
        assert!(!Chapter.can_be_inside(Some(Chapter)));
        assert!(!Chapter.can_be_inside(Some(Scene)));
    }

    #[test]
    fn kind_names_round_trip() {
        for kind in NodeKind::ALL {
            assert_eq!(NodeKind::parse(kind.as_str()), Some(kind));
        }
        assert_eq!(NodeKind::parse("document"), None);
    }

    #[test]
    fn a_well_formed_tree_has_no_problems() {
        let nodes = [
            node("part", None, "part", 0),
            node("loose-chapter", None, "chapter", 1),
            node("chapter", Some("part"), "chapter", 0),
            node("scene-a", Some("chapter"), "scene", 0),
            node("scene-b", Some("chapter"), "scene", 1),
        ];
        assert_eq!(check_structure(&books(), &nodes), Vec::new());
    }

    #[test]
    fn reports_orphans_and_items_of_missing_books() {
        let mut stray = node("stray", None, "chapter", 0);
        stray.book_id = String::from("gone");
        let nodes = [node("orphan", Some("nowhere"), "scene", 0), stray];

        assert_eq!(
            kinds(&check_structure(&books(), &nodes)),
            [
                (StructureProblemKind::MissingParent, "orphan"),
                (StructureProblemKind::MissingBook, "stray"),
            ]
        );
    }

    #[test]
    fn reports_items_in_places_their_kind_does_not_allow() {
        let nodes = [
            node("part", None, "part", 0),
            node("chapter", Some("part"), "chapter", 0),
            node("nested-part", Some("part"), "part", 1),
            node("root-scene", None, "scene", 1),
            node("scene-in-part", Some("part"), "scene", 2),
            node("chapter-in-chapter", Some("chapter"), "chapter", 0),
        ];

        assert_eq!(
            kinds(&check_structure(&books(), &nodes)),
            [
                (StructureProblemKind::InvalidPlacement, "nested-part"),
                (StructureProblemKind::InvalidPlacement, "root-scene"),
                (StructureProblemKind::InvalidPlacement, "scene-in-part"),
                (StructureProblemKind::InvalidPlacement, "chapter-in-chapter"),
            ]
        );
    }

    #[test]
    fn reports_every_item_that_is_part_of_a_cycle() {
        let nodes = [
            node("a", Some("b"), "chapter", 0),
            node("b", Some("a"), "chapter", 0),
            node("below", Some("a"), "scene", 1),
        ];

        let problems = check_structure(&books(), &nodes);
        let cycles: Vec<_> = problems
            .iter()
            .filter(|problem| problem.kind == StructureProblemKind::Cycle)
            .map(|problem| problem.node_id.as_str())
            .collect();
        // `below` está pendurado no ciclo, mas não faz parte dele.
        assert_eq!(cycles, ["a", "b"]);
    }

    #[test]
    fn reports_text_on_items_that_are_not_leaves() {
        let with_text = |mut node: StoredNode| {
            node.has_text = true;
            node
        };
        let mut trashed_scene = node("trashed-scene", Some("leaf-chapter"), "scene", 0);
        trashed_scene.deleted = true;
        let nodes = vec![
            with_text(node("part", None, "part", 0)),
            with_text(node("split-chapter", Some("part"), "chapter", 0)),
            with_text(node("scene", Some("split-chapter"), "scene", 0)),
            // Um capítulo cujas cenas estão todas na lixeira é uma folha.
            with_text(node("leaf-chapter", Some("part"), "chapter", 1)),
            trashed_scene,
        ];

        assert_eq!(
            check_structure(&books(), &nodes),
            vec![
                StructureProblem {
                    kind: StructureProblemKind::TextOutsideLeaf,
                    node_id: String::from("part"),
                },
                StructureProblem {
                    kind: StructureProblemKind::TextOutsideLeaf,
                    node_id: String::from("split-chapter"),
                },
            ]
        );
    }

    #[test]
    fn reports_parents_in_another_book_unknown_kinds_and_visible_children_of_trashed_parents() {
        let mut foreign = node("foreign", None, "chapter", 0);
        foreign.book_id = String::from("other");
        let mut trashed = node("trashed", None, "chapter", 0);
        trashed.deleted = true;
        let nodes = [
            foreign,
            node("scene", Some("foreign"), "scene", 0),
            node("weird", None, "document", 0),
            trashed,
            node("visible", Some("trashed"), "scene", 0),
        ];

        assert_eq!(
            kinds(&check_structure(&books(), &nodes)),
            [
                (StructureProblemKind::ParentInAnotherBook, "scene"),
                (StructureProblemKind::UnknownKind, "weird"),
                (StructureProblemKind::ParentInTrash, "visible"),
            ]
        );
    }

    #[test]
    fn reports_gaps_and_ties_in_the_order_of_visible_siblings() {
        let mut in_trash = node("in-trash", None, "chapter", 1);
        in_trash.deleted = true;
        let nodes = [
            node("first", None, "chapter", 0),
            node("tie", None, "chapter", 0),
            node("gap", None, "chapter", 5),
            // Itens da lixeira guardam a posição antiga e não entram na conta.
            in_trash,
        ];

        assert_eq!(
            kinds(&check_structure(&books(), &nodes)),
            [
                (StructureProblemKind::PositionOutOfSequence, "tie"),
                (StructureProblemKind::PositionOutOfSequence, "gap"),
            ]
        );
    }

    #[test]
    fn book_details_are_trimmed_and_limited() {
        let details = BookDetails {
            title: String::from("  O Farol  "),
            subtitle: String::from(" Livro um "),
            genre: String::new(),
            description: String::from("linha um\nlinha dois"),
            word_goal: Some(80_000),
        }
        .validated()
        .unwrap();
        assert_eq!(details.title, "O Farol");
        assert_eq!(details.subtitle, "Livro um");
        assert_eq!(details.description, "linha um\nlinha dois");

        let untitled = BookDetails {
            title: String::from("   "),
            ..details.clone()
        };
        assert!(matches!(
            untitled.validated(),
            Err(CoreError::Validation { field: "title", .. })
        ));

        let long = BookDetails {
            title: "a".repeat(TITLE_MAX_CHARS + 1),
            ..details.clone()
        };
        assert!(matches!(
            long.validated(),
            Err(CoreError::Validation { field: "title", .. })
        ));

        for goal in [0, BOOK_WORD_GOAL_MAX + 1] {
            let goal = BookDetails {
                word_goal: Some(goal),
                ..details.clone()
            };
            assert!(matches!(
                goal.validated(),
                Err(CoreError::Validation {
                    field: "wordGoal",
                    ..
                })
            ));
        }
        assert_eq!(details.word_goal, Some(80_000));
    }

    #[test]
    fn node_titles_may_be_empty_but_not_multiline() {
        let untitled = NodeDetails {
            title: String::from("  "),
            summary: String::from(" Ela encontra a carta.\nNinguém vê. "),
        }
        .validated()
        .unwrap();
        assert_eq!(untitled.title, "");
        assert_eq!(untitled.summary, "Ela encontra a carta.\nNinguém vê.");

        let multiline = NodeDetails {
            title: String::from("um\ndois"),
            summary: String::new(),
        };
        assert!(matches!(
            multiline.validated(),
            Err(CoreError::Validation { field: "title", .. })
        ));
    }
}
