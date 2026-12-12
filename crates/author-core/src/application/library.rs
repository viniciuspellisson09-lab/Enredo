//! Biblioteca: os projetos do autor, suas pastas e o catálogo.
//!
//! Cada projeto vive em uma pasta própria dentro de `library/`, com o seu
//! `project.db`. O `project_meta` de cada banco é a fonte da verdade; o
//! catálogo em `app.db` é um índice, mantido em dia a cada operação e
//! reconstruído por [`Library::reconcile`] a partir das pastas.
//!
//! Projetos são independentes: nenhuma operação sobre um projeto lê ou
//! altera a pasta de outro.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use time::{OffsetDateTime, UtcOffset};
use tokio::sync::Mutex;

use crate::application::files::Files;
use crate::application::manuscript::Manuscript;
use crate::application::notes::Notes;
use crate::application::plot::Plot;
use crate::application::project_search::ProjectSearch;
use crate::application::sheets::Sheets;
use crate::domain::id::new_id;
use crate::domain::project::{
    ProjectDetails, ProjectSummary, folder_name_for, is_safe_folder_name, validated_name,
};
use crate::domain::session::PreviousSession;
use crate::domain::timestamp::now_iso_utc;
use crate::error::{CoreError, CoreResult};
use crate::infrastructure::db::Database;
use crate::infrastructure::project_catalog::{CatalogEntry, CatalogProgress, ProjectCatalog};
use crate::infrastructure::project_store::{self, ASSETS_DIR, PROJECT_DATABASE_FILE, ProjectMeta};
use crate::infrastructure::version_store;

/// O que [`Library::reconcile`] encontrou ao comparar o catálogo com o disco.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ReconcileReport {
    /// Pastas de projeto que não estavam no catálogo e foram registradas.
    pub registered: usize,
    /// Projetos cuja pasta mudou de nome e foram reapontados.
    pub relocated: usize,
    /// Projetos cujos dados no catálogo estavam diferentes dos do projeto.
    pub refreshed: usize,
    /// Pastas ignoradas (banco ilegível, sem metadados ou identificador repetido).
    pub skipped: Vec<String>,
}

struct OpenProject {
    id: String,
    database: Arc<Database>,
    /// Pasta do projeto.
    dir: PathBuf,
    /// Quando o projeto foi aberto nesta sessão.
    started: OffsetDateTime,
    /// A sessão anterior deste projeto, se ela não terminou normalmente e
    /// o autor ainda não dispensou o aviso.
    previous_session: Option<PreviousSession>,
}

/// Onde e como os backups são feitos. Vem das preferências.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BackupPolicy {
    pub dir: PathBuf,
    pub auto_enabled: bool,
    pub keep: u32,
    /// Fuso do computador, para o nome dos arquivos.
    pub utc_offset: UtcOffset,
}

pub struct Library {
    catalog: ProjectCatalog,
    library_dir: PathBuf,
    /// O projeto aberto no momento. Só um por vez.
    open: Mutex<Option<OpenProject>>,
    backup_policy: Mutex<BackupPolicy>,
    /// Arquivos de backup já conferidos, à espera da confirmação para
    /// restaurar. A interface só conhece o token, nunca o caminho.
    pending_restores: Mutex<HashMap<String, PathBuf>>,
}

impl Library {
    pub fn new(
        catalog: ProjectCatalog,
        library_dir: PathBuf,
        backup_policy: BackupPolicy,
    ) -> CoreResult<Self> {
        std::fs::create_dir_all(&library_dir)
            .map_err(|source| CoreError::io(&library_dir, source))?;
        Ok(Self {
            catalog,
            library_dir,
            open: Mutex::new(None),
            backup_policy: Mutex::new(backup_policy),
            pending_restores: Mutex::new(HashMap::new()),
        })
    }

    pub fn library_dir(&self) -> &Path {
        &self.library_dir
    }

    /// Todos os projetos do catálogo, com a indicação dos que não foram
    /// encontrados no disco.
    pub async fn list(&self) -> CoreResult<Vec<ProjectSummary>> {
        let entries = self.catalog.list().await?;
        Ok(entries
            .into_iter()
            .map(|entry| self.summary(entry))
            .collect())
    }

