//! Projetos literários: dados gerais, validação e nome da pasta em disco.

use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};

pub const NAME_MAX_CHARS: usize = 120;
pub const GENRE_MAX_CHARS: usize = 80;
pub const DESCRIPTION_MAX_CHARS: usize = 2000;

const FOLDER_SLUG_MAX_CHARS: usize = 40;
const FOLDER_SUFFIX_CHARS: usize = 8;
const FOLDER_SLUG_FALLBACK: &str = "projeto";

/// Dados gerais informados pelo autor ao criar ou editar um projeto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ProjectDetails {
    pub name: String,
    pub description: String,
    pub genre: String,
}

impl ProjectDetails {
    /// Devolve os dados com espaços das pontas removidos, ou o primeiro
    /// problema encontrado.
    pub fn validated(self) -> CoreResult<Self> {
        Ok(Self {
            name: validated_name(&self.name)?,
            description: validated_text(
                "description",
                &self.description,
                DESCRIPTION_MAX_CHARS,
                true,
            )?,
            genre: validated_text("genre", &self.genre, GENRE_MAX_CHARS, false)?,
        })
    }
}

/// Valida o nome de um projeto: obrigatório, em uma linha, com tamanho limitado.
pub fn validated_name(name: &str) -> CoreResult<String> {
    let name = validated_text("name", name, NAME_MAX_CHARS, false)?;
    if name.is_empty() {
        return Err(CoreError::Validation {
            field: "name",
            reason: String::from("must not be empty"),
        });
    }
    Ok(name)
}

fn validated_text(
    field: &'static str,
    value: &str,
    max_chars: usize,
    multiline: bool,
) -> CoreResult<String> {
    let value = value.trim();
    let length = value.chars().count();
    if length > max_chars {
        return Err(CoreError::Validation {
            field,
            reason: format!("has {length} characters, the limit is {max_chars}"),
        });
    }
    let is_forbidden = |character: char| {
        character.is_control() && !(multiline && matches!(character, '\n' | '\r' | '\t'))
    };
    if value.chars().any(is_forbidden) {
        return Err(CoreError::Validation {
            field,
            reason: String::from("contains control characters"),
        });
    }
    Ok(value.to_owned())
}

/// Um projeto como aparece na biblioteca.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts-export", derive(ts_rs::TS))]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
    pub description: String,
    pub genre: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_opened_at: Option<String>,
    /// Preenchido quando o projeto está arquivado.
    pub archived_at: Option<String>,
    /// `false` quando a pasta do projeto não foi encontrada no disco.
    pub available: bool,
}

/// Nome da pasta de um projeto dentro de `library/`.
///
/// É formado pelo nome simplificado (só letras ASCII minúsculas, dígitos e
/// hífens) e pelos últimos caracteres do identificador, que são aleatórios.
/// O sufixo torna o nome único e impede nomes reservados do Windows (`con`,
/// `nul`, `com1`…). A pasta não é renomeada quando o projeto muda de nome.
pub fn folder_name_for(name: &str, id: &str) -> String {
    let mut slug = String::new();
    for character in name.chars() {
        if slug.len() >= FOLDER_SLUG_MAX_CHARS {
            break;
        }
        match to_ascii_base(character) {
            Some(base) => slug.push(base),
            None => {
                if !slug.is_empty() && !slug.ends_with('-') {
                    slug.push('-');
                }
            }
        }
    }
    let slug = slug.trim_matches('-');
    let slug = if slug.is_empty() {
        FOLDER_SLUG_FALLBACK
    } else {
        slug
    };

    let id_characters: Vec<char> = id.chars().filter(char::is_ascii_alphanumeric).collect();
    let suffix: String = id_characters[id_characters.len().saturating_sub(FOLDER_SUFFIX_CHARS)..]
        .iter()
        .map(char::to_ascii_lowercase)
        .collect();

    format!("{slug}-{suffix}")
}

/// Confere se um nome de pasta lido do catálogo é um único componente de
/// caminho, sem separadores nem `..`. Protege contra um catálogo adulterado
/// que apontasse para fora de `library/`.
pub fn is_safe_folder_name(folder_name: &str) -> bool {
    !folder_name.is_empty()
        && folder_name.len() <= 100
        && folder_name != "."
        && folder_name != ".."
        && folder_name
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
}

