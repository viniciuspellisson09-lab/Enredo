import type { Editor } from '@tiptap/react';
import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { formatTime } from '@/shared/lib/format';
import { commandError, projectFixture, renderApp, type FakeCore } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const bookPath = `/projects/${mares.id}/books/livro-mares`;
const writePath = (nodeId: string) => `${bookPath}/write/${nodeId}`;
const SAVE_WAIT = { timeout: 4000 };

function start(
  nodeId = 'estacao',
  texts: Record<string, string> = { estacao: 'A estação estava vazia.' },
  core: Partial<FakeCore> = {},
) {
  return renderApp({
    path: writePath(nodeId),
    core: { projects: [mares], books: [maresBook(texts)], ...core },
  });
}

async function editorFor(title: string): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: `Texto de ${title}` });
  return (box as HTMLElement & { editor: Editor }).editor;
}

/** Escreve no fim do texto, como a pessoa faria no editor. */
function write(editor: Editor, text: string) {
  act(() => {
    editor.chain().focus('end').insertContent(text).run();
  });
}

function saveStatus() {
  return document.querySelector('[data-save-status]');
}

describe('Tela de escrita', () => {
  it('abre o texto gravado com título, contagens e situação do salvamento', async () => {
    start();

    const editor = await editorFor('A estação');
    expect(screen.getByRole('heading', { level: 1, name: 'A estação' })).toBeInTheDocument();
    expect(editor.getText()).toBe('A estação estava vazia.');
    expect(screen.getByTestId('word-count')).toHaveTextContent('4 palavras');
    expect(screen.getByTestId('char-count')).toHaveTextContent('23 caracteres');
    expect(saveStatus()).toHaveTextContent(`Salvo às ${formatTime('2026-11-20T09:15:00Z')}`);

    // O corretor ortográfico do sistema fica ligado, em português.
    const box = screen.getByRole('textbox', { name: 'Texto de A estação' });
    expect(box).toHaveAttribute('spellcheck', 'true');
    expect(box).toHaveAttribute('lang', 'pt-BR');

    // A estrutura ao lado marca o texto aberto.
    const nav = screen.getByRole('navigation', { name: 'Estrutura do livro' });
    expect(within(nav).getByRole('link', { name: /A estação/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('salva sozinho depois de uma pausa e só diz "salvo" depois da confirmação', async () => {
    const { callsTo, manuscript } = start();
    const editor = await editorFor('A estação');

    write(editor, ' Ninguém esperava.');
    expect(saveStatus()).toHaveTextContent('Alterações não salvas');
    expect(callsTo('document_save')).toHaveLength(0);

    await waitFor(() => {
      expect(saveStatus()).toHaveAttribute('data-save-status', 'saved');
    }, SAVE_WAIT);
    const saves = callsTo('document_save');
    expect(saves).toHaveLength(1);
    expect(saves[0]?.args).toMatchObject({
      projectId: mares.id,
      nodeId: 'estacao',
      baseRevision: 1,
    });
    expect(manuscript.storedText('estacao')).toBe('A estação estava vazia. Ninguém esperava.');
    expect(screen.getByTestId('word-count')).toHaveTextContent('6 palavras');
  });

  it('abre um texto novo vazio e o primeiro salvamento parte da revisão zero', async () => {
    const { callsTo, manuscript } = start('carta', {});
    const editor = await editorFor('A carta');

    expect(saveStatus()).toHaveTextContent('Nada escrito ainda');
    expect(screen.getByTestId('word-count')).toHaveTextContent('0 palavras');
    expect(document.querySelector('[data-placeholder="Comece a escrever…"]')).not.toBeNull();

    write(editor, 'Querida Inês,');
    await waitFor(() => {
      expect(callsTo('document_save')).toHaveLength(1);
    }, SAVE_WAIT);
    expect(callsTo('document_save')[0]?.args).toMatchObject({ baseRevision: 0 });
    await waitFor(() => {
      expect(manuscript.storedText('carta')).toBe('Querida Inês,');
    });
  });

  it('capítulo dividido em cenas e parte não têm texto próprio', async () => {
    const { user } = start('chegada');

    expect(await screen.findByText(/dividido em cenas/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    const scenes = screen.getByRole('list', { name: /dividido em cenas/ });
    await user.click(within(scenes).getByRole('link', { name: 'A casa' }));
    expect(await editorFor('A casa')).toBeDefined();
  });

  it('salva o que estava pendente antes de trocar de texto', async () => {
    const { user, calls, manuscript } = start();
    const editor = await editorFor('A estação');

    write(editor, ' O trem atrasou.');
    const nav = screen.getByRole('navigation', { name: 'Estrutura do livro' });
    await user.click(within(nav).getByRole('link', { name: /A casa/ }));
    await editorFor('A casa');

    expect(manuscript.storedText('estacao')).toBe('A estação estava vazia. O trem atrasou.');
    const order = calls.map((call) => call.command);
    const saved = order.indexOf('document_save');
    const opened = order.findIndex(
      (command, index) =>
        command === 'document_get' && (calls[index]?.args as { nodeId: string }).nodeId === 'casa',
    );
    expect(saved).toBeGreaterThan(-1);
    expect(saved).toBeLessThan(opened);
  });

  it('em erro, mantém o texto, avisa e deixa tentar de novo na hora', async () => {
    const failures: FakeCore['failures'] = {
      document_save: commandError('IO', 'disk full'),
    };
    const { user, manuscript } = start('estacao', undefined, { failures });
    const editor = await editorFor('A estação');

    write(editor, ' Chovia.');
    expect(await screen.findByText('Erro ao salvar', {}, SAVE_WAIT)).toBeInTheDocument();
    expect(editor.getText()).toBe('A estação estava vazia. Chovia.');
    expect(screen.getByRole('button', { name: 'Copiar texto' })).toBeInTheDocument();
    expect(manuscript.storedText('estacao')).toBe('A estação estava vazia.');

    delete failures.document_save;
    await user.click(screen.getByRole('button', { name: 'Tentar agora' }));
    await waitFor(() => {
      expect(saveStatus()).toHaveAttribute('data-save-status', 'saved');
    });
    expect(manuscript.storedText('estacao')).toBe('A estação estava vazia. Chovia.');
  });

  it('em conflito, mostra as duas versões e pode ficar com a gravada', async () => {
    const { user, manuscript, callsTo } = start();
    const editor = await editorFor('A estação');
    manuscript.saveElsewhere('estacao', 'Versão escrita em outro lugar.');

    write(editor, ' Minha versão.');
    const dialog = await screen.findByRole(
      'dialog',
      { name: 'Este texto foi alterado em outro lugar' },
      SAVE_WAIT,
    );
    expect(await within(dialog).findByText('Versão escrita em outro lugar.')).toBeInTheDocument();
    expect(within(dialog).getByText('A estação estava vazia. Minha versão.')).toBeInTheDocument();
    expect(saveStatus()).toHaveTextContent('Duas versões do texto');

    await user.click(within(dialog).getByRole('button', { name: 'Usar a gravada' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(editor.getText()).toBe('Versão escrita em outro lugar.');
    expect(saveStatus()).toHaveAttribute('data-save-status', 'saved');
    expect(callsTo('document_save')).toHaveLength(1);
    expect(manuscript.storedText('estacao')).toBe('Versão escrita em outro lugar.');
  });

  it('em conflito, ficar com a desta tela grava por cima da outra versão', async () => {
    const { user, manuscript } = start();
    const editor = await editorFor('A estação');
    manuscript.saveElsewhere('estacao', 'Versão escrita em outro lugar.');

    write(editor, ' Minha versão.');
    const dialog = await screen.findByRole(
      'dialog',
      { name: 'Este texto foi alterado em outro lugar' },
      SAVE_WAIT,
    );
    await user.click(await within(dialog).findByRole('button', { name: 'Ficar com a desta tela' }));

    await waitFor(() => {
      expect(manuscript.storedText('estacao')).toBe('A estação estava vazia. Minha versão.');
    });
    expect(saveStatus()).toHaveAttribute('data-save-status', 'saved');
  });

  it('pergunta antes de sair de um texto que não pôde ser salvo', async () => {
    const failures: FakeCore['failures'] = {
      document_save: commandError('IO', 'disk full'),
    };
    const { user, router } = start('estacao', undefined, { failures });
    const editor = await editorFor('A estação');
    write(editor, ' Chovia.');
    await screen.findByText('Erro ao salvar', {}, SAVE_WAIT);

    await user.click(screen.getByRole('link', { name: 'Voltar à estrutura' }));
    const dialog = await screen.findByRole('dialog', { name: 'O texto ainda não foi salvo' });
    await user.click(within(dialog).getByRole('button', { name: 'Ficar no texto' }));
    expect(router.state.location.pathname).toBe(writePath('estacao'));
    expect(editor.getText()).toBe('A estação estava vazia. Chovia.');

    await user.click(screen.getByRole('link', { name: 'Voltar à estrutura' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'O texto ainda não foi salvo' })).getByRole(
        'button',
        { name: 'Sair sem salvar' },
      ),
    );
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(bookPath);
    });
  });

  it('avisa quando a verificação do texto gravado não confere', async () => {
    const { manuscript, router } = renderApp({
      path: bookPath,
      core: { projects: [mares], books: [maresBook({ estacao: 'Texto.' })] },
    });
    await screen.findByRole('list', { name: 'Estrutura do livro' });
    manuscript.markTampered('estacao');
    await act(() => router.navigate({ to: writePath('estacao') }));

    await editorFor('A estação');
    expect(screen.getByRole('note')).toHaveTextContent('A verificação deste texto não confere');
  });

  it('antes de a janela fechar, salva o que está pendente e então fecha', async () => {
    const { calls, manuscript } = start();
    const editor = await editorFor('A estação');
    write(editor, ' Fim.');

    act(() => {
      window.__ENREDO_CLOSE_REQUESTED__?.();
    });
    await waitFor(() => {
      expect(calls.some((call) => call.command === 'app_close_window')).toBe(true);
    });
    const order = calls.map((call) => call.command);
    expect(order.indexOf('document_save')).toBeLessThan(order.indexOf('app_close_window'));
    expect(manuscript.storedText('estacao')).toBe('A estação estava vazia. Fim.');
  });

  it('conta as palavras escritas hoje e mostra a meta diária', async () => {
    start('estacao', { estacao: 'A estação estava vazia.' }, { dailyGoal: 500 });
    const editor = await editorFor('A estação');
    const bar = await screen.findByRole('progressbar', { name: 'Progresso da meta diária' });
    expect(bar).toHaveAttribute('aria-valuetext', 'Hoje: 0 de 500 palavras');

    write(editor, ' Ninguém esperava.');
    await waitFor(() => {
      expect(bar).toHaveAttribute('aria-valuetext', 'Hoje: 2 de 500 palavras');
    }, SAVE_WAIT);
  });

  it('sem meta diária, mostra só as palavras de hoje', async () => {
    start();
    await editorFor('A estação');
    expect(await screen.findByTestId('words-today')).toHaveTextContent('Hoje: nenhuma palavra');
  });

  it('insere um separador de cena pela barra de formatação', async () => {
    const { user, manuscript } = start();
    const editor = await editorFor('A estação');
    act(() => {
      editor.commands.focus('end');
    });

    await user.click(screen.getByRole('button', { name: 'Separador de cena' }));
    expect(editor.getJSON().content.map((block) => block.type)).toEqual([
      'paragraph',
      'sceneBreak',
      'paragraph',
    ]);
    await waitFor(() => {
      expect(manuscript.storedText('estacao')).toContain('* * *');
    }, SAVE_WAIT);
  });

  it('o modo foco esconde a navegação e a estrutura, e Esc volta', async () => {
    const { user } = start();
    await editorFor('A estação');
    const navigation = () => screen.queryByRole('navigation', { name: 'Navegação principal' });
    const structure = () => screen.queryByRole('navigation', { name: 'Estrutura do livro' });
    expect(navigation()).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Modo foco' }));
    expect(navigation()).not.toBeInTheDocument();
    expect(structure()).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Texto de A estação' })).toBeVisible();

    await user.keyboard('{Escape}');
    expect(navigation()).toBeInTheDocument();
    expect(structure()).toBeInTheDocument();

    await user.keyboard('{Control>}{Shift>}F{/Shift}{/Control}');
    expect(navigation()).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sair do modo foco' }));
    expect(navigation()).toBeInTheDocument();
  });
});
