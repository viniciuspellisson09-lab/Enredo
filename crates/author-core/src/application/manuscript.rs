//! Livros e estrutura do manuscrito de um projeto aberto.
//!
//! Cada operação roda em uma única transação de escrita: ou tudo é gravado,
//! ou nada muda. As regras da árvore vêm de [`crate::domain::manuscript`].
//!
//! Texto: só as folhas têm texto próprio (uma cena, ou um capítulo sem
//! cenas). Quando um capítulo com texto ganha cenas, o texto dele passa a
//! ser uma cena; nada se perde. Um salvamento informa a revisão em que se
//! baseou, e é recusado se o texto mudou depois dela.
//!
//! Lixeira: excluir um livro ou um item não apaga nada. O item some da
//! estrutura junto com o que estava dentro dele e pode ser restaurado. Só
//! [`Manuscript::purge`] e [`Manuscript::empty_trash`] apagam de vez.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use serde_json::Value;
use sqlx::{Sqlite, SqliteConnection, Transaction};
use time::{OffsetDateTime, UtcOffset};

use crate::domain::document::{
    DocumentSaved, SCHEMA_VERSION, TextDocument, content_hash, empty_content, validate_content,
};
use crate::domain::id::new_id;
use crate::domain::manuscript::{
    Book, BookDetails, BookOutline, DAILY_WORD_GOAL_MAX, ManuscriptNode, NewNode, NodeDetails,
    NodeKind, StructureProblem, StructureProblemKind, TrashItem, TrashKind, WritingProgress,
    check_structure, validated_goal,
};
use crate::domain::timestamp::{now_iso_utc, to_iso_utc};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::db::Database;
use crate::infrastructure::manuscript_store::{
    self as store, BookRecord, DocumentWrite, NodeRecord,
};

mod comments;
mod history;
mod search;

pub struct Manuscript {
    database: Arc<Database>,
    /// Fuso de quem usa, para contar as palavras de cada dia no relógio local.
    utc_offset: UtcOffset,
}

impl Manuscript {
    pub fn new(database: Arc<Database>) -> Self {
        Self {
            database,
            utc_offset: UtcOffset::UTC,
        }
    }

    pub fn with_utc_offset(self, utc_offset: UtcOffset) -> Self {
        Self { utc_offset, ..self }
    }

    /// Data local de um instante, `AAAA-MM-DD`.
    fn local_day(&self, at: OffsetDateTime) -> String {
        let date = at.to_offset(self.utc_offset).date();
        format!(
            "{:04}-{:02}-{:02}",
            date.year(),
            u8::from(date.month()),
            date.day()
        )
    }

    /// Palavras escritas hoje e a meta diária do projeto.
    pub async fn writing_progress(&self) -> CoreResult<WritingProgress> {
        self.writing_progress_at(OffsetDateTime::now_utc()).await
    }

    pub(crate) async fn writing_progress_at(
        &self,
        at: OffsetDateTime,
    ) -> CoreResult<WritingProgress> {
        let day = self.local_day(at);
        let mut conn = self.database.pool().acquire().await?;
        let words = store::written_words(&mut conn, &day).await?;
        let daily_goal = store::daily_word_goal(&mut conn).await?;
        Ok(WritingProgress {
            day,
            words_today: clamp_words(words),
            daily_goal,
        })
    }

    /// Define (ou tira, com `None`) a meta diária de palavras do projeto.
    pub async fn set_daily_goal(&self, goal: Option<u32>) -> CoreResult<WritingProgress> {
        let goal = validated_goal("dailyGoal", goal, DAILY_WORD_GOAL_MAX)?;
        let mut tx = self.write().await?;
        store::set_daily_word_goal(&mut tx, goal).await?;
        tx.commit().await?;
        self.writing_progress().await
    }

