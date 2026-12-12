//! Planejamento narrativo de um projeto aberto (FASE 3, etapa 3.1).
//!
//! - Linhas de enredo: criar, editar, ordenar, lixeira.
//! - Planejamento de cada cena: situação, ponto de vista, objetivo, conflito,
//!   desfecho e as linhas por onde ela passa.
//! - Quadros com colunas e faixas (uma por linha de enredo) e cartões, que
//!   citam fichas e linhas e podem apontar para uma cena.
//! - Arcos de fichas e de linhas, ponto a ponto (`arcs.rs`).
//!
//! Títulos, nomes e textos têm histórico por campo, com as regras das fichas
//! (10 minutos para juntar edições; 12 meses ou os 50 registros mais
//! recentes de cada campo).

use std::sync::Arc;

use serde_json::Value;
use sqlx::{Sqlite, SqliteConnection, Transaction};
use time::OffsetDateTime;

use crate::application::sheets::{HISTORY_KEEP_FOR, HISTORY_KEEP_LATEST, HISTORY_MERGE_WINDOW};
use crate::domain::id::new_id;
use crate::domain::manuscript::{NodeKind, SUMMARY_MAX_CHARS};
use crate::domain::plot::{
    Board, BoardFields, BoardStarter, BoardSummary, COLUMNS_MAX, CardFields, CardPlace, NewBoard,
    PlotCard, PlotChange, PlotTarget, PlotThread, PlotTrashItem, ScenePlan, ScenePlanFields,
    ThreadFields, ThreadUses, starter_columns, validated_board, validated_card,
    validated_column_name, validated_ids, validated_plan, validated_thread,
};
use crate::domain::timestamp::{parse_iso_utc, to_iso_utc};
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::db::Database;
use crate::infrastructure::plot_store::{
    self as store, BoardRecord, CardRecord, CardWrite, ThreadRecord,
};
use crate::infrastructure::{arc_store, manuscript_store, timeline_store};

mod arcs;
use arcs::point_mark;

pub struct Plot {
    database: Arc<Database>,
}

fn now() -> String {
    to_iso_utc(OffsetDateTime::now_utc())
}

fn position_of(index: usize) -> u32 {
    u32::try_from(index).unwrap_or(u32::MAX)
}

fn insert_at(order: &mut Vec<String>, id: &str, index: u32) {
    let index = usize::try_from(index)
        .unwrap_or(usize::MAX)
        .min(order.len());
    order.insert(index, id.to_owned());
}

fn text_value(text: &str) -> Option<Value> {
    (!text.is_empty()).then(|| Value::String(text.to_owned()))
}

fn invalid(field: &'static str, reason: &str) -> CoreError {
    CoreError::Validation {
        field,
        reason: reason.to_owned(),
    }
}

impl Plot {
    pub fn new(database: Arc<Database>) -> Self {
        Self { database }
    }

