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
    WebviewWindowBuilder::new(app, MAIN_WINDOW, WebviewUrl::default())
        .title("Enredo")
        .inner_size(1280.0, 800.0)
        .min_inner_size(960.0, 600.0)
        .center()
        .initialization_script(theme_script(theme))
        .build()?;
    Ok(())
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
}