    /// Abre uma transação que já reserva a escrita, para que duas operações
    /// não leiam o mesmo estado e gravem ordens conflitantes.
    async fn write(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin_with("BEGIN IMMEDIATE").await?)
    }

    async fn read(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin().await?)
    }

    // ------------------------------------------------------------- livros

    /// Livros do projeto fora da lixeira, na ordem definida pelo autor.
    pub async fn books(&self) -> CoreResult<Vec<Book>> {
        let mut tx = self.read().await?;
        store::live_books(&mut tx).await
    }

    /// Cria um livro no fim da lista.
    pub async fn create_book(&self, details: BookDetails) -> CoreResult<Book> {
        let details = details.validated()?;
        let id = new_id();
        let mut tx = self.write().await?;
        let position = store::live_book_ids(&mut tx).await?.len();
        store::insert_book(&mut tx, &id, &details, position, &now_iso_utc()).await?;
        let book = live_book(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(book)
    }

    pub async fn update_book(&self, id: &str, details: BookDetails) -> CoreResult<Book> {
        let details = details.validated()?;
        let mut tx = self.write().await?;
        live_book(&mut tx, id).await?;
        store::update_book_details(&mut tx, id, &details, &now_iso_utc()).await?;
        let book = live_book(&mut tx, id).await?;
        tx.commit().await?;
        Ok(book)
    }

    /// Arquiva ou desarquiva um livro. Arquivar não altera o conteúdo.
    pub async fn set_book_archived(&self, id: &str, archived: bool) -> CoreResult<Book> {
        let mut tx = self.write().await?;
        let current = live_book(&mut tx, id).await?;
        if current.archived_at.is_some() != archived {
            let now = now_iso_utc();
            store::set_book_archived(&mut tx, id, archived.then_some(now.as_str()), &now).await?;
        }
        let book = live_book(&mut tx, id).await?;
        tx.commit().await?;
        Ok(book)
    }

    /// Move um livro para a posição `index` da lista (limitada ao fim).
    pub async fn move_book(&self, id: &str, index: u32) -> CoreResult<Vec<Book>> {
        let mut tx = self.write().await?;
        live_book(&mut tx, id).await?;
        let mut order = store::live_book_ids(&mut tx).await?;
        order.retain(|other| other != id);
        insert_at(&mut order, id, index);
        store::write_book_order(&mut tx, &order).await?;
        let books = store::live_books(&mut tx).await?;
        tx.commit().await?;
        Ok(books)
    }

    /// Manda um livro para a lixeira, com toda a estrutura dele.
    pub async fn delete_book(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        live_book(&mut tx, id).await?;
        let now = now_iso_utc();
        store::set_book_deleted(&mut tx, id, Some(&now)).await?;
        store::trash_nodes_of_book(&mut tx, id, &now).await?;
        let remaining = store::live_book_ids(&mut tx).await?;
        store::write_book_order(&mut tx, &remaining).await?;
        tx.commit().await?;
        Ok(())
    }

    // ---------------------------------------------------------- estrutura

    /// Um livro e a sua estrutura, na ordem de leitura.
    pub async fn outline(&self, book_id: &str) -> CoreResult<BookOutline> {
        let mut tx = self.read().await?;
        let book = live_book(&mut tx, book_id).await?;
        let nodes = store::live_nodes_of_book(&mut tx, book_id).await?;
        Ok(BookOutline {
            book,
            nodes: in_reading_order(nodes),
        })
    }

    /// Cria uma parte, um capítulo ou uma cena no fim do lugar indicado.
    pub async fn create_node(&self, book_id: &str, new: NewNode) -> CoreResult<ManuscriptNode> {
        let details = NodeDetails {
            title: new.title,
            summary: String::new(),
        }
        .validated()?;
        let id = new_id();
        let mut tx = self.write().await?;
        live_book(&mut tx, book_id).await?;
        check_placement(&mut tx, book_id, new.kind, new.parent_id.as_deref()).await?;

        let position = store::live_sibling_ids(&mut tx, book_id, new.parent_id.as_deref())
            .await?
            .len();
        let now = now_iso_utc();
        store::insert_node(
            &mut tx,
            &store::NewNodeRecord {
                id: &id,
                book_id,
                parent_id: new.parent_id.as_deref(),
                kind: new.kind,
                title: &details.title,
                position,
                now: &now,
            },
        )
        .await?;
        // A primeira cena de um capítulo que já tinha texto fica com esse texto.
        if let (NodeKind::Scene, Some(chapter_id), 0) =
            (new.kind, new.parent_id.as_deref(), position)
        {
            store::move_document(&mut tx, chapter_id, &id).await?;
        }
        let node = live_node(&mut tx, &id).await?.node;
        tx.commit().await?;
        Ok(node)
    }

    /// Altera o título e o resumo de um item.
    pub async fn update_node(&self, id: &str, details: NodeDetails) -> CoreResult<ManuscriptNode> {
        let details = details.validated()?;
        let mut tx = self.write().await?;
        live_node(&mut tx, id).await?;
        store::update_node_details(
            &mut tx,
            id,
            &details.title,
            &details.summary,
            &now_iso_utc(),
        )
        .await?;
        let node = live_node(&mut tx, id).await?.node;
        tx.commit().await?;
        Ok(node)
    }

    /// Move um item para `parent_id` (`None` é a raiz do livro), na posição
    /// `index` entre os irmãos (limitada ao fim). Serve tanto para reordenar
    /// quanto para trocar de pai. O que está dentro do item vai junto.
    pub async fn move_node(
        &self,
        id: &str,
        parent_id: Option<&str>,
        index: u32,
    ) -> CoreResult<ManuscriptNode> {
        let mut tx = self.write().await?;
        let current = live_node(&mut tx, id).await?.node;
        if parent_id == Some(id) {
            return Err(invalid_parent("an item cannot be placed inside itself"));
        }
        check_placement(&mut tx, &current.book_id, current.kind, parent_id).await?;

        let now = now_iso_utc();
        let mut index = index;
        if current.parent_id.as_deref() != parent_id {
            if let (NodeKind::Scene, Some(chapter_id)) = (current.kind, parent_id) {
                // O texto que o capítulo tinha vem antes da cena que chega.
                if text_gives_way_to_scenes(&mut tx, &current.book_id, chapter_id, &now).await? {
                    index = index.saturating_add(1);
                }
            }
            store::set_node_parent(&mut tx, id, parent_id, &now).await?;
            // O lugar de onde o item saiu fica sem buraco na ordem.
            let left_behind =
                store::live_sibling_ids(&mut tx, &current.book_id, current.parent_id.as_deref())
                    .await?;
            store::write_node_order(&mut tx, &left_behind).await?;
        }
        let mut order = store::live_sibling_ids(&mut tx, &current.book_id, parent_id).await?;
        order.retain(|other| other != id);
        insert_at(&mut order, id, index);
        store::write_node_order(&mut tx, &order).await?;

        let node = live_node(&mut tx, id).await?.node;
        tx.commit().await?;
        Ok(node)
    }

    /// Manda um item para a lixeira, com tudo o que está dentro dele.
    pub async fn delete_node(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        let current = live_node(&mut tx, id).await?.node;
        store::trash_subtree(&mut tx, id, &now_iso_utc()).await?;
        let remaining =
            store::live_sibling_ids(&mut tx, &current.book_id, current.parent_id.as_deref())
                .await?;
        store::write_node_order(&mut tx, &remaining).await?;
        tx.commit().await?;
        Ok(())
    }

    // ------------------------------------------------------------ lixeira

    /// O que o autor excluiu, do mais recente para o mais antigo.
    pub async fn trash(&self) -> CoreResult<Vec<TrashItem>> {
        let mut tx = self.read().await?;
        let mut items = Vec::new();

        for record in store::trashed_books(&mut tx).await? {
            let descendant_count = store::group_size(&mut tx, &record.book.id).await?;
            items.push(TrashItem {
                id: record.book.id.clone(),
                kind: TrashKind::Book,
                title: record.book.title.clone(),
                deleted_at: record.deleted_at.unwrap_or_default(),
                book_id: record.book.id,
                book_title: record.book.title,
                parent_title: None,
                descendant_count,
                restorable: true,
            });
        }

        for record in store::trashed_roots(&mut tx).await? {
            let book = store::find_book(&mut tx, &record.node.book_id).await?;
            let parent = match record.node.parent_id.as_deref() {
                Some(parent_id) => store::find_node(&mut tx, parent_id).await?,
                None => None,
            };
            let book_is_live = book.as_ref().is_some_and(|book| book.deleted_at.is_none());
            let parent_is_live = match (&record.node.parent_id, &parent) {
                (None, _) => true,
                (Some(_), Some(parent)) => parent.is_live(),
                (Some(_), None) => false,
            };
            let group = store::group_size(&mut tx, &record.node.id).await?;
            items.push(TrashItem {
                id: record.node.id,
                kind: record.node.kind.into(),
                title: record.node.title,
                deleted_at: record.deleted_at.unwrap_or_default(),
                book_id: record.node.book_id,
                book_title: book.map(|book| book.book.title).unwrap_or_default(),
                parent_title: parent.map(|parent| parent.node.title),
                descendant_count: group.saturating_sub(1),
                restorable: book_is_live && parent_is_live,
            });
        }

        items.sort_by(|left, right| {
            right
                .deleted_at
                .cmp(&left.deleted_at)
                .then_with(|| left.id.cmp(&right.id))
        });
        Ok(items)
    }

    /// Restaura um livro ou um item da lixeira, com tudo o que saiu junto.
    ///
    /// Um item volta para o lugar de onde saiu, perto da posição que tinha.
    /// Se esse lugar também está na lixeira, a restauração é recusada: é
    /// preciso restaurar antes o livro, a parte ou o capítulo.
    pub async fn restore(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;

        if let Some(book) = store::find_book(&mut tx, id).await? {
            if book.deleted_at.is_none() {
                return Err(not_in_trash());
            }
            let position = store::live_book_ids(&mut tx).await?.len();
            store::set_book_deleted(&mut tx, id, None).await?;
            let mut order = store::live_book_ids(&mut tx).await?;
            order.retain(|other| other != id);
            order.insert(position.min(order.len()), id.to_owned());
            store::write_book_order(&mut tx, &order).await?;
            store::restore_group(&mut tx, id).await?;
            tx.commit().await?;
            return Ok(());
        }

        let record = trashed_root(&mut tx, id).await?;
        let node = record.node;
        let book = store::find_book(&mut tx, &node.book_id).await?;
        if !book.is_some_and(|book| book.deleted_at.is_none()) {
            return Err(origin_in_trash());
        }
        if let Some(parent_id) = node.parent_id.as_deref() {
            let parent = store::find_node(&mut tx, parent_id).await?;
            if !parent.is_some_and(|parent| parent.is_live()) {
                return Err(origin_in_trash());
            }
        }

        let mut position = node.position;
        if let (NodeKind::Scene, Some(chapter_id)) = (node.kind, node.parent_id.as_deref()) {
            // Se o capítulo ganhou texto próprio enquanto a cena estava na
            // lixeira, esse texto vira uma cena, antes da que volta.
            let now = now_iso_utc();
            if text_gives_way_to_scenes(&mut tx, &node.book_id, chapter_id, &now).await? {
                position = position.saturating_add(1);
            }
        }

        store::restore_group(&mut tx, id).await?;
        let mut order =
            store::live_sibling_ids(&mut tx, &node.book_id, node.parent_id.as_deref()).await?;
        order.retain(|other| other != id);
        insert_at(&mut order, id, position);
        store::write_node_order(&mut tx, &order).await?;
        tx.commit().await?;
        Ok(())
    }

    /// Apaga de vez um livro ou um item que está na lixeira, com tudo o que
    /// há dentro dele. Não tem volta.
    pub async fn purge(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        if let Some(book) = store::find_book(&mut tx, id).await? {
            if book.deleted_at.is_none() {
                return Err(not_in_trash());
            }
            store::purge_book(&mut tx, id).await?;
        } else {
            trashed_root(&mut tx, id).await?;
            store::purge_subtree(&mut tx, id).await?;
        }
        tx.commit().await?;
        Ok(())
    }

    /// Apaga de vez tudo o que está na lixeira. Devolve quantos itens da
    /// lista da lixeira foram apagados. Não tem volta.
    pub async fn empty_trash(&self) -> CoreResult<u32> {
        let mut tx = self.write().await?;
        let books = store::trashed_books(&mut tx).await?.len();
        let nodes = store::trashed_roots(&mut tx).await?.len();
        store::purge_all_trash(&mut tx).await?;
        tx.commit().await?;
        Ok(u32::try_from(books + nodes).unwrap_or(u32::MAX))
    }

    // -------------------------------------------------------- verificação

    /// Confere a estrutura gravada contra as regras da árvore. Só lê.
    pub async fn check_structure(&self) -> CoreResult<Vec<StructureProblem>> {
        let mut tx = self.read().await?;
        let book_ids: HashSet<String> = store::all_book_ids(&mut tx).await?.into_iter().collect();
        let nodes = store::all_stored_nodes(&mut tx).await?;
        let mut problems = check_structure(&book_ids, &nodes);
        for (node_id, content, hash) in store::all_document_hashes(&mut tx).await? {
            if content_hash(&content) != hash {
                problems.push(StructureProblem {
                    kind: StructureProblemKind::TextIntegrity,
                    node_id,
                });
            }
        }
        Ok(problems)
    }

    // ------------------------------------------------------------- textos

    /// O texto de um item, para edição. Um item que nunca foi salvo devolve
    /// o texto vazio, na revisão zero.
    pub async fn document(&self, node_id: &str) -> CoreResult<TextDocument> {
        let mut tx = self.read().await?;
        text_holder(&mut tx, node_id).await?;
        let Some(record) = store::find_document(&mut tx, node_id).await? else {
            return Ok(TextDocument {
                node_id: node_id.to_owned(),
                content: empty_content(),
                schema_version: SCHEMA_VERSION,
                revision: 0,
                word_count: 0,
                char_count: 0,
                updated_at: None,
                intact: true,
            });
        };
        let content = serde_json::from_str(&record.content).map_err(|source| {
            CoreError::StoredDataInvalid {
                context: format!("the text of manuscript node `{node_id}`"),
                source,
            }
        })?;
        Ok(TextDocument {
            node_id: node_id.to_owned(),
            intact: content_hash(&record.content) == record.content_hash,
            content,
            schema_version: record.schema_version,
            revision: record.revision,
            word_count: record.word_count,
            char_count: record.char_count,
            updated_at: Some(record.updated_at),
        })
    }

    /// Salva o texto de um item.
    ///
    /// `base_revision` é a revisão que a interface tinha em mãos quando o
    /// autor editou (zero para um texto nunca salvo). Se o texto gravado
    /// está em outra revisão, o salvamento é recusado com `Conflict` e nada
    /// é sobrescrito. O conteúdo é conferido e contado aqui, não na
    /// interface.
    pub async fn save_document(
        &self,
        node_id: &str,
        base_revision: u32,
        content: &Value,
    ) -> CoreResult<DocumentSaved> {
        self.save_document_at(node_id, base_revision, content, OffsetDateTime::now_utc())
            .await
    }

    /// [`Manuscript::save_document`] com o relógio informado, para testar o
    /// intervalo das versões automáticas.
    pub(crate) async fn save_document_at(
        &self,
        node_id: &str,
        base_revision: u32,
        content: &Value,
        at: OffsetDateTime,
    ) -> CoreResult<DocumentSaved> {
        let valid = validate_content(content)?;
        let mut tx = self.write().await?;
        text_holder(&mut tx, node_id).await?;

        let now = to_iso_utc(at);
        let write = DocumentWrite {
            node_id,
            content: &valid.json,
            schema_version: SCHEMA_VERSION,
            word_count: valid.word_count,
            char_count: valid.char_count,
            content_hash: &valid.hash,
            now: &now,
        };
        let conflict = |found: u32| CoreError::Conflict {
            entity: "document",
            id: node_id.to_owned(),
            expected: base_revision,
            found,
        };

        // (revisão, instante, texto gravado agora)
        let current = store::find_document(&mut tx, node_id).await?;
        let words_before = current.as_ref().map_or(0, |current| current.word_count);
        let saved = match current {
            None if base_revision == 0 => {
                let document_id = new_id();
                store::insert_document(&mut tx, &document_id, &write).await?;
                (1, now, Some(document_id))
            }
            None => return Err(conflict(0)),
            Some(current) if current.revision != base_revision => {
                return Err(conflict(current.revision));
            }
            // Nada mudou desde o último salvamento: não cria revisão nova.
            Some(current) if current.content_hash == valid.hash => {
                (current.revision, current.updated_at, None)
            }
            Some(current) => {
                if !store::update_document(&mut tx, base_revision, &write).await? {
                    return Err(conflict(current.revision));
                }
                (base_revision.saturating_add(1), now, Some(current.id))
            }
        };
        let day = self.local_day(at);
        if let Some(document_id) = &saved.2 {
            history::version_if_due(&mut tx, document_id, at).await?;
            let written = i64::from(valid.word_count) - i64::from(words_before);
            if written != 0 {
                store::add_written_words(&mut tx, &day, written).await?;
            }
        }
        let words_today = store::written_words(&mut tx, &day).await?;
        tx.commit().await?;

        Ok(DocumentSaved {
            node_id: node_id.to_owned(),
            revision: saved.0,
            word_count: valid.word_count,
            char_count: valid.char_count,
            updated_at: saved.1,
            words_today: clamp_words(words_today),
        })
    }
}

