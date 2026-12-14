//! Planejamento narrativo (FASE 3): linhas de enredo, planejamento das
//! cenas, quadros, cartões e arcos. Tudo por id; nenhum comando recebe caminho.

use author_core::domain::plot::{
    ArcFields, ArcPointFields, ArcSummary, Board, BoardFields, BoardSummary, CardFields, CardPlace,
    NewBoard, PlotArc, PlotCard, PlotChange, PlotTarget, PlotThread, PlotTrashItem, ScenePlan,
    ScenePlanFields, ThreadFields, ThreadUses,
};
use tauri::State;

use crate::error::CommandResult;
use crate::state::AppState;

/// Linhas de enredo fora da lixeira, na ordem do autor.
#[tauri::command]
pub async fn plot_threads_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<PlotThread>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.threads().await?)
}

#[tauri::command]
pub async fn plot_thread_create(
    state: State<'_, AppState>,
    project_id: String,
    fields: ThreadFields,
) -> CommandResult<PlotThread> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.create_thread(&fields).await?)
}

#[tauri::command]
pub async fn plot_thread_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    fields: ThreadFields,
) -> CommandResult<PlotThread> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.update_thread(&id, &fields).await?)
}

#[tauri::command]
pub async fn plot_thread_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    index: u32,
) -> CommandResult<Vec<PlotThread>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.move_thread(&id, index).await?)
}

/// Manda a linha para a lixeira.
#[tauri::command]
pub async fn plot_thread_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.delete_thread(&id).await?)
}

#[tauri::command]
pub async fn plot_thread_restore(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<PlotThread> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.restore_thread(&id).await?)
}

/// Apaga de vez uma linha que está na lixeira.
#[tauri::command]
pub async fn plot_thread_purge(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.purge_thread(&id).await?)
}

#[tauri::command]
pub async fn scene_plan_get(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
) -> CommandResult<ScenePlan> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.scene_plan(&node_id).await?)
}

#[tauri::command]
pub async fn scene_plan_set(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
    fields: ScenePlanFields,
) -> CommandResult<ScenePlan> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.set_scene_plan(&node_id, &fields).await?)
}

/// Troca as linhas por onde a cena passa.
#[tauri::command]
pub async fn scene_plan_set_threads(
    state: State<'_, AppState>,
    project_id: String,
    node_id: String,
    thread_ids: Vec<String>,
) -> CommandResult<ScenePlan> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.set_scene_threads(&node_id, &thread_ids).await?)
}

#[tauri::command]
pub async fn boards_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<BoardSummary>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.boards().await?)
}

#[tauri::command]
pub async fn board_get(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.board(&id).await?)
}

/// Cria um quadro a partir de um ponto de partida.
#[tauri::command]
pub async fn board_create(
    state: State<'_, AppState>,
    project_id: String,
    board: NewBoard,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.create_board(&board).await?)
}

#[tauri::command]
pub async fn board_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    fields: BoardFields,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.update_board(&id, &fields).await?)
}

#[tauri::command]
pub async fn board_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    index: u32,
) -> CommandResult<Vec<BoardSummary>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.move_board(&id, index).await?)
}

#[tauri::command]
pub async fn board_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.delete_board(&id).await?)
}

#[tauri::command]
pub async fn board_restore(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.restore_board(&id).await?)
}

#[tauri::command]
pub async fn board_purge(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.purge_board(&id).await?)
}

#[tauri::command]
pub async fn board_column_add(
    state: State<'_, AppState>,
    project_id: String,
    board_id: String,
    name: String,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.add_column(&board_id, &name).await?)
}

#[tauri::command]
pub async fn board_column_rename(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    name: String,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.rename_column(&id, &name).await?)
}

#[tauri::command]
pub async fn board_column_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    index: u32,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.move_column(&id, index).await?)
}

/// Tira a coluna, levando os cartões dela para `move_to`.
#[tauri::command]
pub async fn board_column_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    move_to: String,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.delete_column(&id, &move_to).await?)
}

#[tauri::command]
pub async fn board_lane_add(
    state: State<'_, AppState>,
    project_id: String,
    board_id: String,
    thread_id: String,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.add_lane(&board_id, &thread_id).await?)
}

#[tauri::command]
pub async fn board_lane_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    index: u32,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.move_lane(&id, index).await?)
}

/// Tira a faixa; os cartões dela vão para "sem linha".
#[tauri::command]
pub async fn board_lane_remove(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.remove_lane(&id).await?)
}

#[tauri::command]
pub async fn plot_card_create(
    state: State<'_, AppState>,
    project_id: String,
    board_id: String,
    column_id: String,
    lane_id: Option<String>,
    fields: CardFields,
) -> CommandResult<PlotCard> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot
        .create_card(&board_id, &column_id, lane_id.as_deref(), &fields)
        .await?)
}

#[tauri::command]
pub async fn plot_card_get(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<PlotCard> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.card(&id).await?)
}

#[tauri::command]
pub async fn plot_card_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    fields: CardFields,
) -> CommandResult<PlotCard> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.update_card(&id, &fields).await?)
}

