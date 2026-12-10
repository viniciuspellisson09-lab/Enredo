import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SaveController, type SaveResult, type SaveState } from './save-controller';

const START = new Date('2026-12-10T12:00:00Z');

class Conflict extends Error {}

/** Um núcleo de mentira: cada salvamento fica esperando até o teste decidir. */
function harness(options: { revision?: number; savedAt?: string | null } = {}) {
  let content = 'inicial';
  const calls: { content: unknown; baseRevision: number }[] = [];
  const waiting: { resolve: (result: SaveResult) => void; reject: (error: unknown) => void }[] = [];
  const saved: SaveResult[] = [];
  const states: SaveState['status'][] = [];

  const controller = new SaveController({
    revision: options.revision ?? 3,
    savedAt: options.savedAt === undefined ? '2026-12-10T11:00:00Z' : options.savedAt,
    getContent: () => content,
    save: (value, baseRevision) => {
      calls.push({ content: value, baseRevision });
      return new Promise<SaveResult>((resolve, reject) => {
        waiting.push({ resolve, reject });
      });
    },
    isConflict: (error) => error instanceof Conflict,
    onSaved: (result) => {
      saved.push(result);
    },
  });
  controller.subscribe(() => {
    states.push(controller.getState().status);
  });

  return {
    controller,
    calls,
    saved,
    states,
    /** Simula digitação: muda o conteúdo e avisa o controlador. */
    type(text: string) {
      content = text;
      controller.markChanged();
    },
    /** O núcleo confirma o salvamento mais antigo ainda em espera. */
    async confirm() {
      const next = waiting.shift();
      if (!next) throw new Error('nenhum salvamento em espera');
      const call = calls[calls.length - waiting.length - 1];
      next.resolve({
        revision: (call?.baseRevision ?? 0) + 1,
        wordCount: 1,
        charCount: String(call?.content).length,
        updatedAt: new Date().toISOString(),
      });
      await vi.advanceTimersByTimeAsync(0);
    },
    async fail(error: unknown = new Error('disco cheio')) {
      const next = waiting.shift();
      if (!next) throw new Error('nenhum salvamento em espera');
      next.reject(error);
      await vi.advanceTimersByTimeAsync(0);
    },
    status: () => controller.getState().status,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('salvamento automático', () => {
  it('começa como salvo, com o instante do último salvamento carregado', () => {
    const { controller, calls } = harness();
    expect(controller.getState()).toEqual({ status: 'saved', savedAt: '2026-12-10T11:00:00Z' });
    expect(controller.hasUnsavedChanges()).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('salva um segundo depois da última alteração, com a revisão em mãos', async () => {
    const h = harness();

    h.type('a');
    expect(h.status()).toBe('dirty');
    await vi.advanceTimersByTimeAsync(999);
    expect(h.calls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(h.calls).toEqual([{ content: 'a', baseRevision: 3 }]);
    expect(h.status()).toBe('saving');

    await h.confirm();
    expect(h.controller.getState()).toEqual({
      status: 'saved',
      savedAt: '2026-12-10T12:00:01.000Z',
    });
    expect(h.controller.getRevision()).toBe(4);
    expect(h.saved).toHaveLength(1);
    expect(h.states).toEqual(['dirty', 'saving', 'saved']);
  });

  it('cada alteração adia o salvamento; o conteúdo salvo é o mais recente', async () => {
    const h = harness();

    h.type('a');
    await vi.advanceTimersByTimeAsync(800);
    h.type('ab');
    await vi.advanceTimersByTimeAsync(800);
    h.type('abc');
    await vi.advanceTimersByTimeAsync(999);
    expect(h.calls).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(h.calls).toEqual([{ content: 'abc', baseRevision: 3 }]);
  });

  it('em digitação contínua, salva no máximo a cada cinco segundos', async () => {
    const h = harness();

    // Uma tecla a cada 400 ms: o intervalo de um segundo nunca se completa.
    for (let elapsed = 0; elapsed < 5000; elapsed += 400) {
      h.type(`t${String(elapsed)}`);
      await vi.advanceTimersByTimeAsync(400);
    }

    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]?.content).toBe('t4800');
  });

  it('o que muda durante um salvamento entra no seguinte, na revisão nova', async () => {
    const h = harness();
    h.type('a');
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.status()).toBe('saving');

    h.type('ab');
    // Continua "salvando": só um salvamento por vez.
    expect(h.status()).toBe('saving');
    await vi.advanceTimersByTimeAsync(300);
    expect(h.calls).toHaveLength(1);

    await h.confirm();
    // O primeiro salvamento foi confirmado, mas ainda há texto pendente.
    expect(h.status()).toBe('dirty');
    expect(h.controller.hasUnsavedChanges()).toBe(true);

    await vi.advanceTimersByTimeAsync(1000);
    expect(h.calls[1]).toEqual({ content: 'ab', baseRevision: 4 });
    await h.confirm();
    expect(h.status()).toBe('saved');
    expect(h.controller.getRevision()).toBe(5);
  });

  it('se um salvamento demora, o que ficou esperando é salvo assim que ele termina', async () => {
    const h = harness();
    h.type('a');
    await vi.advanceTimersByTimeAsync(1000);
    h.type('ab');
    // O núcleo leva mais que a espera máxima para responder.
    await vi.advanceTimersByTimeAsync(6000);
    expect(h.calls).toHaveLength(1);

    await h.confirm();
    expect(h.calls[1]).toEqual({ content: 'ab', baseRevision: 4 });
    expect(h.status()).toBe('saving');
  });

  it('nunca diz "salvo" antes de o núcleo confirmar', async () => {
    const h = harness();
    h.type('a');
    await vi.advanceTimersByTimeAsync(60_000);

    expect(h.status()).toBe('saving');
    expect(h.states).not.toContain('saved');
    expect(h.controller.hasUnsavedChanges()).toBe(true);
  });

  it('salvar agora não espera o intervalo e só termina com a confirmação', async () => {
    const h = harness();
    h.type('a');

    let finished = false;
    const flushing = h.controller.flush().then(() => {
      finished = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toHaveLength(1);
    expect(finished).toBe(false);

    await h.confirm();
    await flushing;
    expect(finished).toBe(true);
    expect(h.status()).toBe('saved');
    // O salvamento que estava agendado não acontece de novo.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.calls).toHaveLength(1);
  });

  it('salvar agora durante um salvamento espera e salva o que mudou depois', async () => {
    const h = harness();
    h.type('a');
    await vi.advanceTimersByTimeAsync(1000);
    h.type('ab');

    const flushing = h.controller.flush();
    await h.confirm();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls[1]).toEqual({ content: 'ab', baseRevision: 4 });
    await h.confirm();
    await flushing;

    expect(h.status()).toBe('saved');
  });

  it('sem nada pendente, salvar agora não chama o núcleo', async () => {
    const h = harness();
    await h.controller.flush();
    expect(h.calls).toHaveLength(0);
    expect(h.status()).toBe('saved');
  });
});

describe('falha ao salvar', () => {
  it('mostra o erro, mantém o texto pendente e tenta de novo sozinho', async () => {
    const h = harness();
    h.type('a');
    await vi.advanceTimersByTimeAsync(1000);
    await h.fail();

    const state = h.controller.getState();
    expect(state.status).toBe('error');
    expect(h.controller.hasUnsavedChanges()).toBe(true);
    // Primeira nova tentativa em 2 segundos.
    expect(state.status === 'error' && state.retryAt - Date.now()).toBe(2000);

    await vi.advanceTimersByTimeAsync(2000);
    expect(h.calls).toHaveLength(2);
    expect(h.calls[1]).toEqual({ content: 'a', baseRevision: 3 });
    await h.confirm();
    expect(h.status()).toBe('saved');
  });

  it('espaça as tentativas quando o erro persiste', async () => {
    const h = harness();
    h.type('a');
    await vi.advanceTimersByTimeAsync(1000);

    const waits: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await h.fail();
      const state = h.controller.getState();
      if (state.status !== 'error') throw new Error('deveria estar em erro');
      waits.push(state.retryAt - Date.now());
      await vi.advanceTimersByTimeAsync(state.retryAt - Date.now());
    }

    expect(waits).toEqual([2000, 5000, 15_000, 30_000, 30_000]);
    expect(h.calls).toHaveLength(6);
  });

  it('"tentar agora" não espera a próxima tentativa', async () => {
    const h = harness();
    h.type('a');
    await vi.advanceTimersByTimeAsync(1000);
    await h.fail();

    const retry = h.controller.retryNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toHaveLength(2);
    await h.confirm();
    await retry;
    expect(h.status()).toBe('saved');

    // A tentativa automática que estava marcada foi cancelada.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.calls).toHaveLength(2);
  });

  it('continuar escrevendo depois de um erro salva o texto mais novo', async () => {
    const h = harness();
    h.type('a');
    await vi.advanceTimersByTimeAsync(1000);
    await h.fail();

    h.type('ab');
    expect(h.status()).toBe('dirty');
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.calls[1]).toEqual({ content: 'ab', baseRevision: 3 });
    await h.confirm();
    expect(h.status()).toBe('saved');
  });

  it('salvar agora que falha termina sem lançar, com o estado de erro', async () => {
    const h = harness();
    h.type('a');
    const flushing = h.controller.flush();
    await vi.advanceTimersByTimeAsync(0);
    await h.fail();
    await flushing;

    expect(h.status()).toBe('error');
    expect(h.controller.hasUnsavedChanges()).toBe(true);
  });
});

describe('conflito de revisão', () => {
  async function inConflict() {
    const h = harness();
    h.type('meu texto');
    await vi.advanceTimersByTimeAsync(1000);
    await h.fail(new Conflict());
    return h;
  }

  it('para e não tenta de novo sozinho, nem com novas alterações', async () => {
    const h = await inConflict();
    expect(h.status()).toBe('conflict');

    h.type('meu texto, mais um pouco');
    await vi.advanceTimersByTimeAsync(120_000);
    await h.controller.flush();

    expect(h.calls).toHaveLength(1);
    expect(h.status()).toBe('conflict');
  });

  it('manter o que está na tela salva por cima da revisão gravada', async () => {
    const h = await inConflict();
    h.type('meu texto final');

    h.controller.resolveConflict(9, '2026-12-10T11:30:00Z', true);
    await vi.advanceTimersByTimeAsync(0);

    expect(h.calls[1]).toEqual({ content: 'meu texto final', baseRevision: 9 });
    await h.confirm();
    expect(h.status()).toBe('saved');
    expect(h.controller.getRevision()).toBe(10);
  });

  it('usar a versão gravada não salva nada e deixa tudo em dia', async () => {
    const h = await inConflict();

    h.controller.resolveConflict(9, '2026-12-10T11:30:00Z', false);

    expect(h.controller.getState()).toEqual({ status: 'saved', savedAt: '2026-12-10T11:30:00Z' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.calls).toHaveLength(1);

    // A próxima alteração parte da revisão gravada.
    h.type('continuando');
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.calls[1]).toEqual({ content: 'continuando', baseRevision: 9 });
  });
});

describe('encerramento', () => {
  it('com o conteúdo fixado, o último salvamento usa o texto de quando a tela fechou', async () => {
    const h = harness();
    h.type('texto ao sair');

    h.controller.freezeContent('texto ao sair');
    const flushing = h.controller.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toEqual([{ content: 'texto ao sair', baseRevision: 3 }]);

    await h.confirm();
    await flushing;
    h.controller.dispose();
    expect(h.status()).toBe('saved');
  });

  it('depois de encerrado, não agenda mais nada', async () => {
    const h = harness();
    h.type('a');
    h.controller.dispose();

    await vi.advanceTimersByTimeAsync(60_000);
    h.controller.markChanged();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(h.calls).toHaveLength(0);
  });

  it('um texto novo começa sem horário de salvamento', () => {
    const { controller } = harness({ revision: 0, savedAt: null });
    expect(controller.getState()).toEqual({ status: 'saved', savedAt: null });
  });
});

describe('texto trocado por uma restauração', () => {
  it('com tudo salvo, passa a usar a revisão nova sem salvar nada', async () => {
    const h = harness();

    expect(h.controller.replaceSaved(9, '2026-12-10T12:30:00Z')).toBe(true);
    expect(h.controller.getRevision()).toBe(9);
    expect(h.controller.getState()).toEqual({ status: 'saved', savedAt: '2026-12-10T12:30:00Z' });

    // O próximo salvamento parte da revisão nova.
    h.type('depois da restauração');
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.calls).toEqual([{ content: 'depois da restauração', baseRevision: 9 }]);
  });

  it('com algo pendente ou salvando, recusa e não mexe em nada', async () => {
    const h = harness();
    h.type('pendente');
    expect(h.controller.replaceSaved(9, null)).toBe(false);

    await vi.advanceTimersByTimeAsync(1000);
    expect(h.status()).toBe('saving');
    expect(h.controller.replaceSaved(9, null)).toBe(false);
    expect(h.calls).toEqual([{ content: 'pendente', baseRevision: 3 }]);
  });
});
