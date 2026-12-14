/**
 * Cliente de comandos: a única porta entre a interface e o núcleo Rust.
 *
 * Os tipos vêm de `bindings.ts`, gerado a partir do Rust. Os nomes dos
 * comandos são conferidos com o lado Rust pelos testes de `src-tauri`.
 */
import { Channel, invoke } from '@tauri-apps/api/core';

import type {
  AiConversation,
  ProviderKind,
  AiTurn,
  CanonLabel,
  CanonStatus,
  WritingRequest,
  AiPreferences,
  AssetDetails,
  AssetFields,
  AssetFolder,
  AssetSummary,
  AssetTrashItem,
  EntityAttachments,
  ImportReport,
  LinkTarget,
  Note,
  NoteFields,
  NoteSummary,
  NoteTrashItem,
  NoteUrlInput,
  AppearanceSettings,
  BackupCheck,
  BackupEntry,
  BackupOptions,
  BackupSettingsView,
  Book,
  BookDetails,
  BookOutline,
  PublicationEdition,
  PublicationEditionInput,
  ReadingOptions,
  ReadingPreview,
  PdfOutput,
  PublicationOptions,
  PublicationPreview,
  BootstrapInfo,
  CommandError,
  DiagnosticsReport,
  DocumentSaved,
  DocumentVersion,
  ErrorCode,
  ManuscriptNode,
  NewNode,
  NodeDetails,
  PreviousSession,
  ProjectDetails,
  ProjectSummary,
  StructureProblem,
  TextDocument,
  Theme,
  TrashItem,
  VersionContent,
  WritingProgress,
  Comment,
  NewComment,
  BookReplace,
  BookSearch,
  SearchQuery,
  Category,
  EntityChange,
  EntitySheet,
  EntitySummary,
  FieldOptions,
  NewCategory,
  NewField,
  Template,
  TemplateSummary,
  EntityRelationship,
  NewRelationship,
  NewRelationshipType,
  PointDetails,
  RelationshipAnchor,
  RelationshipDetails,
  RelationshipType,
  RelationshipTypeLabels,
  Calendar,
  CalendarDraft,
  EventDatesInput,
  EventDetails,
  Period,
  PeriodInput,
  Timeline,
  TimelineChecks,
  TimelineView,
  TimelineViewInput,
  Appearance,
  SceneCast,
  SearchHit,
  ContextRequest,
  ContextReview,
  MapPin,
  MapQuery,
  RelationshipGraph,
  SavedMap,
  SavedMapSummary,
  ArcFields,
  ArcPointFields,
  ArcSummary,
  PlotArc,
  Board,
  BoardFields,
  BoardSummary,
  CardFields,
  CardPlace,
  NewBoard,
  PlotCard,
  PlotChange,
  PlotTarget,
  PlotThread,
  PlotTrashItem,
  ScenePlan,
  ScenePlanFields,
  ThreadFields,
  ThreadUses,
} from './bindings';

/** Erro de um comando, com o código estável que a interface traduz. */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

/**
 * Indica se a interface está dentro do aplicativo, com acesso ao núcleo.
 *
 * Aberta em um navegador comum (por exemplo, pelo endereço do servidor de
 * desenvolvimento), a interface não tem o canal de comandos do Tauri.
 */
export function isDesktopRuntime(): boolean {
  const internals = (globalThis as { __TAURI_INTERNALS__?: { invoke?: unknown } })
    .__TAURI_INTERNALS__;
  return typeof internals?.invoke === 'function';
}

function isCommandError(value: unknown): value is CommandError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>).code === 'string' &&
    typeof (value as Record<string, unknown>).message === 'string'
  );
}

export function toAppError(reason: unknown): AppError {
  if (reason instanceof AppError) return reason;
  if (isCommandError(reason)) return new AppError(reason.code, reason.message);
  if (reason instanceof Error) return new AppError('INTERNAL', reason.message);
  return new AppError('INTERNAL', typeof reason === 'string' ? reason : 'unknown error');
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (reason) {
    throw toAppError(reason);
  }
}

