//! Validação dos textos curtos que o autor digita (nomes, títulos, resumos).

use crate::error::{CoreError, CoreResult};

/// Devolve `value` sem os espaços das pontas, ou um erro de validação se
/// passar de `max_chars` ou tiver caracteres de controle. Quebras de linha e
/// tabulações só são aceitas com `multiline`.
pub fn validated_text(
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
