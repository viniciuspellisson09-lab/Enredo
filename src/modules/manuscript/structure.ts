import type { ManuscriptNode, NodeKind } from '@/shared/api';

/**
 * Regras de movimento da estrutura, sem interface. Decidem para onde um item
 * vai a cada comando; quem valida de fato é o núcleo, que recusa qualquer
 * posição fora da hierarquia.
 */

/** Um lugar na árvore: `parentId` nulo é a raiz do livro. */
export interface Placement {
  parentId: string | null;
  /** Posição entre os irmãos, contada sem o item que está sendo movido. */
  index: number;
}

export type MoveDirection = 'up' | 'down' | 'in' | 'out';

/** Diz se um item do tipo `kind` pode ficar dentro de `parent` (`null` é a raiz). */
export function canBeInside(kind: NodeKind, parent: NodeKind | null): boolean {
  if (parent === null) return kind === 'part' || kind === 'chapter';
  if (parent === 'part') return kind === 'chapter';
  if (parent === 'chapter') return kind === 'scene';
  return false;
}

/** Nível de recuo de cada item, a partir dos pais. */
export function depthOf(nodes: readonly ManuscriptNode[]): Map<string, number> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const depths = new Map<string, number>();
  for (const node of nodes) {
    let depth = 0;
    let parent = node.parentId === null ? undefined : byId.get(node.parentId);
    while (parent && depth < 8) {
      depth += 1;
      parent = parent.parentId === null ? undefined : byId.get(parent.parentId);
    }
    depths.set(node.id, depth);
  }
  return depths;
}

/**
 * Diz se o item guarda texto próprio: cenas sempre; capítulos enquanto não
 * tiverem cenas. Partes só agrupam capítulos.
 */
export function holdsText(nodes: readonly ManuscriptNode[], node: ManuscriptNode): boolean {
  if (node.kind === 'scene') return true;
  if (node.kind === 'part') return false;
  return !nodes.some((other) => other.parentId === node.id);
}

/** Palavras de cada item somadas às dos itens dentro dele. */
export function wordTotals(nodes: readonly ManuscriptNode[]): Map<string, number> {
  const totals = new Map(nodes.map((node) => [node.id, node.wordCount]));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const node of nodes) {
    let parent = node.parentId === null ? undefined : byId.get(node.parentId);
    let guard = 0;
    while (parent && guard < 8) {
      totals.set(parent.id, (totals.get(parent.id) ?? 0) + node.wordCount);
      parent = parent.parentId === null ? undefined : byId.get(parent.parentId);
      guard += 1;
    }
  }
  return totals;
}

function siblingsOf(nodes: readonly ManuscriptNode[], parentId: string | null): ManuscriptNode[] {
  return nodes
    .filter((node) => node.parentId === parentId)
    .sort((left, right) => left.position - right.position);
}

/** Capítulos do livro na ordem de leitura (`nodes` já vem nessa ordem). */
function chaptersInReadingOrder(nodes: readonly ManuscriptNode[]): ManuscriptNode[] {
  return nodes.filter((node) => node.kind === 'chapter');
}

/**
 * Para onde o item vai com um comando de teclado ou de menu. `null` quando o
 * movimento não existe (por exemplo, subir o primeiro item).
 *
 * - Partes e capítulos sobem e descem entre os irmãos, sem mudar de nível.
 * - "Para dentro" leva um capítulo da raiz para o fim da parte logo acima.
 * - "Para fora" tira um capítulo da parte e o coloca logo depois dela.
 * - Cenas não mudam de nível: na borda de um capítulo, passam ao capítulo
 *   vizinho na ordem de leitura.
 */
export function moveTarget(
  nodes: readonly ManuscriptNode[],
  id: string,
  direction: MoveDirection,
): Placement | null {
  const node = nodes.find((candidate) => candidate.id === id);
  if (!node) return null;
  const siblings = siblingsOf(nodes, node.parentId);
  const index = siblings.findIndex((sibling) => sibling.id === id);

  switch (direction) {
    case 'up': {
      if (index > 0) return { parentId: node.parentId, index: index - 1 };
      if (node.kind !== 'scene') return null;
      const chapters = chaptersInReadingOrder(nodes);
      const previous = chapters[chapters.findIndex((chapter) => chapter.id === node.parentId) - 1];
      if (!previous) return null;
      return { parentId: previous.id, index: siblingsOf(nodes, previous.id).length };
    }
    case 'down': {
      if (index < siblings.length - 1) return { parentId: node.parentId, index: index + 1 };
      if (node.kind !== 'scene') return null;
      const chapters = chaptersInReadingOrder(nodes);
      const current = chapters.findIndex((chapter) => chapter.id === node.parentId);
      const next = current === -1 ? undefined : chapters[current + 1];
      if (!next) return null;
      return { parentId: next.id, index: 0 };
    }
    case 'in': {
      if (node.kind !== 'chapter' || node.parentId !== null) return null;
      const above = siblings[index - 1];
      if (above?.kind !== 'part') return null;
      return { parentId: above.id, index: siblingsOf(nodes, above.id).length };
    }
    case 'out': {
      if (node.kind !== 'chapter' || node.parentId === null) return null;
      const roots = siblingsOf(nodes, null);
      const part = roots.findIndex((root) => root.id === node.parentId);
      if (part === -1) return null;
      return { parentId: null, index: part + 1 };
    }
  }
}

