import { describe, expect, it } from 'vitest';

import type { ArcPoint } from '@/shared/api';

import { CHART, canStep, chartGeometry, clip, subjectFields, subjectOf } from './arcs';

const point = (id: string, inBookOrder: boolean): ArcPoint => ({
  id,
  state: id,
  tension: 3,
  note: '',
  scene: null,
  card: null,
  event: null,
  inBookOrder,
  createdAt: '',
  updatedAt: '',
});

describe('arcos', () => {
  it('lê e escreve o assunto do arco como valor de lista', () => {
    const base = {
      id: 'a',
      name: 'A',
      description: '',
      position: 0,
      pointCount: 0,
      createdAt: '',
      updatedAt: '',
    };
    expect(
      subjectOf({ ...base, entity: { id: 'ines', name: 'Inês', categoryId: 'c' }, thread: null }),
    ).toBe('entity:ines');
    expect(subjectOf({ ...base, entity: null, thread: null })).toBe('');
    expect(subjectFields('thread:linha:1')).toEqual({ entityId: null, threadId: 'linha:1' });
    expect(subjectFields('')).toEqual({ entityId: null, threadId: null });
  });

  it('dois pontos na ordem do livro não trocam de lugar à mão', () => {
    const points = [point('livre', false), point('cena-1', true), point('cena-2', true)];
    expect(canStep(points, 0, -1)).toBe(false);
    expect(canStep(points, 0, 1)).toBe(true);
    expect(canStep(points, 1, -1)).toBe(true);
    expect(canStep(points, 1, 1)).toBe(false);
    expect(canStep(points, 2, 1)).toBe(false);
  });

  it('põe a tensão 5 no alto e um passo por ponto', () => {
    const { points, levelY, width } = chartGeometry([1, 5, 3]);
    expect(levelY(5)).toBe(CHART.top);
    expect(levelY(1)).toBe(CHART.height - CHART.bottom);
    expect(points.map(({ x }) => x)).toEqual([
      CHART.left + CHART.step / 2,
      CHART.left + CHART.step * 1.5,
      CHART.left + CHART.step * 2.5,
    ]);
    expect(points[2]?.y).toBe(levelY(3));
    expect(width).toBe(CHART.left + 6 * CHART.step + CHART.right);
  });

  it('corta o nome no limite sem partir um caractere', () => {
    expect(clip('Arco de Inês', 9)).toBe('Arco de I');
    expect(clip('😀😀', 1)).toBe('😀');
  });
});
