/**
 * Contas da régua proporcional: o trecho de tempo mostrado, a escala em
 * pixels por dia, a arrumação dos acontecimentos em linhas sem sobreposição
 * e as marcas do eixo que cabem sem se atropelar.
 */
import type { MarkLevel, Period, RulerMark, TimelineEvent } from '@/shared/api';

/** Trecho mostrado, em dias da linha comum (começo inclusive, fim exclusive). */
export interface Span {
  start: number;
  end: number;
}

/** Quantas faixas uma vista pode ter (a mesma regra do núcleo). */
export const MAX_LANES = 40;

/** Largura máxima da faixa, para o navegador não sofrer com séculos ampliados. */
export const MAX_TRACK = 400_000;

export function spanOf(events: TimelineEvent[], periods: Period[]): Span | null {
  const starts = [...events.map((e) => e.startDay), ...periods.map((p) => p.startDay)];
  if (starts.length === 0) return null;
  const ends = [
    ...events.map((e) => e.endDay),
    ...periods.flatMap((p) => (p.endDay === null ? [p.startDay] : [p.endDay])),
  ];
  const first = Math.min(...starts);
  const last = Math.max(...ends, first) + 1;
  // Um pouco de margem nas pontas, para o primeiro nome não colar no começo.
  const pad = Math.max(1, (last - first) * 0.02);
  return { start: first - pad, end: last + pad };
}

/** Pixels por dia para o trecho caber inteiro na largura. */
export function fitScale(span: Span, width: number): number {
  return Math.max(width, 1) / (span.end - span.start);
}

export function trackWidth(span: Span, scale: number): number {
  return Math.ceil((span.end - span.start) * scale);
}

export function canZoomIn(span: Span, scale: number): boolean {
  return trackWidth(span, scale * 2) <= MAX_TRACK;
}

export interface Placed<T> {
  item: T;
  x: number;
  width: number;
  row: number;
}

/**
 * Cada item na primeira linha em que cabe, da esquerda para a direita. Os
 * itens chegam na ordem do tempo, então a ordem do teclado é a do tempo.
 */
export function pack<T>(
  items: T[],
  xOf: (item: T) => number,
  widthOf: (item: T) => number,
  gap = 12,
): { placed: Placed<T>[]; rows: number } {
  const ends: number[] = [];
  const placed = items
    .map((item) => ({ item, x: xOf(item), width: widthOf(item) }))
    .sort((a, b) => a.x - b.x)
    .map(({ item, x, width }) => {
      let row = ends.findIndex((end) => end + gap <= x);
      if (row < 0) {
        row = ends.length;
        ends.push(0);
      }
      ends[row] = x + width;
      return { item, x, width, row };
    });
  return { placed, rows: Math.max(ends.length, 1) };
}

const LEVEL_RANK: Record<MarkLevel, number> = { year: 0, month: 1, day: 2 };

/**
 * Marcas que cabem com folga, as de nível mais alto primeiro (anos antes de
 * meses, meses antes de dias).
 */
export function visibleMarks(
  marks: RulerMark[],
  xOf: (day: number) => number,
  minGap = 72,
): (RulerMark & { x: number })[] {
  const shown: (RulerMark & { x: number })[] = [];
  const byLevel = [...marks].sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level]);
  for (const mark of byLevel) {
    const x = xOf(mark.day);
    if (shown.every((other) => Math.abs(other.x - x) >= minGap)) shown.push({ ...mark, x });
  }
  return shown.sort((a, b) => a.x - b.x);
}

let context: CanvasRenderingContext2D | null | undefined;

/** Largura do texto na fonte das etiquetas da régua (estimada sem canvas). */
export function labelWidth(text: string): number {
  if (context === undefined) {
    try {
      context = document.createElement('canvas').getContext('2d');
    } catch {
      context = null;
    }
    if (context) context.font = '13px "Literata", serif';
  }
  return context ? Math.ceil(context.measureText(text).width) : Array.from(text).length * 7.5;
}
