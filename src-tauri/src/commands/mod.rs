//! Comandos expostos à interface. São adaptadores finos: recebem dados já
//! tipados, delegam ao núcleo e convertem erros para o contrato da interface.

pub mod ai;
pub mod app;
pub mod backup;
pub mod covers;
pub mod diagnostics;
pub mod files;
pub mod history;
pub mod library;
pub mod manuscript;
pub mod notes;
pub mod plot;
pub mod publication;
pub mod relationships;
pub mod search;
pub mod settings;
pub mod sheet_models;
pub mod sheets;
pub mod timeline;
