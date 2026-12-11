import type { EntitySummary } from '@/shared/api';

/** Normaliza para comparar sem acentos nem maiúsculas. */
function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function matchesFilter(entity: EntitySummary, filter: string): boolean {
  const term = folded(filter.trim());
  if (term === '') return true;
  return [entity.name, ...entity.aliases].some((name) => folded(name).includes(term));
}
