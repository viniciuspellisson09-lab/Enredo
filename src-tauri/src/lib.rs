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

use author_core::AppCore;
use author_core::domain::settings::Theme;
use tauri::Manager;

use crate::paths::AppPaths;
use crate::state::AppState;

pub fn run() {
    let result = tauri::Builder::default()
        // Precisa ser o primeiro plugin: uma segunda execução apenas traz a
        // janela existente para a frente, sem abrir o banco duas vezes.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            window::focus_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let paths = AppPaths::resolve(app.handle())?;
            let log_guard = logging::init(&paths.log_dir);
            tracing::info!(
                version = env!("CARGO_PKG_VERSION"),
                data_dir = %paths.data_dir.display(),
                "starting Enredo"
            );

            let core = tauri::async_runtime::block_on(AppCore::open_with_library_dir(
                &paths.data_dir,
                &paths.library_dir,
            ));
            let theme = match &core {
                Ok(core) => tauri::async_runtime::block_on(core.settings().appearance())
                    .map(|appearance| appearance.theme)
                    .unwrap_or_default(),
                Err(_) => Theme::default(),
            };

            app.manage(AppState::new(core, paths, log_guard));
            window::create_main(app.handle(), theme)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_bootstrap,
            commands::app::app_close_window,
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
        ])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        tracing::error!(%error, "Enredo terminated with an error");
        eprintln!("Enredo terminated with an error: {error}");
        std::process::exit(1);
    }
}
