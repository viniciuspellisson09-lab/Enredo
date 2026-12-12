/**
 * Regras puras da tela de Arcos: a marca e os campos de um ponto, o assunto
 * do arco como valor de lista e a geometria da linha de tensão.
 */
import type { ArcFields, ArcMark, ArcPoint, ArcPointFields, ArcSummary } from '@/shared/api';

export const TENSIONS = [1, 2, 3, 4, 5] as const;

export function markOf(point: ArcPoint): ArcMark | null {
  if (point.scene) return { kind: 'scene', id: point.scene.id };
  if (point.card) return { kind: 'card', id: point.card.id };
  if (point.event) return { kind: 'event', id: point.event.id };
  return null;
}

export function fieldsOf(point: ArcPoint): ArcPointFields {
  return { state: point.state, tension: point.tension, note: point.note, mark: markOf(point) };
}

/** `entity:<id>`, `thread:<id>` ou vazio (o assunto foi apagado de vez). */
export function subjectOf(arc: ArcSummary): string {
  if (arc.entity) return `entity:${arc.entity.id}`;
  if (arc.thread) return `thread:${arc.thread.id}`;
  return '';
}

export function subjectFields(value: string): Pick<ArcFields, 'entityId' | 'threadId'> {
  const [kind, ...rest] = value.split(':');
  const id = rest.join(':');
  if (kind === 'entity' && id) return { entityId: id, threadId: null };
  if (kind === 'thread' && id) return { entityId: null, threadId: id };
  return { entityId: null, threadId: null };
}

export function arcFieldsOf(arc: ArcSummary): ArcFields {
  return {
    name: arc.name,
    description: arc.description,
    ...subjectFields(subjectOf(arc)),
  };
}

/** Medidas da linha de tensão, em pixels do SVG. */
export const CHART = {
  step: 72,
  height: 176,
  top: 16,
  bottom: 30,
  left: 36,
  right: 28,
} as const;

/** Onde fica cada ponto: um passo por ponto, a tensão 5 no alto. */
export function chartGeometry(tensions: number[]): {
  width: number;
  points: { x: number; y: number }[];
  levelY: (tension: number) => number;
} {
  const inner = CHART.height - CHART.top - CHART.bottom;
  const levelY = (tension: number) => CHART.top + ((5 - tension) / 4) * inner;
  const points = tensions.map((tension, index) => ({
    x: CHART.left + CHART.step / 2 + index * CHART.step,
    y: levelY(tension),
  }));
  const width = CHART.left + Math.max(tensions.length, 6) * CHART.step + CHART.right;
  return { width, points, levelY };
}

/**
 * Se o ponto pode trocar de lugar com o vizinho (`-1` acima, `1` abaixo).
 * Dois pontos na ordem do livro não trocam: quem decide é o livro.
 */
export function canStep(points: readonly ArcPoint[], index: number, step: -1 | 1): boolean {
  const point = points[index];
  const other = points[index + step];
  if (!point || !other) return false;
  return !(point.inBookOrder && other.inBookOrder);
}

/** Corta um nome no limite do núcleo, sem partir um caractere. */
export function clip(name: string, max = 120): string {
  return Array.from(name).slice(0, max).join('');
}
