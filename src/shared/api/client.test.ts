import { mockIPC } from '@tauri-apps/api/mocks';
import { describe, expect, it } from 'vitest';

import { AppError, commands, toAppError } from './client';

describe('toAppError', () => {
  it('preserva o código e a mensagem de um erro de comando', () => {
    const error = toAppError({ code: 'DATABASE_CORRUPTED', message: 'not a database' });

    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe('DATABASE_CORRUPTED');
    expect(error.message).toBe('not a database');
  });

  it('classifica como interno tudo o que não é um erro de comando', () => {
    expect(toAppError(new Error('falhou')).code).toBe('INTERNAL');
    expect(toAppError('texto solto').message).toBe('texto solto');
    expect(toAppError(undefined).code).toBe('INTERNAL');
    expect(toAppError({ code: 42 }).code).toBe('INTERNAL');
  });

  it('não reembrulha um AppError', () => {
    const original = new AppError('IO', 'x');
    expect(toAppError(original)).toBe(original);
  });
});

describe('commands', () => {
  it('envia o nome do comando e os argumentos esperados pelo Rust', async () => {
    const received: { command: string; args: unknown }[] = [];
    mockIPC((command, args) => {
      received.push({ command, args });
      return { theme: 'light' };
    });

    await commands.settingsSetTheme('light');

    expect(received).toEqual([{ command: 'settings_set_theme', args: { theme: 'light' } }]);
  });

  it('converte a rejeição do Tauri em AppError', async () => {
    mockIPC(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
      throw { code: 'DATABASE', message: 'database operation failed' };
    });

    await expect(commands.diagnosticsGet()).rejects.toMatchObject({
      name: 'AppError',
      code: 'DATABASE',
      message: 'database operation failed',
    });
  });
});