/// Palavras de um dia no tipo da interface (limitadas, por segurança).
fn clamp_words(words: i64) -> i32 {
    i32::try_from(words).unwrap_or(if words < 0 { i32::MIN } else { i32::MAX })
}

/// Confere que o item pode ter texto próprio: existe, está visível e é
/// uma folha (uma cena, ou um capítulo sem cenas visíveis).
async fn text_holder(conn: &mut SqliteConnection, node_id: &str) -> CoreResult<ManuscriptNode> {
    let node = live_node(conn, node_id).await?.node;
    let no_text = |reason: &str| CoreError::Validation {
        field: "nodeId",
        reason: reason.to_owned(),
    };
    match node.kind {
        NodeKind::Part => Err(no_text("a part has no text of its own")),
        NodeKind::Scene => Ok(node),
        NodeKind::Chapter => {
            let scenes = store::live_sibling_ids(conn, &node.book_id, Some(node_id)).await?;
            if scenes.is_empty() {
                Ok(node)
            } else {
                Err(no_text(
                    "the text of a chapter with scenes is in its scenes",
                ))
            }
        }
    }
}

/// Prepara um capítulo que tem texto próprio para receber uma cena vinda de
/// outro lugar: o texto do capítulo passa para uma cena nova, sem título,
/// que fica em primeiro. Um texto vazio é apenas descartado. Devolve `true`
/// se a cena nova foi criada.
async fn text_gives_way_to_scenes(
    conn: &mut SqliteConnection,
    book_id: &str,
    chapter_id: &str,
    now: &str,
) -> CoreResult<bool> {
    let Some(document) = store::find_document(conn, chapter_id).await? else {
        return Ok(false);
    };
    if document.char_count == 0 {
        store::delete_document(conn, chapter_id).await?;
        return Ok(false);
    }

    let scene_id = new_id();
    store::insert_node(
        conn,
        &store::NewNodeRecord {
            id: &scene_id,
            book_id,
            parent_id: Some(chapter_id),
            kind: NodeKind::Scene,
            title: "",
            position: 0,
            now,
        },
    )
    .await?;
    let mut order = store::live_sibling_ids(conn, book_id, Some(chapter_id)).await?;
    order.retain(|other| other != &scene_id);
    order.insert(0, scene_id.clone());
    store::write_node_order(conn, &order).await?;
    store::move_document(conn, chapter_id, &scene_id).await?;
    Ok(true)
}

