import type { ArcPoint } from '@/shared/api';

import { CHART, TENSIONS, chartGeometry } from './arcs';

/**
 * A linha de tensão de um arco: um passo por ponto, tensão de 1 a 5 de baixo
 * para cima. Ponto cheio = segue a ordem do livro; vazado = posto à mão. O
 * desenho é só para ver; a tabela logo abaixo diz o mesmo em texto.
 */
export function TensionChart({
  points,
  tone,
  selectedId,
  label,
}: {
  points: ArcPoint[];
  /** Tom da linha de enredo do arco; sem tom, a cor do texto. */
  tone: number | null;
  selectedId: string | null;
  label: string;
}) {
  const { width, points: placed, levelY } = chartGeometry(points.map((point) => point.tension));
  const stroke = tone === null ? 'currentColor' : `var(--tone-${String(tone)})`;
  const path = placed
    .map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'}${String(x)} ${String(y)}`)
    .join(' ');

  return (
    <div className="max-w-full overflow-x-auto">
      <svg
        role="img"
        aria-label={label}
        width={width}
        height={CHART.height}
        viewBox={`0 0 ${String(width)} ${String(CHART.height)}`}
        className="block text-foreground"
      >
        <g aria-hidden="true">
          {TENSIONS.map((level) => (
            <g key={level}>
              <line
                x1={CHART.left}
                x2={width - CHART.right}
                y1={levelY(level)}
                y2={levelY(level)}
                className="stroke-border"
                strokeWidth={1}
                strokeDasharray={level === 1 ? undefined : '2 4'}
              />
              <text
                x={CHART.left - 12}
                y={levelY(level)}
                dominantBaseline="middle"
                textAnchor="end"
                className="fill-muted-foreground font-sans text-[11px]"
              >
                {level}
              </text>
            </g>
          ))}
          {placed.length > 1 ? (
            <path d={path} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" />
          ) : null}
          {placed.map(({ x, y }, index) => {
            const point = points[index];
            if (!point) return null;
            const selected = point.id === selectedId;
            return (
              <g key={point.id}>
                {selected ? (
                  <circle
                    cx={x}
                    cy={y}
                    r={9}
                    fill="none"
                    className="stroke-primary"
                    strokeWidth={2}
                  />
                ) : null}
                <circle
                  cx={x}
                  cy={y}
                  r={4.5}
                  strokeWidth={2}
                  stroke={stroke}
                  className={point.inBookOrder ? undefined : 'fill-background'}
                  fill={point.inBookOrder ? stroke : undefined}
                />
                <text
                  x={x}
                  y={CHART.height - 10}
                  textAnchor="middle"
                  className="fill-muted-foreground font-sans text-[11px] tabular-nums"
                >
                  {index + 1}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