    /// Cria a pasta e o banco de um projeto novo e o registra no catálogo.
    pub async fn create(&self, details: ProjectDetails) -> CoreResult<ProjectSummary> {
        let details = details.validated()?;
        let now = now_iso_utc();
        let id = new_id();
        let folder_name = folder_name_for(&details.name, &id);
        let project_dir = self.library_dir.join(&folder_name);

        // `create_dir` falha se a pasta já existir: nunca reutiliza uma pasta alheia.
        std::fs::create_dir(&project_dir).map_err(|source| CoreError::io(&project_dir, source))?;

        let meta = ProjectMeta {
            id,
            name: details.name,
            description: details.description,
            genre: details.genre,
            created_at: now.clone(),
            updated_at: now,
            archived_at: None,
        };
        let entry = entry_from_meta(&meta, folder_name, None);

        let created = async {
            let database = project_store::open(&project_dir).await?;
            let inserted = project_store::insert_meta(&database, &meta).await;
            database.close().await;
            inserted?;
            self.catalog.insert(&entry).await
        }
        .await;

        if let Err(error) = created {
            discard_new_project_dir(&project_dir);
            return Err(error);
        }
        tracing::info!(project = %entry.id, folder = %entry.folder_name, "project created");
        Ok(self.summary(entry))
    }

    /// Altera nome, descrição e gênero. A pasta do projeto não muda de nome.
    pub async fn update(&self, id: &str, details: ProjectDetails) -> CoreResult<ProjectSummary> {
        let details = details.validated()?;
        let entry = self.entry(id).await?;
        let now = now_iso_utc();

        let meta = self
            .with_database(&entry, |database| async move {
                project_store::update_details(
                    &database,
                    &details.name,
                    &details.description,
                    &details.genre,
                    &now,
                )
                .await?;
                project_store::read_meta(&database).await
            })
            .await?;
        self.synced(entry_from_meta(
            &meta,
            entry.folder_name,
            entry.last_opened_at,
        ))
        .await
    }

    /// Arquiva ou desarquiva um projeto. Arquivar não apaga nada.
    pub async fn set_archived(&self, id: &str, archived: bool) -> CoreResult<ProjectSummary> {
        let entry = self.entry(id).await?;
        let now = now_iso_utc();
        // Mantém a data original quando o projeto já está no estado pedido.
        let archived_at = match (archived, &entry.archived_at) {
            (true, Some(existing)) => Some(existing.clone()),
            (true, None) => Some(now.clone()),
            (false, _) => None,
        };

        let meta = self
            .with_database(&entry, |database| async move {
                project_store::set_archived(&database, archived_at.as_deref(), &now).await?;
                project_store::read_meta(&database).await
            })
            .await?;
        self.synced(entry_from_meta(
            &meta,
            entry.folder_name,
            entry.last_opened_at,
        ))
        .await
    }

    /// Cria um projeto novo e independente com o conteúdo de outro.
    pub async fn duplicate(&self, id: &str, name: &str) -> CoreResult<ProjectSummary> {
        let name = validated_name(name)?;
        let source = self.entry(id).await?;
        let source_dir = self.project_dir(&source)?;
        let now = now_iso_utc();
        let new_id = new_id();
        let folder_name = folder_name_for(&name, &new_id);
        let target_dir = self.library_dir.join(&folder_name);

        std::fs::create_dir(&target_dir).map_err(|error| CoreError::io(&target_dir, error))?;

        let copied = async {
            let target_database = target_dir.join(PROJECT_DATABASE_FILE);
            self.with_database(&source, |database| async move {
                project_store::copy_database(&database, &target_database).await
            })
            .await?;

            let source_assets = source_dir.join(ASSETS_DIR);
            if source_assets.is_dir() {
                project_store::copy_dir(&source_assets, &target_dir.join(ASSETS_DIR))?;
            }

            let database = project_store::open(&target_dir).await?;
            let renamed = async {
                project_store::assign_new_identity(&database, &new_id, &name, &now).await?;
                project_store::read_meta(&database).await
            }
            .await;
            database.close().await;
            let entry = entry_from_meta(&renamed?, folder_name, None);
            self.catalog.insert(&entry).await?;
            Ok(entry)
        }
        .await;

        match copied {
            Ok(entry) => {
                tracing::info!(source = %source.id, copy = %entry.id, "project duplicated");
                Ok(self.summary(self.refresh_progress(entry).await))
            }
            Err(error) => {
                discard_new_project_dir(&target_dir);
                Err(error)
            }
        }
    }