/// Insere `id` em `order` na posição pedida, ou no fim se ela passar do tamanho.
fn insert_at(order: &mut Vec<String>, id: &str, index: u32) {
    let index = usize::try_from(index)
        .unwrap_or(usize::MAX)
        .min(order.len());
    order.insert(index, id.to_owned());
}

/// Ordena os itens de um livro para leitura: cada item seguido dos filhos.
pub(super) fn in_reading_order(nodes: Vec<ManuscriptNode>) -> Vec<ManuscriptNode> {
    let mut children: HashMap<Option<String>, Vec<ManuscriptNode>> = HashMap::new();
    for node in nodes {
        children
            .entry(node.parent_id.clone())
            .or_default()
            .push(node);
    }
    for group in children.values_mut() {
        // Do último para o primeiro, para tirar do fim na ordem certa.
        group.sort_by(|left, right| {
            right
                .position
                .cmp(&left.position)
                .then_with(|| right.id.cmp(&left.id))
        });
    }

    let mut ordered = Vec::new();
    let mut pending = children.remove(&None).unwrap_or_default();
    while let Some(node) = pending.pop() {
        if let Some(below) = children.remove(&Some(node.id.clone())) {
            pending.extend(below);
        }
        ordered.push(node);
    }
    ordered
}

pub(super) async fn live_book(conn: &mut SqliteConnection, id: &str) -> CoreResult<Book> {
    match store::find_book(conn, id).await? {
        Some(BookRecord {
            book,
            deleted_at: None,
        }) => Ok(book),
        _ => Err(CoreError::not_found("book", id)),
    }
}

