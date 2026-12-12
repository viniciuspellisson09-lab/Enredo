/**
 * Posições do mapa de relações, calculadas com d3-force (só o cálculo; o
 * desenho é nosso). O resultado depende só da entrada: os nós entram em ordem
 * de id, o sorteio usa uma semente fixa e o número de passos é fixo, então o
 * mesmo mapa sempre sai com o mesmo desenho.
 */
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';

import type { MapEdge, MapNode, MapPin } from '@/shared/api';

export interface Placed {
  id: string;
  x: number;
  y: number;
  pinned: boolean;
}

export interface Layout {
  positions: Map<string, Placed>;
  /** Caixa que contém todos os nós, com folga para os nomes. */
  bounds: { minX: number; minY: number; width: number; height: number };
}

interface Body extends SimulationNodeDatum {
  id: string;
}

/** Gerador congruente linear (o mesmo do d3), com semente fixa. */
export function seeded(seed = 0x2545f491): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Menos passos em mapas grandes: o desenho ainda assenta e a tela não trava. */
export function ticksFor(count: number): number {
  if (count <= 150) return 300;
  return Math.max(80, Math.round((300 * 150) / count));
}

const PAD = { x: 40, y: 32, label: 120 };

export function layoutMap(
  nodes: readonly MapNode[],
  edges: readonly MapEdge[],
  pins: readonly MapPin[],
  centerId: string | null,
): Layout {
  const pinned = new Map(pins.map((pin) => [pin.entityId, pin]));
  const bodies: Body[] = [...nodes]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((node) => {
      const pin = pinned.get(node.id);
      if (pin) return { id: node.id, x: pin.x, y: pin.y, fx: pin.x, fy: pin.y };
      if (node.id === centerId) return { id: node.id, x: 0, y: 0, fx: 0, fy: 0 };
      return { id: node.id };
    });
  const known = new Set(bodies.map((body) => body.id));
  const links: SimulationLinkDatum<Body>[] = [...edges]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .filter((edge) => known.has(edge.sourceId) && known.has(edge.targetId))
    .map((edge) => ({ source: edge.sourceId, target: edge.targetId }));

  const simulation = forceSimulation(bodies)
    .randomSource(seeded())
    .force(
      'link',
      forceLink<Body, SimulationLinkDatum<Body>>(links)
        .id((body) => body.id)
        .distance(110),
    )
    .force('charge', forceManyBody<Body>().strength(-320).distanceMax(600))
    .force('collide', forceCollide<Body>(34))
    .force('x', forceX<Body>(0).strength(0.04))
    .force('y', forceY<Body>(0).strength(0.06))
    .stop();
  simulation.tick(ticksFor(bodies.length));

  const positions = new Map<string, Placed>();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const body of bodies) {
    const x = Math.round((body.x ?? 0) * 10) / 10;
    const y = Math.round((body.y ?? 0) * 10) / 10;
    positions.set(body.id, { id: body.id, x, y, pinned: pinned.has(body.id) });
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  if (bodies.length === 0) {
    minX = 0;
    minY = 0;
    maxX = 0;
    maxY = 0;
  }
  // Nomes podem ficar de qualquer lado do ponto.
  return {
    positions,
    bounds: {
      minX: minX - PAD.x - PAD.label,
      minY: minY - PAD.y,
      width: maxX - minX + (PAD.x + PAD.label) * 2,
      height: maxY - minY + PAD.y * 2,
    },
  };
}