export const commands = {
  appBootstrap: () => call<BootstrapInfo>('app_bootstrap'),
  appCloseWindow: () => call<null>('app_close_window'),
  aiGetSettings: () => call<AiPreferences>('ai_get_settings'),
  aiListModels: (requestId: string, kind: ProviderKind, key: string | null) =>
    call<string[]>('ai_list_models', { requestId, kind, key }),
  aiTest: (
    requestId: string,
    kind: ProviderKind,
    key: string | null,
    model: string,
    receive: (text: string) => void,
  ) =>
    call<AiPreferences>('ai_test', {
      requestId,
      kind,
      key,
      model,
      onText: new Channel<string>(receive),
    }),
  aiConversations: (projectId: string) => call<AiConversation[]>('ai_conversations', { projectId }),
  canonLabels: (projectId: string, entityId: string) =>
    call<CanonLabel[]>('canon_labels', { projectId, entityId }),
  canonSet: (projectId: string, entityId: string, target: string, status: CanonStatus | null) =>
    call<CanonLabel[]>('canon_set', { projectId, entityId, target, status }),
  canonDecide: (projectId: string, turnId: string, index: number, accept: boolean) =>
    call<AiTurn>('canon_decide', { projectId, turnId, index, accept }),
  aiHistory: (projectId: string, conversationId: string) =>
    call<AiTurn[]>('ai_history', { projectId, conversationId }),
  aiDeleteConversation: (projectId: string, conversationId: string) =>
    call<null>('ai_delete_conversation', { projectId, conversationId }),
  aiWrite: (
    projectId: string,
    requestId: string,
    request: WritingRequest,
    receive: (text: string) => void,
  ) =>
    call<AiTurn>('ai_write', {
      projectId,
      requestId,
      request,
      onText: new Channel<string>(receive),
    }),
  aiCancel: (requestId: string) => call<null>('ai_cancel', { requestId }),
  aiDisable: () => call<AiPreferences>('ai_disable'),
  aiForgetKey: (kind: ProviderKind) => call<AiPreferences>('ai_forget_key', { kind }),
  settingsGetAppearance: () => call<AppearanceSettings>('settings_get_appearance'),
  settingsSetTheme: (theme: Theme) => call<AppearanceSettings>('settings_set_theme', { theme }),
  diagnosticsGet: () => call<DiagnosticsReport>('diagnostics_get'),
  diagnosticsOpenLogsFolder: () => call<null>('diagnostics_open_logs_folder'),

  libraryList: () => call<ProjectSummary[]>('library_list'),
  libraryCreateProject: (details: ProjectDetails) =>
    call<ProjectSummary>('library_create_project', { details }),
  libraryUpdateProject: (id: string, details: ProjectDetails) =>
    call<ProjectSummary>('library_update_project', { id, details }),
  librarySetProjectArchived: (id: string, archived: boolean) =>
    call<ProjectSummary>('library_set_project_archived', { id, archived }),
  libraryDuplicateProject: (id: string, name: string) =>
    call<ProjectSummary>('library_duplicate_project', { id, name }),
  libraryForgetMissingProject: (id: string) => call<null>('library_forget_missing_project', { id }),

  projectOpen: (id: string) => call<ProjectSummary>('project_open', { id }),
  projectClose: () => call<null>('project_close'),
  projectCheckStructure: (projectId: string) =>
    call<StructureProblem[]>('project_check_structure', { projectId }),

  booksList: (projectId: string) => call<Book[]>('books_list', { projectId }),
  booksCreate: (projectId: string, details: BookDetails) =>
    call<Book>('books_create', { projectId, details }),
  booksUpdate: (projectId: string, id: string, details: BookDetails) =>
    call<Book>('books_update', { projectId, id, details }),
  booksSetArchived: (projectId: string, id: string, archived: boolean) =>
    call<Book>('books_set_archived', { projectId, id, archived }),
  booksMove: (projectId: string, id: string, index: number) =>
    call<Book[]>('books_move', { projectId, id, index }),
  booksDelete: (projectId: string, id: string) => call<null>('books_delete', { projectId, id }),

  publicationEditionGet: (projectId: string, bookId: string) =>
    call<PublicationEdition>('publication_edition_get', { projectId, bookId }),
  publicationEditionSave: (projectId: string, bookId: string, edition: PublicationEditionInput) =>
    call<PublicationEdition>('publication_edition_save', { projectId, bookId, edition }),
  publicationPreview: (projectId: string, options: PublicationOptions) =>
    call<PublicationPreview>('publication_preview', { projectId, options }),
  publicationEpub: (
    projectId: string,
    options: PublicationOptions,
    epub: ReadingOptions,
    requestId: string,
  ) => call<ReadingPreview>('publication_epub', { projectId, options, epub, requestId }),
  publicationDocx: (
    projectId: string,
    options: PublicationOptions,
    docx: ReadingOptions,
    requestId: string,
  ) => call<ReadingPreview>('publication_docx', { projectId, options, docx, requestId }),
  publicationPdf: (
    projectId: string,
    options: PublicationOptions,
    reviewId: string,
    requestId: string,
    output: PdfOutput,
    resolution: (low: boolean) => void,
  ) =>
    call<ArrayBuffer>('publication_pdf', {
      projectId,
      options,
      reviewId,
      requestId,
      output,
      onResolution: new Channel<boolean>(resolution),
    }),
  publicationExport: (
    projectId: string,
    options: PublicationOptions,
    reviewId: string,
    requestId: string,
    writing: () => void,
    proofId?: string,
  ) =>
    call<string | null>('publication_export', {
      proofId: proofId ?? null,
      projectId,
      options,
      reviewId,
      requestId,
      onWriting: new Channel<null>(writing),
    }),
  publicationCancel: (requestId: string) => call<null>('publication_cancel', { requestId }),
  publicationReveal: (requestId: string) => call<null>('publication_reveal', { requestId }),
  manuscriptOutline: (projectId: string, bookId: string) =>
    call<BookOutline>('manuscript_outline', { projectId, bookId }),
  manuscriptCreateNode: (projectId: string, bookId: string, node: NewNode) =>
    call<ManuscriptNode>('manuscript_create_node', { projectId, bookId, node }),
  manuscriptUpdateNode: (projectId: string, id: string, details: NodeDetails) =>
    call<ManuscriptNode>('manuscript_update_node', { projectId, id, details }),
  manuscriptMoveNode: (projectId: string, id: string, parentId: string | null, index: number) =>
    call<ManuscriptNode>('manuscript_move_node', { projectId, id, parentId, index }),
  manuscriptDeleteNode: (projectId: string, id: string) =>
    call<null>('manuscript_delete_node', { projectId, id }),

  documentGet: (projectId: string, nodeId: string) =>
    call<TextDocument>('document_get', { projectId, nodeId }),
  documentSave: (projectId: string, nodeId: string, baseRevision: number, content: unknown) =>
    call<DocumentSaved>('document_save', { projectId, nodeId, baseRevision, content }),
  documentClose: (projectId: string, nodeId: string) =>
    call<null>('document_close', { projectId, nodeId }),
  versionsList: (projectId: string, nodeId: string) =>
    call<DocumentVersion[]>('versions_list', { projectId, nodeId }),
  versionGet: (projectId: string, versionId: string) =>
    call<VersionContent>('version_get', { projectId, versionId }),
  versionCreate: (projectId: string, nodeId: string, label: string) =>
    call<DocumentVersion>('version_create', { projectId, nodeId, label }),
  versionRestore: (projectId: string, nodeId: string, versionId: string, baseRevision: number) =>
    call<TextDocument>('version_restore', { projectId, nodeId, versionId, baseRevision }),
  projectPreviousSession: (projectId: string) =>
    call<PreviousSession | null>('project_previous_session', { projectId }),
  projectDismissPreviousSession: (projectId: string) =>
    call<null>('project_dismiss_previous_session', { projectId }),

  trashList: (projectId: string) => call<TrashItem[]>('trash_list', { projectId }),
  trashRestore: (projectId: string, id: string) => call<null>('trash_restore', { projectId, id }),
  trashPurge: (projectId: string, id: string) => call<null>('trash_purge', { projectId, id }),
  trashEmpty: (projectId: string) => call<number>('trash_empty', { projectId }),

  writingProgressGet: (projectId: string) =>
    call<WritingProgress>('writing_progress_get', { projectId }),
  writingSetDailyGoal: (projectId: string, goal: number | null) =>
    call<WritingProgress>('writing_set_daily_goal', { projectId, goal }),

  commentsList: (projectId: string, nodeId: string) =>
    call<Comment[]>('comments_list', { projectId, nodeId }),
  commentCreate: (projectId: string, nodeId: string, comment: NewComment) =>
    call<Comment>('comment_create', { projectId, nodeId, comment }),
  commentUpdate: (projectId: string, id: string, body: string) =>
    call<Comment>('comment_update', { projectId, id, body }),
  commentSetResolved: (projectId: string, id: string, resolved: boolean) =>
    call<Comment>('comment_set_resolved', { projectId, id, resolved }),
  commentDelete: (projectId: string, id: string) => call<null>('comment_delete', { projectId, id }),

  bookFind: (projectId: string, bookId: string, query: SearchQuery) =>
    call<BookSearch>('book_find', { projectId, bookId, query }),
  bookReplace: (projectId: string, bookId: string, query: SearchQuery, replacement: string) =>
    call<BookReplace>('book_replace', { projectId, bookId, query, replacement }),

  /** Abre o seletor de imagens do sistema; `null` quando o autor cancela. */
  projectCoverChoose: (projectId: string) =>
    call<ProjectSummary | null>('project_cover_choose', { projectId }),
  projectCoverRemove: (projectId: string) =>
    call<ProjectSummary>('project_cover_remove', { projectId }),
  /** Abre o seletor de imagens do sistema; `null` quando o autor cancela. */
  bookCoverChoose: (projectId: string, bookId: string) =>
    call<Book | null>('book_cover_choose', { projectId, bookId }),
  bookCoverRemove: (projectId: string, bookId: string) =>
    call<Book>('book_cover_remove', { projectId, bookId }),
  /** Bytes de uma capa (`file` é o nome `<sha256>.<ext>` devolvido pelo núcleo). */
  coverGet: (projectId: string, file: string) =>
    call<ArrayBuffer>('cover_get', { projectId, file }),

  backupsList: (projectId: string) => call<BackupEntry[]>('backups_list', { projectId }),
  backupCreate: (projectId: string) => call<BackupEntry>('backup_create', { projectId }),
  backupCheck: (fileName: string) => call<BackupCheck>('backup_check', { fileName }),
  /** Abre o seletor de arquivos do sistema; `null` quando o autor cancela. */
  backupChooseFile: () => call<BackupCheck | null>('backup_choose_file'),
  backupRestore: (token: string, name: string) =>
    call<ProjectSummary>('backup_restore', { token, name }),
  backupsOpenFolder: () => call<null>('backups_open_folder'),
  libraryDeleteProject: (id: string, confirmName: string) =>
    call<BackupEntry>('library_delete_project', { id, confirmName }),
  settingsGetBackup: () => call<BackupSettingsView>('settings_get_backup'),
  settingsSetBackupOptions: (options: BackupOptions) =>
    call<BackupSettingsView>('settings_set_backup_options', { options }),
  /** Abre o seletor de pastas do sistema; `null` quando o autor cancela. */
  settingsChooseBackupFolder: () =>
    call<BackupSettingsView | null>('settings_choose_backup_folder'),
  settingsResetBackupFolder: () => call<BackupSettingsView>('settings_reset_backup_folder'),

  categoriesList: (projectId: string) => call<Category[]>('categories_list', { projectId }),
  entitiesList: (projectId: string, categoryId: string) =>
    call<EntitySummary[]>('entities_list', { projectId, categoryId }),
  entitiesAll: (projectId: string) => call<EntitySummary[]>('entities_all', { projectId }),
  entityGet: (projectId: string, id: string) => call<EntitySheet>('entity_get', { projectId, id }),
  entityCreate: (projectId: string, categoryId: string, name: string) =>
    call<EntitySheet>('entity_create', { projectId, categoryId, name }),
  entityRename: (projectId: string, id: string, name: string) =>
    call<EntitySheet>('entity_rename', { projectId, id, name }),
  entitySetSummary: (projectId: string, id: string, summary: string) =>
    call<EntitySheet>('entity_set_summary', { projectId, id, summary }),
  entitySetAliases: (projectId: string, id: string, aliases: string[]) =>
    call<EntitySheet>('entity_set_aliases', { projectId, id, aliases }),
  /** `null` retira o valor do campo. */
  entitySetValue: (projectId: string, id: string, fieldId: string, value: unknown) =>
    call<EntitySheet>('entity_set_value', { projectId, id, fieldId, value }),
  entitySetSectionHidden: (projectId: string, id: string, sectionId: string, hidden: boolean) =>
    call<EntitySheet>('entity_set_section_hidden', { projectId, id, sectionId, hidden }),
  entityDuplicate: (projectId: string, id: string) =>
    call<EntitySheet>('entity_duplicate', { projectId, id }),
  entityDelete: (projectId: string, id: string) => call<null>('entity_delete', { projectId, id }),
  entitiesTrash: (projectId: string) => call<EntitySummary[]>('entities_trash', { projectId }),
  entityRestore: (projectId: string, id: string) =>
    call<EntitySheet>('entity_restore', { projectId, id }),
  entityPurge: (projectId: string, id: string) => call<null>('entity_purge', { projectId, id }),
  entityHistory: (projectId: string, id: string) =>
    call<EntityChange[]>('entity_history', { projectId, id }),
  entityChangeRestore: (projectId: string, changeId: string) =>
    call<EntitySheet>('entity_change_restore', { projectId, changeId }),
  entityChangeTemplate: (projectId: string, id: string, templateId: string) =>
    call<EntitySheet>('entity_change_template', { projectId, id, templateId }),

  // Personalização das fichas (FASE 2, etapa 2.3).
  categoryCreate: (projectId: string, category: NewCategory) =>
    call<Category>('category_create', { projectId, category }),
  categoryRename: (projectId: string, id: string, name: string) =>
    call<Category>('category_rename', { projectId, id, name }),
  categorySetHidden: (projectId: string, id: string, hidden: boolean) =>
    call<Category>('category_set_hidden', { projectId, id, hidden }),
  categorySetTemplate: (projectId: string, id: string, templateId: string) =>
    call<Category>('category_set_template', { projectId, id, templateId }),
  categoryMove: (projectId: string, id: string, index: number) =>
    call<Category[]>('category_move', { projectId, id, index }),
  categoryDelete: (projectId: string, id: string) =>
    call<null>('category_delete', { projectId, id }),
  templatesList: (projectId: string) => call<TemplateSummary[]>('templates_list', { projectId }),
  templateGet: (projectId: string, id: string) => call<Template>('template_get', { projectId, id }),
  templateCreate: (projectId: string, name: string, copyFrom: string | null) =>
    call<Template>('template_create', { projectId, name, copyFrom }),
  templateRename: (projectId: string, id: string, name: string) =>
    call<Template>('template_rename', { projectId, id, name }),
  sectionAdd: (projectId: string, templateId: string, title: string) =>
    call<Template>('section_add', { projectId, templateId, title }),
  sectionUpdate: (projectId: string, id: string, change: { title?: string; hidden?: boolean }) =>
    call<Template>('section_update', {
      projectId,
      id,
      title: change.title ?? null,
      hidden: change.hidden ?? null,
    }),
  sectionMove: (projectId: string, id: string, index: number) =>
    call<Template>('section_move', { projectId, id, index }),
  sectionRemove: (projectId: string, id: string) =>
    call<Template>('section_remove', { projectId, id }),
  fieldAdd: (projectId: string, sectionId: string, field: NewField) =>
    call<Template>('field_add', { projectId, sectionId, field }),
  fieldUpdate: (projectId: string, id: string, label: string, options: FieldOptions) =>
    call<Template>('field_update', { projectId, id, label, options }),
  fieldMove: (projectId: string, id: string, sectionId: string, index: number) =>
    call<Template>('field_move', { projectId, id, sectionId, index }),
  fieldRemove: (projectId: string, id: string) => call<Template>('field_remove', { projectId, id }),

  // Relações entre fichas (FASE 2, etapa 2.4). As mudanças devolvem a lista da ficha `entityId`.
  relationshipTypesList: (projectId: string) =>
    call<RelationshipType[]>('relationship_types_list', { projectId }),
  relationshipTypeCreate: (projectId: string, relationshipType: NewRelationshipType) =>
    call<RelationshipType>('relationship_type_create', { projectId, relationshipType }),
  relationshipTypeUpdate: (projectId: string, id: string, labels: RelationshipTypeLabels) =>
    call<RelationshipType>('relationship_type_update', { projectId, id, labels }),
  relationshipTypeSetHidden: (projectId: string, id: string, hidden: boolean) =>
    call<RelationshipType>('relationship_type_set_hidden', { projectId, id, hidden }),
  relationshipTypeDelete: (projectId: string, id: string) =>
    call<null>('relationship_type_delete', { projectId, id }),
  entityRelationships: (projectId: string, entityId: string) =>
    call<EntityRelationship[]>('entity_relationships', { projectId, entityId }),
  relationshipCreate: (projectId: string, entityId: string, relationship: NewRelationship) =>
    call<EntityRelationship[]>('relationship_create', { projectId, entityId, relationship }),
  relationshipUpdate: (
    projectId: string,
    entityId: string,
    id: string,
    details: RelationshipDetails,
  ) => call<EntityRelationship[]>('relationship_update', { projectId, entityId, id, details }),
  relationshipDelete: (projectId: string, entityId: string, id: string) =>
    call<EntityRelationship[]>('relationship_delete', { projectId, entityId, id }),
  relationshipPointAdd: (
    projectId: string,
    entityId: string,
    relationshipId: string,
    point: PointDetails,
  ) =>
    call<EntityRelationship[]>('relationship_point_add', {
      projectId,
      entityId,
      relationshipId,
      point,
    }),
  relationshipPointUpdate: (projectId: string, entityId: string, id: string, point: PointDetails) =>
    call<EntityRelationship[]>('relationship_point_update', { projectId, entityId, id, point }),
  relationshipPointMove: (projectId: string, entityId: string, id: string, index: number) =>
    call<EntityRelationship[]>('relationship_point_move', { projectId, entityId, id, index }),
  relationshipPointRemove: (projectId: string, entityId: string, id: string) =>
    call<EntityRelationship[]>('relationship_point_remove', { projectId, entityId, id }),
  relationshipAnchors: (projectId: string) =>
    call<RelationshipAnchor[]>('relationship_anchors', { projectId }),
  calendarsList: (projectId: string) => call<Calendar[]>('calendars_list', { projectId }),
  calendarCreate: (projectId: string, calendar: CalendarDraft) =>
    call<Calendar>('calendar_create', { projectId, calendar }),
  calendarUpdate: (projectId: string, id: string, calendar: CalendarDraft) =>
    call<Calendar>('calendar_update', { projectId, id, calendar }),
  calendarSetDefault: (projectId: string, id: string) =>
    call<Calendar[]>('calendar_set_default', { projectId, id }),
  calendarDelete: (projectId: string, id: string) =>
    call<null>('calendar_delete', { projectId, id }),
  eventGet: (projectId: string, entityId: string) =>
    call<EventDetails>('event_get', { projectId, entityId }),
  eventSetDates: (projectId: string, entityId: string, dates: EventDatesInput) =>
    call<EventDetails>('event_set_dates', { projectId, entityId, dates }),
  eventParticipantAdd: (projectId: string, entityId: string, participantId: string, role: string) =>
    call<EventDetails>('event_participant_add', { projectId, entityId, participantId, role }),
  eventParticipantUpdate: (
    projectId: string,
    entityId: string,
    participantId: string,
    role: string,
  ) => call<EventDetails>('event_participant_update', { projectId, entityId, participantId, role }),
  eventParticipantRemove: (projectId: string, entityId: string, participantId: string) =>
    call<EventDetails>('event_participant_remove', { projectId, entityId, participantId }),
  eventNodeLink: (projectId: string, entityId: string, nodeId: string) =>
    call<EventDetails>('event_node_link', { projectId, entityId, nodeId }),
  eventNodeUnlink: (projectId: string, entityId: string, nodeId: string) =>
    call<EventDetails>('event_node_unlink', { projectId, entityId, nodeId }),
  eventMoveUndated: (projectId: string, entityId: string, index: number) =>
    call<null>('event_move_undated', { projectId, entityId, index }),
  timelineGet: (projectId: string, calendarId: string | null) =>
    call<Timeline>('timeline_get', { projectId, calendarId }),
  periodCreate: (projectId: string, period: PeriodInput) =>
    call<Period>('period_create', { projectId, period }),
  periodUpdate: (projectId: string, id: string, period: PeriodInput) =>
    call<Period>('period_update', { projectId, id, period }),
  periodDelete: (projectId: string, id: string) => call<null>('period_delete', { projectId, id }),

  // Verificação temporal e vistas da régua (FASE 3, etapa 3.6).
  timelineChecks: (projectId: string) => call<TimelineChecks>('timeline_checks', { projectId }),
  timelineCheckIgnore: (projectId: string, key: string, reason: string) =>
    call<TimelineChecks>('timeline_check_ignore', { projectId, key, reason }),
  timelineCheckRestore: (projectId: string, key: string) =>
    call<TimelineChecks>('timeline_check_restore', { projectId, key }),
  timelineViewsList: (projectId: string) =>
    call<TimelineView[]>('timeline_views_list', { projectId }),
  timelineViewCreate: (projectId: string, view: TimelineViewInput) =>
    call<TimelineView>('timeline_view_create', { projectId, view }),
  timelineViewUpdate: (projectId: string, id: string, view: TimelineViewInput) =>
    call<TimelineView>('timeline_view_update', { projectId, id, view }),
  timelineViewDelete: (projectId: string, id: string) =>
    call<null>('timeline_view_delete', { projectId, id }),

  // Notas, acervo de arquivos e tags (FASE 2, etapa 2.6).
  notesList: (projectId: string) => call<NoteSummary[]>('notes_list', { projectId }),
  noteGet: (projectId: string, id: string) => call<Note>('note_get', { projectId, id }),
  noteCreate: (projectId: string, fields: NoteFields, link: LinkTarget | null) =>
    call<Note>('note_create', { projectId, fields, link }),
  noteUpdate: (projectId: string, id: string, fields: NoteFields) =>
    call<Note>('note_update', { projectId, id, fields }),
  noteSetContent: (projectId: string, id: string, content: unknown) =>
    call<NoteSummary>('note_set_content', { projectId, id, content }),
  noteSetTags: (projectId: string, id: string, tags: string[]) =>
    call<Note>('note_set_tags', { projectId, id, tags }),
  noteLinkAdd: (projectId: string, id: string, target: LinkTarget) =>
    call<Note>('note_link_add', { projectId, id, target }),
  noteLinkRemove: (projectId: string, id: string, target: LinkTarget) =>
    call<Note>('note_link_remove', { projectId, id, target }),
  noteUrlAdd: (projectId: string, id: string, url: NoteUrlInput) =>
    call<Note>('note_url_add', { projectId, id, url }),
  noteUrlUpdate: (projectId: string, urlId: string, url: NoteUrlInput) =>
    call<Note>('note_url_update', { projectId, urlId, url }),
  noteUrlRemove: (projectId: string, urlId: string) =>
    call<Note>('note_url_remove', { projectId, urlId }),
  noteUrlOpen: (projectId: string, urlId: string) =>
    call<null>('note_url_open', { projectId, urlId }),
  noteAttach: (projectId: string, id: string, assetId: string) =>
    call<Note>('note_attach', { projectId, id, assetId }),
  noteDetach: (projectId: string, id: string, assetId: string) =>
    call<Note>('note_detach', { projectId, id, assetId }),
  noteDelete: (projectId: string, id: string) => call<null>('note_delete', { projectId, id }),
  notesTrash: (projectId: string) => call<NoteTrashItem[]>('notes_trash', { projectId }),
  noteRestore: (projectId: string, id: string) => call<Note>('note_restore', { projectId, id }),
  notePurge: (projectId: string, id: string) => call<null>('note_purge', { projectId, id }),
  tagsList: (projectId: string) => call<string[]>('tags_list', { projectId }),
  assetsList: (projectId: string) => call<AssetSummary[]>('assets_list', { projectId }),
  assetFoldersList: (projectId: string) => call<AssetFolder[]>('asset_folders_list', { projectId }),
  assetFolderCreate: (projectId: string, name: string) =>
    call<AssetFolder>('asset_folder_create', { projectId, name }),
  assetFolderRename: (projectId: string, id: string, name: string) =>
    call<AssetFolder>('asset_folder_rename', { projectId, id, name }),
  assetFolderDelete: (projectId: string, id: string) =>
    call<null>('asset_folder_delete', { projectId, id }),
  /** Abre o seletor do sistema; `null` quando o autor cancela. */
  assetImport: (projectId: string, folderId: string | null) =>
    call<ImportReport | null>('asset_import', { projectId, folderId }),
  assetUpdate: (projectId: string, id: string, fields: AssetFields) =>
    call<AssetSummary>('asset_update', { projectId, id, fields }),
  assetSetTags: (projectId: string, id: string, tags: string[]) =>
    call<AssetSummary>('asset_set_tags', { projectId, id, tags }),
  assetDetails: (projectId: string, id: string) =>
    call<AssetDetails>('asset_details', { projectId, id }),
  /** Os bytes de uma imagem ou áudio, como binário. */
  assetBytes: (projectId: string, id: string) =>
    call<ArrayBuffer>('asset_bytes', { projectId, id }),
  /** Abre um documento no programa padrão do sistema. */
  assetOpen: (projectId: string, id: string) => call<null>('asset_open', { projectId, id }),
  assetDelete: (projectId: string, id: string) => call<null>('asset_delete', { projectId, id }),
  assetsTrash: (projectId: string) => call<AssetTrashItem[]>('assets_trash', { projectId }),
  assetRestore: (projectId: string, id: string) =>
    call<AssetSummary>('asset_restore', { projectId, id }),
  assetPurge: (projectId: string, id: string) => call<null>('asset_purge', { projectId, id }),
  entityAttachments: (projectId: string, entityId: string) =>
    call<EntityAttachments>('entity_attachments', { projectId, entityId }),
  entityAssetLink: (projectId: string, entityId: string, assetId: string) =>
    call<EntityAttachments>('entity_asset_link', { projectId, entityId, assetId }),
  entityAssetUnlink: (projectId: string, entityId: string, assetId: string) =>
    call<EntityAttachments>('entity_asset_unlink', { projectId, entityId, assetId }),
  entitySetTags: (projectId: string, id: string, tags: string[]) =>
    call<EntitySheet>('entity_set_tags', { projectId, id, tags }),
  entitySetImage: (projectId: string, id: string, assetId: string | null) =>
    call<EntitySheet>('entity_set_image', { projectId, id, assetId }),

  // Busca no projeto e participação nas cenas (FASE 2, etapa 2.7).
  projectSearch: (projectId: string, query: string) =>
    call<SearchHit[]>('project_search', { projectId, query }),
  aiContextReview: (projectId: string, request: ContextRequest) =>
    call<ContextReview>('ai_context_review', { projectId, request }),
  sceneCast: (projectId: string, nodeId: string) =>
    call<SceneCast>('scene_cast', { projectId, nodeId }),
  sceneLink: (projectId: string, nodeId: string, entityId: string) =>
    call<SceneCast>('scene_link', { projectId, nodeId, entityId }),
  sceneUnlink: (projectId: string, nodeId: string, entityId: string) =>
    call<SceneCast>('scene_unlink', { projectId, nodeId, entityId }),
  entityAppearances: (projectId: string, id: string) =>
    call<Appearance[]>('entity_appearances', { projectId, id }),
  plotThreadsList: (projectId: string) => call<PlotThread[]>('plot_threads_list', { projectId }),
  plotThreadCreate: (projectId: string, fields: ThreadFields) =>
    call<PlotThread>('plot_thread_create', { projectId, fields }),
  plotThreadUpdate: (projectId: string, id: string, fields: ThreadFields) =>
    call<PlotThread>('plot_thread_update', { projectId, id, fields }),
  plotThreadMove: (projectId: string, id: string, index: number) =>
    call<PlotThread[]>('plot_thread_move', { projectId, id, index }),
  plotThreadDelete: (projectId: string, id: string) =>
    call<null>('plot_thread_delete', { projectId, id }),
  plotThreadRestore: (projectId: string, id: string) =>
    call<PlotThread>('plot_thread_restore', { projectId, id }),
  plotThreadPurge: (projectId: string, id: string) =>
    call<null>('plot_thread_purge', { projectId, id }),
  plotThreadUses: (projectId: string, id: string) =>
    call<ThreadUses>('plot_thread_uses', { projectId, id }),
  bookScenePlans: (projectId: string, bookId: string) =>
    call<ScenePlan[]>('book_scene_plans', { projectId, bookId }),
  scenePlanGet: (projectId: string, nodeId: string) =>
    call<ScenePlan>('scene_plan_get', { projectId, nodeId }),
  scenePlanSet: (projectId: string, nodeId: string, fields: ScenePlanFields) =>
    call<ScenePlan>('scene_plan_set', { projectId, nodeId, fields }),
  scenePlanSetThreads: (projectId: string, nodeId: string, threadIds: string[]) =>
    call<ScenePlan>('scene_plan_set_threads', { projectId, nodeId, threadIds }),
  boardsList: (projectId: string) => call<BoardSummary[]>('boards_list', { projectId }),
  boardGet: (projectId: string, id: string) => call<Board>('board_get', { projectId, id }),
  boardCreate: (projectId: string, board: NewBoard) =>
    call<Board>('board_create', { projectId, board }),
  boardUpdate: (projectId: string, id: string, fields: BoardFields) =>
    call<Board>('board_update', { projectId, id, fields }),
  boardMove: (projectId: string, id: string, index: number) =>
    call<BoardSummary[]>('board_move', { projectId, id, index }),
  boardDelete: (projectId: string, id: string) => call<null>('board_delete', { projectId, id }),
  boardRestore: (projectId: string, id: string) => call<Board>('board_restore', { projectId, id }),
  boardPurge: (projectId: string, id: string) => call<null>('board_purge', { projectId, id }),
  boardColumnAdd: (projectId: string, boardId: string, name: string) =>
    call<Board>('board_column_add', { projectId, boardId, name }),
  boardColumnRename: (projectId: string, id: string, name: string) =>
    call<Board>('board_column_rename', { projectId, id, name }),
  boardColumnMove: (projectId: string, id: string, index: number) =>
    call<Board>('board_column_move', { projectId, id, index }),
  boardColumnDelete: (projectId: string, id: string, moveTo: string) =>
    call<Board>('board_column_delete', { projectId, id, moveTo }),
  boardLaneAdd: (projectId: string, boardId: string, threadId: string) =>
    call<Board>('board_lane_add', { projectId, boardId, threadId }),
  boardLaneMove: (projectId: string, id: string, index: number) =>
    call<Board>('board_lane_move', { projectId, id, index }),
  boardLaneRemove: (projectId: string, id: string) =>
    call<Board>('board_lane_remove', { projectId, id }),
  plotCardCreate: (
    projectId: string,
    boardId: string,
    columnId: string,
    laneId: string | null,
    fields: CardFields,
  ) => call<PlotCard>('plot_card_create', { projectId, boardId, columnId, laneId, fields }),
  plotCardGet: (projectId: string, id: string) =>
    call<PlotCard>('plot_card_get', { projectId, id }),
  plotCardUpdate: (projectId: string, id: string, fields: CardFields) =>
    call<PlotCard>('plot_card_update', { projectId, id, fields }),
  plotCardMove: (projectId: string, id: string, place: CardPlace) =>
    call<Board>('plot_card_move', { projectId, id, place }),
  plotCardSetScene: (projectId: string, id: string, nodeId: string | null) =>
    call<PlotCard>('plot_card_set_scene', { projectId, id, nodeId }),
  plotCardCreateScene: (projectId: string, id: string, chapterId: string) =>
    call<PlotCard>('plot_card_create_scene', { projectId, id, chapterId }),
  plotCardSetEntities: (projectId: string, id: string, entityIds: string[]) =>
    call<PlotCard>('plot_card_set_entities', { projectId, id, entityIds }),
  plotCardSetThreads: (projectId: string, id: string, threadIds: string[]) =>
    call<PlotCard>('plot_card_set_threads', { projectId, id, threadIds }),
  plotCardDelete: (projectId: string, id: string) =>
    call<null>('plot_card_delete', { projectId, id }),
  plotCardRestore: (projectId: string, id: string) =>
    call<PlotCard>('plot_card_restore', { projectId, id }),
  plotCardPurge: (projectId: string, id: string) =>
    call<null>('plot_card_purge', { projectId, id }),
  arcsList: (projectId: string) => call<ArcSummary[]>('arcs_list', { projectId }),
  arcGet: (projectId: string, id: string) => call<PlotArc>('arc_get', { projectId, id }),
  arcCreate: (projectId: string, fields: ArcFields) =>
    call<PlotArc>('arc_create', { projectId, fields }),
  arcUpdate: (projectId: string, id: string, fields: ArcFields) =>
    call<PlotArc>('arc_update', { projectId, id, fields }),
  arcMove: (projectId: string, id: string, index: number) =>
    call<ArcSummary[]>('arc_move', { projectId, id, index }),
  arcDelete: (projectId: string, id: string) => call<null>('arc_delete', { projectId, id }),
  arcRestore: (projectId: string, id: string) => call<PlotArc>('arc_restore', { projectId, id }),
  arcPurge: (projectId: string, id: string) => call<null>('arc_purge', { projectId, id }),
  arcPointAdd: (projectId: string, arcId: string, fields: ArcPointFields, index: number | null) =>
    call<PlotArc>('arc_point_add', { projectId, arcId, fields, index }),
  arcPointUpdate: (projectId: string, id: string, fields: ArcPointFields) =>
    call<PlotArc>('arc_point_update', { projectId, id, fields }),
  arcPointMove: (projectId: string, id: string, index: number) =>
    call<PlotArc>('arc_point_move', { projectId, id, index }),
  arcPointDelete: (projectId: string, id: string) =>
    call<PlotArc>('arc_point_delete', { projectId, id }),
  entityArcs: (projectId: string, entityId: string) =>
    call<ArcSummary[]>('entity_arcs', { projectId, entityId }),
  relationshipGraph: (projectId: string, query: MapQuery) =>
    call<RelationshipGraph>('relationship_graph', { projectId, query }),
  relationshipMapsList: (projectId: string) =>
    call<SavedMapSummary[]>('relationship_maps_list', { projectId }),
  relationshipMapGet: (projectId: string, id: string) =>
    call<SavedMap>('relationship_map_get', { projectId, id }),
  relationshipMapCreate: (projectId: string, name: string, query: MapQuery, pins: MapPin[]) =>
    call<SavedMap>('relationship_map_create', { projectId, name, query, pins }),
  relationshipMapUpdate: (projectId: string, id: string, name: string, query: MapQuery) =>
    call<SavedMap>('relationship_map_update', { projectId, id, name, query }),
  relationshipMapPin: (projectId: string, id: string, pin: MapPin) =>
    call<SavedMap>('relationship_map_pin', { projectId, id, pin }),
  relationshipMapUnpin: (projectId: string, id: string, entityId: string) =>
    call<SavedMap>('relationship_map_unpin', { projectId, id, entityId }),
  relationshipMapDelete: (projectId: string, id: string) =>
    call<null>('relationship_map_delete', { projectId, id }),
  plotTrash: (projectId: string) => call<PlotTrashItem[]>('plot_trash', { projectId }),
  plotChanges: (projectId: string, target: PlotTarget, id: string) =>
    call<PlotChange[]>('plot_changes', { projectId, target, id }),
  plotChangeRestore: (projectId: string, changeId: string) =>
    call<null>('plot_change_restore', { projectId, changeId }),
} as const;
