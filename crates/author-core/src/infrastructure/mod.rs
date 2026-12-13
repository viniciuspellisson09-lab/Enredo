//! Implementações concretas: SQLite, arquivos e integrações.

pub(crate) mod ai_store;
pub mod arc_store;
pub mod asset_store;
pub mod backup_archive;
pub(crate) mod canon_store;
pub mod comment_store;
pub mod db;
pub mod file_store;
pub mod freellmapi;
pub mod manuscript_store;
pub mod map_store;
pub mod note_store;
pub mod plot_store;
pub mod project_catalog;
pub mod project_store;
pub mod providers;
pub(crate) mod publication_store;
pub mod relationship_store;
pub mod search_store;
pub mod settings_repository;
pub mod sheet_store;
pub mod tag_store;
pub mod timeline_check_store;
pub mod timeline_store;
pub mod version_store;
