//! O seletor nativo é a única origem do caminho. O navegador nunca envia o texto
//! que será gravado. Reunimos novamente a edição e validamos a sessão no fim.
use super::{Library, OpenProject};
mod print;
use crate::application::manuscript::{in_reading_order, live_book};
use crate::domain::document::{SCHEMA_VERSION, content_hash, validate_content};
use crate::domain::manuscript::NodeKind;
use crate::domain::publication::{
    Edition, PublicationEdition, PublicationEditionInput, PublicationOptions, PublicationPreview,
    PublicationSection, Section, has_prose, validate_element_list,
};
use crate::domain::timestamp::now_iso_utc;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::{manuscript_store as store, publication_store};
pub use print::PublicationProof;
use sha2::{Digest, Sha256};
use sqlx::SqliteConnection;
use std::collections::HashMap;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

fn active<'a>(open: &'a Option<OpenProject>, id: &str) -> CoreResult<&'a OpenProject> {
    open.as_ref()
        .filter(|p| p.id == id)
        .ok_or(CoreError::PublicationChanged)
}

async fn snapshot(
    conn: &mut SqliteConnection,
    session: &str,
    options: &PublicationOptions,
) -> CoreResult<Edition> {
    let book = live_book(conn, &options.book_id).await?;
    let raw = store::live_nodes_of_book(conn, &book.id).await?;
    let count = raw.len();
    let nodes = in_reading_order(raw);
    if nodes.len() != count {
        return Err(CoreError::PublicationContent);
    }
    let parents: HashMap<_, _> = nodes.iter().map(|n| (n.id.as_str(), n.kind)).collect();
    let chapters: Vec<_> = nodes
        .iter()
        .filter(|n| n.kind == NodeKind::Chapter)
        .map(|n| n.id.as_str())
        .collect();
    let range = if let Some(selection) = &options.chapters {
        let index = |id: &str| {
            chapters
                .iter()
                .position(|&c| c == id)
                .ok_or(CoreError::PublicationChanged)
        };
        let from = index(&selection.first)?;
        let to = index(&selection.last)?;
        if from > to {
            return Err(CoreError::PublicationChanged);
        }
        Some(from..=to)
    } else {
        None
    };
    let omitted = range
        .as_ref()
        .map_or(0, |r| chapters.len() - r.clone().count());
    let saved = publication_store::find_edition(conn, &book.id)
        .await?
        .unwrap_or_else(|| PublicationEdition::default_for(book.id.clone()));
    let opening = match &options.opening {
        Some(list) => {
            validate_element_list(list, true)?;
            list.clone()
        }
        None if range.is_none() => saved.opening.clone(),
        None => Vec::new(),
    };
    let closing = match &options.closing {
        Some(list) => {
            validate_element_list(list, false)?;
            list.clone()
        }
        None if range.is_none() => saved.closing.clone(),
        None => Vec::new(),
    };
    let mut digest = Sha256::new();
    serde_json::to_writer(
        &mut digest,
        &(
            session,
            options,
            &book.title,
            &book.subtitle,
            saved.schema_version,
            saved.template,
            &saved.author,
            &saved.cover_asset_id,
            &saved.cover,
            saved.scene_titles,
            &saved.texts,
            &saved.layout,
            &opening,
            &closing,
        ),
    )
    .map_err(|_| CoreError::PublicationContent)?;
    let mut selected = range.is_none();
    let mut index = 0;
    let mut sections = Vec::new();
    let mut words = 0_u32;
    for node in &nodes {
        let parent = node
            .parent_id
            .as_deref()
            .and_then(|id| parents.get(id))
            .copied();
        if !node.kind.can_be_inside(parent) {
            return Err(CoreError::PublicationContent);
        }
        // Incluímos a ordem completa na assinatura para rejeitar intervalos deslocados.
        serde_json::to_writer(
            &mut digest,
            &(
                &node.id,
                &node.parent_id,
                node.kind,
                &node.title,
                node.position,
            ),
        )
        .map_err(|_| CoreError::PublicationContent)?;
        if node.kind == NodeKind::Part {
            selected = range.is_none();
        }
        if node.kind == NodeKind::Chapter {
            selected = range.as_ref().is_none_or(|r| r.contains(&index));
            index += 1;
        }
        if !selected {
            continue;
        }
        let mut document = None;
        // Ler também o texto próprio de um pai, se presente num projeto antigo.
        if let Some(record) = store::find_document(conn, &node.id).await? {
            if record.schema_version != SCHEMA_VERSION
                || content_hash(&record.content) != record.content_hash
            {
                return Err(CoreError::PublicationContent);
            }
            serde_json::to_writer(
                &mut digest,
                &(record.id, record.revision, record.content_hash),
            )
            .map_err(|_| CoreError::PublicationContent)?;
            let mut doc: serde_json::Value =
                serde_json::from_str(&record.content).map_err(|_| CoreError::PublicationContent)?;
            let checked = validate_content(&doc).map_err(|_| CoreError::PublicationContent)?;
            words = words.saturating_add(checked.word_count);
            strip_comments(&mut doc);
            document = Some(doc);
        }
        sections.push(Section {
            in_part: range.is_none() && parent == Some(NodeKind::Part),
            item: PublicationSection {
                id: node.id.clone(),
                kind: node.kind,
                title: node.title.clone(),
                empty: !document.as_ref().is_some_and(has_prose),
            },
            document,
        });
    }
    Ok(Edition {
        book_title: book.title,
        book_subtitle: book.subtitle,
        author: saved.author,
        texts: saved.texts,
        opening,
        closing,
        layout: saved.layout,
        sections,
        omitted: omitted as u32,
        words,
        review_id: format!("{:x}", digest.finalize()),
    })
}

