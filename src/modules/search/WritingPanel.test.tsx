import { act, screen, waitFor, within } from '@testing-library/react';
import type { Editor } from '@tiptap/react';
import { describe, expect, it, vi } from 'vitest';

import { AppError, commands, type AiTurn, type ContextSource } from '@/shared/api';
import { projectFixture, renderApp } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const project = projectFixture();
const metrics = {
  model: 'gemini-flash-lite-latest',
  route: 'google/gemini-3.1-flash-lite',
  firstTextMs: 12,
  elapsedMs: 32,
  provider: 'freellmapi' as const,
  outputTokens: null,
  remainingTokens: 980,
};
const source: ContextSource = {
  facts: [],
  key: 'node:estacao',
  reason: 'selection',
  version: 'abc',
  tokens: 33,
  excerpt: 'Nena',
  truncated: false,
  hit: {
    kind: 'node',
    title: 'A estação',
    context: 'Marés',
    snippet: [],
    target: { kind: 'node', bookId: 'livro-mares', nodeId: 'estacao', nodeKind: 'chapter' },
  },
};
const original = 'Nena chegou ao cais.';
const saved: AiTurn = {
  issues: [],
  editorial: null,
  id: 't1',
  conversationId: 'c1',
  previousTurnId: null,
  mode: 'analyze',
  createdAt: '2026-12-12T17:00:00Z',
  instruction: 'Quem chegou?',
  answer: 'Nena [F1]. Sem apoio [F32].',
  sources: [source],
  metrics,
};

async function open({
  select = true,
  history = false,
  disabled = false,
  truncated = false,
  reviewOnly = false,
  local = false,
} = {}) {
  const turns: AiTurn[] = history ? [saved] : [];
  vi.spyOn(commands, 'aiConversations').mockImplementation(() =>
    Promise.resolve(
      turns.length ? [{ id: 'c1', title: saved.instruction, updatedAt: saved.createdAt }] : [],
    ),
  );
  vi.spyOn(commands, 'aiHistory').mockImplementation(() => Promise.resolve([...turns]));
  const erase = vi.spyOn(commands, 'aiDeleteConversation').mockImplementation(() => {
    turns.length = 0;
    return Promise.resolve(null);
  });
  const write = vi.spyOn(commands, 'aiWrite').mockImplementation((_id, _req, request, receive) => {
    const turn = {
      ...saved,
      id: 't' + String(turns.length + 1),
      mode: request.mode,
      instruction: request.instruction,
      answer:
        request.mode === 'revise'
          ? 'Inês'
          : request.mode === 'suggest'
            ? 'olhou o <mar>.\nDepois voltou.'
            : saved.answer,
    };
    turns.push(turn);
    receive(turn.answer);
    return Promise.resolve(turn);
  });
  vi.spyOn(commands, 'aiContextReview').mockResolvedValue({
    reviewId: 'proof',
    sources: [
      {
        ...source,
        truncated,
        ...(select ? {} : { reason: 'current' as const, excerpt: original }),
      },
    ],
    tokens: 33,
    limited: false,
  });
  const app = renderApp({
    path: '/projects/' + project.id + '/books/livro-mares/write/estacao',
    core: {
      projects: [project],
      books: [maresBook({ estacao: original })],
      ai: () => ({
        hasKey: !local,
        savedKeys: local ? [] : ['freellmapi'],
        settings: {
          enabled: !disabled,
          lastTest: local
            ? { ...metrics, provider: 'ollama', model: 'qwen3.5:4b', route: 'qwen3.5:4b' }
            : metrics,
        },
        endpoint: 'http://127.0.0.1:31415/v1',
        prompt: 'Lume',
      }),
    },
  });
  const box = await screen.findByRole('textbox', { name: 'Texto de A estação' });
  const editor = (box as HTMLElement & { editor: Editor }).editor;
  act(() => {
    editor.commands.setTextSelection({ from: select ? 1 : 5, to: 5 });
  });
  const trigger = screen.getByRole('button', { name: 'Fontes da IA' });
  await app.user.click(trigger);
  const panel = within(await screen.findByRole('dialog', { name: 'Fontes da IA' }));
  if (!history) await app.user.click(panel.getByRole('button', { name: 'Reunir fontes' }));
  if (!reviewOnly) {
    await app.user.click(
      await panel.findByRole('button', {
        name: history ? 'Conversas do projeto' : 'Assistente de escrita',
      }),
    );
  }
  const send = async (mode: string) => {
    await app.user.selectOptions(await panel.findByLabelText('O que fazer'), mode);
    await app.user.type(panel.getByLabelText('Seu pedido'), 'Use a voz de Nena.');
    await app.user.click(panel.getByRole('button', { name: 'Enviar ao Gemini' }));
  };
  return { app, panel, write, editor, erase, send, trigger };
}

