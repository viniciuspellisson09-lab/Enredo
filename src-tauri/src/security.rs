//! Testes da superfície de ataque: o que a interface consegue alcançar.

const BUILD_SCRIPT: &str = include_str!("../build.rs");
const LIB_SOURCE: &str = include_str!("lib.rs");
const CAPABILITY: &str = include_str!("../capabilities/main.json");
const MANIFEST: &str = include_str!("../Cargo.toml");
const TAURI_CONFIG: &str = include_str!("../tauri.conf.json");

/// Plugins que dariam à interface acesso direto a dados ou ao sistema.
const FORBIDDEN_PLUGINS: &[&str] = &[
    "tauri-plugin-sql",
    "tauri-plugin-shell",
    "tauri-plugin-fs",
    "tauri-plugin-http",
    "tauri-plugin-process",
];

/// Comandos declarados no manifesto de permissões (`build.rs`).
fn declared_commands() -> Vec<String> {
    let start = BUILD_SCRIPT.find("const APP_COMMANDS").unwrap();
    let block = &BUILD_SCRIPT[start..];
    let block = &block[..block.find("];").unwrap()];
    block
        .split('"')
        .skip(1)
        .step_by(2)
        .map(str::to_owned)
        .collect()
}

/// Comandos registrados em `generate_handler!`.
fn registered_commands() -> Vec<String> {
    let start = LIB_SOURCE.find("generate_handler![").unwrap();
    let block = &LIB_SOURCE[start..];
    let block = &block[..block.find(']').unwrap()];
    block
        .lines()
        .map(str::trim)
        .filter(|line| line.starts_with("commands::"))
        .filter_map(|line| {
            line.trim_end_matches(',')
                .rsplit("::")
                .next()
                .map(str::to_owned)
        })
        .collect()
}

fn granted_permissions() -> Vec<String> {
    let capability: serde_json::Value = serde_json::from_str(CAPABILITY).unwrap();
    capability["permissions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|permission| permission.as_str().unwrap().to_owned())
        .collect()
}

fn sorted(mut values: Vec<String>) -> Vec<String> {
    values.sort();
    values
}

#[test]
fn declared_and_registered_commands_match() {
    let declared = declared_commands();
    assert!(!declared.is_empty());
    assert_eq!(sorted(declared), sorted(registered_commands()));
}

#[test]
fn capability_grants_exactly_the_app_commands_and_nothing_else() {
    let expected: Vec<String> = declared_commands()
        .iter()
        .map(|command| format!("allow-{}", command.replace('_', "-")))
        .collect();

    assert_eq!(sorted(granted_permissions()), sorted(expected));
}

#[test]
fn capability_grants_no_core_or_plugin_permissions() {
    for permission in granted_permissions() {
        assert!(
            !permission.contains(':'),
            "`{permission}` is a core or plugin permission; the UI must only reach app commands"
        );
    }
}

#[test]
fn capability_is_limited_to_the_main_window_and_local_content() {
    let capability: serde_json::Value = serde_json::from_str(CAPABILITY).unwrap();
    assert_eq!(capability["windows"], serde_json::json!(["main"]));
    assert!(
        capability.get("remote").is_none(),
        "remote origins must not receive permissions"
    );
}

#[test]
fn no_plugin_exposes_sql_shell_filesystem_or_network_to_the_ui() {
    for plugin in FORBIDDEN_PLUGINS {
        assert!(
            !MANIFEST.contains(plugin),
            "`{plugin}` must not be a dependency"
        );
    }
}

#[test]
fn content_security_policy_is_strict() {
    let config: serde_json::Value = serde_json::from_str(TAURI_CONFIG).unwrap();
    let csp = config["app"]["security"]["csp"].as_str().unwrap();

    assert!(csp.contains("default-src 'self'"));
    assert!(csp.contains("script-src 'self'"));
    assert!(csp.contains("object-src 'none'"));
    assert!(!csp.contains("unsafe-eval"));
    assert!(
        !csp.contains("https:"),
        "the UI must not load or call remote origins"
    );
    assert!(!csp.contains('*'));
    // Capas chegam como bytes e viram endereços `blob:`; o protocolo de
    // arquivos do Tauri (`asset:`) continua fora.
    assert!(csp.contains("img-src 'self' data: blob:;"));
    assert!(!csp.contains("asset:"));
    assert_ne!(config["app"]["withGlobalTauri"], serde_json::json!(true));
}
