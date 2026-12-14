//! Capas do projeto e dos livros, e o progresso copiado para a Biblioteca.
//!
//! A imagem é lida do arquivo escolhido no seletor do sistema (a interface
//! nunca envia caminhos), conferida, guardada em `assets/` pelo hash e
//! registrada em `assets`. Capas que nada mais usa saem do banco e da pasta.

use std::path::Path;

use super::Library;
use crate::domain::cover::{COVER_MAX_BYTES, inspect, parse_cover_file_name};
use crate::domain::id::new_id;
use crate::domain::manuscript::Book;
use crate::domain::project::ProjectSummary;
use crate::domain::timestamp::now_iso_utc;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::asset_store;
use crate::infrastructure::db::Database;
use crate::infrastructure::manuscript_store;
use crate::infrastructure::project_catalog::{CatalogEntry, CatalogProgress};
use crate::infrastructure::project_store::ASSETS_DIR;

/// Uma imagem de capa para a interface mostrar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CoverBytes {
    pub mime: &'static str,
    pub bytes: Vec<u8>,
}

/// Lê o arquivo escolhido, recusando de saída o que passa do limite.
fn read_image(path: &Path) -> CoreResult<Vec<u8>> {
    let size = std::fs::metadata(path)
        .map_err(|source| CoreError::io(path, source))?
        .len();
    if size > COVER_MAX_BYTES {
        return Err(CoreError::Validation {
            field: "cover",
            reason: String::from("the image is larger than 10 MB"),
        });
    }
    std::fs::read(path).map_err(|source| CoreError::io(path, source))
}

pub(super) async fn read_progress(database: &Database) -> CoreResult<CatalogProgress> {
    let mut conn = database.pool().acquire().await?;
    let (cover_file, word_count, word_goal) = asset_store::project_progress(&mut conn).await?;
    Ok(CatalogProgress {
        cover_file,
        word_count,
        word_goal,
    })
}

/// O que a capa vai ocupar: o projeto inteiro ou um livro.
enum Target<'a> {
    Project,
    Book(&'a str),
}

impl Library {
    /// Copia para o catálogo a capa e o progresso do projeto. Uma falha não
    /// impede nada: a Biblioteca mostra o último valor conhecido.
    pub(super) async fn refresh_progress(&self, entry: CatalogEntry) -> CatalogEntry {
        let id = entry.id.clone();
        let progress = self
            .with_database(
                &entry,
                |database| async move { read_progress(&database).await },
            )
            .await;
        let saved = match progress {
            Ok(progress) => self.catalog.set_progress(&id, &progress).await,
            Err(error) => Err(error),
        };
        if let Err(error) = saved {
            tracing::warn!(project = %id, %error, "could not refresh the project progress");
        }
        self.catalog.get(&id).await.ok().flatten().unwrap_or(entry)
    }

    /// Grava a capa (`Some(caminho)`) ou a tira (`None`) e limpa as que
    /// ficaram sem uso.
    async fn change_cover(
        &self,
        project_id: &str,
        target: Target<'_>,
        image: Option<&Path>,
    ) -> CoreResult<()> {
        let entry = self.entry(project_id).await?;
        let assets_dir = self.project_dir(&entry)?.join(ASSETS_DIR);
        let cover = match image {
            Some(path) => {
                let bytes = read_image(path)?;
                let cover = inspect(&bytes)?;
                asset_store::write_cover_file(&assets_dir, &cover, &bytes)?;
                Some(cover)
            }
            None => None,
        };

        let unused = self
            .with_database(&entry, |database| async move {
                let mut tx = database.pool().begin().await?;
                let now = now_iso_utc();
                let asset_id = match &cover {
                    Some(cover) => {
                        Some(asset_store::cover_asset_id(&mut tx, &new_id(), cover, &now).await?)
                    }
                    None => None,
                };
                match target {
                    Target::Project => {
                        asset_store::set_project_cover(&mut tx, asset_id.as_deref(), &now).await?;
                    }
                    Target::Book(book_id) => {
                        if !asset_store::set_book_cover(&mut tx, book_id, asset_id.as_deref(), &now)
                            .await?
                        {
                            return Err(CoreError::not_found("book", book_id));
                        }
                    }
                }
                let unused = asset_store::remove_unused_assets(&mut tx).await?;
                tx.commit().await?;
                Ok(unused)
            })
            .await?;

        // Só depois do commit: o banco já não aponta para esses arquivos.
        for file_name in unused {
            if parse_cover_file_name(&file_name).is_some() {
                let path = assets_dir.join(&file_name);
                if let Err(error) = std::fs::remove_file(&path)
                    && error.kind() != std::io::ErrorKind::NotFound
                {
                    tracing::warn!(file = %path.display(), %error, "could not remove an unused cover");
                }
            }
        }
        Ok(())
    }

    /// Define a capa do projeto a partir de um arquivo escolhido pelo autor.
    pub async fn set_project_cover(&self, id: &str, image: &Path) -> CoreResult<ProjectSummary> {
        self.change_cover(id, Target::Project, Some(image)).await?;
        let entry = self.entry(id).await?;
        Ok(self.summary(self.refresh_progress(entry).await))
    }

    pub async fn remove_project_cover(&self, id: &str) -> CoreResult<ProjectSummary> {
        self.change_cover(id, Target::Project, None).await?;
        let entry = self.entry(id).await?;
        Ok(self.summary(self.refresh_progress(entry).await))
    }

    /// Define (`Some`) ou tira (`None`) a capa de um livro.
    pub async fn set_book_cover(
        &self,
        project_id: &str,
        book_id: &str,
        image: Option<&Path>,
    ) -> CoreResult<Book> {
        self.change_cover(project_id, Target::Book(book_id), image)
            .await?;
        let entry = self.entry(project_id).await?;
        let book_id = book_id.to_owned();
        self.with_database(&entry, |database| async move {
            let mut conn = database.pool().acquire().await?;
            manuscript_store::find_book(&mut conn, &book_id)
                .await?
                .map(|record| record.book)
                .ok_or_else(|| CoreError::not_found("book", book_id))
        })
        .await
    }

    /// A imagem de uma capa do projeto, pelo nome que o núcleo devolveu.
    pub async fn cover(&self, project_id: &str, file_name: &str) -> CoreResult<CoverBytes> {
        let format = parse_cover_file_name(file_name)
            .ok_or_else(|| CoreError::not_found("cover", file_name))?;
        let entry = self.entry(project_id).await?;
        let path = self.project_dir(&entry)?.join(ASSETS_DIR).join(file_name);
        let bytes = match std::fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Err(CoreError::not_found("cover", file_name));
            }
            Err(error) => return Err(CoreError::io(&path, error)),
        };
        Ok(CoverBytes {
            mime: format.mime(),
            bytes,
        })
    }
}