/// Letra ASCII minúscula ou dígito equivalente, sem acento.
fn to_ascii_base(character: char) -> Option<char> {
    if character.is_ascii_alphanumeric() {
        return Some(character.to_ascii_lowercase());
    }
    let base = match character {
        'á' | 'à' | 'â' | 'ã' | 'ä' | 'å' | 'Á' | 'À' | 'Â' | 'Ã' | 'Ä' | 'Å' => 'a',
        'é' | 'è' | 'ê' | 'ë' | 'É' | 'È' | 'Ê' | 'Ë' => 'e',
        'í' | 'ì' | 'î' | 'ï' | 'Í' | 'Ì' | 'Î' | 'Ï' => 'i',
        'ó' | 'ò' | 'ô' | 'õ' | 'ö' | 'Ó' | 'Ò' | 'Ô' | 'Õ' | 'Ö' => 'o',
        'ú' | 'ù' | 'û' | 'ü' | 'Ú' | 'Ù' | 'Û' | 'Ü' => 'u',
        'ç' | 'Ç' => 'c',
        'ñ' | 'Ñ' => 'n',
        _ => return None,
    };
    Some(base)
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "0193a5b2-7c4d-7e8f-9a0b-1c2d3e4f5a6b";

    fn details(name: &str, description: &str, genre: &str) -> ProjectDetails {
        ProjectDetails {
            name: name.to_owned(),
            description: description.to_owned(),
            genre: genre.to_owned(),
        }
    }

    fn rejected_field(result: CoreResult<ProjectDetails>) -> &'static str {
        match result {
            Err(CoreError::Validation { field, .. }) => field,
            other => panic!("expected a validation error, got {other:?}"),
        }
    }

    #[test]
    fn details_are_trimmed() {
        let valid = details(
            "  A Saga do Vento  ",
            "  Uma história.\nEm duas linhas.  ",
            " Fantasia ",
        )
        .validated()
        .unwrap();

        assert_eq!(valid.name, "A Saga do Vento");
        assert_eq!(valid.description, "Uma história.\nEm duas linhas.");
        assert_eq!(valid.genre, "Fantasia");
    }

    #[test]
    fn name_is_required() {
        assert_eq!(rejected_field(details("", "", "").validated()), "name");
        assert_eq!(rejected_field(details("   ", "", "").validated()), "name");
    }

    #[test]
    fn limits_count_characters_not_bytes() {
        let at_limit = "ã".repeat(NAME_MAX_CHARS);
        assert!(details(&at_limit, "", "").validated().is_ok());

        let over_limit = "ã".repeat(NAME_MAX_CHARS + 1);
        assert_eq!(
            rejected_field(details(&over_limit, "", "").validated()),
            "name"
        );

        let long_genre = "g".repeat(GENRE_MAX_CHARS + 1);
        assert_eq!(
            rejected_field(details("Nome", "", &long_genre).validated()),
            "genre"
        );

        let long_description = "d".repeat(DESCRIPTION_MAX_CHARS + 1);
        assert_eq!(
            rejected_field(details("Nome", &long_description, "").validated()),
            "description"
        );
    }

    #[test]
    fn control_characters_are_rejected_except_line_breaks_in_the_description() {
        assert_eq!(
            rejected_field(details("Linha\nquebrada", "", "").validated()),
            "name"
        );
        assert_eq!(
            rejected_field(details("Nome", "", "a\u{0}b").validated()),
            "genre"
        );
        assert_eq!(
            rejected_field(details("Nome", "sino\u{7}", "").validated()),
            "description"
        );
        assert!(
            details("Nome", "linha 1\r\n\tlinha 2", "")
                .validated()
                .is_ok()
        );
    }

    #[test]
    fn folder_name_is_ascii_with_the_random_end_of_the_id() {
        assert_eq!(
            folder_name_for("A Saga do Vento", ID),
            "a-saga-do-vento-3e4f5a6b"
        );
        assert_eq!(
            folder_name_for("Coração de Ônix: Edição nº 2", ID),
            "coracao-de-onix-edicao-n-2-3e4f5a6b"
        );
    }

    #[test]
    fn folder_name_survives_names_without_usable_characters() {
        assert_eq!(folder_name_for("…", ID), "projeto-3e4f5a6b");
        assert_eq!(folder_name_for("日本語の題名", ID), "projeto-3e4f5a6b");
        assert_eq!(folder_name_for("../../etc", ID), "etc-3e4f5a6b");
    }

    #[test]
    fn folder_name_is_never_a_reserved_windows_name_and_has_bounded_length() {
        for reserved in ["CON", "nul", "COM1", "aux", "prn", "LPT9"] {
            let folder = folder_name_for(reserved, ID);
            assert_ne!(folder.to_ascii_lowercase(), reserved.to_ascii_lowercase());
            assert!(folder.ends_with("-3e4f5a6b"));
        }

        let long = folder_name_for(&"palavra ".repeat(40), ID);
        assert!(long.len() <= FOLDER_SLUG_MAX_CHARS + 1 + FOLDER_SUFFIX_CHARS);
        assert!(!long.contains("--"));
        assert!(is_safe_folder_name(&long));
    }

    #[test]
    fn generated_folder_names_are_always_safe() {
        for name in [
            "A Saga",
            "…",
            "a/b\\c",
            "  ",
            "C:\\Windows",
            "nome.com.pontos",
        ] {
            assert!(is_safe_folder_name(&folder_name_for(name, ID)), "{name}");
        }
    }

    #[test]
    fn unsafe_folder_names_are_recognized() {
        for unsafe_name in [
            "",
            ".",
            "..",
            "a/b",
            "a\\b",
            "../fora",
            "C:",
            "com espaço",
            "a.b",
        ] {
            assert!(!is_safe_folder_name(unsafe_name), "{unsafe_name}");
        }
        assert!(is_safe_folder_name("a-saga-do-vento-3e4f5a6b"));
    }
}
