import { describe, expect, it } from 'vitest';

import type { Category, EntitySummary } from '@/shared/api';

import { matchesFilter } from './filter';
import { buildDate, isEmptyDocument, parseLines, parseNumber } from './values';
import { worldIndex } from './world-groups';

describe('valores das fichas', () => {
  it('lê números em português e recusa texto', () => {
    expect(parseNumber('12')).toBe(12);
    expect(parseNumber('3,5')).toBe(3.5);
    expect(parseNumber('1.250,75')).toBe(1250.75);
    expect(parseNumber('-40')).toBe(-40);
    expect(parseNumber('  ')).toBeNull();
    expect(parseNumber('doze')).toBeUndefined();
    expect(parseNumber('1,2,3')).toBeUndefined();
  });

  it('monta datas pelas partes e exige a parte anterior', () => {
    expect(buildDate({ year: '302', month: '3', day: '5' })).toEqual({
      year: 302,
      month: 3,
      day: 5,
    });
    expect(buildDate({ year: '-1200', month: '', day: '' })).toEqual({ year: -1200 });
    expect(buildDate({ year: '', month: '', day: '' })).toBeNull();
    expect(buildDate({ year: '302', month: '', day: '5' })).toBeUndefined();
    expect(buildDate({ year: '', month: '3', day: '' })).toBeUndefined();
    expect(buildDate({ year: '302', month: '0', day: '' })).toBeUndefined();
    expect(buildDate({ year: 'ano', month: '', day: '' })).toBeUndefined();
  });

  it('reconhece texto longo vazio e listas de linhas', () => {
    expect(isEmptyDocument({ type: 'doc', content: [{ type: 'paragraph' }] })).toBe(true);
    expect(
      isEmptyDocument({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mar' }] }],
      }),
    ).toBe(false);
    expect(parseLines(' Que maré!\n\n  Vai passar ')).toEqual(['Que maré!', 'Vai passar']);
  });
});

describe('índices', () => {
  const category = (key: string | null, overrides: Partial<Category> = {}): Category => ({
    id: `category-${key ?? 'minha'}`,
    name: key ?? 'Navios',
    builtInKey: key,
    group: 'world',
    templateId: 't',
    position: 0,
    hidden: false,
    entityCount: 0,
    ...overrides,
  });

  it('agrupa as categorias do Mundo como num atlas, sem as ocultas', () => {
    const index = worldIndex([
      category('character', { group: 'characters' }),
      category('city'),
      category('event'),
      category('planet', { hidden: true }),
      category('species'),
      category(null),
    ]);
    expect(index.map((entry) => [entry.group, entry.items.map((item) => item.id)])).toEqual([
      ['places', ['category-city']],
      ['beings', ['category-species']],
      ['events', ['category-event']],
      ['other', ['category-minha']],
    ]);
  });

  it('filtra por nome e apelido, sem acento nem maiúsculas', () => {
    const ines: EntitySummary = {
      id: '1',
      categoryId: 'c',
      name: 'Inês',
      summary: '',
      aliases: ['Nena'],
      updatedAt: '',
    };
    expect(matchesFilter(ines, 'ines')).toBe(true);
    expect(matchesFilter(ines, 'NEN')).toBe(true);
    expect(matchesFilter(ines, 'bento')).toBe(false);
    expect(matchesFilter(ines, '  ')).toBe(true);
  });
});
