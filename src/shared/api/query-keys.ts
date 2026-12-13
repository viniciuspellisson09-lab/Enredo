import type { MapQuery, SearchQuery } from './bindings';

/** Chaves do cache de consultas, em um só lugar para evitar divergência. */
export const queryKeys = {
  bootstrap: ['app', 'bootstrap'],
  appearance: ['settings', 'appearance'],
  ai: ['settings', 'ai'],
  aiConversations: (projectId: string) => ['ai-conversations', projectId] as const,
  canonLabels: (projectId: string, entityId: string) =>
    ['sheets', projectId, 'canon', entityId] as const,
  aiHistory: (projectId: string, id: string) => ['ai-history', projectId, id] as const,
  backupSettings: ['settings', 'backup'],
  diagnostics: ['diagnostics'],
  library: ['library'],
  project: (id: string) => ['project', id] as const,
  // Chaves de conteúdo ficam fora de `project`: invalidá-las não reabre o projeto.
  books: (projectId: string) => ['books', projectId] as const,
  outline: (projectId: string, bookId: string) => ['outline', projectId, bookId] as const,
  outlines: (projectId: string) => ['outline', projectId] as const,
  trash: (projectId: string) => ['trash', projectId] as const,
  document: (projectId: string, nodeId: string) => ['document', projectId, nodeId] as const,
  versions: (projectId: string, nodeId: string) => ['versions', projectId, nodeId] as const,
  version: (projectId: string, versionId: string) => ['version', projectId, versionId] as const,
  backups: (projectId: string) => ['backups', projectId] as const,
  allBackups: ['backups'],
  writingProgress: (projectId: string) => ['writing-progress', projectId] as const,
  comments: (projectId: string, nodeId: string) => ['comments', projectId, nodeId] as const,
  bookSearches: (projectId: string) => ['book-search', projectId] as const,
  bookSearch: (projectId: string, bookId: string, query: SearchQuery) =>
    ['book-search', projectId, bookId, query] as const,
  cover: (projectId: string, file: string) => ['cover', projectId, file] as const,
  previousSession: (projectId: string) => ['previous-session', projectId] as const,
  // Fichas: tudo sob `sheets` + projeto, para atualizar de uma vez depois de uma alteração.
  sheets: (projectId: string) => ['sheets', projectId] as const,
  categories: (projectId: string) => ['sheets', projectId, 'categories'] as const,
  entities: (projectId: string, categoryId: string) =>
    ['sheets', projectId, 'entities', categoryId] as const,
  allEntities: (projectId: string) => ['sheets', projectId, 'all'] as const,
  entity: (projectId: string, id: string) => ['sheets', projectId, 'entity', id] as const,
  entityHistory: (projectId: string, id: string) => ['sheets', projectId, 'history', id] as const,
  entityTrash: (projectId: string) => ['sheets', projectId, 'trash'] as const,
  templates: (projectId: string) => ['sheets', projectId, 'templates'] as const,
  template: (projectId: string, id: string) => ['sheets', projectId, 'template', id] as const,
  relationshipTypes: (projectId: string) => ['sheets', projectId, 'relationship-types'] as const,
  relationships: (projectId: string, entityId: string) =>
    ['sheets', projectId, 'relationships', entityId] as const,
  relationshipAnchors: (projectId: string) => ['sheets', projectId, 'anchors'] as const,
  // Mapa de relações: calculado das fichas e relações, então fica sob `sheets`.
  relationshipGraph: (projectId: string, query: MapQuery) =>
    ['sheets', projectId, 'relationship-map', 'graph', query] as const,
  relationshipMaps: (projectId: string) =>
    ['sheets', projectId, 'relationship-map', 'saved'] as const,
  relationshipMap: (projectId: string, id: string) =>
    ['sheets', projectId, 'relationship-map', 'saved', id] as const,
  calendars: (projectId: string) => ['sheets', projectId, 'calendars'] as const,
  event: (projectId: string, entityId: string) => ['sheets', projectId, 'event', entityId] as const,
  timelines: (projectId: string) => ['sheets', projectId, 'timeline'] as const,
  timeline: (projectId: string, calendarId: string | null) =>
    ['sheets', projectId, 'timeline', calendarId] as const,
  // Verificação e vistas: calculadas das fichas, das cenas e das linhas.
  timelineChecks: (projectId: string) => ['sheets', projectId, 'timeline-checks'] as const,
  timelineViews: (projectId: string) => ['sheets', projectId, 'timeline-views'] as const,
  // Notas e acervo ficam sob `sheets`: uma mudança neles aparece nas fichas.
  notes: (projectId: string) => ['sheets', projectId, 'notes'] as const,
  note: (projectId: string, id: string) => ['sheets', projectId, 'note', id] as const,
  noteTrash: (projectId: string) => ['sheets', projectId, 'note-trash'] as const,
  tags: (projectId: string) => ['sheets', projectId, 'tags'] as const,
  assets: (projectId: string) => ['sheets', projectId, 'assets'] as const,
  assetFolders: (projectId: string) => ['sheets', projectId, 'asset-folders'] as const,
  assetDetails: (projectId: string, id: string) =>
    ['sheets', projectId, 'asset-details', id] as const,
  assetTrash: (projectId: string) => ['sheets', projectId, 'asset-trash'] as const,
  entityAttachments: (projectId: string, entityId: string) =>
    ['sheets', projectId, 'attachments', entityId] as const,
  // Participação nas cenas: sob `sheets`, porque uma ficha nova muda as sugestões.
  sceneCast: (projectId: string, nodeId: string) =>
    ['sheets', projectId, 'scene-cast', nodeId] as const,
  appearances: (projectId: string, entityId: string) =>
    ['sheets', projectId, 'appearances', entityId] as const,
  // Planejamento narrativo: sob `sheets`, porque fichas na lixeira somem dele.
  plot: (projectId: string) => ['sheets', projectId, 'plot'] as const,
  plotThreads: (projectId: string) => ['sheets', projectId, 'plot', 'threads'] as const,
  plotThreadUses: (projectId: string, id: string) =>
    ['sheets', projectId, 'plot', 'thread-uses', id] as const,
  boards: (projectId: string) => ['sheets', projectId, 'plot', 'boards'] as const,
  board: (projectId: string, id: string) => ['sheets', projectId, 'plot', 'board', id] as const,
  arcs: (projectId: string) => ['sheets', projectId, 'plot', 'arcs'] as const,
  arc: (projectId: string, id: string) => ['sheets', projectId, 'plot', 'arc', id] as const,
  entityArcs: (projectId: string, entityId: string) =>
    ['sheets', projectId, 'plot', 'entity-arcs', entityId] as const,
  plotTrash: (projectId: string) => ['sheets', projectId, 'plot', 'trash'] as const,
  plotChanges: (projectId: string, target: string, id: string) =>
    ['sheets', projectId, 'plot', 'changes', target, id] as const,
  bookPlans: (projectId: string, bookId: string) =>
    ['sheets', projectId, 'plot', 'book-plans', bookId] as const,
  scenePlan: (projectId: string, nodeId: string) =>
    ['sheets', projectId, 'plot', 'scene-plan', nodeId] as const,
  // A busca lê o índice na hora; a chave só evita repetir a mesma consulta.
  projectSearch: (projectId: string, query: string) =>
    ['project-search', projectId, query] as const,
  // O conteúdo de um arquivo nunca muda (o id é do conteúdo): fica fora de `sheets`.
  assetBytes: (projectId: string, id: string) => ['asset-bytes', projectId, id] as const,
} as const;