async fn live_node(conn: &mut SqliteConnection, id: &str) -> CoreResult<NodeRecord> {
    match store::find_node(conn, id).await? {
        Some(record) if record.is_live() => Ok(record),
        _ => Err(CoreError::not_found("manuscript node", id)),
    }
}

/// Um item que o próprio autor mandou para a lixeira (não um que foi junto
/// com outro: esse só volta com quem o levou).
async fn trashed_root(conn: &mut SqliteConnection, id: &str) -> CoreResult<NodeRecord> {
    let record = store::find_node(conn, id)
        .await?
        .ok_or_else(|| CoreError::not_found("trash item", id))?;
    match record.deleted_with.as_deref() {
        None => Err(not_in_trash()),
        Some(deleted_with) if deleted_with == id => Ok(record),
        Some(_) => Err(CoreError::Validation {
            field: "id",
            reason: String::from(
                "the item was trashed together with another one; restore that one",
            ),
        }),
    }
}

/// Confere se um item do tipo `kind` pode ficar dentro de `parent_id`: o pai
/// precisa existir, estar visível, ser do mesmo livro e aceitar o tipo.
async fn check_placement(
    conn: &mut SqliteConnection,
    book_id: &str,
    kind: NodeKind,
    parent_id: Option<&str>,
) -> CoreResult<()> {
    let parent_kind = match parent_id {
        None => None,
        Some(parent_id) => {
            let parent = live_node(conn, parent_id).await?.node;
            if parent.book_id != book_id {
                return Err(invalid_parent("the parent belongs to another book"));
            }
            Some(parent.kind)
        }
    };
    if kind.can_be_inside(parent_kind) {
        Ok(())
    } else {
        Err(invalid_parent(match kind {
            NodeKind::Part => "a part can only be at the top level of a book",
            NodeKind::Chapter => "a chapter can only be at the top level or inside a part",
            NodeKind::Scene => "a scene can only be inside a chapter",
        }))
    }
}

fn invalid_parent(reason: &str) -> CoreError {
    CoreError::Validation {
        field: "parentId",
        reason: reason.to_owned(),
    }
}

fn not_in_trash() -> CoreError {
    CoreError::Validation {
        field: "id",
        reason: String::from("the item is not in the trash"),
    }
}

fn origin_in_trash() -> CoreError {
    CoreError::Validation {
        field: "id",
        reason: String::from("the place the item came from is in the trash; restore it first"),
    }
}

#[cfg(test)]
mod tests;
