/** Regras puras da tela do mapa de relações. */
import type { MapEdge, MapNode, MapQuery, RelationshipType } from '@/shared/api';

export const DEFAULT_QUERY: MapQuery = {
  centerId: null,
  distance: 2,
  categoryIds: [],
  typeIds: [],
  untilNodeId: null,
};

/** Acima disso, o mapa geral abre centrado na ficha com mais ligações. */
export const BIG_MAP = 150;
/** Até aqui todos os nomes aparecem; acima, só os da ficha escolhida e vizinhas. */
export const ALL_LABELS = 120;

/** Como a relação se lê a partir da ficha `fromId`. */
export function phraseFor(type: RelationshipType | undefined, edge: MapEdge, fromId: string) {
  if (!type) return '';
  if (edge.targetId === fromId && type.reverseLabel !== null) return type.reverseLabel;
  return type.forwardLabel;
}

function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** Nome que contém o texto procurado, sem diferenciar acentos nem maiúsculas. */
export function matchesName(name: string, text: string): boolean {
  const wanted = folded(text);
  return wanted !== '' && folded(name).includes(wanted);
}

/**
 * Liga ou desliga um item de um filtro em que "nenhum escolhido" quer dizer
 * "todos". Desligar o primeiro item escolhe todos os outros; ligar o último
 * volta a "todos".
 */
export function toggled(chosen: readonly string[], all: readonly string[], id: string): string[] {
  const current = chosen.length === 0 ? [...all] : chosen.filter((item) => all.includes(item));
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
  const ordered = all.filter((item) => next.includes(item));
  return ordered.length === all.length ? [] : ordered;
}

export function isChosen(chosen: readonly string[], id: string): boolean {
  return chosen.length === 0 || chosen.includes(id);
}

/** A ficha com mais ligações (no empate, a primeira da lista). */
export function busiest(nodes: readonly MapNode[]): string | null {
  let best: MapNode | null = null;
  for (const node of nodes) {
    if (!best || node.degree > best.degree) best = node;
  }
  return best?.id ?? null;
}

/** Fichas ligadas à escolhida, com ela mesma. */
export function neighbourhood(edges: readonly MapEdge[], id: string | null): Set<string> {
  const near = new Set<string>();
  if (id === null) return near;
  near.add(id);
  for (const edge of edges) {
    if (edge.sourceId === id) near.add(edge.targetId);
    if (edge.targetId === id) near.add(edge.sourceId);
  }
  return near;
}

/**
 * O nome vai do lado oposto às ligações da ficha, para não cobrir as setas
 * que chegam nela.
 */
export function labelOnLeft(x: number, neighbourXs: readonly number[]): boolean {
  if (neighbourXs.length === 0) return false;
  const pull = neighbourXs.reduce((sum, other) => sum + (other - x), 0) / neighbourXs.length;
  return pull > 1;
}

interface Box {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

/**
 * A janela do desenho: nunca menor que a área na tela (o mapa pequeno fica no
 * tamanho real, sem virar letra de cartaz); o mapa grande encolhe para caber.
 */
export function viewBoxFor(content: Box, area: { width: number; height: number } | null): Box {
  const width = Math.max(content.width, area?.width ?? 0);
  const height = Math.max(content.height, area?.height ?? 0);
  return {
    minX: content.minX + content.width / 2 - width / 2,
    minY: content.minY + content.height / 2 - height / 2,
    width,
    height,
  };
}