/// Leva o cartão para outra casa do quadro e devolve o quadro.
#[tauri::command]
pub async fn plot_card_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    place: CardPlace,
) -> CommandResult<Board> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.move_card(&id, &place).await?)
}

#[tauri::command]
pub async fn plot_card_set_scene(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    node_id: Option<String>,
) -> CommandResult<PlotCard> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.set_card_scene(&id, node_id.as_deref()).await?)
}

#[tauri::command]
pub async fn plot_card_set_entities(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    entity_ids: Vec<String>,
) -> CommandResult<PlotCard> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.set_card_entities(&id, &entity_ids).await?)
}

#[tauri::command]
pub async fn plot_card_set_threads(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    thread_ids: Vec<String>,
) -> CommandResult<PlotCard> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.set_card_threads(&id, &thread_ids).await?)
}

#[tauri::command]
pub async fn plot_card_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.delete_card(&id).await?)
}

#[tauri::command]
pub async fn plot_card_restore(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<PlotCard> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.restore_card(&id).await?)
}

#[tauri::command]
pub async fn plot_card_purge(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.purge_card(&id).await?)
}

/// Linhas, quadros e cartões na lixeira.
#[tauri::command]
pub async fn plot_trash(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<PlotTrashItem>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.trash().await?)
}

/// Histórico dos campos de texto de uma linha, cartão ou cena.
#[tauri::command]
pub async fn plot_changes(
    state: State<'_, AppState>,
    project_id: String,
    target: PlotTarget,
    id: String,
) -> CommandResult<Vec<PlotChange>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.changes(target, &id).await?)
}

#[tauri::command]
pub async fn plot_change_restore(
    state: State<'_, AppState>,
    project_id: String,
    change_id: String,
) -> CommandResult<()> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.restore_change(&change_id).await?)
}

/// Cenas e cartões por onde a linha passa.
#[tauri::command]
pub async fn plot_thread_uses(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<ThreadUses> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.thread_uses(&id).await?)
}

/// Planejamento das cenas de um livro (só as que têm algo gravado).
#[tauri::command]
pub async fn book_scene_plans(
    state: State<'_, AppState>,
    project_id: String,
    book_id: String,
) -> CommandResult<Vec<ScenePlan>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.book_plans(&book_id).await?)
}

/// Cria uma cena no fim do capítulo a partir do cartão e aponta o cartão para ela.
#[tauri::command]
pub async fn plot_card_create_scene(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    chapter_id: String,
) -> CommandResult<PlotCard> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.create_card_scene(&id, &chapter_id).await?)
}

/// Arcos à vista, na ordem do autor.
#[tauri::command]
pub async fn arcs_list(
    state: State<'_, AppState>,
    project_id: String,
) -> CommandResult<Vec<ArcSummary>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.arcs().await?)
}

/// Um arco com os pontos na ordem do livro.
#[tauri::command]
pub async fn arc_get(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<PlotArc> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.arc(&id).await?)
}

#[tauri::command]
pub async fn arc_create(
    state: State<'_, AppState>,
    project_id: String,
    fields: ArcFields,
) -> CommandResult<PlotArc> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.create_arc(&fields).await?)
}

#[tauri::command]
pub async fn arc_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    fields: ArcFields,
) -> CommandResult<PlotArc> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.update_arc(&id, &fields).await?)
}

#[tauri::command]
pub async fn arc_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    index: u32,
) -> CommandResult<Vec<ArcSummary>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.move_arc(&id, index).await?)
}

/// Manda o arco para a lixeira.
#[tauri::command]
pub async fn arc_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.delete_arc(&id).await?)
}

#[tauri::command]
pub async fn arc_restore(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<PlotArc> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.restore_arc(&id).await?)
}

/// Apaga de vez um arco da lixeira.
#[tauri::command]
pub async fn arc_purge(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<()> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.purge_arc(&id).await?)
}

/// Acrescenta um ponto (em `index` da ordem vista, ou no fim).
#[tauri::command]
pub async fn arc_point_add(
    state: State<'_, AppState>,
    project_id: String,
    arc_id: String,
    fields: ArcPointFields,
    index: Option<u32>,
) -> CommandResult<PlotArc> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.add_point(&arc_id, &fields, index).await?)
}

#[tauri::command]
pub async fn arc_point_update(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    fields: ArcPointFields,
) -> CommandResult<PlotArc> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.update_point(&id, &fields).await?)
}

#[tauri::command]
pub async fn arc_point_move(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
    index: u32,
) -> CommandResult<PlotArc> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.move_point(&id, index).await?)
}

#[tauri::command]
pub async fn arc_point_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> CommandResult<PlotArc> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.delete_point(&id).await?)
}

/// Arcos de uma ficha e das linhas que contam o arco dela.
#[tauri::command]
pub async fn entity_arcs(
    state: State<'_, AppState>,
    project_id: String,
    entity_id: String,
) -> CommandResult<Vec<ArcSummary>> {
    let plot = state.core()?.library().plot(&project_id).await?;
    Ok(plot.entity_arcs(&entity_id).await?)
}