    async fn write(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin_with("BEGIN IMMEDIATE").await?)
    }

    async fn read(&self) -> CoreResult<Transaction<'static, Sqlite>> {
        Ok(self.database.pool().begin().await?)
    }

    // ------------------------------------------------------------- linhas

    /// Linhas fora da lixeira, na ordem do autor.
    pub async fn threads(&self) -> CoreResult<Vec<PlotThread>> {
        let mut tx = self.read().await?;
        store::live_threads(&mut tx).await
    }

    pub async fn create_thread(&self, fields: &ThreadFields) -> CoreResult<PlotThread> {
        let fields = validated_thread(fields)?;
        let id = new_id();
        let mut tx = self.write().await?;
        check_entity(&mut tx, fields.entity_id.as_deref()).await?;
        let position = position_of(store::live_thread_ids(&mut tx).await?.len());
        store::insert_thread(&mut tx, &id, &fields, position, &now()).await?;
        let thread = live_thread(&mut tx, &id).await?.thread;
        tx.commit().await?;
        Ok(thread)
    }

    pub async fn update_thread(&self, id: &str, fields: &ThreadFields) -> CoreResult<PlotThread> {
        let fields = validated_thread(fields)?;
        let now = now();
        let mut tx = self.write().await?;
        let old = live_thread(&mut tx, id).await?.thread;
        check_entity(&mut tx, fields.entity_id.as_deref()).await?;
        record_text(
            &mut tx,
            PlotTarget::Thread,
            id,
            "name",
            &old.name,
            &fields.name,
            &now,
        )
        .await?;
        record_text(
            &mut tx,
            PlotTarget::Thread,
            id,
            "description",
            &old.description,
            &fields.description,
            &now,
        )
        .await?;
        let unchanged = old.name == fields.name
            && old.description == fields.description
            && old.kind == fields.kind
            && old.status == fields.status
            && old.tone == fields.tone
            && old.entity.as_ref().map(|entity| entity.id.as_str()) == fields.entity_id.as_deref();
        if !unchanged {
            store::update_thread(&mut tx, id, &fields, &now).await?;
        }
        let thread = live_thread(&mut tx, id).await?.thread;
        tx.commit().await?;
        Ok(thread)
    }

    pub async fn move_thread(&self, id: &str, index: u32) -> CoreResult<Vec<PlotThread>> {
        let mut tx = self.write().await?;
        live_thread(&mut tx, id).await?;
        let mut order = store::live_thread_ids(&mut tx).await?;
        order.retain(|other| other != id);
        insert_at(&mut order, id, index);
        for (position, thread) in order.iter().enumerate() {
            store::set_thread_position(&mut tx, thread, position_of(position)).await?;
        }
        let threads = store::live_threads(&mut tx).await?;
        tx.commit().await?;
        Ok(threads)
    }

    /// Manda a linha para a lixeira: ela some das cenas, cartões e quadros e
    /// volta com tudo ao ser restaurada.
    pub async fn delete_thread(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        live_thread(&mut tx, id).await?;
        store::set_thread_deleted(&mut tx, id, Some(&now())).await?;
        renumber_threads(&mut tx).await?;
        tx.commit().await?;
        Ok(())
    }

    pub async fn restore_thread(&self, id: &str) -> CoreResult<PlotThread> {
        let mut tx = self.write().await?;
        trashed_thread(&mut tx, id).await?;
        let position = position_of(store::live_thread_ids(&mut tx).await?.len());
        store::set_thread_position(&mut tx, id, position).await?;
        store::set_thread_deleted(&mut tx, id, None).await?;
        let thread = live_thread(&mut tx, id).await?.thread;
        tx.commit().await?;
        Ok(thread)
    }

    /// Apaga de vez uma linha da lixeira: saem as marcas nas cenas e nos
    /// cartões e as faixas dos quadros (os cartões delas vão para "sem linha").
    pub async fn purge_thread(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        trashed_thread(&mut tx, id).await?;
        let lanes: Vec<(String, String)> =
            sqlx::query_as("SELECT id, board_id FROM board_lanes WHERE thread_id = ?1")
                .bind(id)
                .fetch_all(&mut *tx)
                .await?;
        for (lane, board) in lanes {
            empty_lane(&mut tx, &board, &lane).await?;
        }
        store::delete_thread(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }

    /// Cenas e cartões por onde a linha passa.
    pub async fn thread_uses(&self, id: &str) -> CoreResult<ThreadUses> {
        let mut tx = self.read().await?;
        live_thread(&mut tx, id).await?;
        Ok(ThreadUses {
            scenes: store::thread_scenes(&mut tx, id).await?,
            cards: store::thread_cards(&mut tx, id).await?,
            arcs: arc_store::thread_arcs(&mut tx, id).await?,
        })
    }

    // ------------------------------------------- planejamento das cenas

    /// Planejamento das cenas de um livro, para o Storyboard. Cenas sem nada
    /// gravado ficam de fora (a tela as trata como planejamento vazio).
    pub async fn book_plans(&self, book_id: &str) -> CoreResult<Vec<ScenePlan>> {
        let mut tx = self.read().await?;
        if store::book_chapters(&mut tx, book_id).await?.is_none() {
            return Err(CoreError::not_found("book", book_id));
        }
        store::book_plans(&mut tx, book_id).await
    }

    pub async fn scene_plan(&self, node_id: &str) -> CoreResult<ScenePlan> {
        let mut tx = self.read().await?;
        live_scene(&mut tx, node_id).await?;
        plan_of(&mut tx, node_id).await
    }

    pub async fn set_scene_plan(
        &self,
        node_id: &str,
        fields: &ScenePlanFields,
    ) -> CoreResult<ScenePlan> {
        let fields = validated_plan(fields)?;
        let now = now();
        let mut tx = self.write().await?;
        live_scene(&mut tx, node_id).await?;
        check_entity(&mut tx, fields.pov_entity_id.as_deref()).await?;
        let old = store::scene_plan(&mut tx, node_id).await?;
        for (field, before, after) in [
            ("goal", &old.goal, &fields.goal),
            ("conflict", &old.conflict, &fields.conflict),
            ("outcome", &old.outcome, &fields.outcome),
        ] {
            record_text(
                &mut tx,
                PlotTarget::Scene,
                node_id,
                field,
                before,
                after,
                &now,
            )
            .await?;
        }
        let unchanged = old.status == fields.status
            && old.pov.as_ref().map(|pov| pov.id.as_str()) == fields.pov_entity_id.as_deref()
            && old.goal == fields.goal
            && old.conflict == fields.conflict
            && old.outcome == fields.outcome;
        if !unchanged {
            store::upsert_plan(&mut tx, node_id, &fields, &now).await?;
        }
        let plan = plan_of(&mut tx, node_id).await?;
        tx.commit().await?;
        Ok(plan)
    }

    /// Troca as linhas por onde a cena passa (na ordem dada).
    pub async fn set_scene_threads(
        &self,
        node_id: &str,
        thread_ids: &[String],
    ) -> CoreResult<ScenePlan> {
        let ids = validated_ids("threadIds", thread_ids)?;
        let mut tx = self.write().await?;
        live_scene(&mut tx, node_id).await?;
        for id in &ids {
            live_thread(&mut tx, id).await?;
        }
        let current: Vec<String> = store::scene_threads(&mut tx, node_id)
            .await?
            .into_iter()
            .map(|thread| thread.id)
            .collect();
        if current != ids {
            store::set_scene_threads(&mut tx, node_id, &ids, &now()).await?;
        }
        let plan = plan_of(&mut tx, node_id).await?;
        tx.commit().await?;
        Ok(plan)
    }

    // ------------------------------------------------------------ quadros

    pub async fn boards(&self) -> CoreResult<Vec<BoardSummary>> {
        let mut tx = self.read().await?;
        store::live_boards(&mut tx).await
    }

    pub async fn board(&self, id: &str) -> CoreResult<Board> {
        let mut tx = self.read().await?;
        live_board(&mut tx, id).await?;
        full_board(&mut tx, id).await
    }

    /// Cria um quadro a partir de um ponto de partida (em branco, três atos,
    /// quatro partes ou os capítulos de um livro).
    pub async fn create_board(&self, new: &NewBoard) -> CoreResult<Board> {
        let fields = validated_board(&BoardFields {
            name: new.name.clone(),
            description: new.description.clone(),
        })?;
        let id = new_id();
        let now = now();
        let mut tx = self.write().await?;
        let columns: Vec<String> = match (new.starter, new.book_id.as_deref()) {
            (BoardStarter::Chapters, Some(book)) => store::book_chapters(&mut tx, book)
                .await?
                .ok_or_else(|| CoreError::not_found("book", book))?
                .into_iter()
                .enumerate()
                .map(|(index, title)| {
                    let title = title.trim();
                    if title.is_empty() {
                        format!("Capítulo {}", index + 1)
                    } else {
                        title.chars().take(80).collect()
                    }
                })
                .collect(),
            (BoardStarter::Chapters, None) => {
                return Err(invalid("bookId", "is required to start from the chapters"));
            }
            (starter, _) => starter_columns(starter)
                .iter()
                .map(|name| (*name).to_owned())
                .collect(),
        };
        let columns = if columns.is_empty() {
            vec![String::from("Ideias")]
        } else {
            columns
        };
        if columns.len() > COLUMNS_MAX {
            return Err(invalid("columns", "has more than 200 columns"));
        }
        let position = position_of(store::live_board_ids(&mut tx).await?.len());
        store::insert_board(
            &mut tx,
            &id,
            &fields.name,
            &fields.description,
            position,
            &now,
        )
        .await?;
        for (index, name) in columns.iter().enumerate() {
            store::insert_column(&mut tx, &new_id(), &id, name, position_of(index), &now).await?;
        }
        let board = full_board(&mut tx, &id).await?;
        tx.commit().await?;
        Ok(board)
    }

    pub async fn update_board(&self, id: &str, fields: &BoardFields) -> CoreResult<Board> {
        let fields = validated_board(fields)?;
        self.change_board(id, async |tx, board, now| {
            if board.summary.name != fields.name || board.summary.description != fields.description
            {
                store::update_board(tx, id, &fields.name, &fields.description, now).await?;
            }
            Ok(())
        })
        .await
    }

    pub async fn move_board(&self, id: &str, index: u32) -> CoreResult<Vec<BoardSummary>> {
        let mut tx = self.write().await?;
        live_board(&mut tx, id).await?;
        let mut order = store::live_board_ids(&mut tx).await?;
        order.retain(|other| other != id);
        insert_at(&mut order, id, index);
        for (position, board) in order.iter().enumerate() {
            store::set_board_position(&mut tx, board, position_of(position)).await?;
        }
        let boards = store::live_boards(&mut tx).await?;
        tx.commit().await?;
        Ok(boards)
    }

    pub async fn delete_board(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        live_board(&mut tx, id).await?;
        store::set_board_deleted(&mut tx, id, Some(&now())).await?;
        let order = store::live_board_ids(&mut tx).await?;
        for (position, board) in order.iter().enumerate() {
            store::set_board_position(&mut tx, board, position_of(position)).await?;
        }
        tx.commit().await?;
        Ok(())
    }

    pub async fn restore_board(&self, id: &str) -> CoreResult<Board> {
        let mut tx = self.write().await?;
        trashed_board(&mut tx, id).await?;
        let position = position_of(store::live_board_ids(&mut tx).await?.len());
        store::set_board_position(&mut tx, id, position).await?;
        store::set_board_deleted(&mut tx, id, None).await?;
        let board = full_board(&mut tx, id).await?;
        tx.commit().await?;
        Ok(board)
    }

    /// Apaga de vez um quadro da lixeira, com colunas, faixas e cartões. As
    /// cenas, fichas e linhas citadas continuam.
    pub async fn purge_board(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        trashed_board(&mut tx, id).await?;
        store::delete_board(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }

    // --------------------------------------------------- colunas e faixas

    pub async fn add_column(&self, board_id: &str, name: &str) -> CoreResult<Board> {
        let name = validated_column_name(name)?;
        self.change_board(board_id, async |tx, _, now| {
            let count = store::columns(tx, board_id).await?.len();
            if count >= COLUMNS_MAX {
                return Err(invalid("columns", "has more than 200 columns"));
            }
            store::insert_column(tx, &new_id(), board_id, &name, position_of(count), now).await
        })
        .await
    }

    pub async fn rename_column(&self, id: &str, name: &str) -> CoreResult<Board> {
        let name = validated_column_name(name)?;
        let board_id = self.column_board(id).await?;
        self.change_board(&board_id, async |tx, _, _| {
            store::rename_column(tx, id, &name).await
        })
        .await
    }

    pub async fn move_column(&self, id: &str, index: u32) -> CoreResult<Board> {
        let board_id = self.column_board(id).await?;
        self.change_board(&board_id, async |tx, _, _| {
            let mut order: Vec<String> = store::columns(tx, &board_id)
                .await?
                .into_iter()
                .map(|column| column.id)
                .filter(|other| other != id)
                .collect();
            insert_at(&mut order, id, index);
            for (position, column) in order.iter().enumerate() {
                store::set_column_position(tx, column, position_of(position)).await?;
            }
            Ok(())
        })
        .await
    }

    /// Tira a coluna; os cartões dela (também os da lixeira) vão para o fim
    /// das mesmas faixas na coluna `move_to`, do mesmo quadro.
    pub async fn delete_column(&self, id: &str, move_to: &str) -> CoreResult<Board> {
        let board_id = self.column_board(id).await?;
        self.change_board(&board_id, async |tx, _, _| {
            if id == move_to {
                return Err(invalid("moveTo", "must be another column"));
            }
            if store::column_board(tx, move_to).await?.as_deref() != Some(board_id.as_str()) {
                return Err(CoreError::not_found("board column", move_to));
            }
            for (card, lane) in store::column_card_ids(tx, id).await? {
                let position = cell_length(tx, move_to, lane.as_deref()).await?;
                store::place_card(tx, &card, move_to, lane.as_deref(), position).await?;
            }
            store::delete_column(tx, id).await?;
            let order: Vec<String> = store::columns(tx, &board_id)
                .await?
                .into_iter()
                .map(|column| column.id)
                .collect();
            for (position, column) in order.iter().enumerate() {
                store::set_column_position(tx, column, position_of(position)).await?;
            }
            Ok(())
        })
        .await
    }

    /// Acrescenta uma faixa para a linha (uma vez por quadro).
    pub async fn add_lane(&self, board_id: &str, thread_id: &str) -> CoreResult<Board> {
        self.change_board(board_id, async |tx, _, now| {
            live_thread(tx, thread_id).await?;
            if store::board_has_thread(tx, board_id, thread_id).await? {
                return Err(invalid("threadId", "already has a lane on this board"));
            }
            let position = position_of(store::lane_ids(tx, board_id).await?.len());
            store::insert_lane(tx, &new_id(), board_id, thread_id, position, now).await
        })
        .await
    }

    pub async fn move_lane(&self, id: &str, index: u32) -> CoreResult<Board> {
        let board_id = self.lane_board(id).await?;
        self.change_board(&board_id, async |tx, _, _| {
            let mut order: Vec<String> = store::lanes(tx, &board_id)
                .await?
                .into_iter()
                .map(|lane| lane.id)
                .filter(|other| other != id)
                .collect();
            insert_at(&mut order, id, index);
            // Faixas de linhas na lixeira ficam no fim, na ordem que tinham.
            for hidden in store::lane_ids(tx, &board_id).await? {
                if !order.contains(&hidden) {
                    order.push(hidden);
                }
            }
            for (position, lane) in order.iter().enumerate() {
                store::set_lane_position(tx, lane, position_of(position)).await?;
            }
            Ok(())
        })
        .await
    }

    /// Tira a faixa do quadro; os cartões dela vão para o fim de "sem linha"
    /// na mesma coluna. A linha de enredo continua.
    pub async fn remove_lane(&self, id: &str) -> CoreResult<Board> {
        let board_id = self.lane_board(id).await?;
        self.change_board(&board_id, async |tx, _, _| {
            empty_lane(tx, &board_id, id).await
        })
        .await
    }

    async fn column_board(&self, id: &str) -> CoreResult<String> {
        let mut tx = self.read().await?;
        store::column_board(&mut tx, id)
            .await?
            .ok_or_else(|| CoreError::not_found("board column", id))
    }

    async fn lane_board(&self, id: &str) -> CoreResult<String> {
        let mut tx = self.read().await?;
        store::live_lane_board(&mut tx, id)
            .await?
            .ok_or_else(|| CoreError::not_found("board lane", id))
    }

    // ------------------------------------------------------------ cartões

    /// Cria um cartão no fim da casa (coluna e faixa; sem faixa = "sem linha").
    pub async fn create_card(
        &self,
        board_id: &str,
        column_id: &str,
        lane_id: Option<&str>,
        fields: &CardFields,
    ) -> CoreResult<PlotCard> {
        let fields = validated_card(fields)?;
        let id = new_id();
        let now = now();
        let mut tx = self.write().await?;
        live_board(&mut tx, board_id).await?;
        check_place(&mut tx, board_id, column_id, lane_id).await?;
        let position = cell_length(&mut tx, column_id, lane_id).await?;
        store::insert_card(
            &mut tx,
            &CardWrite {
                id: &id,
                board_id,
                column_id,
                lane_id,
                position,
                title: &fields.title,
                summary: &fields.summary,
                kind: fields.kind,
                status: fields.status,
                now: &now,
            },
        )
        .await?;
        store::touch_board(&mut tx, board_id, &now).await?;
        let card = live_card(&mut tx, &id).await?.card;
        tx.commit().await?;
        Ok(card)
    }

    pub async fn card(&self, id: &str) -> CoreResult<PlotCard> {
        let mut tx = self.read().await?;
        Ok(live_card(&mut tx, id).await?.card)
    }

    /// Título, resumo, tipo e situação. Enquanto o cartão aponta para uma
    /// cena, a situação que vale é a da cena e a gravada aqui não muda.
    pub async fn update_card(&self, id: &str, fields: &CardFields) -> CoreResult<PlotCard> {
        let fields = validated_card(fields)?;
        self.change_card(id, async |tx, old, now| {
            let card = &old.card;
            record_text(
                tx,
                PlotTarget::Card,
                id,
                "title",
                &card.title,
                &fields.title,
                now,
            )
            .await?;
            record_text(
                tx,
                PlotTarget::Card,
                id,
                "summary",
                &card.summary,
                &fields.summary,
                now,
            )
            .await?;
            let stored_status = stored_card_status(tx, id).await?;
            let status = if card.scene.is_some() {
                stored_status
            } else {
                fields.status
            };
            if card.title != fields.title
                || card.summary != fields.summary
                || card.kind != fields.kind
                || stored_status != status
            {
                store::update_card(
                    tx,
                    id,
                    &fields.title,
                    &fields.summary,
                    fields.kind,
                    status,
                    now,
                )
                .await?;
            }
            Ok(())
        })
        .await
    }

    /// Leva o cartão para outra casa do mesmo quadro (ou outra posição na
    /// mesma) e devolve o quadro inteiro.
    pub async fn move_card(&self, id: &str, place: &CardPlace) -> CoreResult<Board> {
        let now = now();
        let mut tx = self.write().await?;
        let record = live_card(&mut tx, id).await?;
        let board_id = record.card.board_id.clone();
        live_board(&mut tx, &board_id).await?;
        let lane = place.lane_id.as_deref();
        check_place(&mut tx, &board_id, &place.column_id, lane).await?;
        let from_column = record.card.column_id.clone();
        let from_lane = record.stored_lane_id.clone();
        // Fecha o buraco na casa de onde ele saiu.
        let mut source = store::cell_card_ids(&mut tx, &from_column, from_lane.as_deref()).await?;
        source.retain(|other| other != id);
        for (position, card) in source.iter().enumerate() {
            store::place_card(
                &mut tx,
                card,
                &from_column,
                from_lane.as_deref(),
                position_of(position),
            )
            .await?;
        }
        let mut target = store::cell_card_ids(&mut tx, &place.column_id, lane).await?;
        target.retain(|other| other != id);
        insert_at(&mut target, id, place.index);
        for (position, card) in target.iter().enumerate() {
            store::place_card(&mut tx, card, &place.column_id, lane, position_of(position)).await?;
        }
        store::touch_board(&mut tx, &board_id, &now).await?;
        let board = full_board(&mut tx, &board_id).await?;
        tx.commit().await?;
        Ok(board)
    }

    /// Aponta o cartão para uma cena (fora da lixeira) ou tira a cena.
    pub async fn set_card_scene(&self, id: &str, node_id: Option<&str>) -> CoreResult<PlotCard> {
        self.change_card(id, async |tx, old, now| {
            if let Some(node) = node_id {
                live_scene(tx, node).await?;
            }
            if old.card.scene.as_ref().map(|scene| scene.id.as_str()) != node_id {
                store::set_card_node(tx, id, node_id, now).await?;
            }
            Ok(())
        })
        .await
    }

    /// Cria, no fim do capítulo, uma cena com o título e o resumo do cartão e
    /// aponta o cartão para ela. A cena nasce com a situação do cartão, as
    /// linhas dele (a da faixa primeiro) e as fichas citadas ligadas.
    pub async fn create_card_scene(&self, id: &str, chapter_id: &str) -> CoreResult<PlotCard> {
        self.change_card(id, async |tx, old, now| {
            if old.card.scene.is_some() {
                return Err(CoreError::Validation {
                    field: "id",
                    reason: String::from("the card already points to a scene"),
                });
            }
            let chapter = manuscript_store::find_node(tx, chapter_id)
                .await?
                .filter(|node| node.is_live() && node.node.kind == NodeKind::Chapter)
                .ok_or_else(|| CoreError::not_found("chapter", chapter_id))?
                .node;
            manuscript_store::find_book(tx, &chapter.book_id)
                .await?
                .filter(|book| book.deleted_at.is_none())
                .ok_or_else(|| CoreError::not_found("book", &chapter.book_id))?;
            let position =
                manuscript_store::live_sibling_ids(tx, &chapter.book_id, Some(chapter_id))
                    .await?
                    .len();
            let scene_id = new_id();
            manuscript_store::insert_node(
                tx,
                &manuscript_store::NewNodeRecord {
                    id: &scene_id,
                    book_id: &chapter.book_id,
                    parent_id: Some(chapter_id),
                    kind: NodeKind::Scene,
                    title: &old.card.title,
                    position,
                    now,
                },
            )
            .await?;
            let summary: String = old.card.summary.chars().take(SUMMARY_MAX_CHARS).collect();
            manuscript_store::update_node_details(tx, &scene_id, &old.card.title, &summary, now)
                .await?;
            // A primeira cena de um capítulo que já tinha texto fica com esse texto.
            if position == 0 {
                manuscript_store::move_document(tx, chapter_id, &scene_id).await?;
            }
            if old.card.status.is_some() {
                let fields = ScenePlanFields {
                    status: old.card.status,
                    pov_entity_id: None,
                    goal: String::new(),
                    conflict: String::new(),
                    outcome: String::new(),
                };
                store::upsert_plan(tx, &scene_id, &fields, now).await?;
            }
            let mut threads: Vec<String> = Vec::new();
            if let Some(lane) = &old.card.lane_id
                && let Some(lane) = store::lanes(tx, &old.card.board_id)
                    .await?
                    .into_iter()
                    .find(|candidate| &candidate.id == lane)
            {
                threads.push(lane.thread.id);
            }
            for thread in &old.card.threads {
                if !threads.contains(&thread.id) {
                    threads.push(thread.id.clone());
                }
            }
            if !threads.is_empty() {
                store::set_scene_threads(tx, &scene_id, &threads, now).await?;
            }
            for entity in &old.card.entities {
                timeline_store::link_node(tx, &entity.id, &scene_id, now).await?;
            }
            store::set_card_node(tx, id, Some(&scene_id), now).await?;
            Ok(())
        })
        .await
    }

    pub async fn set_card_entities(&self, id: &str, entity_ids: &[String]) -> CoreResult<PlotCard> {
        let ids = validated_ids("entityIds", entity_ids)?;
        self.change_card(id, async |tx, old, now| {
            for entity in &ids {
                check_entity(tx, Some(entity)).await?;
            }
            let current: Vec<&String> = old.card.entities.iter().map(|entity| &entity.id).collect();
            if current != ids.iter().collect::<Vec<_>>() {
                store::set_card_entities(tx, id, &ids, now).await?;
                store::touch_card(tx, id, now).await?;
            }
            Ok(())
        })
        .await
    }

    pub async fn set_card_threads(&self, id: &str, thread_ids: &[String]) -> CoreResult<PlotCard> {
        let ids = validated_ids("threadIds", thread_ids)?;
        self.change_card(id, async |tx, old, now| {
            for thread in &ids {
                live_thread(tx, thread).await?;
            }
            let current: Vec<&String> = old.card.threads.iter().map(|thread| &thread.id).collect();
            if current != ids.iter().collect::<Vec<_>>() {
                store::set_card_threads(tx, id, &ids, now).await?;
                store::touch_card(tx, id, now).await?;
            }
            Ok(())
        })
        .await
    }

    pub async fn delete_card(&self, id: &str) -> CoreResult<()> {
        let now = now();
        let mut tx = self.write().await?;
        let record = live_card(&mut tx, id).await?;
        store::set_card_deleted(&mut tx, id, Some(&now)).await?;
        store::touch_board(&mut tx, &record.card.board_id, &now).await?;
        tx.commit().await?;
        Ok(())
    }

    /// Traz o cartão de volta para o fim da casa onde ele estava.
    pub async fn restore_card(&self, id: &str) -> CoreResult<PlotCard> {
        let now = now();
        let mut tx = self.write().await?;
        let record = trashed_card(&mut tx, id).await?;
        live_board(&mut tx, &record.card.board_id).await?;
        let lane = record.stored_lane_id.as_deref();
        let position = cell_length(&mut tx, &record.card.column_id, lane).await?;
        store::place_card(&mut tx, id, &record.card.column_id, lane, position).await?;
        store::set_card_deleted(&mut tx, id, None).await?;
        store::touch_board(&mut tx, &record.card.board_id, &now).await?;
        let card = live_card(&mut tx, id).await?.card;
        tx.commit().await?;
        Ok(card)
    }

    pub async fn purge_card(&self, id: &str) -> CoreResult<()> {
        let mut tx = self.write().await?;
        trashed_card(&mut tx, id).await?;
        store::delete_card(&mut tx, id).await?;
        tx.commit().await?;
        Ok(())
    }

    // ---------------------------------------------- lixeira e histórico

    /// Linhas, quadros e cartões na lixeira, do mais recente ao mais antigo.
    /// Cartões de um quadro na lixeira vão e voltam com o quadro.
    pub async fn trash(&self) -> CoreResult<Vec<PlotTrashItem>> {
        let mut tx = self.read().await?;
        store::trash(&mut tx).await
    }

    pub async fn changes(&self, target: PlotTarget, id: &str) -> CoreResult<Vec<PlotChange>> {
        let mut tx = self.read().await?;
        store::changes(&mut tx, target, id).await
    }

    /// Volta o campo ao valor que ele tinha antes da alteração. Isso entra no
    /// histórico como uma alteração nova.
    pub async fn restore_change(&self, change_id: &str) -> CoreResult<()> {
        let change = {
            let mut tx = self.read().await?;
            store::find_change(&mut tx, change_id)
                .await?
                .ok_or_else(|| CoreError::not_found("plot change", change_id))?
        };
        let old = match &change.old_value {
            Some(Value::String(text)) => text.clone(),
            Some(_) => return Err(invalid("change", "has a value that is not text")),
            None => String::new(),
        };
        let id = change.target_id.as_str();
        match (change.target, change.field.as_str()) {
            (PlotTarget::Thread, field @ ("name" | "description")) => {
                let thread = self.thread(id).await?;
                let mut fields = ThreadFields {
                    name: thread.name,
                    description: thread.description,
                    kind: thread.kind,
                    status: thread.status,
                    tone: thread.tone,
                    entity_id: thread.entity.map(|entity| entity.id),
                };
                if field == "name" {
                    fields.name = old;
                } else {
                    fields.description = old;
                }
                self.update_thread(id, &fields).await?;
            }
            (PlotTarget::Card, field @ ("title" | "summary")) => {
                let card = self.card(id).await?;
                let mut fields = CardFields {
                    title: card.title,
                    summary: card.summary,
                    kind: card.kind,
                    status: card.status,
                };
                if field == "title" {
                    fields.title = old;
                } else {
                    fields.summary = old;
                }
                self.update_card(id, &fields).await?;
            }
            (PlotTarget::Scene, field @ ("goal" | "conflict" | "outcome")) => {
                let plan = self.scene_plan(id).await?;
                let mut fields = ScenePlanFields {
                    status: plan.status,
                    pov_entity_id: plan.pov.map(|pov| pov.id),
                    goal: plan.goal,
                    conflict: plan.conflict,
                    outcome: plan.outcome,
                };
                match field {
                    "goal" => fields.goal = old,
                    "conflict" => fields.conflict = old,
                    _ => fields.outcome = old,
                }
                self.set_scene_plan(id, &fields).await?;
            }
            (PlotTarget::Arc, field @ ("name" | "description")) => {
                let arc = self.arc(id).await?.summary;
                let mut fields = crate::domain::plot::ArcFields {
                    name: arc.name,
                    description: arc.description,
                    entity_id: arc.entity.map(|entity| entity.id),
                    thread_id: arc.thread.map(|thread| thread.id),
                };
                if field == "name" {
                    fields.name = old;
                } else {
                    fields.description = old;
                }
                self.update_arc(id, &fields).await?;
            }
            (PlotTarget::ArcPoint, field @ ("state" | "note")) => {
                let point = self.point(id).await?;
                let mark = point_mark(&point);
                let mut fields = crate::domain::plot::ArcPointFields {
                    state: point.state,
                    tension: point.tension,
                    note: point.note,
                    mark,
                };
                if field == "state" {
                    fields.state = old;
                } else {
                    fields.note = old;
                }
                self.update_point(id, &fields).await?;
            }
            _ => return Err(invalid("change", "has an unknown field")),
        }
        Ok(())
    }

    async fn thread(&self, id: &str) -> CoreResult<PlotThread> {
        let mut tx = self.read().await?;
        Ok(live_thread(&mut tx, id).await?.thread)
    }

    // ---------------------------------------------------------- auxiliares

    /// Roda `change` numa transação, com o quadro fora da lixeira, e devolve
    /// o quadro inteiro.
    async fn change_board(
        &self,
        id: &str,
        change: impl AsyncFnOnce(&mut SqliteConnection, &BoardRecord, &str) -> CoreResult<()>,
    ) -> CoreResult<Board> {
        let now = now();
        let mut tx = self.write().await?;
        let board = live_board(&mut tx, id).await?;
        change(&mut tx, &board, &now).await?;
        store::touch_board(&mut tx, id, &now).await?;
        let board = full_board(&mut tx, id).await?;
        tx.commit().await?;
        Ok(board)
    }

    /// Roda `change` numa transação, com o cartão (e o quadro dele) fora da
    /// lixeira, e devolve o cartão atualizado.
    async fn change_card(
        &self,
        id: &str,
        change: impl AsyncFnOnce(&mut SqliteConnection, &CardRecord, &str) -> CoreResult<()>,
    ) -> CoreResult<PlotCard> {
        let now = now();
        let mut tx = self.write().await?;
        let card = live_card(&mut tx, id).await?;
        live_board(&mut tx, &card.card.board_id).await?;
        change(&mut tx, &card, &now).await?;
        let card = live_card(&mut tx, id).await?.card;
        tx.commit().await?;
        Ok(card)
    }
}

async fn live_thread(conn: &mut SqliteConnection, id: &str) -> CoreResult<ThreadRecord> {
    store::find_thread(conn, id)
        .await?
        .filter(|thread| thread.deleted_at.is_none())
        .ok_or_else(|| CoreError::not_found("plot thread", id))
}

async fn trashed_thread(conn: &mut SqliteConnection, id: &str) -> CoreResult<ThreadRecord> {
    store::find_thread(conn, id)
        .await?
        .filter(|thread| thread.deleted_at.is_some())
        .ok_or_else(|| CoreError::not_found("trashed plot thread", id))
}

async fn renumber_threads(conn: &mut SqliteConnection) -> CoreResult<()> {
    let order = store::live_thread_ids(conn).await?;
    for (position, thread) in order.iter().enumerate() {
        store::set_thread_position(conn, thread, position_of(position)).await?;
    }
    Ok(())
}

async fn live_board(conn: &mut SqliteConnection, id: &str) -> CoreResult<BoardRecord> {
    store::find_board(conn, id)
        .await?
        .filter(|board| board.deleted_at.is_none())
        .ok_or_else(|| CoreError::not_found("board", id))
}

async fn trashed_board(conn: &mut SqliteConnection, id: &str) -> CoreResult<BoardRecord> {
    store::find_board(conn, id)
        .await?
        .filter(|board| board.deleted_at.is_some())
        .ok_or_else(|| CoreError::not_found("trashed board", id))
}

async fn live_card(conn: &mut SqliteConnection, id: &str) -> CoreResult<CardRecord> {
    store::find_card(conn, id)
        .await?
        .filter(|card| card.deleted_at.is_none())
        .ok_or_else(|| CoreError::not_found("plot card", id))
}

async fn trashed_card(conn: &mut SqliteConnection, id: &str) -> CoreResult<CardRecord> {
    store::find_card(conn, id)
        .await?
        .filter(|card| card.deleted_at.is_some())
        .ok_or_else(|| CoreError::not_found("trashed plot card", id))
}

async fn stored_card_status(
    conn: &mut SqliteConnection,
    id: &str,
) -> CoreResult<Option<crate::domain::plot::PlanStatus>> {
    let text: Option<String> = sqlx::query_scalar("SELECT status FROM plot_cards WHERE id = ?1")
        .bind(id)
        .fetch_one(conn)
        .await?;
    Ok(text.and_then(|text| crate::domain::plot::PlanStatus::from_db(&text)))
}

async fn live_scene(conn: &mut SqliteConnection, id: &str) -> CoreResult<()> {
    store::live_scene(conn, id)
        .await?
        .map(|_| ())
        .ok_or_else(|| CoreError::not_found("scene", id))
}

/// Confere que a ficha, se vier, existe e está fora da lixeira.
async fn check_entity(conn: &mut SqliteConnection, id: Option<&str>) -> CoreResult<()> {
    match id {
        Some(id) => store::live_entity(conn, id)
            .await?
            .map(|_| ())
            .ok_or_else(|| CoreError::not_found("entity", id)),
        None => Ok(()),
    }
}

/// A coluna é do quadro e a faixa, se vier, também (com a linha fora da lixeira).
async fn check_place(
    conn: &mut SqliteConnection,
    board_id: &str,
    column_id: &str,
    lane_id: Option<&str>,
) -> CoreResult<()> {
    if store::column_board(conn, column_id).await?.as_deref() != Some(board_id) {
        return Err(CoreError::not_found("board column", column_id));
    }
    if let Some(lane) = lane_id
        && store::live_lane_board(conn, lane).await?.as_deref() != Some(board_id)
    {
        return Err(CoreError::not_found("board lane", lane));
    }
    Ok(())
}

async fn cell_length(
    conn: &mut SqliteConnection,
    column_id: &str,
    lane_id: Option<&str>,
) -> CoreResult<u32> {
    Ok(position_of(
        store::cell_card_ids(conn, column_id, lane_id).await?.len(),
    ))
}

/// Leva os cartões da faixa (também os da lixeira) para o fim de "sem
/// linha" em cada coluna e apaga a faixa.
async fn empty_lane(conn: &mut SqliteConnection, board_id: &str, lane_id: &str) -> CoreResult<()> {
    let columns = store::columns(conn, board_id).await?;
    for column in &columns {
        let cards: Vec<String> = sqlx::query_scalar(
            "SELECT id FROM plot_cards WHERE column_id = ?1 AND lane_id = ?2 ORDER BY position, id",
        )
        .bind(&column.id)
        .bind(lane_id)
        .fetch_all(&mut *conn)
        .await?;
        for card in cards {
            let position = cell_length(conn, &column.id, None).await?;
            store::place_card(conn, &card, &column.id, None, position).await?;
        }
    }
    store::delete_lane(conn, lane_id).await?;
    let order = store::lane_ids(conn, board_id).await?;
    for (position, lane) in order.iter().enumerate() {
        store::set_lane_position(conn, lane, position_of(position)).await?;
    }
    Ok(())
}

async fn plan_of(conn: &mut SqliteConnection, node_id: &str) -> CoreResult<ScenePlan> {
    let plan = store::scene_plan(conn, node_id).await?;
    Ok(ScenePlan {
        node_id: node_id.to_owned(),
        status: plan.status,
        pov: plan.pov,
        goal: plan.goal,
        conflict: plan.conflict,
        outcome: plan.outcome,
        threads: store::scene_threads(conn, node_id).await?,
    })
}

async fn full_board(conn: &mut SqliteConnection, id: &str) -> CoreResult<Board> {
    let record = store::find_board(conn, id)
        .await?
        .ok_or_else(|| CoreError::not_found("board", id))?;
    Ok(Board {
        summary: record.summary,
        columns: store::columns(conn, id).await?,
        lanes: store::lanes(conn, id).await?,
        cards: store::board_cards(conn, id).await?,
    })
}

/// Guarda a alteração de um campo de texto no histórico, juntando-a à
/// anterior do mesmo campo se ela tem menos de 10 minutos, e apaga o que
/// passou do prazo. Nada acontece se o texto não mudou.
async fn record_text(
    conn: &mut SqliteConnection,
    target: PlotTarget,
    target_id: &str,
    field: &str,
    before: &str,
    after: &str,
    now: &str,
) -> CoreResult<()> {
    if before == after {
        return Ok(());
    }
    let old_value = text_value(before);
    let new_value = text_value(after);
    let at = parse_iso_utc(now).unwrap_or_else(OffsetDateTime::now_utc);
    let last = store::last_change(conn, target, target_id, field).await?;
    let recent = last.filter(|last| {
        parse_iso_utc(&last.changed_at)
            .is_some_and(|then| at - then < HISTORY_MERGE_WINDOW && then <= at)
    });
    match recent {
        Some(last) if last.old_value == new_value => {
            // Voltou ao que era antes da sequência de edições.
            store::delete_change(conn, &last.id).await?;
        }
        Some(last) => store::extend_change(conn, &last.id, new_value.as_ref(), now).await?,
        None => {
            store::insert_change(
                conn,
                &PlotChange {
                    id: new_id(),
                    target,
                    target_id: target_id.to_owned(),
                    field: field.to_owned(),
                    old_value,
                    new_value,
                    changed_at: now.to_owned(),
                },
            )
            .await?;
        }
    }
    let cutoff = to_iso_utc(at - HISTORY_KEEP_FOR);
    store::prune_changes(conn, target, target_id, field, &cutoff, HISTORY_KEEP_LATEST).await
}

#[cfg(test)]
mod tests;
