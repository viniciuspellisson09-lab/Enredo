import { describe, expect, it } from 'vitest';

import type { Board, PlotCard } from '@/shared/api';

import { besideCard, cellsOf, endOfCell, isSameCardPlace, stepColumn, stepInCell } from './boards';

function card(id: string, columnId: string, laneId: string | null, position: number): PlotCard {
  return {
    id,
    boardId: 'quadro',
    columnId,
    laneId,
    position,
    title: id,
    summary: '',
    kind: 'scene',
    status: null,
    scene: null,
    entities: [],
    threads: [],
    createdAt: '',
    updatedAt: '',
  };
}

const board: Board = {
  id: 'quadro',
  name: 'Estrutura',
  description: '',
  position: 0,
  cardCount: 4,
  createdAt: '',
  updatedAt: '',
  columns: [
    { id: 'ato-1', name: 'Ato I', position: 0 },
    { id: 'ato-2', name: 'Ato II', position: 1 },
  ],
  lanes: [
    {
      id: 'faixa',
      thread: { id: 'heranca', name: 'A herança', kind: 'main', tone: 1 },
      position: 0,
    },
  ],
  cards: [
    card('b', 'ato-1', null, 1),
    card('a', 'ato-1', null, 0),
    card('c', 'ato-1', 'faixa', 0),
    card('d', 'ato-2', 'faixa', 0),
  ],
};

describe('quadro', () => {
  it('agrupa os cartões por casa, na ordem gravada', () => {
    expect(
      cellsOf(board)
        .get('ato-1|')
        ?.map((item) => item.id),
    ).toEqual(['a', 'b']);
    expect(
      cellsOf(board)
        .get('ato-1|faixa')
        ?.map((item) => item.id),
    ).toEqual(['c']);
  });

  it('anda dentro da casa e passa à coluna vizinha na mesma faixa', () => {
    expect(stepInCell(board, 'a', 1)).toEqual({ columnId: 'ato-1', laneId: null, index: 1 });
    expect(stepInCell(board, 'a', -1)).toBeNull();
    expect(stepColumn(board, 'c', 1)).toEqual({ columnId: 'ato-2', laneId: 'faixa', index: 1 });
    expect(stepColumn(board, 'c', -1)).toBeNull();
    expect(endOfCell(board, 'ato-1', null, 'a')).toEqual({
      columnId: 'ato-1',
      laneId: null,
      index: 1,
    });
  });

  it('solta acima ou abaixo de outro cartão, sem contar o que se move', () => {
    expect(besideCard(board, 'd', 'a', 'after')).toEqual({
      columnId: 'ato-1',
      laneId: null,
      index: 1,
    });
    expect(besideCard(board, 'a', 'b', 'after')).toEqual({
      columnId: 'ato-1',
      laneId: null,
      index: 1,
    });
    expect(isSameCardPlace(board, 'b', { columnId: 'ato-1', laneId: null, index: 1 })).toBe(true);
  });
});
