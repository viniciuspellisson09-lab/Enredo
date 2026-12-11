import type { ManuscriptNode, PlanStatus, ScenePlan } from '@/shared/api';

/**
 * Regras do Storyboard, sem interface: as faixas (um capítulo cada) e para
 * onde uma cena vai a cada comando. Quem valida de fato é o núcleo.
 */

export interface Placement {
  parentId: string;
  /** Posição entre as cenas do capítulo, contada sem a cena que se move. */
  index: number;
}

export interface Lane {
  chapter: ManuscriptNode;
  /** A parte do capítulo, se ele estiver numa. */
  part: ManuscriptNode | null;
  scenes: ManuscriptNode[];
}

/** Um capítulo por faixa, na ordem de leitura (`nodes` já vem nessa ordem). */
export function lanesOf(nodes: readonly ManuscriptNode[]): Lane[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const lanes: Lane[] = [];
  const byChapter = new Map<string, Lane>();
  for (const node of nodes) {
    if (node.kind === 'chapter') {
      const parent = node.parentId === null ? undefined : byId.get(node.parentId);
      const lane: Lane = {
        chapter: node,
        part: parent?.kind === 'part' ? parent : null,
        scenes: [],
      };
      lanes.push(lane);
      byChapter.set(node.id, lane);
    } else if (node.kind === 'scene' && node.parentId !== null) {
      byChapter.get(node.parentId)?.scenes.push(node);
    }
  }
  for (const lane of lanes) lane.scenes.sort((a, b) => a.position - b.position);
  return lanes;
}

function laneOf(lanes: readonly Lane[], sceneId: string): number {
  return lanes.findIndex((lane) => lane.scenes.some((scene) => scene.id === sceneId));
}

/** Fim do capítulo, sem contar a cena que se move. */
export function endOf(lanes: readonly Lane[], chapterId: string, movingId: string): Placement {
  const lane = lanes.find((candidate) => candidate.chapter.id === chapterId);
  return {
    parentId: chapterId,
    index: lane ? lane.scenes.filter((scene) => scene.id !== movingId).length : 0,
  };
}

/**
 * Uma posição antes (`-1`) ou depois (`1`) na ordem de leitura. Na borda do
 * capítulo, a cena passa ao capítulo vizinho (fim do anterior, começo do
 * seguinte). `null` quando não há para onde ir.
 */
export function stepTarget(
  lanes: readonly Lane[],
  sceneId: string,
  step: -1 | 1,
): Placement | null {
  const at = laneOf(lanes, sceneId);
  const lane = lanes[at];
  if (!lane) return null;
  const index = lane.scenes.findIndex((scene) => scene.id === sceneId);
  const next = index + step;
  if (next >= 0 && next < lane.scenes.length) return { parentId: lane.chapter.id, index: next };
  const neighbor = lanes[at + step];
  if (!neighbor) return null;
  return step === -1
    ? endOf(lanes, neighbor.chapter.id, sceneId)
    : { parentId: neighbor.chapter.id, index: 0 };
}

/** Capítulo vizinho: fim do anterior (`-1`) ou começo do seguinte (`1`). */
export function chapterTarget(
  lanes: readonly Lane[],
  sceneId: string,
  step: -1 | 1,
): Placement | null {
  const neighbor = lanes[laneOf(lanes, sceneId) + step];
  if (laneOf(lanes, sceneId) === -1 || !neighbor) return null;
  return step === -1
    ? endOf(lanes, neighbor.chapter.id, sceneId)
    : { parentId: neighbor.chapter.id, index: 0 };
}

/** Soltar a cena `movingId` antes ou depois da cena `overId`. */
export function besideTarget(
  lanes: readonly Lane[],
  movingId: string,
  overId: string,
  side: 'before' | 'after',
): Placement | null {
  const lane = lanes[laneOf(lanes, overId)];
  if (!lane || movingId === overId) return null;
  const others = lane.scenes.filter((scene) => scene.id !== movingId);
  const index = others.findIndex((scene) => scene.id === overId);
  return { parentId: lane.chapter.id, index: index + (side === 'after' ? 1 : 0) };
}

/** Diz se o lugar é o mesmo em que a cena já está. */
export function isSamePlace(lanes: readonly Lane[], sceneId: string, to: Placement): boolean {
  const lane = lanes[laneOf(lanes, sceneId)];
  if (lane?.chapter.id !== to.parentId) return false;
  return lane.scenes.findIndex((scene) => scene.id === sceneId) === to.index;
}

export interface StoryboardFilter {
  threadId: string;
  status: PlanStatus | 'none' | '';
  povId: string;
}

/** Diz se a cena passa no filtro (filtro vazio: todas passam). */
export function matches(plan: ScenePlan | undefined, filter: StoryboardFilter): boolean {
  if (filter.threadId && !plan?.threads.some((thread) => thread.id === filter.threadId)) {
    return false;
  }
  if (filter.status === 'none' && (plan?.status ?? null) !== null) return false;
  if (filter.status && filter.status !== 'none' && plan?.status !== filter.status) return false;
  if (filter.povId && plan?.pov?.id !== filter.povId) return false;
  return true;
}