    /// Abre um projeto: aplica migrações pendentes, registra o acesso e o
    /// mantém como o projeto em uso. Abrir o projeto já aberto não faz nada.
    pub async fn open(&self, id: &str) -> CoreResult<ProjectSummary> {
        let entry = self.entry(id).await?;
        let database = self.ensure_open(&entry).await?;
        let meta = project_store::read_meta(&database).await?;

        // A conferência só lê. Um problema é registrado, e o projeto abre
        // mesmo assim: o autor precisa alcançar o texto para poder corrigir.
        match Manuscript::new(Arc::clone(&database))
            .check_structure()
            .await
        {
            Ok(problems) if problems.is_empty() => {}
            Ok(problems) => tracing::warn!(
                project = %entry.id,
                problems = problems.len(),
                "manuscript structure has problems"
            ),
            Err(error) => {
                tracing::error!(project = %entry.id, %error, "could not check the manuscript structure")
            }
        }
        if let Err(error) = Manuscript::new(Arc::clone(&database))
            .prune_all_versions()
            .await
        {
            tracing::error!(project = %entry.id, %error, "could not prune the version history");
        }

        let now = now_iso_utc();
        self.catalog.set_last_opened(&entry.id, &now).await?;
        self.synced(entry_from_meta(&meta, entry.folder_name, Some(now)))
            .await
    }

    /// Livros e estrutura do projeto `id`. Se ele ainda não é o projeto em
    /// uso, é aberto (e o anterior, fechado): assim as operações de conteúdo
    /// não dependem de a interface ter aberto o projeto antes.
    pub async fn manuscript(&self, id: &str) -> CoreResult<Manuscript> {
        let entry = self.entry(id).await?;
        let utc_offset = self.backup_policy().await.utc_offset;
        Ok(Manuscript::new(self.ensure_open(&entry).await?).with_utc_offset(utc_offset))
    }

    /// Fichas de personagens e do universo do projeto `id` (abre o projeto
    /// se preciso, como [`Library::manuscript`]).
    pub async fn sheets(&self, id: &str) -> CoreResult<Sheets> {
        let entry = self.entry(id).await?;
        Ok(Sheets::new(self.ensure_open(&entry).await?))
    }

    /// Notas do projeto `id` (abre o projeto se preciso).
    pub async fn notes(&self, id: &str) -> CoreResult<Notes> {
        let entry = self.entry(id).await?;
        Ok(Notes::new(self.ensure_open(&entry).await?))
    }

    /// Planejamento narrativo do projeto `id` (abre o projeto se preciso).
    pub async fn plot(&self, id: &str) -> CoreResult<Plot> {
        let entry = self.entry(id).await?;
        Ok(Plot::new(self.ensure_open(&entry).await?))
    }

    /// Pesquisa interna do projeto `id` (abre o projeto se preciso).
    pub async fn search(&self, id: &str) -> CoreResult<ProjectSearch> {
        let entry = self.entry(id).await?;
        Ok(ProjectSearch::new(self.ensure_open(&entry).await?))
    }

    /// Acervo de arquivos do projeto `id` (abre o projeto se preciso).
    pub async fn files(&self, id: &str) -> CoreResult<Files> {
        let entry = self.entry(id).await?;
        let assets_dir = self.project_dir(&entry)?.join(ASSETS_DIR);
        Ok(Files::new(self.ensure_open(&entry).await?, assets_dir))
    }

    /// Devolve o banco do projeto, abrindo-o se preciso. Só um projeto fica
    /// aberto por vez.
    async fn ensure_open(&self, entry: &CatalogEntry) -> CoreResult<Arc<Database>> {
        let project_dir = self.project_dir(entry)?;
        let mut open = self.open.lock().await;

        if let Some(current) = open.as_ref().filter(|current| current.id == entry.id) {
            return Ok(Arc::clone(&current.database));
        }
        if let Some(previous) = open.take() {
            self.finish(previous, true).await;
        }

        let database = Arc::new(project_store::open(&project_dir).await?);
        let meta = match project_store::read_meta(&database).await {
            Ok(meta) => meta,
            Err(error) => {
                database.close().await;
                return Err(error);
            }
        };
        if meta.id != entry.id {
            // A pasta passou a conter outro projeto: não tratar um pelo outro.
            database.close().await;
            return Err(CoreError::not_found("project", entry.id.clone()));
        }
        let previous_session = start_session(&entry.id, &database).await;
        backup::remove_stale_snapshots(&project_dir);
        *open = Some(OpenProject {
            id: entry.id.clone(),
            database: Arc::clone(&database),
            dir: project_dir,
            started: OffsetDateTime::now_utc(),
            previous_session,
        });
        Ok(database)
    }

