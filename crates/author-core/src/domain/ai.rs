//! Contrato do provedor. Nenhuma credencial entra nas preferências.

use crate::ErrorCode;
use serde::{Deserialize, Serialize};
use std::future::Future;

pub const TEST_PROMPT: &str =
    "Na ilha fictícia de Lume, o farol acendeu. Responda apenas com o nome da ilha.";

pub fn valid_test_answer(answer: &str) -> bool {
    answer
        .trim_matches(|c: char| !c.is_alphanumeric())
        .eq_ignore_ascii_case("Lume")
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct AiSettings {
    pub enabled: bool,
    pub last_test: Option<AiTest>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct AiTest {
    pub model: String,
    pub route: Option<String>,
    pub first_text_ms: u32,
    pub elapsed_ms: u32,
    pub remaining_tokens: Option<u32>,
}

pub enum Prompt<'a> {
    Test,
    Writing {
        system: &'static str,
        input: &'a str,
        max_tokens: u32,
    },
}

pub trait AIProvider: Send + Sync {
    fn models(&self) -> impl Future<Output = Result<Vec<String>, ErrorCode>> + Send;
    /// Descartar o futuro interrompe a leitura. O consumidor pode também
    /// interromper a geração se o canal com a janela for fechado.
    fn stream(
        &self,
        model: &str,
        prompt: Prompt<'_>,
        on_text: impl FnMut(&str) -> Result<(), ErrorCode> + Send,
    ) -> impl Future<Output = Result<AiTest, ErrorCode>> + Send;
}

pub fn is_flash_lite(id: &str) -> bool {
    let name = id
        .rsplit('/')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    id.len() <= 200
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-:/".contains(&c))
        && name.starts_with("gemini-")
        && name.contains("flash-lite")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_the_requested_answer_activates_the_connection() {
        assert!(valid_test_answer(" **Lume**.\n"));
        assert!(!valid_test_answer("Cota esgotada"));
        assert!(!valid_test_answer("Sem acesso a Lume"));
        assert!(!valid_test_answer(""));
    }

    #[test]
    fn only_explicit_flash_lite_ids() {
        for id in [
            "gemini-flash-lite-latest",
            "gemini-3.1-flash-lite",
            "google/gemini-3.5-flash-lite",
        ] {
            assert!(is_flash_lite(id));
        }
        for id in [
            "auto",
            "gemini-3.7-flash",
            "auto:gemini-flash-lite",
            "gemini-flash-lite\n",
        ] {
            assert!(!is_flash_lite(id));
        }
    }
}
