/** Chaves do cache de consultas, em um só lugar para evitar divergência. */
export const queryKeys = {
  bootstrap: ['app', 'bootstrap'],
  appearance: ['settings', 'appearance'],
  diagnostics: ['diagnostics'],
  library: ['library'],
  project: (id: string) => ['project', id] as const,
} as const;