    /// Fecha o projeto em uso, se houver, encerrando a sessão normalmente.
    /// O aplicativo vai fechar e o texto já foi salvo: a sessão do projeto
    /// aberto termina agora, antes das versões finais e do backup. Assim, um
    /// processo encerrado à força logo depois de a janela fechar não deixa o
    /// aviso de sessão interrompida. O fechamento completo vem em seguida.
    pub async fn prepare_exit(&self) {
        if let Some(open) = self.open.lock().await.as_ref()
            && let Err(error) = end_session(&open.database).await
        {
            tracing::error!(project = %open.id, %error, "could not mark the session as ended");
        }
    }

    pub async fn close_project(&self) {
        let open = self.open.lock().await.take();
        if let Some(open) = open {
            self.finish(open, true).await;
        }
    }

    /// Encerra a sessão de um projeto normalmente: versões finais dos textos
    /// alterados, backup automático (se ligado e houve mudança), marca de
    /// sessão retirada e banco fechado. Nada aqui impede o fechamento: as
    /// falhas vão para o log.
    async fn finish(&self, open: OpenProject, auto_backup: bool) {
        if let Err(error) = Manuscript::new(Arc::clone(&open.database))
            .close_all_documents()
            .await
        {
            tracing::error!(project = %open.id, %error, "could not create the closing versions");
        }
        // A sessão termina antes do backup: o texto já está todo gravado, e
        // um processo encerrado durante o backup não deve gerar o aviso de
        // sessão interrompida.
        if let Err(error) = end_session(&open.database).await {
            tracing::error!(project = %open.id, %error, "could not mark the session as ended");
        }
        // O progresso da Biblioteca vem depois do fim da sessão, pelo mesmo motivo.
        match covers::read_progress(&open.database).await {
            Ok(progress) => {
                if let Err(error) = self.catalog.set_progress(&open.id, &progress).await {
                    tracing::warn!(project = %open.id, %error, "could not save the project progress");
                }
            }
            Err(error) => {
                tracing::warn!(project = %open.id, %error, "could not read the project progress")
            }
        }
        if auto_backup {
            self.auto_backup_on_close(&open).await;
        }
        open.database.close().await;
    }

    /// A sessão anterior do projeto `id`, se ela não terminou normalmente e
    /// teve textos salvos. Abre o projeto, se preciso.
    pub async fn previous_session(&self, id: &str) -> CoreResult<Option<PreviousSession>> {
        let entry = self.entry(id).await?;
        self.ensure_open(&entry).await?;
        Ok(self
            .open
            .lock()
            .await
            .as_ref()
            .filter(|open| open.id == entry.id)
            .and_then(|open| open.previous_session.clone()))
    }

    /// O autor viu o aviso: ele não aparece mais nesta sessão.
    pub async fn dismiss_previous_session(&self, id: &str) -> CoreResult<()> {
        let entry = self.entry(id).await?;
        if let Some(open) = self
            .open
            .lock()
            .await
            .as_mut()
            .filter(|open| open.id == entry.id)
        {
            open.previous_session = None;
        }
        Ok(())
    }

    /// Identificador do projeto em uso.
    pub async fn open_project_id(&self) -> Option<String> {
        self.open.lock().await.as_ref().map(|open| open.id.clone())
    }

    /// O pedido de fontes só vale para a sessão que já está aberta.
    pub async fn ai_context(
        &self,
        id: &str,
        request: &crate::domain::ai_context::ContextRequest,
    ) -> CoreResult<crate::domain::ai_context::ContextReview> {
        let database = self
            .open
            .lock()
            .await
            .as_ref()
            .filter(|project| project.id == id)
            .map(|project| Arc::clone(&project.database))
            .ok_or_else(|| CoreError::not_found("project", id))?;
        let review = ProjectSearch::new(Arc::clone(&database))
            .context(request)
            .await?;
        if !self
            .open
            .lock()
            .await
            .as_ref()
            .is_some_and(|project| Arc::ptr_eq(&project.database, &database))
        {
            return Err(CoreError::not_found("project", id));
        }
        Ok(review)
    }