function isInside(nodes: readonly ManuscriptNode[], id: string, ancestorId: string): boolean {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  let current = byId.get(id);
  let steps = 0;
  while (current && steps < 8) {
    if (current.id === ancestorId) return true;
    current = current.parentId === null ? undefined : byId.get(current.parentId);
    steps += 1;
  }
  return false;
}

/** Posição de `target` entre os irmãos, contada sem o item `movingId`. */
function indexWithout(
  nodes: readonly ManuscriptNode[],
  target: ManuscriptNode,
  movingId: string,
): number {
  return siblingsOf(nodes, target.parentId)
    .filter((sibling) => sibling.id !== movingId)
    .findIndex((sibling) => sibling.id === target.id);
}

function childCountWithout(
  nodes: readonly ManuscriptNode[],
  parentId: string,
  movingId: string,
): number {
  return siblingsOf(nodes, parentId).filter((sibling) => sibling.id !== movingId).length;
}

/**
 * Para onde o item arrastado vai ao ser solto sobre a linha de `overId`, na
 * metade de cima (`before`) ou de baixo (`after`). `null` quando ali não é um
 * lugar válido; a interface então não mostra o indicador de soltura.
 *
 * A regra segue o que se vê na lista: soltar logo abaixo da linha de um
 * capítulo ou de uma parte coloca o item como primeiro lá dentro, quando o
 * tipo permite; soltar logo acima coloca antes.
 */
export function dropTarget(
  nodes: readonly ManuscriptNode[],
  draggedId: string,
  overId: string,
  side: 'before' | 'after',
): Placement | null {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const dragged = byId.get(draggedId);
  const over = byId.get(overId);
  if (!dragged || !over) return null;
  // Um item não pode ir para dentro de si mesmo.
  if (isInside(nodes, over.id, dragged.id)) return null;

  const beside = (target: ManuscriptNode, where: 'before' | 'after'): Placement => ({
    parentId: target.parentId,
    index: indexWithout(nodes, target, dragged.id) + (where === 'after' ? 1 : 0),
  });
  const firstInside = (parent: ManuscriptNode): Placement => ({ parentId: parent.id, index: 0 });
  const lastInside = (parent: ManuscriptNode): Placement => ({
    parentId: parent.id,
    index: childCountWithout(nodes, parent.id, dragged.id),
  });
  /** O item da raiz que contém `node` (ou ele mesmo). */
  const rootOf = (node: ManuscriptNode): ManuscriptNode => {
    let current = node;
    let steps = 0;
    while (current.parentId !== null && steps < 8) {
      const parent = byId.get(current.parentId);
      if (!parent) break;
      current = parent;
      steps += 1;
    }
    return current;
  };

  switch (dragged.kind) {
    case 'scene': {
      if (over.kind === 'scene') return beside(over, side);
      if (over.kind === 'chapter' && side === 'after') return firstInside(over);
      // Acima de um capítulo ou de uma parte: fim do capítulo anterior.
      if (side === 'before') {
        const chapters = chaptersInReadingOrder(nodes);
        const position = nodes.findIndex((node) => node.id === over.id);
        const previous = chapters
          .filter((chapter) => nodes.findIndex((node) => node.id === chapter.id) < position)
          .at(-1);
        return previous ? lastInside(previous) : null;
      }
      return null;
    }
    case 'chapter': {
      if (over.kind === 'chapter') return beside(over, side);
      if (over.kind === 'scene') {
        const chapter = over.parentId === null ? undefined : byId.get(over.parentId);
        return chapter ? beside(chapter, 'after') : null;
      }
      return side === 'after' ? firstInside(over) : beside(over, 'before');
    }
    case 'part': {
      const root = rootOf(over);
      if (root.id === dragged.id) return null;
      // Sobre algo que está dentro de outra parte: depois dessa parte.
      return beside(root, root.id === over.id ? side : 'after');
    }
  }
}

/** Diz se o lugar é o mesmo em que o item já está (soltar ali não muda nada). */
export function isSamePlace(
  nodes: readonly ManuscriptNode[],
  id: string,
  placement: Placement,
): boolean {
  const node = nodes.find((candidate) => candidate.id === id);
  if (node?.parentId !== placement.parentId) return false;
  const index = siblingsOf(nodes, placement.parentId).findIndex((sibling) => sibling.id === id);
  return index === placement.index;
}
