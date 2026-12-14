import { describe, expect, it } from 'vitest';

import {
  characterCount,
  PROJECT_LIMITS,
  truncateCharacters,
  validateProjectDetails,
  validateProjectName,
} from './validation';

describe('validação dos dados de um projeto', () => {
  it('conta caracteres como o núcleo: sem as pontas em branco e por caractere, não por byte', () => {
    expect(characterCount('  Maré  ')).toBe(4);
    expect(characterCount('ação')).toBe(4);
    expect(characterCount('📚')).toBe(1);
  });

  it('exige um nome e respeita o limite', () => {
    expect(validateProjectName('')).toBe('required');
    expect(validateProjectName('   ')).toBe('required');
    expect(validateProjectName('a'.repeat(PROJECT_LIMITS.name))).toBeUndefined();
    expect(validateProjectName('a'.repeat(PROJECT_LIMITS.name + 1))).toBe('tooLong');
  });

  it('aponta cada campo acima do limite e aceita os opcionais vazios', () => {
    expect(validateProjectDetails({ name: 'Livro', genre: '', description: '' })).toEqual({});
    expect(
      validateProjectDetails({
        name: '',
        genre: 'g'.repeat(PROJECT_LIMITS.genre + 1),
        description: 'd'.repeat(PROJECT_LIMITS.description + 1),
      }),
    ).toEqual({ name: 'required', genre: 'tooLong', description: 'tooLong' });
  });

  it('corta no limite sem partir um caractere ao meio', () => {
    expect(truncateCharacters('ação📚fim', 5)).toBe('ação📚');
  });
});
