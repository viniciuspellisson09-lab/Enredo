//! Declara os comandos do aplicativo no manifesto de permissões do Tauri.
//!
//! Com esta lista, nenhum comando é acessível à interface por padrão: cada um
//! precisa ser concedido em `capabilities/`. Um teste em `src/security.rs`
//! garante que a lista, o registro de comandos e as capabilities coincidem.

const APP_COMMANDS: &[&str] = &[
    "app_bootstrap",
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
];

fn main() {
    let attributes = tauri_build::Attributes::new()
        .app_manifest(tauri_build::AppManifest::new().commands(APP_COMMANDS));
    if let Err(error) = tauri_build::try_build(attributes) {
        panic!("tauri-build failed: {error:#}");
    }
}