fn strip_comments(value: &mut serde_json::Value) {
    if let Some(marks) = value.get_mut("marks").and_then(|m| m.as_array_mut()) {
        marks.retain(|m| m["type"] != "comment");
    }
    if let Some(nodes) = value.get_mut("content").and_then(|v| v.as_array_mut()) {
        for node in nodes {
            strip_comments(node);
        }
    }
}

struct Prepared<'a> {
    bytes: &'a [u8],
    review_id: &'a str,
    images: &'a [print::CheckedImage],
    extension: &'static str,
}

#[derive(Debug)]
pub struct PublicationTarget {
    path: PathBuf,
    existing: Option<FileState>,
}

#[derive(Debug, PartialEq)]
struct FileState {
    modified: SystemTime,
    sha256: [u8; 32],
}

fn existing(path: &Path) -> CoreResult<Option<FileState>> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() && !meta.permissions().readonly() => {
            // Mesmo tamanho e mesma data não bastam para reconhecer uma edição.
            let mut source = fs::File::open(path).map_err(|_| CoreError::PublicationDestination)?;
            let mut digest = Sha256::new();
            io::copy(&mut source, &mut digest).map_err(|_| CoreError::PublicationDestination)?;
            Ok(Some(FileState {
                modified: meta
                    .modified()
                    .map_err(|_| CoreError::PublicationDestination)?,
                sha256: digest.finalize().into(),
            }))
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        _ => Err(CoreError::PublicationDestination),
    }
}

impl PublicationTarget {
    pub fn selected(path: &Path) -> CoreResult<Self> {
        Self::with_extension(path, "txt")
    }
    pub fn selected_pdf(path: &Path) -> CoreResult<Self> {
        Self::with_extension(path, "pdf")
    }
    pub fn selected_epub(path: &Path) -> CoreResult<Self> {
        Self::with_extension(path, "epub")
    }
    pub fn selected_docx(path: &Path) -> CoreResult<Self> {
        Self::with_extension(path, "docx")
    }
    fn with_extension(path: &Path, extension: &str) -> CoreResult<Self> {
        let invalid = CoreError::PublicationDestination;
        let name = path.file_name().and_then(|v| v.to_str()).ok_or(invalid)?;
        if !path.is_absolute()
            || name.contains([':', '/', '\\'])
            || !path
                .extension()
                .is_some_and(|e| e.eq_ignore_ascii_case(extension))
        {
            return Err(CoreError::PublicationDestination);
        }
        let parent = path
            .parent()
            .ok_or(CoreError::PublicationDestination)?
            .canonicalize()
            .map_err(|_| CoreError::PublicationDestination)?;
        let path = parent.join(name);
        Ok(Self {
            existing: existing(&path)?,
            path,
        })
    }
    pub fn needs_confirmation(&self) -> bool {
        self.existing.is_some()
    }
    fn check(&self, library: &Path, backups: &Path) -> CoreResult<()> {
        for root in [library, backups] {
            match root.canonicalize() {
                Ok(dir) if self.path.starts_with(&dir) => {
                    return Err(CoreError::PublicationDestination);
                }
                Ok(_) => (),
                Err(err) if err.kind() == io::ErrorKind::NotFound => (),
                Err(_) => return Err(CoreError::PublicationDestination),
            }
        }
        if existing(&self.path)? != self.existing {
            return Err(CoreError::PublicationDestination);
        }
        Ok(())
    }
}

