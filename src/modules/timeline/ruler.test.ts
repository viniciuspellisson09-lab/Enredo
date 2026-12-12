import { describe, expect, it } from 'vitest';

import type { RulerMark } from '@/shared/api';

import { canZoomIn, fitScale, MAX_TRACK, pack, spanOf, trackWidth, visibleMarks } from './ruler';

describe('régua', () => {
  it('cobre de o primeiro começo ao último fim, com margem', () => {
    const event = (startDay: number, endDay: number) =>
      ({ startDay, endDay }) as Parameters<typeof spanOf>[0][number];
    const period = (startDay: number, endDay: number | null) =>
      ({ startDay, endDay }) as Parameters<typeof spanOf>[1][number];
    expect(spanOf([], [])).toBeNull();
    const span = spanOf([event(100, 100), event(300, 320)], [period(50, null)]);
    expect(span?.start).toBeLessThan(50);
    expect(span?.end).toBeGreaterThan(321);
    if (!span) throw new Error('sem trecho');
    const scale = fitScale(span, 900);
    expect(trackWidth(span, scale)).toBe(900);
    expect(canZoomIn(span, scale)).toBe(true);
    expect(canZoomIn(span, MAX_TRACK / (span.end - span.start))).toBe(false);
  });

  it('põe cada item na primeira linha livre, sem sobrepor', () => {
    const items = [
      { x: 0, w: 100 },
      { x: 50, w: 40 },
      { x: 120, w: 30 },
      { x: 60, w: 10 },
    ];
    const { placed, rows } = pack(
      items,
      (item) => item.x,
      (item) => item.w,
    );
    expect(rows).toBe(3);
    expect(placed.map((p) => [p.x, p.row])).toEqual([
      [0, 0],
      [50, 1],
      [60, 2],
      [120, 0],
    ]);
  });

  it('mostra as marcas que cabem, anos antes de meses', () => {
    const marks: RulerMark[] = [
      { day: 0, label: 'Janeiro 1890', level: 'year' },
      { day: 31, label: 'Fevereiro', level: 'month' },
      { day: 59, label: 'Março', level: 'month' },
      { day: 90, label: 'Abril', level: 'month' },
    ];
    const shown = visibleMarks(marks, (day) => day * 2, 72);
    expect(shown.map((mark) => mark.label)).toEqual(['Janeiro 1890', 'Março']);
  });
});
