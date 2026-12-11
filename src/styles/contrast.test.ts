/**
 * Verifica os tokens de cor contra a WCAG 2.1, lendo o próprio globals.css.
 * Texto precisa de 4.5:1 (nível AA); ícones, bordas de controles e o anel de
 * foco precisam de 3:1.
 */
import { describe, expect, it } from 'vitest';

import css from './globals.css?raw';

function tokensOf(selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`bloco ${selector} não encontrado`);
  const block = css.slice(start, css.indexOf('}', start));
  const tokens = new Map<string, string>();
  for (const match of block.matchAll(/--([a-z0-9-]+):\s*(oklch\([^)]+\))/g)) {
    const [, name, value] = match;
    if (name && value) tokens.set(name, value);
  }
  return tokens;
}

/** Luminância relativa (WCAG) de uma cor `oklch(L C h)`. */
function luminance(oklch: string): number {
  const parts = /oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)/.exec(oklch);
  if (!parts) throw new Error(`cor não reconhecida: ${oklch}`);
  const [L, C, h] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);

  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;

  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const red = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const green = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const blue = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (lighter + 0.05) / (darker + 0.05);
}

const TEXT_PAIRS: [foreground: string, background: string][] = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['accent-foreground', 'accent'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'card'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'accent'],
  ['sidebar-foreground', 'sidebar'],
  ['sidebar-foreground', 'sidebar-accent'],
  ['sidebar-accent-foreground', 'sidebar-accent'],
  ['sidebar-accent-foreground', 'sidebar'],
];

const NON_TEXT_PAIRS: [foreground: string, background: string][] = [
  ['primary', 'background'],
  ['primary', 'card'],
  ['primary', 'accent'],
  ['ring', 'background'],
  ['ring', 'sidebar'],
  ['input', 'background'],
  ['input', 'card'],
  ['destructive', 'background'],
  ['destructive', 'card'],
  ['success', 'background'],
  ['success', 'card'],
  // Tons das linhas de enredo, como fio ao lado do nome.
  ['tone-0', 'background'],
  ['tone-0', 'card'],
  ['tone-1', 'background'],
  ['tone-1', 'card'],
  ['tone-2', 'background'],
  ['tone-2', 'card'],
  ['tone-3', 'background'],
  ['tone-3', 'card'],
  ['tone-4', 'background'],
  ['tone-4', 'card'],
  ['tone-5', 'background'],
  ['tone-5', 'card'],
  ['tone-6', 'background'],
  ['tone-6', 'card'],
  ['tone-7', 'background'],
  ['tone-7', 'card'],
];

describe.each([
  ['claro', ':root'],
  ['escuro', '.dark'],
])('tema %s', (_name, selector) => {
  const tokens = tokensOf(selector);
  const color = (name: string) => {
    const value = tokens.get(name);
    if (!value) throw new Error(`token --${name} ausente em ${selector}`);
    return value;
  };

  it.each(TEXT_PAIRS)('texto %s sobre %s tem contraste AA (4.5:1)', (foreground, background) => {
    expect(contrast(color(foreground), color(background))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(NON_TEXT_PAIRS)('%s sobre %s tem contraste de 3:1', (foreground, background) => {
    expect(contrast(color(foreground), color(background))).toBeGreaterThanOrEqual(3);
  });
});

describe('conversão de cor', () => {
  it('preto e branco têm o contraste máximo', () => {
    expect(contrast('oklch(1 0 0)', 'oklch(0 0 0)')).toBeCloseTo(21, 0);
  });
});
