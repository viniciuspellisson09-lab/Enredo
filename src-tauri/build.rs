//! Declara os comandos do aplicativo no manifesto de permissões do Tauri.
//!
//! Com esta lista, nenhum comando é acessível à interface por padrão: cada um
//! precisa ser concedido em `capabilities/`. Um teste em `src/security.rs`
//! garante que a lista, o registro de comandos e as capabilities coincidem.

const APP_COMMANDS: &[&str] = &[
    "app_bootstrap",
    "app_close_window",
    "settings_get_appearance",
    "settings_set_theme",
    "diagnostics_get",
    "diagnostics_open_logs_folder",
    "library_list",
    "library_create_project",
    "library_update_project",
    "library_set_project_archived",
    "library_duplicate_project",
    "library_forget_missing_project",
    "project_open",
    "project_close",
    "books_list",
    "books_create",
    "books_update",
    "books_set_archived",
    "books_move",
    "books_delete",
    "manuscript_outline",
    "manuscript_create_node",
    "manuscript_update_node",
    "manuscript_move_node",
    "manuscript_delete_node",
    "trash_list",
    "trash_restore",
    "trash_purge",
    "trash_empty",
    "project_check_structure",
    "document_get",
    "document_save",
    "document_close",
    "versions_list",
    "version_get",
    "version_create",
    "version_restore",
    "project_previous_session",
    "project_dismiss_previous_session",
    "backups_list",
    "backup_create",
    "backup_check",
    "backup_choose_file",
    "backup_restore",
    "backups_open_folder",
    "library_delete_project",
    "settings_get_backup",
    "settings_set_backup_options",
    "settings_choose_backup_folder",
    "settings_reset_backup_folder",
    "writing_progress_get",
    "writing_set_daily_goal",
    "comments_list",
    "comment_create",
    "comment_update",
    "comment_set_resolved",
    "comment_delete",
    "book_find",
    "book_replace",
    "project_cover_choose",
    "project_cover_remove",
    "book_cover_choose",
    "book_cover_remove",
    "cover_get",
];

fn main() {
    let attributes = tauri_build::Attributes::new()
        .app_manifest(tauri_build::AppManifest::new().commands(APP_COMMANDS));
    if let Err(error) = tauri_build::try_build(attributes) {
        panic!("tauri-build failed: {error:#}");
    }
}
