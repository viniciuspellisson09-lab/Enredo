import type { Category } from '@/shared/api';

export type WorldGroup =
  'places' | 'societies' | 'beings' | 'things' | 'ideas' | 'events' | 'other';

const GROUP_OF: Record<string, WorldGroup> = {
  place: 'places',
  city: 'places',
  country: 'places',
  continent: 'places',
  planet: 'places',
  organization: 'societies',
  faction: 'societies',
  culture: 'societies',
  civilization: 'societies',
  religion: 'societies',
  species: 'beings',
  creature: 'beings',
  object: 'things',
  artifact: 'things',
  technology: 'things',
  power_system: 'ideas',
  concept: 'ideas',
  event: 'events',
};

const ORDER: WorldGroup[] = ['places', 'societies', 'beings', 'things', 'ideas', 'events', 'other'];

/**
 * Categorias visíveis do Mundo, reunidas como no índice de um atlas. As do
 * autor ficam em "Outras", na ordem dele.
 */
export function worldIndex(categories: Category[]): { group: WorldGroup; items: Category[] }[] {
  const visible = categories.filter((category) => category.group === 'world' && !category.hidden);
  return ORDER.map((group) => ({
    group,
    items: visible.filter((category) => (GROUP_OF[category.builtInKey ?? ''] ?? 'other') === group),
  })).filter((entry) => entry.items.length > 0);
}
