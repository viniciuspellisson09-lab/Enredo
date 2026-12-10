//! Identificadores estáveis das entidades.

use uuid::Uuid;

/// Gera um identificador novo: UUIDv7 em texto.
///
/// O UUIDv7 começa pelo instante de criação, então identificadores gerados em
/// sequência ficam próximos nos índices do SQLite; o restante é aleatório.
pub fn new_id() -> String {
    Uuid::now_v7().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_are_unique_and_have_the_canonical_uuid_format() {
        let first = new_id();
        let second = new_id();

        assert_ne!(first, second);
        assert_eq!(first.len(), 36);
        assert_eq!(Uuid::parse_str(&first).unwrap().get_version_num(), 7);
    }
}
