//! Contrato com o editor da interface: o conteúdo que o editor produz com
//! todos os recursos (gerado e conferido por `src/modules/writing/extensions.test.ts`)
//! precisa ser aceito ao salvar, com a contagem esperada.

use author_core::domain::document::validate_content;
use serde_json::Value;

const ALL_FEATURES: &str = include_str!("fixtures/editor-all-features.json");

#[test]
fn content_from_the_editor_with_every_feature_is_accepted() {
    let content: Value = serde_json::from_str(ALL_FEATURES).unwrap();
    let valid = validate_content(&content).expect("o núcleo deve aceitar o formato do editor");

    // "—" sozinho não conta; "guarda-chuva" conta como uma palavra.
    assert_eq!(valid.word_count, 35);
    assert!(valid.char_count > 0);
    assert_eq!(valid.hash.len(), 64);
}
