import { describe, expect, it } from 'vitest';

import { goalPercent, parseGoal } from './goal';

describe('metas', () => {
  it('lê a meta digitada, com ou sem separador de milhar', () => {
    expect(parseGoal('', 100)).toBeNull();
    expect(parseGoal('  ', 100)).toBeNull();
    expect(parseGoal('80', 100)).toBe(80);
    expect(parseGoal('80.000', 100_000)).toBe(80_000);
    expect(parseGoal(' 1 000 ', 100_000)).toBe(1000);
  });

  it('recusa zero, negativos, frações, texto e valores acima do limite', () => {
    for (const text of ['0', '-5', '1,5', 'mil', '101']) {
      expect(parseGoal(text, 100)).toBeUndefined();
    }
  });

  it('calcula a porcentagem feita, sem passar de 100', () => {
    expect(goalPercent(0, 500)).toBe(0);
    expect(goalPercent(-20, 500)).toBe(0);
    expect(goalPercent(249, 500)).toBe(49);
    expect(goalPercent(800, 500)).toBe(100);
  });
});