describe('Modos literários', () => {
  it.each([
    ['narrative', 'Analista narrativo', 'pacing', 'Ritmo', /Onde o ritmo muda/],
    ['character', 'Consultor de personagens', 'motivation', 'Motivação', /Que desejo/],
    ['planning', 'Planejador', 'arc', 'Arco narrativo', /Que ajuste/],
    ['research', 'Pesquisador', 'reference', 'Referência interna', /Quais informações/],
  ] as const)(
    'abre %s, confere a fonte e mantém o texto intacto',
    async (mode, title, focus, label, hint) => {
      const { app, panel, write, editor } = await open({ reviewOnly: true });
      await app.user.click(await panel.findByRole('button', { name: 'Modos literários' }));
      const item = await screen.findByRole('menuitem', { name: new RegExp(title) });
      item.focus();
      await app.user.keyboard('{Enter}');
      expect(await panel.findByLabelText('O que fazer')).toHaveValue(mode);
      const prompt = panel.getByLabelText<HTMLTextAreaElement>('Seu pedido');
      expect(prompt.value).toMatch(hint);
      const initial = prompt.value;
      await app.user.clear(prompt);
      expect(panel.getByRole('button', { name: 'Enviar ao Gemini' })).toBeDisabled();
      await app.user.click(panel.getByRole('button', { name: 'Usar pedido sugerido' }));
      expect(prompt).toHaveValue(initial);
      expect(write).not.toHaveBeenCalled();
      const result: AiTurn = {
        ...saved,
        mode,
        instruction: initial,
        answer: 'Leitura de Nena.',
        editorial: {
          items: [
            {
              focus,
              reading: 'Leitura de Nena.',
              suggestion: mode === 'research' ? null : 'Teste outra ordem.',
              evidence: [{ source: 1, quote: 'Nena' }],
            },
          ],
          gap: null,
        },
      };
      write.mockResolvedValueOnce(result);
      vi.mocked(commands.aiHistory).mockResolvedValue([result]);
      await app.user.click(panel.getByRole('button', { name: 'Enviar ao Gemini' }));
      expect(await panel.findByRole('heading', { name: label })).toBeVisible();
      expect(write.mock.calls[0]?.[2]).toMatchObject({
        mode,
        instruction: initial,
        reviewId: 'proof',
        previousTurnId: null,
        context: { selection: 'Nena', kinds: [] },
      });
      const article = within(panel.getByRole('article'));
      expect(article.getByText('Leitura de Nena.')).toBeVisible();
      if (mode === 'research') {
        expect(article.queryByText('Sugestão')).toBeNull();
        expect(panel.getByText(/Não há busca na web/)).toBeVisible();
      } else {
        expect(article.getByText(/Teste outra ordem/)).toBeVisible();
      }
      expect(article.queryByRole('button', { name: /Inserir|Substituir|Aprovar/ })).toBeNull();
      expect(editor.getText()).toBe(original);
      await app.user.click(article.getByRole('button', { name: 'Abrir F1 · A estação' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(app.router.state.location.pathname).toContain('/write/estacao');
    },
  );

  it('troca o pedido sugerido, aceita uma pergunta própria e explicita a falta de evidência', async () => {
    const { app, panel, write } = await open();
    const mode = await panel.findByLabelText('O que fazer');
    await app.user.selectOptions(mode, 'character');
    expect(panel.getByDisplayValue(/Que desejo/)).toBeVisible();
    await app.user.selectOptions(mode, 'research');
    const prompt = panel.getByLabelText('Seu pedido');
    await app.user.clear(prompt);
    await app.user.type(prompt, 'Quem ficou no porto?');
    const gap = 'Não há menção de quem ficou.';
    const result: AiTurn = {
      ...saved,
      mode: 'research',
      instruction: 'Quem ficou no porto?',
      answer: gap,
      editorial: { items: [], gap },
    };
    write.mockResolvedValueOnce(result);
    vi.mocked(commands.aiHistory).mockResolvedValue([result]);
    await app.user.click(panel.getByRole('button', { name: 'Enviar ao Gemini' }));
    expect(await panel.findByText('Os trechos não bastam para responder')).toBeVisible();
    expect(panel.getByText(gap)).toBeVisible();
    expect(write.mock.calls[0]?.[2].instruction).toBe('Quem ficou no porto?');
    expect(panel.queryByRole('button', { name: 'Abrir F1 · A estação' })).toBeNull();
  });

  it('não exibe JSON parcial nem cria uma conversa se a verificação falha', async () => {
    const { app, panel, write } = await open();
    await app.user.selectOptions(await panel.findByLabelText('O que fazer'), 'planning');
    let fail: (reason: AppError) => void;
    write.mockImplementationOnce(
      (_id, _key, _req, receive) =>
        new Promise((_resolve, reject) => {
          fail = reject;
          receive('JSON parcial não verificado');
        }),
    );
    await app.user.click(panel.getByRole('button', { name: 'Enviar ao Gemini' }));
    expect(await panel.findByText(/conferindo as citações/)).toBeVisible();
    expect(panel.queryByText(/JSON parcial/)).toBeNull();
    act(() => {
      fail(new AppError('AI_RESPONSE', 'invalid'));
    });
    expect(await panel.findByRole('alert')).toHaveTextContent(
      'Não foi possível conferir a resposta',
    );
    expect(panel.queryByRole('article')).toBeNull();
  });
});

describe('Assistente de escrita', () => {
  it('identifica o destino local sem chave e fixa o provedor no envio', async () => {
    const { app, panel, write } = await open({ local: true });
    expect(await panel.findByText(/para o Ollama neste computador/)).toBeVisible();
    expect(panel.getByText(/Leitura local em avaliação/)).toBeVisible();
    expect(panel.queryByText(/enviados à nuvem/)).toBeNull();
    await app.user.type(panel.getByLabelText('Seu pedido'), 'Analise.');
    await app.user.click(panel.getByRole('button', { name: 'Analisar com Ollama local' }));
    expect(write.mock.calls[0]?.[2]).toMatchObject({
      provider: 'ollama',
      model: 'qwen3.5:4b',
      reviewId: 'proof',
    });
  });
  it('confere duas fontes e só altera a ficha após revisão e aprovação explícitas', async () => {
    const { app, panel, write, editor, send } = await open();
    const answer: AiTurn = {
      ...saved,
      mode: 'continuity',
      answer: 'Os nomes divergem.',
      sources: [
        source,
        {
          ...source,
          key: 'entity:ines',
          excerpt: 'C1 · Nome completo · Canônico — Inês',
          reason: 'mention',
          hit: {
            kind: 'entity',
            title: 'Ficha de Inês',
            context: 'Personagens',
            snippet: [],
            target: {
              kind: 'entity',
              entityId: 'ines',
              categoryId: 'category-character',
              group: 'characters',
            },
          },
          facts: [
            {
              document: false,
              target: 'field-character-full_name',
              label: 'Nome completo',
              status: 'canon',
              value: 'Inês',
            },
          ],
        },
      ],
      issues: [
        {
          finding: {
            first: { source: 1, quote: 'Nena' },
            second: { source: 2, quote: 'Inês' },
            reason: 'Os nomes divergem.',
            proposal: { source: 2, field: 1, value: 'Inês Duarte' },
          },
          accepted: null,
          decidedAt: null,
        },
      ],
    };
    write.mockResolvedValueOnce(answer);
    vi.mocked(commands.aiHistory).mockResolvedValue([answer]);
    const decide = vi.spyOn(commands, 'canonDecide').mockResolvedValue({
      ...answer,
      issues: answer.issues.map((issue) => ({ ...issue, accepted: true })),
    });
    await send('continuity');
    expect(await panel.findByRole('button', { name: 'Abrir F1 · A estação' })).toBeVisible();
    expect(panel.getByRole('button', { name: 'Abrir F2 · Ficha de Inês' })).toBeVisible();
    expect(panel.getByText('Inês Duarte')).toBeVisible();
    expect(panel.queryByRole('button', { name: 'Inserir sugestão' })).toBeNull();
    await app.user.click(panel.getByRole('button', { name: 'Revisar proposta' }));
    expect(decide).not.toHaveBeenCalled();
    await app.user.click(panel.getByRole('button', { name: 'Aprovar e aplicar' }));
    expect(decide).toHaveBeenCalledWith(project.id, 't1', 0, true);
    expect(await panel.findByText(/Proposta aplicada/)).toBeVisible();
    expect(editor.getText()).toBe(original);
  });
  it('exige aprovação da comparação, troca só a seleção e permite desfazer', async () => {
    const { app, panel, editor, write, send } = await open();
    expect(await panel.findByText(/enviados à nuvem/)).toBeVisible();
    expect(write).not.toHaveBeenCalled();
    await send('revise');
    const diff = await panel.findByRole('region', { name: 'Comparar antes de inserir' });
    expect(diff.querySelector('del')).toHaveTextContent('Nena');
    expect(diff.querySelector('ins')).toHaveTextContent('Inês');
    expect(editor.getText()).toBe(original);
    expect(write.mock.calls[0]?.[0]).toBe(project.id);
    expect(write.mock.calls[0]?.[2]).toMatchObject({
      mode: 'revise',
      model: metrics.model,
      reviewId: 'proof',
      conversationId: null,
      previousTurnId: null,
      context: { selection: 'Nena', kinds: [] },
    });
    expect(write.mock.calls[0]?.[2]).not.toHaveProperty('sources');
    await app.user.click(panel.getByRole('button', { name: 'Substituir seleção' }));
    await waitFor(() => {
      expect(editor.getText()).toBe('Inês chegou ao cais.');
    });
    act(() => {
      editor.commands.undo();
    });
    expect(editor.getText()).toBe(original);
  });
  it('insere prosa literal no cursor sem interpretar HTML e preserva o restante', async () => {
    const { app, panel, editor, send } = await open({ select: false });
    expect(await panel.findByRole('option', { name: 'Revisar seleção' })).toBeDisabled();
    await send('suggest');
    const insert = await panel.findByRole('button', { name: 'Inserir sugestão' });
    expect(editor.getText()).toBe(original);
    await app.user.click(insert);
    await waitFor(() => {
      expect(editor.getText({ blockSeparator: '\n' })).toBe(
        'Nena olhou o <mar>.\nDepois voltou. chegou ao cais.',
      );
    });
  });
  it('recusa uma proposta se a revisão no disco mudou', async () => {
    const { app, panel, editor, send } = await open();
    await send('revise');
    const button = await panel.findByRole('button', { name: 'Substituir seleção' });
    const document = app.manuscript.getDocument('estacao');
    app.manuscript.saveDocument('estacao', document.revision, document.content);
    await app.user.click(button);
    expect(await panel.findByRole('alert')).toHaveTextContent('confirmar o texto original');
    expect(editor.getText()).toBe(original);
  });
  it('reenvia só a última troca quando marcada e limita links às fontes confirmadas', async () => {
    const { app, panel, write, send } = await open();
    await send('analyze');
    expect(await panel.findByRole('button', { name: 'Abrir F1 A estação' })).toBeVisible();
    expect(panel.queryByRole('button', { name: /F32/ })).toBeNull();
    const previous = panel.getByLabelText(/Enviar também/);
    expect(previous).not.toBeChecked();
    await app.user.click(previous);
    await send('analyze');
    expect(write.mock.calls[1]?.[2]).toMatchObject({ conversationId: 'c1', previousTurnId: 't1' });
    expect(await panel.findByText('Ver a troca anterior')).toBeVisible();
    expect(panel.getByLabelText(/Enviar também/)).not.toBeChecked();
  });
  it('lê e apaga o histórico pelo teclado com a IA desligada e avisa sobre backups', async () => {
    const { app, panel, erase, write, trigger } = await open({ history: true, disabled: true });
    const item = await panel.findByRole('button', { name: /Quem chegou/ });
    item.focus();
    await app.user.keyboard('{Enter}');
    expect(await panel.findByText(/Sem apoio/)).toBeVisible();
    const remove = panel.getByRole('button', { name: 'Apagar conversa' });
    remove.focus();
    await app.user.keyboard('{Enter}');
    const confirm = within(await screen.findByRole('dialog', { name: 'Apagar esta conversa?' }));
    expect(confirm.getByText(/backups anteriores/)).toBeVisible();
    expect(erase).not.toHaveBeenCalled();
    await app.user.click(confirm.getByRole('button', { name: 'Apagar conversa' }));
    await waitFor(() => {
      expect(erase).toHaveBeenCalledWith(project.id, 'c1');
    });
    expect(await panel.findByText(/após a primeira resposta/)).toBeVisible();
    expect(write).not.toHaveBeenCalled();
    await app.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });
  it('cancela o fluxo por ID e descarta a resposta incompleta', async () => {
    const { app, panel, write, send, editor } = await open({ truncated: true });
    expect(await panel.findByText(/A seleção ficou incompleta/)).toBeVisible();
    expect(await panel.findByRole('option', { name: 'Revisar seleção' })).toBeDisabled();
    let reject: (error: AppError) => void;
    write.mockImplementation(
      (_id, _req, _request, receive) =>
        new Promise((_resolve, fail) => {
          reject = fail;
          receive('Rascunho incompleto');
        }),
    );
    const cancel = vi.spyOn(commands, 'aiCancel').mockImplementation(() => {
      reject(new AppError('AI_CANCELLED', 'cancelled'));
      return Promise.resolve(null);
    });
    await send('suggest');
    expect(await panel.findByText('Rascunho incompleto')).toBeVisible();
    await app.user.click(panel.getByRole('button', { name: 'Cancelar resposta' }));
    expect(await panel.findByRole('alert')).toHaveTextContent('Operação cancelada');
    expect(cancel).toHaveBeenCalledWith(write.mock.calls[0]?.[1]);
    expect(panel.queryByText('Rascunho incompleto')).toBeNull();
    expect(editor.getText()).toBe(original);
  });
  it('Esc cancela a solicitação ativa e ignora uma resposta atrasada', async () => {
    const { app, panel, write, send, editor, trigger } = await open();
    let finish: () => void;
    write.mockImplementation(
      (_project, _id, _request, receive) =>
        new Promise((resolve) => {
          receive('Começo da resposta');
          finish = () => {
            resolve(saved);
          };
        }),
    );
    const cancel = vi.spyOn(commands, 'aiCancel').mockImplementation(() => {
      finish();
      return Promise.resolve(null);
    });
    await send('revise');
    expect(await panel.findByRole('button', { name: 'Cancelar resposta' })).toHaveFocus();
    await app.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
    expect(cancel).toHaveBeenCalledWith(write.mock.calls[0]?.[1]);
    expect(editor.getText()).toBe(original);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('não permite envio com a IA desativada', async () => {
    const { panel, write } = await open({ disabled: true });
    expect(await panel.findByText(/teste e ative/)).toBeVisible();
    expect(panel.queryByRole('button', { name: 'Enviar ao Gemini' })).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });
});