impl Library {
    pub async fn publication_edition(
        &self,
        id: &str,
        book_id: &str,
    ) -> CoreResult<PublicationEdition> {
        let db = {
            let open = self.open.lock().await;
            active(&open, id)?.database.clone()
        };
        let mut tx = db.pool().begin().await?;
        let book = live_book(&mut tx, book_id).await?;
        let edition = publication_store::find_edition(&mut tx, &book.id)
            .await?
            .unwrap_or_else(|| PublicationEdition::default_for(book.id));
        Ok(edition)
    }

    pub async fn save_publication_edition(
        &self,
        id: &str,
        book_id: &str,
        input: PublicationEditionInput,
    ) -> CoreResult<PublicationEdition> {
        let db = {
            let open = self.open.lock().await;
            active(&open, id)?.database.clone()
        };
        let mut tx = db.pool().begin_with("BEGIN IMMEDIATE").await?;
        let book = live_book(&mut tx, book_id).await?;
        let saved =
            publication_store::save_edition(&mut tx, &book.id, input, &now_iso_utc()).await?;
        tx.commit().await?;
        Ok(saved)
    }

    pub async fn publication_preview(
        &self,
        id: &str,
        options: &PublicationOptions,
    ) -> CoreResult<PublicationPreview> {
        let (db, session) = {
            let open = self.open.lock().await;
            let project = active(&open, id)?;
            (project.database.clone(), project.review_session.clone())
        };
        let edition = {
            let mut tx = db.pool().begin().await?;
            snapshot(&mut tx, &session, options).await?
        };
        let titles = options.scene_titles;
        let preview = tokio::task::spawn_blocking(move || edition.txt(titles))
            .await
            .map_err(|_| CoreError::PublicationContent)??;
        if active(&*self.open.lock().await, id)?.review_session != session {
            return Err(CoreError::PublicationChanged);
        }
        Ok(preview)
    }

    /// Cancelar antes da publicação remove automaticamente o arquivo temporário.
    pub async fn export_txt(
        &self,
        id: &str,
        options: &PublicationOptions,
        review_id: &str,
        target: PublicationTarget,
        overwrite: bool,
        cancelled: impl Fn() -> bool,
    ) -> CoreResult<bool> {
        if target.needs_confirmation() && !overwrite || cancelled() {
            return Ok(false);
        }
        target.check(&self.library_dir, &self.backup_policy().await.dir)?;
        let preview = self.publication_preview(id, options).await?;
        if preview.review_id != review_id {
            return Err(CoreError::PublicationChanged);
        }
        if !preview.can_export {
            return Err(CoreError::PublicationContent);
        }
        let proof = Prepared {
            bytes: preview.text.as_bytes(),
            review_id,
            images: &[],
            extension: "txt",
        };
        self.publish(id, options, target, proof, cancelled).await
    }

    async fn publish(
        &self,
        id: &str,
        options: &PublicationOptions,
        target: PublicationTarget,
        proof: Prepared<'_>,
        cancelled: impl Fn() -> bool,
    ) -> CoreResult<bool> {
        if !target
            .path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case(proof.extension))
        {
            return Err(CoreError::PublicationDestination);
        }
        let parent = target
            .path
            .parent()
            .ok_or(CoreError::PublicationDestination)?;
        let io_error = |e| CoreError::io(&target.path, e);
        let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(io_error)?;
        for bytes in proof.bytes.chunks(65536) {
            if cancelled() {
                return Ok(false);
            }
            temp.write_all(bytes).map_err(io_error)?;
        }
        temp.as_file().sync_all().map_err(io_error)?;
        if temp.as_file().metadata().map_err(io_error)?.len() != proof.bytes.len() as u64 {
            return Err(CoreError::PublicationContent);
        }

        // A trava da sessão impede troca de projeto. A transação impede alterações
        // do manuscrito entre a última conferência e a renomeação no mesmo volume.
        let open = self.open.lock().await;
        let project = active(&open, id)?;
        let mut tx = project
            .database
            .pool()
            .begin_with("BEGIN IMMEDIATE")
            .await?;
        if snapshot(&mut tx, &project.review_session, options)
            .await?
            .review_id
            != proof.review_id
        {
            return Err(CoreError::PublicationChanged);
        }
        for image in proof.images {
            image.verify(&mut tx).await?;
        }
        let backups = self.backup_policy.lock().await;
        if cancelled() {
            return Ok(false);
        }
        target.check(&self.library_dir, &backups.dir)?;
        if cancelled() {
            return Ok(false);
        }
        if target.needs_confirmation() {
            temp.persist(&target.path)
        } else {
            temp.persist_noclobber(&target.path)
        }
        .map_err(|e| io_error(e.error))?;
        Ok(true)
    }
}
