import type { Board, CardKind, CardPlace, PlotCard } from '@/shared/api';

export const CARD_KINDS: CardKind[] = ['scene', 'conflict', 'twist', 'goal', 'reveal', 'other'];

/**
 * Regras do quadro, sem interface: as casas (coluna × faixa) e para onde um
 * cartão vai a cada comando. Quem valida de fato é o núcleo.
 */

/** Chave de uma casa; `null` na faixa é "sem linha". */
export function cellKey(columnId: string, laneId: string | null): string {
  return `${columnId}|${laneId ?? ''}`;
}

/** Cartões de cada casa, na ordem gravada. */
export function cellsOf(board: Board): Map<string, PlotCard[]> {
  const cells = new Map<string, PlotCard[]>();
  for (const card of board.cards) {
    const key = cellKey(card.columnId, card.laneId);
    const list = cells.get(key) ?? [];
    list.push(card);
    cells.set(key, list);
  }
  for (const list of cells.values()) list.sort((a, b) => a.position - b.position);
  return cells;
}

function cellOf(board: Board, card: PlotCard): PlotCard[] {
  return cellsOf(board).get(cellKey(card.columnId, card.laneId)) ?? [];
}

/** Fim de uma casa, sem contar o cartão que se move. */
export function endOfCell(
  board: Board,
  columnId: string,
  laneId: string | null,
  movingId: string,
): CardPlace {
  const cell = cellsOf(board).get(cellKey(columnId, laneId)) ?? [];
  return { columnId, laneId, index: cell.filter((card) => card.id !== movingId).length };
}

/** Uma posição acima (`-1`) ou abaixo (`1`) na mesma casa. */
export function stepInCell(board: Board, cardId: string, step: -1 | 1): CardPlace | null {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (!card) return null;
  const cell = cellOf(board, card);
  const index = cell.findIndex((candidate) => candidate.id === cardId) + step;
  if (index < 0 || index >= cell.length) return null;
  return { columnId: card.columnId, laneId: card.laneId, index };
}

/** Fim da mesma faixa na coluna vizinha (`-1` à esquerda, `1` à direita). */
export function stepColumn(board: Board, cardId: string, step: -1 | 1): CardPlace | null {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (!card) return null;
  const columns = [...board.columns].sort((a, b) => a.position - b.position);
  const next = columns[columns.findIndex((column) => column.id === card.columnId) + step];
  if (!next) return null;
  return endOfCell(board, next.id, card.laneId, cardId);
}

/** Soltar o cartão `movingId` acima ou abaixo do cartão `overId`. */
export function besideCard(
  board: Board,
  movingId: string,
  overId: string,
  side: 'before' | 'after',
): CardPlace | null {
  const over = board.cards.find((card) => card.id === overId);
  if (!over || movingId === overId) return null;
  const others = cellOf(board, over).filter((card) => card.id !== movingId);
  const index = others.findIndex((card) => card.id === overId);
  return {
    columnId: over.columnId,
    laneId: over.laneId,
    index: index + (side === 'after' ? 1 : 0),
  };
}

/** Diz se o lugar é o mesmo em que o cartão já está. */
export function isSameCardPlace(board: Board, cardId: string, place: CardPlace): boolean {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card?.columnId !== place.columnId || card.laneId !== place.laneId) return false;
  return cellOf(board, card).findIndex((candidate) => candidate.id === cardId) === place.index;
}
