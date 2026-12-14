use super::*;
use crate::domain::{
    asset::{ASSET_MAX_BYTES, AssetGroup},
    publication::PdfOutput,
};
use crate::infrastructure::file_store;
use author_print::PrintError;
use std::io::Read;

/// Prova opaca, vinculada à sessão e à seleção que originaram os bytes.
pub struct PdfProof {
    review_id: String,
    images: Vec<CheckedImage>,
    data: Vec<u8>,
    pub low_resolution: bool,
}

impl PdfProof {
    pub fn matches(&self, review_id: &str) -> bool {
        self.review_id == review_id
    }
    pub fn bytes(&self) -> &[u8] {
        &self.data
    }
}

pub(super) struct CheckedImage {
    id: String,
    name: String,
    path: PathBuf,
}

impl CheckedImage {
    async fn lookup(db: &mut SqliteConnection, id: &str, root: &Path) -> CoreResult<Self> {
        let record = file_store::find_asset(db, id)
            .await?
            .filter(|r| r.is_live_file() && r.summary.group == AssetGroup::Image)
            .ok_or(PrintError::Image)?;
        let name = record.file_name;
        let (hash, extension) = name.split_once('.').ok_or(PrintError::Image)?;
        if hash.len() != 64
            || !hash.bytes().all(|c| c.is_ascii_hexdigit())
            || !matches!(extension, "png" | "jpg" | "jpeg" | "webp")
        {
            return Err(PrintError::Image.into());
        }
        Ok(Self {
            id: id.into(),
            path: root.join(&name),
            name,
        })
    }

    fn read(&self) -> CoreResult<Vec<u8>> {
        let meta = fs::symlink_metadata(&self.path).map_err(|_| PrintError::Image)?;
        if !meta.is_file() || meta.len() > ASSET_MAX_BYTES {
            return Err(PrintError::Image.into());
        }
        let mut bytes = Vec::new();
        fs::File::open(&self.path)
            .map_err(|_| PrintError::Image)?
            .take(ASSET_MAX_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| PrintError::Image)?;
        if bytes.len() as u64 > ASSET_MAX_BYTES
            || format!("{:x}", Sha256::digest(&bytes)) != self.name[..64]
        {
            return Err(PrintError::Image.into());
        }
        Ok(bytes)
    }
    pub(super) async fn verify(&self, db: &mut SqliteConnection) -> CoreResult<()> {
        let current = file_store::find_asset(db, &self.id)
            .await?
            .ok_or(PrintError::Image)?;
        if !current.is_live_file() || current.file_name != self.name {
            return Err(CoreError::PublicationChanged);
        }
        self.read()?;
        Ok(())
    }
}

impl Library {
    pub async fn prepare_pdf(
        &self,
        id: &str,
        options: &PublicationOptions,
        review_id: &str,
        output: PdfOutput,
    ) -> CoreResult<PdfProof> {
        let assets = self
            .project_dir(&self.entry(id).await?)?
            .join(super::super::ASSETS_DIR);
        let (db, session) = {
            let open = self.open.lock().await;
            let project = active(&open, id)?;
            (project.database.clone(), project.review_session.clone())
        };
        let mut tx = db.pool().begin().await?;
        let edition = snapshot(&mut tx, &session, options).await?;
        if edition.review_id != review_id {
            return Err(CoreError::PublicationChanged);
        }
        let mut images = Vec::new();
        let cover = if output == PdfOutput::Interior {
            None
        } else {
            let mut cover = publication_store::find_edition(&mut tx, &options.book_id)
                .await?
                .and_then(|e| e.cover)
                .ok_or(PrintError::Size)?;
            let (w, h) = edition.layout.dimensions_mm();
            if cover.width != f32::from(w) || cover.height != f32::from(h) {
                return Err(PrintError::Size.into());
            }
            if output == PdfOutput::Front {
                cover.back = None;
                cover.measures = None;
            } else if cover.back.is_none() || options.chapters.is_some() {
                return Err(PrintError::Size.into());
            }
            for asset in cover.assets() {
                images.push(CheckedImage::lookup(&mut tx, asset, &assets).await?);
            }
            Some(cover)
        };
        tx.commit().await?;
        let scene_titles = options.scene_titles;
        let proof = tokio::task::spawn_blocking(move || -> CoreResult<_> {
            let preview = edition.txt(scene_titles)?;
            if !preview.can_export {
                return Err(CoreError::PublicationContent);
            }
            let (data, low_resolution) = if let Some(spec) = cover {
                let proof = author_print::render(&spec, preview.print.total_pages, |id| {
                    images
                        .iter()
                        .find(|img| img.id == id)
                        .and_then(|image| image.read().ok())
                })?;
                (proof.bytes, proof.low_resolution)
            } else {
                (preview.print.pdf()?, false)
            };
            Ok(PdfProof {
                data,
                review_id: preview.review_id,
                images,
                low_resolution,
            })
        })
        .await
        .map_err(|_| CoreError::PublicationContent)??;
        if active(&*self.open.lock().await, id)?.review_session != session {
            return Err(CoreError::PublicationChanged);
        }
        Ok(proof)
    }

    pub async fn export_pdf(
        &self,
        id: &str,
        options: &PublicationOptions,
        proof: &PdfProof,
        target: PublicationTarget,
        overwrite: bool,
        cancelled: impl Fn() -> bool,
    ) -> CoreResult<bool> {
        if (target.needs_confirmation() && !overwrite) || cancelled() {
            return Ok(false);
        }
        target.check(&self.library_dir, &self.backup_policy().await.dir)?;
        let prepared = Prepared {
            bytes: proof.bytes(),
            review_id: &proof.review_id,
            images: &proof.images,
            extension: "pdf",
        };
        self.publish(id, options, target, prepared, cancelled).await
    }
}
