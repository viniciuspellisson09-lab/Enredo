import type { Editor } from '@tiptap/react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const path = `/projects/${mares.id}/books/livro-mares/write/estacao`;

function start(texts: Record<string, string> = { estacao: 'A estação estava vazia.' }) {
  return renderApp({ path, core: { projects: [mares], books: [maresBook(texts)] } });
}

async function editorFor(): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: 'Texto de A estação' });
  return (box as HTMLElement & { editor: Editor }).editor;
}

function bar() {
  return within(screen.getByRole('search', { name: 'Localizar e substituir' }));
}

function highlighted(editor: Editor): string[] {
  return [...editor.view.dom.querySelectorAll('.enredo-match')].map(
    (element) => element.textContent,
  );
}

describe('Localizar e substituir', () => {
  it('Ctrl+F abre a busca no texto, destaca e navega pelas ocorrências', async () => {
    const { user } = start();
    const editor = await editorFor();
    fireEvent.keyDown(editor.view.dom, { key: 'f', ctrlKey: true });

    const field = bar().getByRole('textbox', { name: 'Localizar' });
    await waitFor(() => {
      expect(field).toHaveFocus();
    });
    await user.type(field, 'ESTA');
    expect(bar().getByTestId('find-counter')).toHaveTextContent('1 de 2');
    expect(highlighted(editor)).toEqual(['esta', 'esta']);

    await user.keyboard('{Enter}');
    expect(bar().getByTestId('find-counter')).toHaveTextContent('2 de 2');
    await user.click(bar().getByRole('button', { name: 'Próxima' }));
    expect(bar().getByTestId('find-counter')).toHaveTextContent('1 de 2');

    await user.click(bar().getByRole('button', { name: 'Diferenciar maiúsculas e minúsculas' }));
    expect(bar().getByTestId('find-counter')).toHaveTextContent('Nenhum resultado');
    expect(highlighted(editor)).toEqual([]);

    await user.click(bar().getByRole('button', { name: 'Diferenciar maiúsculas e minúsculas' }));
    await user.click(bar().getByRole('button', { name: 'Só palavras inteiras' }));
    expect(bar().getByTestId('find-counter')).toHaveTextContent('Nenhum resultado');

    await user.click(bar().getByRole('button', { name: 'Fechar a busca' }));
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    expect(highlighted(editor)).toEqual([]);
  });

  it('substitui uma ocorrência ou todas no texto aberto, e Ctrl+Z desfaz', async () => {
    const { user, manuscript } = start({ estacao: 'Inês chegou. Inês saiu. Inês voltou.' });
    const editor = await editorFor();
    await user.click(screen.getByRole('button', { name: 'Localizar e substituir' }));
    await user.type(bar().getByRole('textbox', { name: 'Localizar' }), 'Inês');
    await user.type(bar().getByRole('textbox', { name: 'Substituir por' }), 'Clara');

    await user.click(bar().getByRole('button', { name: 'Substituir' }));
    expect(editor.getText()).toBe('Clara chegou. Inês saiu. Inês voltou.');
    expect(bar().getByTestId('find-counter')).toHaveTextContent('1 de 2');

    await user.click(bar().getByRole('button', { name: 'Substituir todas' }));
    expect(editor.getText()).toBe('Clara chegou. Clara saiu. Clara voltou.');
    expect(bar().getByTestId('find-counter')).toHaveTextContent('Nenhum resultado');

    editor.commands.undo();
    expect(editor.getText()).toBe('Clara chegou. Inês saiu. Inês voltou.');
    await waitFor(
      () => {
        expect(manuscript.storedText('estacao')).toBe('Clara chegou. Inês saiu. Inês voltou.');
      },
      { timeout: 4000 },
    );
  });

  it('no livro, lista os textos e substitui em todos depois de confirmar', async () => {
    const { user, callsTo, manuscript } = start({
      estacao: 'Inês chegou.',
      prologo: 'Inês viu o mar. E Inês riu.',
      carta: 'Sem ninguém.',
    });
    const editor = await editorFor();
    await user.click(screen.getByRole('button', { name: 'Localizar e substituir' }));
    await user.click(bar().getByRole('button', { name: 'No livro' }));
    await user.type(bar().getByRole('textbox', { name: 'Localizar' }), 'Inês');
    await user.type(bar().getByRole('textbox', { name: 'Substituir por' }), 'Clara');

    expect(await bar().findByTestId('book-total')).toHaveTextContent('3 resultados em 2 textos');
    const list = bar().getByRole('list', { name: 'Textos do livro com resultados' });
    const items = within(list).getAllByRole('link');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Prólogo2 vezes'),
      expect.stringContaining('A estação1 vez'),
    ]);

    await user.click(bar().getByRole('button', { name: 'Substituir no livro…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Substituir em todo o livro?' });
    expect(dialog).toHaveTextContent('Trocar 3 ocorrências de “Inês” por “Clara” em 2 textos.');
    await user.click(within(dialog).getByRole('button', { name: 'Substituir' }));

    expect(await bar().findByRole('status')).toHaveTextContent(
      '3 substituições em 2 textos. A versão anterior de cada texto ficou no histórico.',
    );
    expect(callsTo('book_replace')[0]?.args).toMatchObject({
      bookId: 'livro-mares',
      query: { text: 'Inês', matchCase: false, wholeWord: false },
      replacement: 'Clara',
    });
    expect(manuscript.storedText('prologo')).toBe('Clara viu o mar. E Clara riu.');
    // O texto aberto mostra o que o núcleo gravou.
    await waitFor(() => {
      expect(editor.getText()).toBe('Clara chegou.');
    });
  });
});
