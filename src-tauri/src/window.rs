//! Janela principal.

use author_core::domain::settings::Theme;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub const MAIN_WINDOW: &str = "main";

/// Cria a janela principal já com o tema salvo.
///
/// O tema é aplicado por um script de inicialização, antes do primeiro
/// quadro, para que a janela não pisque com o tema errado enquanto a
/// interface carrega.
pub fn create_main(app: &AppHandle, theme: Theme) -> tauri::Result<()> {
    let builder = WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::default())
        .title("Enredo")
        .inner_size(1280.0, 800.0)
        .min_inner_size(960.0, 600.0)
        .center()
        .initialization_script(theme_script(theme));

    #[cfg(all(windows, debug_assertions))]
    let builder = match webdriver_session_from_env() {
        Some(session) => {
            tracing::warn!("WebDriver session detected: using the driver's WebView2 settings");
            builder
                .additional_browser_args(&session.browser_args)
                .data_directory(session.user_data_folder)
        }
        None => builder,
    };

    builder.build()?;
    Ok(())
}

/// Argumentos que o wry passa ao WebView2 por padrão. Quando a janela define
/// argumentos próprios, o padrão deixa de valer e precisa ser repetido.
#[cfg(any(test, all(windows, debug_assertions)))]
const WRY_DEFAULT_BROWSER_ARGS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

/// Configuração que o driver de testes (msedgedriver) pede ao WebView2.
#[cfg(any(test, all(windows, debug_assertions)))]
#[derive(Debug, PartialEq, Eq)]
struct WebdriverSession {
    browser_args: String,
    user_data_folder: std::path::PathBuf,
}

/// Monta a configuração de uma sessão de WebDriver.
///
/// O msedgedriver informa a porta de depuração e a pasta de perfil por
/// variáveis de ambiente do WebView2. Como a janela do Tauri define os seus
/// próprios argumentos e a sua própria pasta, os do driver não chegam ao
/// WebView2 e a sessão não abre. Aqui eles são repassados de forma explícita.
///
/// Só vale em builds de depuração, que são os usados nos testes de ponta a
/// ponta: no aplicativo distribuído, variáveis de ambiente não ligam a
/// depuração remota.
#[cfg(any(test, all(windows, debug_assertions)))]
fn webdriver_session(
    automation: Option<&str>,
    driver_args: Option<&str>,
    user_data_folder: Option<&str>,
) -> Option<WebdriverSession> {
    if automation != Some("true") {
        return None;
    }
    let driver_args = driver_args.map(str::trim).filter(|args| !args.is_empty())?;
    let user_data_folder = user_data_folder.filter(|folder| !folder.trim().is_empty())?;
    Some(WebdriverSession {
        browser_args: format!("{WRY_DEFAULT_BROWSER_ARGS} {driver_args}"),
        user_data_folder: std::path::PathBuf::from(user_data_folder),
    })
}

#[cfg(all(windows, debug_assertions))]
fn webdriver_session_from_env() -> Option<WebdriverSession> {
    let var = |name: &str| std::env::var(name).ok();
    webdriver_session(
        var("TAURI_WEBVIEW_AUTOMATION").as_deref(),
        var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").as_deref(),
        var("WEBVIEW2_USER_DATA_FOLDER").as_deref(),
    )
}

pub fn focus_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn theme_script(theme: Theme) -> String {
    let is_dark = matches!(theme, Theme::Dark);
    let name = if is_dark { "dark" } else { "light" };
    format!(
        "(function(){{var a=function(){{var r=document.documentElement;if(!r)return false;\
         r.classList.toggle('dark',{is_dark});r.style.colorScheme='{name}';return true;}};\
         if(!a()){{new MutationObserver(function(_,o){{if(a())o.disconnect();}})\
         .observe(document,{{childList:true}});}}}})();"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn theme_script_applies_the_saved_theme() {
        let dark = theme_script(Theme::Dark);
        assert!(dark.contains("toggle('dark',true)"));
        assert!(dark.contains("colorScheme='dark'"));

        let light = theme_script(Theme::Light);
        assert!(light.contains("toggle('dark',false)"));
        assert!(light.contains("colorScheme='light'"));
    }

    #[test]
    fn webdriver_session_keeps_the_wry_defaults_and_adds_the_driver_settings() {
        let session = webdriver_session(
            Some("true"),
            Some(" --remote-debugging-port=0 "),
            Some("C:\\Temp\\scoped_dir1"),
        )
        .unwrap();

        assert_eq!(
            session.browser_args,
            format!("{WRY_DEFAULT_BROWSER_ARGS} --remote-debugging-port=0")
        );
        assert_eq!(
            session.user_data_folder,
            std::path::PathBuf::from("C:\\Temp\\scoped_dir1")
        );
    }

    #[test]
    fn webdriver_session_requires_automation_and_both_driver_settings() {
        let args = Some("--remote-debugging-port=0");
        let folder = Some("C:\\Temp\\scoped_dir1");

        assert_eq!(webdriver_session(None, args, folder), None);
        assert_eq!(webdriver_session(Some("false"), args, folder), None);
        assert_eq!(webdriver_session(Some("true"), None, folder), None);
        assert_eq!(webdriver_session(Some("true"), Some("  "), folder), None);
        assert_eq!(webdriver_session(Some("true"), args, None), None);
        assert_eq!(webdriver_session(Some("true"), args, Some("")), None);
    }
}
