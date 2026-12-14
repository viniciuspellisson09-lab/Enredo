//! Núcleo do Enredo: domínio, casos de uso e infraestrutura.
//!
//! Este crate não depende do Tauri. A casca (`src-tauri`) apenas adapta
//! comandos para os serviços definidos aqui.
//!
//! Camadas:
//! - [`domain`]: entidades, regras e contratos (traits). Não conhece SQL.
//! - [`application`]: casos de uso que orquestram o domínio.
//! - [`infrastructure`]: SQLite (SQLx), arquivos e demais integrações.

pub mod application;
pub mod domain;
pub mod error;
pub mod infrastructure;

mod core;

pub use crate::core::{AppCore, CoreConfig, DEFAULT_BACKUP_DIR, LIBRARY_DIR};
pub use crate::error::{CoreError, ErrorCode};
