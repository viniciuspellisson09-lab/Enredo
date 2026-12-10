import type { SearchQuery } from './bindings';

/** Chaves do cache de consultas, em um só lugar para evitar divergência. */
export const queryKeys = {
  bootstrap: ['app', 'bootstrap'],
  appearance: ['settings', 'appearance'],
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
} as const;
