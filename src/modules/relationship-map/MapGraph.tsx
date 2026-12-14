import { memo, useEffect, useRef, useState, type PointerEvent } from 'react';

import type { RelationshipGraph, RelationshipType } from '@/shared/api';
import { cn } from '@/shared/lib/utils';

import type { Layout } from './layout';
import { ALL_LABELS, labelOnLeft, neighbourhood, viewBoxFor } from './map-view';

const RADIUS = { node: 6, center: 8 };

interface Drag {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
}

function svgPoint(svg: SVGSVGElement, clientX: number, clientY: number) {
  const matrix = svg.getScreenCTM();
  if (!matrix) return { x: clientX, y: clientY };
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  return { x: Math.round(point.x * 10) / 10, y: Math.round(point.y * 10) / 10 };
}

/**
 * O desenho do mapa: fichas como pontos com nome, relações como fios. Só para
 * ver e arrastar; a lista ao lado diz o mesmo e é o caminho pelo teclado.
 * Clicar numa ficha a escolhe; arrastar a fixa no lugar onde for solta.
 */
export const MapGraph = memo(function MapGraph({
  graph,
  layout,
  types,
  selectedId,
  matches,
  label,
  onSelect,
  onPin,
}: {
  graph: RelationshipGraph;
  layout: Layout;
  types: readonly RelationshipType[];
  selectedId: string | null;
  matches: ReadonlySet<string>;
  label: string;
  onSelect: (id: string) => void;
  onPin: (id: string, x: number, y: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const near = neighbourhood(graph.edges, selectedId);
  const allLabels = graph.nodes.length <= ALL_LABELS;
  const typeOf = new Map(types.map((type) => [type.id, type]));
  const at = (id: string) => {
    if (drag?.id === id) return { x: drag.x, y: drag.y };
    return layout.positions.get(id) ?? { x: 0, y: 0 };
  };
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setArea({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(svg);
    return () => {
      observer.disconnect();
    };
  }, []);
  const { minX, minY, width, height } = viewBoxFor(layout.bounds, area);

  const start = (id: string) => (event: PointerEvent<SVGGElement>) => {
    if (event.button !== 0) return;
    const svg = svgRef.current;
    if (!svg) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = at(id);
    setDrag({
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x,
      y,
      moved: false,
    });
  };
  const move = (event: PointerEvent<SVGGElement>) => {
    const svg = svgRef.current;
    if (!drag || !svg || event.pointerId !== drag.pointerId) return;
    const moved =
      drag.moved || Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4;
    if (!moved) return;
    setDrag({ ...drag, ...svgPoint(svg, event.clientX, event.clientY), moved });
  };
  const end = (event: PointerEvent<SVGGElement>) => {
    if (drag?.pointerId !== event.pointerId) return;
    setDrag(null);
    if (drag.moved) onPin(drag.id, drag.x, drag.y);
    else onSelect(drag.id);
  };

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={label}
      viewBox={`${String(minX)} ${String(minY)} ${String(width)} ${String(height)}`}
      preserveAspectRatio="xMidYMid meet"
      className="block h-full w-full touch-none text-foreground select-none"
    >
      <defs>
        <marker
          id="mapa-seta"
          viewBox="0 0 10 10"
          refX="10"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" className="fill-muted-foreground" />
        </marker>
      </defs>
      <g aria-hidden="true">
        {graph.edges.map((edge) => {
          const from = at(edge.sourceId);
          const to = at(edge.targetId);
          const type = typeOf.get(edge.typeId);
          const touching =
            selectedId !== null && (edge.sourceId === selectedId || edge.targetId === selectedId);
          const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
          const radius = edge.targetId === graph.centerId ? RADIUS.center : RADIUS.node;
          const endX = to.x - ((to.x - from.x) / length) * (radius + 3);
          const endY = to.y - ((to.y - from.y) / length) * (radius + 3);
          return (
            <g key={edge.id}>
              <line
                x1={from.x}
                y1={from.y}
                x2={type?.directed ? endX : to.x}
                y2={type?.directed ? endY : to.y}
                strokeWidth={touching ? 1.75 : 1}
                className={touching ? 'stroke-foreground' : 'stroke-muted-foreground/45'}
                {...(type?.directed ? { markerEnd: 'url(#mapa-seta)' } : {})}
              />
              {touching && type ? (
                <text
                  x={(from.x + to.x) / 2}
                  y={(from.y + to.y) / 2 - 4}
                  textAnchor="middle"
                  className="fill-muted-foreground stroke-background font-sans text-[10px] [paint-order:stroke] [stroke-width:3px]"
                >
                  {type.name}
                </text>
              ) : null}
            </g>
          );
        })}
        {graph.nodes.map((node) => {
          const { x, y } = at(node.id);
          const center = node.id === graph.centerId;
          const selected = node.id === selectedId;
          const found = matches.has(node.id);
          const placed = layout.positions.get(node.id);
          const showLabel = allLabels || center || near.has(node.id) || found;
          const left = labelOnLeft(
            x,
            graph.edges.flatMap((edge) =>
              edge.sourceId === node.id
                ? [at(edge.targetId).x]
                : edge.targetId === node.id
                  ? [at(edge.sourceId).x]
                  : [],
            ),
          );
          const faded = selectedId !== null && !near.has(node.id) && !found;
          return (
            <g
              key={node.id}
              data-node-id={node.id}
              className={cn(
                'cursor-grab',
                drag?.id === node.id && 'cursor-grabbing',
                faded && 'opacity-55',
              )}
              onPointerDown={start(node.id)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={() => {
                setDrag(null);
              }}
            >
              <circle cx={x} cy={y} r={14} className="fill-transparent" />
              {selected || found ? (
                <circle
                  cx={x}
                  cy={y}
                  r={(center ? RADIUS.center : RADIUS.node) + 4}
                  fill="none"
                  strokeWidth={found && !selected ? 1.5 : 2}
                  strokeDasharray={found && !selected ? '2 2' : undefined}
                  className="stroke-primary"
                />
              ) : null}
              <circle
                cx={x}
                cy={y}
                r={center ? RADIUS.center : RADIUS.node}
                strokeWidth={1.5}
                className={cn(
                  center ? 'fill-primary stroke-primary' : 'stroke-foreground',
                  !center && (node.distance === 2 ? 'fill-background' : 'fill-foreground'),
                )}
              />
              {placed?.pinned ? (
                <rect x={x + 5} y={y - 10} width={4} height={4} className="fill-primary" />
              ) : null}
              {showLabel ? (
                <text
                  x={left ? x - 12 : x + 12}
                  y={y}
                  textAnchor={left ? 'end' : 'start'}
                  dominantBaseline="middle"
                  className={cn(
                    'fill-foreground stroke-background font-serif [paint-order:stroke] [stroke-width:4px]',
                    center || selected ? 'text-[13px] font-semibold' : 'text-[12px]',
                  )}
                >
                  {node.name}
                </text>
              ) : null}
            </g>
          );
        })}
      </g>
    </svg>
  );
});