    /// Tira do catálogo um projeto cuja pasta não existe mais. Não apaga
    /// arquivos; um projeto disponível não pode ser removido por aqui.
    pub async fn forget_missing(&self, id: &str) -> CoreResult<()> {
        let entry = self.entry(id).await?;
        if self.is_available(&entry) {
            return Err(CoreError::Validation {
                field: "id",
                reason: String::from("the project folder still exists"),
            });
        }
        self.catalog.remove(&entry.id).await?;
        tracing::info!(project = %entry.id, folder = %entry.folder_name, "missing project forgotten");
        Ok(())
    }

    /// Compara o catálogo com as pastas em `library/` e o corrige: registra
    /// projetos desconhecidos, acompanha pastas renomeadas e atualiza dados
    /// divergentes. Nunca altera nem apaga pastas de projeto.
    pub async fn reconcile(&self) -> CoreResult<ReconcileReport> {
        let mut report = ReconcileReport::default();
        let mut known: HashMap<String, CatalogEntry> = self
            .catalog
            .list()
            .await?
            .into_iter()
            .map(|entry| (entry.id.clone(), entry))
            .collect();

        for folder_name in self.project_folders()? {
            let project_dir = self.library_dir.join(&folder_name);
            let meta = match project_store::peek_meta(&project_dir).await {
                Ok(Some(meta)) => meta,
                Ok(None) => {
                    tracing::warn!(folder = %folder_name, "project folder without metadata");
                    report.skipped.push(folder_name);
                    continue;
                }
                Err(error) => {
                    tracing::warn!(folder = %folder_name, %error, "unreadable project database");
                    report.skipped.push(folder_name);
                    continue;
                }
            };

            match known.get(&meta.id).cloned() {
                None => {
                    let entry = entry_from_meta(&meta, folder_name, None);
                    self.catalog.insert(&entry).await?;
                    known.insert(entry.id.clone(), entry);
                    report.registered += 1;
                }
                Some(existing) if existing.folder_name == folder_name => {
                    let mut current =
                        entry_from_meta(&meta, folder_name, existing.last_opened_at.clone());
                    current.progress = existing.progress.clone();
                    if current != existing {
                        self.catalog.sync_details(&current).await?;
                        known.insert(current.id.clone(), current);
                        report.refreshed += 1;
                    }
                }
                Some(existing) if !self.is_available(&existing) => {
                    self.catalog.set_folder(&meta.id, &folder_name).await?;
                    let current =
                        entry_from_meta(&meta, folder_name, existing.last_opened_at.clone());
                    self.catalog.sync_details(&current).await?;
                    known.insert(current.id.clone(), current);
                    report.relocated += 1;
                }
                Some(existing) => {
                    tracing::warn!(
                        folder = %folder_name,
                        registered_folder = %existing.folder_name,
                        project = %meta.id,
                        "two folders hold the same project id; ignoring the unregistered one"
                    );
                    report.skipped.push(folder_name);
                }
            }
        }
        Ok(report)
    }

    /// Pastas de `library/` que contêm um `project.db`, em ordem alfabética.
    fn project_folders(&self) -> CoreResult<Vec<String>> {
        let entries = std::fs::read_dir(&self.library_dir)
            .map_err(|source| CoreError::io(&self.library_dir, source))?;
        let mut folders = Vec::new();
        for entry in entries {
            let entry = entry.map_err(|source| CoreError::io(&self.library_dir, source))?;
            let Some(folder_name) = entry.file_name().to_str().map(str::to_owned) else {
                continue;
            };
            if is_safe_folder_name(&folder_name)
                && entry.path().join(PROJECT_DATABASE_FILE).is_file()
            {
                folders.push(folder_name);
            }
        }
        folders.sort();
        Ok(folders)
    }

    async fn entry(&self, id: &str) -> CoreResult<CatalogEntry> {
        self.catalog
            .get(id)
            .await?
            .ok_or_else(|| CoreError::not_found("project", id))
    }

    /// Pasta do projeto, exigindo que exista e que o nome registrado seja um
    /// único componente de caminho dentro de `library/`.
    fn project_dir(&self, entry: &CatalogEntry) -> CoreResult<PathBuf> {
        if self.is_available(entry) {
            Ok(self.library_dir.join(&entry.folder_name))
        } else {
            Err(CoreError::not_found(
                "project folder",
                entry.folder_name.clone(),
            ))
        }
    }

    fn is_available(&self, entry: &CatalogEntry) -> bool {
        is_safe_folder_name(&entry.folder_name)
            && self
                .library_dir
                .join(&entry.folder_name)
                .join(PROJECT_DATABASE_FILE)
                .is_file()
    }

