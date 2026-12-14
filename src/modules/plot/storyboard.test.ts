import { describe, expect, it } from 'vitest';

import type { ManuscriptNode, ScenePlan } from '@/shared/api';

import {
  besideTarget,
  chapterTarget,
  endOf,
  isSamePlace,
  lanesOf,
  matches,
  stepTarget,
} from './storyboard';

function node(
  id: string,
  kind: ManuscriptNode['kind'],
  parentId: string | null,
  position: number,
): ManuscriptNode {
  return {
    id,
    bookId: 'livro',
    parentId,
    kind,
    title: id,
    summary: '',
    position,
    createdAt: '',
    updatedAt: '',
    wordCount: 0,
  };
}

// Prólogo; Parte Um (A chegada: estação, casa; O sótão: carta); Epílogo.
const nodes = [
  node('prologo', 'chapter', null, 0),
  node('parte', 'part', null, 1),
  node('chegada', 'chapter', 'parte', 0),
  node('estacao', 'scene', 'chegada', 0),
  node('casa', 'scene', 'chegada', 1),
  node('sotao', 'chapter', 'parte', 1),
  node('carta', 'scene', 'sotao', 0),
  node('epilogo', 'chapter', null, 2),
];
const lanes = lanesOf(nodes);

describe('Storyboard', () => {
  it('monta uma faixa por capítulo, com a parte e as cenas em ordem', () => {
    expect(lanes.map((lane) => lane.chapter.id)).toEqual([
      'prologo',
      'chegada',
      'sotao',
      'epilogo',
    ]);
    expect(lanes[1]?.part?.id).toBe('parte');
    expect(lanes[0]?.part).toBeNull();
    expect(lanes[1]?.scenes.map((scene) => scene.id)).toEqual(['estacao', 'casa']);
  });

  it('anda uma posição e passa ao capítulo vizinho na borda', () => {
    expect(stepTarget(lanes, 'estacao', 1)).toEqual({ parentId: 'chegada', index: 1 });
    expect(stepTarget(lanes, 'casa', 1)).toEqual({ parentId: 'sotao', index: 0 });
    expect(stepTarget(lanes, 'carta', -1)).toEqual({ parentId: 'chegada', index: 2 });
    expect(stepTarget(lanes, 'estacao', -1)).toEqual({ parentId: 'prologo', index: 0 });
  });

  it('vai ao fim do capítulo anterior ou ao começo do seguinte', () => {
    expect(chapterTarget(lanes, 'carta', -1)).toEqual({ parentId: 'chegada', index: 2 });
    expect(chapterTarget(lanes, 'estacao', 1)).toEqual({ parentId: 'sotao', index: 0 });
    expect(chapterTarget(lanes, 'carta', 1)).toEqual({ parentId: 'epilogo', index: 0 });
    expect(chapterTarget(lanes, 'missing', 1)).toBeNull();
  });

  it('solta antes ou depois de outra cena, sem contar a que se move', () => {
    expect(besideTarget(lanes, 'carta', 'casa', 'before')).toEqual({
      parentId: 'chegada',
      index: 1,
    });
    expect(besideTarget(lanes, 'estacao', 'casa', 'after')).toEqual({
      parentId: 'chegada',
      index: 1,
    });
    expect(besideTarget(lanes, 'casa', 'casa', 'after')).toBeNull();
    expect(isSamePlace(lanes, 'estacao', { parentId: 'chegada', index: 0 })).toBe(true);
    expect(endOf(lanes, 'chegada', 'casa')).toEqual({ parentId: 'chegada', index: 1 });
  });

  it('filtra por linha, situação e ponto de vista', () => {
    const plan: ScenePlan = {
      nodeId: 'casa',
      status: 'draft',
      pov: { id: 'ines', name: 'Inês', categoryId: 'category-character' },
      goal: '',
      conflict: '',
      outcome: '',
      threads: [{ id: 'heranca', name: 'A herança', kind: 'main', tone: 1 }],
    };
    expect(matches(plan, { threadId: '', status: '', povId: '' })).toBe(true);
    expect(matches(plan, { threadId: 'heranca', status: 'draft', povId: 'ines' })).toBe(true);
    expect(matches(plan, { threadId: 'outra', status: '', povId: '' })).toBe(false);
    expect(matches(plan, { threadId: '', status: 'none', povId: '' })).toBe(false);
    expect(matches(undefined, { threadId: '', status: 'none', povId: '' })).toBe(true);
  });
});
