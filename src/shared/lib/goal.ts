/** Limites das metas de palavras, os mesmos do núcleo (`domain/manuscript.rs`). */
export const GOAL_LIMITS = { book: 10_000_000, daily: 100_000 } as const;

/**
 * Lê uma meta digitada. Vazio é "sem meta" (`null`); fora disso, só números
 * inteiros de 1 até `max`, aceitando separador de milhar (`80.000`).
 * `undefined` indica um valor inválido.
 */
export function parseGoal(text: string, max: number): number | null | undefined {
  const digits = text.trim().replace(/[.\s]/g, '');
  if (digits === '') return null;
  if (!/^\d+$/.test(digits)) return undefined;
  const goal = Number(digits);
  return goal >= 1 && goal <= max ? goal : undefined;
}

/** Quanto da meta já foi feito, de 0 a 100 (arredondado para baixo). */
export function goalPercent(done: number, goal: number): number {
  if (goal <= 0 || done <= 0) return 0;
  return Math.min(100, Math.floor((done / goal) * 100));
}
