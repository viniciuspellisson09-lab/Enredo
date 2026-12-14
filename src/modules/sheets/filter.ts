import type { EntitySummary } from '@/shared/api';

/** Normaliza para comparar sem acentos nem maiúsculas. */
export function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** `true` se algum dos textos contém o termo (sem acentos nem maiúsculas). */
export function anyContains(texts: string[], filter: string): boolean {
  const term = folded(filter.trim());
  if (term === '') return true;
  return texts.some((text) => folded(text).includes(term));
}

export function matchesFilter(entity: EntitySummary, filter: string): boolean {
  return anyContains([entity.name, ...entity.aliases, ...entity.tags], filter);
}
