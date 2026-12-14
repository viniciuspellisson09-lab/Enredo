import { describe, expect, it } from 'vitest';

import type { MapEdge, MapNode } from '@/shared/api';

import { layoutMap, seeded, ticksFor } from './layout';

const node = (id: string): MapNode => ({
  id,
  name: id,
  categoryId: 'c',
  distance: null,
  degree: 1,
});
const edge = (id: string, sourceId: string, targetId: string): MapEdge => ({
  id,
  typeId: 't',
  sourceId,
  targetId,
  state: '',
  intensity: null,
});

const nodes = ['ines', 'bento', 'rita', 'porto', 'farol'].map(node);
const edges = [
  edge('1', 'ines', 'bento'),
  edge('2', 'bento', 'rita'),
  edge('3', 'rita', 'porto'),
  edge('4', 'ines', 'farol'),
];

const plain = (layout: ReturnType<typeof layoutMap>) => [...layout.positions.values()];

describe('desenho do mapa', () => {
  it('a mesma entrada sai sempre com o mesmo desenho, em qualquer ordem', () => {
    const first = layoutMap(nodes, edges, [], 'ines');
    const again = layoutMap([...nodes].reverse(), [...edges].reverse(), [], 'ines');
    expect(plain(again).sort((a, b) => a.id.localeCompare(b.id))).toEqual(
      plain(first).sort((a, b) => a.id.localeCompare(b.id)),
    );
    expect(first.positions.get('ines')).toMatchObject({ x: 0, y: 0 });
  });

  it('as fichas fixadas ficam onde o autor pôs, e as outras se afastam', () => {
    const layout = layoutMap(nodes, edges, [{ entityId: 'porto', x: 400, y: -120 }], 'ines');
    expect(layout.positions.get('porto')).toEqual({ id: 'porto', x: 400, y: -120, pinned: true });
    const placed = plain(layout);
    for (const a of placed) {
      for (const b of placed) {
        if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(30);
      }
    }
    expect(layout.bounds.width).toBeGreaterThan(400);
  });

  it('o sorteio é repetível e mapas grandes dão menos passos', () => {
    const one = seeded();
    const two = seeded();
    expect([one(), one(), one()]).toEqual([two(), two(), two()]);
    expect(ticksFor(40)).toBe(300);
    expect(ticksFor(1000)).toBe(80);
  });
});
