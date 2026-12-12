import { describe, expect, it } from 'vitest';

import type { MapNode } from '@/shared/api';

import {
  busiest,
  isChosen,
  labelOnLeft,
  matchesName,
  neighbourhood,
  toggled,
  viewBoxFor,
} from './map-view';

const node = (id: string, degree: number): MapNode => ({
  id,
  name: id,
  categoryId: 'c',
  distance: null,
  degree,
});

describe('regras da tela do mapa', () => {
  it('filtro vazio quer dizer todos; desligar um escolhe os outros; ligar o último volta a todos', () => {
    const all = ['a', 'b', 'c'];
    expect(isChosen([], 'b')).toBe(true);
    expect(toggled([], all, 'b')).toEqual(['a', 'c']);
    expect(toggled(['a', 'c'], all, 'b')).toEqual([]);
    expect(toggled(['c', 'a'], all, 'a')).toEqual(['c']);
    // Item que não existe mais é descartado.
    expect(toggled(['a', 'sumiu'], all, 'b')).toEqual(['a', 'b']);
  });

  it('procura sem diferenciar acentos nem maiúsculas', () => {
    expect(matchesName('Inês Albuquerque', 'INES')).toBe(true);
    expect(matchesName('Porto Velho', '  velho ')).toBe(true);
    expect(matchesName('Bento', '')).toBe(false);
  });

  it('acha a ficha com mais ligações e a vizinhança da escolhida', () => {
    expect(busiest([node('a', 1), node('b', 3), node('c', 3)])).toBe('b');
    expect(busiest([])).toBeNull();
    const edges = [
      { id: 'r1', typeId: 't', sourceId: 'a', targetId: 'b', state: '', intensity: null },
      { id: 'r2', typeId: 't', sourceId: 'c', targetId: 'a', state: '', intensity: null },
      { id: 'r3', typeId: 't', sourceId: 'b', targetId: 'c', state: '', intensity: null },
    ];
    expect([...neighbourhood(edges, 'a')].sort()).toEqual(['a', 'b', 'c']);
    expect(neighbourhood(edges, null).size).toBe(0);
  });
});

describe('lado do nome no desenho', () => {
  it('fica do lado oposto às ligações', () => {
    expect(labelOnLeft(0, [])).toBe(false);
    expect(labelOnLeft(0, [100, 40])).toBe(true);
    expect(labelOnLeft(0, [-100, 40])).toBe(false);
  });
});

describe('janela do desenho', () => {
  it('mapa pequeno fica no tamanho real, centrado; mapa grande encolhe', () => {
    const small = { minX: -100, minY: -50, width: 200, height: 100 };
    expect(viewBoxFor(small, { width: 600, height: 400 })).toEqual({
      minX: -300,
      minY: -200,
      width: 600,
      height: 400,
    });
    const big = { minX: 0, minY: 0, width: 2000, height: 1500 };
    expect(viewBoxFor(big, { width: 600, height: 400 })).toEqual(big);
    expect(viewBoxFor(small, null)).toEqual(small);
  });
});
