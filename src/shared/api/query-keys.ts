/** Chaves do cache de consultas, em um só lugar para evitar divergência. */
export const queryKeys = {
  bootstrap: ['app', 'bootstrap'],
  appearance: ['settings', 'appearance'],
  diagnostics: ['diagnostics'],
  library: ['library'],
  project: (id: string) => ['project', id] as const,
  // Chaves de conteúdo ficam fora de `project`: invalidá-las não reabre o projeto.
  books: (projectId: string) => ['books', projectId] as const,
  outline: (projectId: string, bookId: string) => ['outline', projectId, bookId] as const,
  outlines: (projectId: string) => ['outline', projectId] as const,
  trash: (projectId: string) => ['trash', projectId] as const,
  document: (projectId: string, nodeId: string) => ['document', projectId, nodeId] as const,
} as const;
