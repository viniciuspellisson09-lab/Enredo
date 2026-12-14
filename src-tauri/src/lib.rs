//! Casca do aplicativo: janela, estado, logs e comandos.
//! As regras vivem em `author-core`; aqui só há adaptação para o Tauri.

mod commands;
mod error;
mod logging;
mod paths;
mod state;
mod window;

#[cfg(test)]
mod bindings;
#[cfg(test)]
mod security;

use author_core::domain::backup::AUTO_BACKUP_CHECK_INTERVAL;
use author_core::domain::settings::Theme;
use author_core::{AppCore, CoreConfig};
use tauri::Manager;
use time::UtcOffset;

use crate::paths::AppPaths;
use crate::state::AppState;

pub fn run() {
    // O fuso precisa ser lido antes de existirem outras threads (exigência da
    // biblioteca `time` em sistemas Unix); no Windows não há restrição.
    let utc_offset = UtcOffset::current_local_offset().unwrap_or(UtcOffset::UTC);
    let result = tauri::Builder::default()
        // Precisa ser o primeiro plugin: uma segunda execução apenas traz a
        // janela existente para a frente, sem abrir o banco duas vezes.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            window::focus_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        // Seletores de arquivo e pasta, usados só pelos comandos de backup.
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let paths = AppPaths::resolve(app.handle())?;
            let log_guard = logging::init(&paths.log_dir);
            tracing::info!(
                version = env!("CARGO_PKG_VERSION"),
                data_dir = %paths.data_dir.display(),
                "starting Enredo"
            );

            let core = tauri::async_runtime::block_on(AppCore::open_with(CoreConfig {
                data_dir: paths.data_dir.clone(),
                library_dir: paths.library_dir.clone(),
                default_backup_dir: paths.default_backup_dir.clone(),
                utc_offset,
            }));
            let theme = match &core {
                Ok(core) => tauri::async_runtime::block_on(core.settings().appearance())
                    .map(|appearance| appearance.theme)
                    .unwrap_or_default(),
                Err(_) => Theme::default(),
            };

            app.manage(AppState::new(core, paths, log_guard));
            window::create_main(app.handle(), theme)?;
            start_auto_backup(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_bootstrap,
            commands::app::app_close_window,
            commands::ai::ai_get_settings,
            commands::ai::ai_list_models,
            commands::ai::ai_test,
            commands::ai::ai_conversations,
            commands::ai::ai_history,
            commands::ai::ai_delete_conversation,
            commands::ai::ai_write,
            commands::ai::canon_labels,
            commands::ai::canon_set,
            commands::ai::canon_decide,
            commands::ai::ai_cancel,
            commands::ai::ai_disable,
            commands::ai::ai_forget_key,
            commands::settings::settings_get_appearance,
            commands::settings::settings_set_theme,
            commands::diagnostics::diagnostics_get,
            commands::diagnostics::diagnostics_open_logs_folder,
            commands::library::library_list,
            commands::library::library_create_project,
            commands::library::library_update_project,
            commands::library::library_set_project_archived,
            commands::library::library_duplicate_project,
            commands::library::library_forget_missing_project,
            commands::library::project_open,
            commands::library::project_close,
            commands::manuscript::books_list,
            commands::manuscript::books_create,
            commands::manuscript::books_update,
            commands::manuscript::books_set_archived,
            commands::manuscript::books_move,
            commands::manuscript::books_delete,
            commands::manuscript::manuscript_outline,
            commands::publication::publication_edition_get,
            commands::publication::publication_edition_save,
            commands::publication::publication_preview,
            commands::publication::publication_pdf,
            commands::publication::publication_epub,
            commands::publication::publication_docx,
            commands::publication::publication_export,
            commands::publication::publication_cancel,
            commands::publication::publication_reveal,
            commands::manuscript::manuscript_create_node,
            commands::manuscript::manuscript_update_node,
            commands::manuscript::manuscript_move_node,
            commands::manuscript::manuscript_delete_node,
            commands::manuscript::trash_list,
            commands::manuscript::trash_restore,
            commands::manuscript::trash_purge,
            commands::manuscript::trash_empty,
            commands::manuscript::project_check_structure,
            commands::manuscript::document_get,
            commands::manuscript::document_save,
            commands::manuscript::document_close,
            commands::history::versions_list,
            commands::history::version_get,
            commands::history::version_create,
            commands::history::version_restore,
            commands::history::project_previous_session,
            commands::history::project_dismiss_previous_session,
            commands::backup::backups_list,
            commands::backup::backup_create,
            commands::backup::backup_check,
            commands::backup::backup_choose_file,
            commands::backup::backup_restore,
            commands::backup::backups_open_folder,
            commands::backup::library_delete_project,
            commands::backup::settings_get_backup,
            commands::backup::settings_set_backup_options,
            commands::backup::settings_choose_backup_folder,
            commands::backup::settings_reset_backup_folder,
            commands::manuscript::writing_progress_get,
            commands::manuscript::writing_set_daily_goal,
            commands::manuscript::comments_list,
            commands::manuscript::comment_create,
            commands::manuscript::comment_update,
            commands::manuscript::comment_set_resolved,
            commands::manuscript::comment_delete,
            commands::manuscript::book_find,
            commands::manuscript::book_replace,
            commands::sheets::categories_list,
            commands::sheets::entities_list,
            commands::sheets::entities_all,
            commands::sheets::entity_get,
            commands::sheets::entity_create,
            commands::sheets::entity_rename,
            commands::sheets::entity_set_summary,
            commands::sheets::entity_set_aliases,
            commands::sheets::entity_set_value,
            commands::sheets::entity_set_section_hidden,
            commands::sheets::entity_duplicate,
            commands::sheets::entity_delete,
            commands::sheets::entities_trash,
            commands::sheets::entity_restore,
            commands::sheets::entity_purge,
            commands::sheets::entity_history,
            commands::sheets::entity_change_restore,
            commands::sheet_models::category_create,
            commands::sheet_models::category_rename,
            commands::sheet_models::category_set_hidden,
            commands::sheet_models::category_set_template,
            commands::sheet_models::category_move,
            commands::sheet_models::category_delete,
            commands::sheet_models::templates_list,
            commands::sheet_models::template_get,
            commands::sheet_models::template_create,
            commands::sheet_models::template_rename,
            commands::sheet_models::section_add,
            commands::sheet_models::section_update,
            commands::sheet_models::section_move,
            commands::sheet_models::section_remove,
            commands::sheet_models::field_add,
            commands::sheet_models::field_update,
            commands::sheet_models::field_move,
            commands::sheet_models::field_remove,
            commands::sheet_models::entity_change_template,
            commands::relationships::relationship_types_list,
            commands::relationships::relationship_type_create,
            commands::relationships::relationship_type_update,
            commands::relationships::relationship_type_set_hidden,
            commands::relationships::relationship_type_delete,
            commands::relationships::entity_relationships,
            commands::relationships::relationship_create,
            commands::relationships::relationship_update,
            commands::relationships::relationship_delete,
            commands::relationships::relationship_point_add,
            commands::relationships::relationship_point_update,
            commands::relationships::relationship_point_move,
            commands::relationships::relationship_point_remove,
            commands::relationships::relationship_anchors,
            commands::relationships::relationship_graph,
            commands::relationships::relationship_maps_list,
            commands::relationships::relationship_map_get,
            commands::relationships::relationship_map_create,
            commands::relationships::relationship_map_update,
            commands::relationships::relationship_map_pin,
            commands::relationships::relationship_map_unpin,
            commands::relationships::relationship_map_delete,
            commands::timeline::calendars_list,
            commands::timeline::calendar_create,
            commands::timeline::calendar_update,
            commands::timeline::calendar_set_default,
            commands::timeline::calendar_delete,
            commands::timeline::event_get,
            commands::timeline::event_set_dates,
            commands::timeline::event_participant_add,
            commands::timeline::event_participant_update,
            commands::timeline::event_participant_remove,
            commands::timeline::event_node_link,
            commands::timeline::event_node_unlink,
            commands::timeline::event_move_undated,
            commands::timeline::timeline_get,
            commands::timeline::period_create,
            commands::timeline::period_update,
            commands::timeline::period_delete,
            commands::timeline::timeline_checks,
            commands::timeline::timeline_check_ignore,
            commands::timeline::timeline_check_restore,
            commands::timeline::timeline_views_list,
            commands::timeline::timeline_view_create,
            commands::timeline::timeline_view_update,
            commands::timeline::timeline_view_delete,
            commands::search::project_search,
            commands::search::ai_context_review,
            commands::search::scene_cast,
            commands::search::scene_link,
            commands::search::scene_unlink,
            commands::search::entity_appearances,
            commands::notes::notes_list,
            commands::notes::note_get,
            commands::notes::note_create,
            commands::notes::note_update,
            commands::notes::note_set_content,
            commands::notes::note_set_tags,
            commands::notes::note_link_add,
            commands::notes::note_link_remove,
            commands::notes::note_url_add,
            commands::notes::note_url_update,
            commands::notes::note_url_remove,
            commands::notes::note_attach,
            commands::notes::note_detach,
            commands::notes::note_delete,
            commands::notes::notes_trash,
            commands::notes::note_restore,
            commands::notes::note_purge,
            commands::notes::tags_list,
            commands::notes::note_url_open,
            commands::plot::plot_threads_list,
            commands::plot::plot_thread_create,
            commands::plot::plot_thread_update,
            commands::plot::plot_thread_move,
            commands::plot::plot_thread_delete,
            commands::plot::plot_thread_restore,
            commands::plot::plot_thread_purge,
            commands::plot::plot_thread_uses,
            commands::plot::book_scene_plans,
            commands::plot::scene_plan_get,
            commands::plot::scene_plan_set,
            commands::plot::scene_plan_set_threads,
            commands::plot::boards_list,
            commands::plot::board_get,
            commands::plot::board_create,
            commands::plot::board_update,
            commands::plot::board_move,
            commands::plot::board_delete,
            commands::plot::board_restore,
            commands::plot::board_purge,
            commands::plot::board_column_add,
            commands::plot::board_column_rename,
            commands::plot::board_column_move,
            commands::plot::board_column_delete,
            commands::plot::board_lane_add,
            commands::plot::board_lane_move,
            commands::plot::board_lane_remove,
            commands::plot::plot_card_create,
            commands::plot::plot_card_get,
            commands::plot::plot_card_update,
            commands::plot::plot_card_move,
            commands::plot::plot_card_set_scene,
            commands::plot::plot_card_create_scene,
            commands::plot::arcs_list,
            commands::plot::arc_get,
            commands::plot::arc_create,
            commands::plot::arc_update,
            commands::plot::arc_move,
            commands::plot::arc_delete,
            commands::plot::arc_restore,
            commands::plot::arc_purge,
            commands::plot::arc_point_add,
            commands::plot::arc_point_update,
            commands::plot::arc_point_move,
            commands::plot::arc_point_delete,
            commands::plot::entity_arcs,
            commands::plot::plot_card_set_entities,
            commands::plot::plot_card_set_threads,
            commands::plot::plot_card_delete,
            commands::plot::plot_card_restore,
            commands::plot::plot_card_purge,
            commands::plot::plot_trash,
            commands::plot::plot_changes,
            commands::plot::plot_change_restore,
            commands::files::assets_list,
            commands::files::asset_folders_list,
            commands::files::asset_folder_create,
            commands::files::asset_folder_rename,
            commands::files::asset_folder_delete,
            commands::files::asset_update,
            commands::files::asset_set_tags,
            commands::files::asset_details,
            commands::files::asset_delete,
            commands::files::assets_trash,
            commands::files::asset_restore,
            commands::files::asset_purge,
            commands::files::entity_attachments,
            commands::files::entity_asset_link,
            commands::files::entity_asset_unlink,
            commands::files::asset_import,
            commands::files::asset_bytes,
            commands::files::asset_open,
            commands::sheets::entity_set_tags,
            commands::sheets::entity_set_image,
            commands::covers::project_cover_choose,
            commands::covers::project_cover_remove,
            commands::covers::book_cover_choose,
            commands::covers::book_cover_remove,
            commands::covers::cover_get,
        ])
        .build(tauri::generate_context!());

    match result {
        Ok(app) => app.run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                shut_down(app);
            }
        }),
        Err(error) => {
            tracing::error!(%error, "Enredo terminated with an error");
            eprintln!("Enredo terminated with an error: {error}");
            std::process::exit(1);
        }
    }
}

/// Encerra o núcleo antes de o processo sair: fecha o projeto em uso (o que
/// cria as versões finais e marca a sessão como encerrada normalmente) e
/// consolida os bancos.
fn shut_down(app: &tauri::AppHandle) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    if let Ok(core) = state.core() {
        tauri::async_runtime::block_on(core.shutdown());
        tracing::info!("Enredo closed normally");
    }
}

/// Confere de tempos em tempos se o projeto em uso precisa de um backup
/// automático. A decisão (ligado, alterações, intervalo) é do núcleo.
fn start_auto_backup(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut ticks = tokio::time::interval(AUTO_BACKUP_CHECK_INTERVAL);
        ticks.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        // O primeiro tique é imediato; não há o que salvar logo na abertura.
        ticks.tick().await;
        loop {
            ticks.tick().await;
            let state = app.state::<AppState>();
            if let Ok(core) = state.core() {
                core.library().auto_backup_tick().await;
            }
        }
    });
}