    fn summary(&self, entry: CatalogEntry) -> ProjectSummary {
        let available = self.is_available(&entry);
        ProjectSummary {
            id: entry.id,
            name: entry.name,
            description: entry.description,
            genre: entry.genre,
            created_at: entry.created_at,
            updated_at: entry.updated_at,
            last_opened_at: entry.last_opened_at,
            archived_at: entry.archived_at,
            available,
            cover: entry.progress.cover_file,
            word_count: entry.progress.word_count,
            word_goal: entry.progress.word_goal,
        }
    }

    /// Grava no catálogo os dados lidos do projeto e devolve o resumo.
    async fn synced(&self, entry: CatalogEntry) -> CoreResult<ProjectSummary> {
        self.catalog.sync_details(&entry).await?;
        // O progresso não vem de `entry`: fica o que o catálogo já tinha.
        let current = self.entry(&entry.id).await?;
        Ok(self.summary(current))
    }

    /// Executa `operation` com o banco do projeto: o que já está aberto, se
    /// for o mesmo projeto, ou uma conexão temporária, fechada ao final.
    async fn with_database<T, F, Fut>(&self, entry: &CatalogEntry, operation: F) -> CoreResult<T>
    where
        F: FnOnce(Arc<Database>) -> Fut,
        Fut: Future<Output = CoreResult<T>>,
    {
        let project_dir = self.project_dir(entry)?;
        let already_open = self
            .open
            .lock()
            .await
            .as_ref()
            .filter(|open| open.id == entry.id)
            .map(|open| Arc::clone(&open.database));

        match already_open {
            Some(database) => operation(database).await,
            None => {
                let database = Arc::new(project_store::open(&project_dir).await?);
                let result = operation(Arc::clone(&database)).await;
                database.close().await;
                result
            }
        }
    }
}

/// Marca a sessão como aberta e devolve a anterior, se ela não terminou
/// normalmente e teve textos salvos. Uma falha aqui não impede a abertura:
/// é registrada e o aviso simplesmente não aparece.
async fn start_session(project_id: &str, database: &Database) -> Option<PreviousSession> {
    let result: CoreResult<Option<PreviousSession>> = async {
        let mut conn = database.pool().acquire().await?;
        let previous = match version_store::open_session(&mut conn).await? {
            Some(started_at) => {
                let changed_texts =
                    version_store::texts_saved_since(&mut conn, &started_at).await?;
                tracing::warn!(
                    project = %project_id,
                    %started_at,
                    changed = changed_texts.len(),
                    "the previous session did not end normally"
                );
                (!changed_texts.is_empty()).then_some(PreviousSession {
                    started_at,
                    changed_texts,
                })
            }
            None => None,
        };
        version_store::start_session(&mut conn, &now_iso_utc(), env!("CARGO_PKG_VERSION")).await?;
        Ok(previous)
    }
    .await;
    result.unwrap_or_else(|error| {
        tracing::error!(project = %project_id, %error, "could not record the session start");
        None
    })
}

async fn end_session(database: &Database) -> CoreResult<()> {
    let mut conn = database.pool().acquire().await?;
    version_store::end_session(&mut conn).await
}

fn entry_from_meta(
    meta: &ProjectMeta,
    folder_name: String,
    last_opened_at: Option<String>,
) -> CatalogEntry {
    CatalogEntry {
        id: meta.id.clone(),
        name: meta.name.clone(),
        folder_name,
        description: meta.description.clone(),
        genre: meta.genre.clone(),
        created_at: meta.created_at.clone(),
        updated_at: meta.updated_at.clone(),
        last_opened_at,
        archived_at: meta.archived_at.clone(),
        progress: CatalogProgress::default(),
    }
}

/// Desfaz a criação de uma pasta de projeto que acabou de ser criada por
/// esta operação e não chegou a ser registrada. Não é usado em nenhum outro
/// caso: pastas de projetos existentes nunca são removidas por este módulo.
fn discard_new_project_dir(project_dir: &Path) {
    if let Err(error) = std::fs::remove_dir_all(project_dir) {
        tracing::warn!(
            folder = %project_dir.display(),
            %error,
            "could not discard the folder of a project that failed to be created"
        );
    }
}

mod backup;
mod covers;

pub use covers::CoverBytes;

#[cfg(test)]
mod tests;
