import { describe, expect, it } from 'vitest';

import { dayRelativeTo, formatBytes, formatNumber, formatSystem, formatTime } from './format';

/** O Intl usa espaço inseparável entre número e unidade. */
const normalize = (text: string) => text.replace(/\s/g, ' ');

describe('formatBytes', () => {
  it('escolhe a unidade pela ordem de grandeza', () => {
    expect(normalize(formatBytes(0))).toBe('0 bytes');
    expect(normalize(formatBytes(512))).toBe('512 bytes');
    expect(normalize(formatBytes(20480))).toBe('20 kB');
    expect(normalize(formatBytes(1536))).toBe('1,5 kB');
    expect(normalize(formatBytes(5 * 1024 * 1024))).toBe('5 MB');
    expect(normalize(formatBytes(3 * 1024 ** 3))).toBe('3 GB');
  });

  it('devolve texto vazio para valores sem sentido', () => {
    expect(formatBytes(-1)).toBe('');
    expect(formatBytes(Number.NaN)).toBe('');
  });
});

describe('formatSystem', () => {
  it('usa o nome conhecido do sistema e mantém a arquitetura', () => {
    expect(formatSystem('windows', 'x86_64')).toBe('Windows (x86_64)');
    expect(formatSystem('linux', 'aarch64')).toBe('Linux (aarch64)');
  });

  it('mantém nomes desconhecidos como vieram', () => {
    expect(formatSystem('freebsd', 'x86_64')).toBe('freebsd (x86_64)');
  });
});

describe('formatTime', () => {
  it('mostra hora e minuto no horário local', () => {
    expect(formatTime(new Date(2026, 11, 10, 14, 5).toISOString())).toBe('14:05');
  });

  it('devolve vazio para datas inválidas', () => {
    expect(formatTime('ontem')).toBe('');
  });
});

describe('formatNumber', () => {
  it('usa o ponto como separador de milhar', () => {
    expect(formatNumber(12345)).toBe('12.345');
  });
});

describe('dayRelativeTo', () => {
  // Datas montadas no relógio local, como o autor as vê.
  const now = new Date(2026, 11, 10, 9, 30);

  it('reconhece hoje e ontem pelo calendário, não por 24 horas', () => {
    expect(dayRelativeTo(new Date(2026, 11, 10, 0, 5).toISOString(), now)).toBe('today');
    expect(dayRelativeTo(new Date(2026, 11, 9, 23, 59).toISOString(), now)).toBe('yesterday');
    expect(dayRelativeTo(new Date(2026, 11, 9, 0, 1).toISOString(), now)).toBe('yesterday');
    expect(dayRelativeTo(new Date(2026, 11, 8, 23, 59).toISOString(), now)).toBe('other');
  });

  it('vira o mês e o ano', () => {
    const newYear = new Date(2027, 0, 1, 8, 0);
    expect(dayRelativeTo(new Date(2026, 11, 31, 22, 0).toISOString(), newYear)).toBe('yesterday');
  });

  it('data inválida conta como outro dia', () => {
    expect(dayRelativeTo('ontem', now)).toBe('other');
  });
});
