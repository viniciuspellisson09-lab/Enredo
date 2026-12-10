import type { Editor } from '@tiptap/react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Comment } from '@/shared/api';
import { projectFixture, renderApp, type FakeCore } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const path = `/projects/${mares.id}/books/livro-mares/write/estacao`;
const SAVE_WAIT = { timeout: 4000 };

function start(core: Partial<FakeCore> = {}) {
  return renderApp({
    path,
    core: {
      projects: [mares],
      books: [maresBook({ estacao: 'A estação estava vazia.' })],
      ...core,
    },
  });
}

async function editorFor(): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: 'Texto de A estação' });
  return (box as HTMLElement & { editor: Editor }).editor;
}

function panelReady() {
  return screen.findByRole('complementary', { name: 'Comentários e notas' });
}

function panel() {
  return screen.getByRole('complementary', { name: 'Comentários e notas' });
}

/** Ids dos comentários presos ao texto no editor. */
function anchors(editor: Editor): string[] {
  const ids: string[] = [];
  editor.state.doc.descendants((node) => {
    for (const mark of node.marks) {
      if (mark.type.name === 'comment') ids.push(String(mark.attrs.id));
    }
  });
  return ids;
}

const orphanSeed: Comment = {
  id: 'antigo',
  nodeId: 'estacao',
  kind: 'comment',
  body: 'Este trecho foi cortado.',
  quote: 'frase cortada',
  resolvedAt: null,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

describe('Comentários e notas', () => {
  it('comenta o trecho selecionado e grava a âncora no texto', async () => {
    const { user, callsTo, manuscript } = start();
    const editor = await editorFor();
    const comment = screen.getByRole('button', { name: 'Comentar o trecho selecionado' });
    expect(comment).toBeDisabled();

    act(() => {
      editor.chain().focus().setTextSelection({ from: 3, to: 10 }).run();
    });
    await user.click(comment);
    const form = within(panel());
    expect(form.getByText('“estação”')).toBeInTheDocument();
    await user.type(form.getByLabelText('Seu comentário'), 'Qual estação?');
    await user.click(form.getByRole('button', { name: 'Comentar' }));

    const list = await form.findByRole('list', { name: 'Comentários e notas abertos' });
    expect(within(list).getByTestId('comment-body')).toHaveTextContent('Qual estação?');
    expect(callsTo('comment_create')[0]?.args).toMatchObject({
      nodeId: 'estacao',
      comment: { kind: 'comment', body: 'Qual estação?', quote: 'estação' },
    });
    const id = manuscript.comments[0]?.id;
    expect(anchors(editor)).toEqual([id]);
    expect(screen.getByRole('button', { name: '1 comentário' })).toBeInTheDocument();
    await waitFor(() => {
      expect(JSON.stringify(manuscript.storedContent('estacao'))).toContain(`"id":"${String(id)}"`);
    }, SAVE_WAIT);
  });

  it('um comentário cujo trecho some fica listado como órfão', async () => {
    const { user } = start({ comments: [orphanSeed] });
    await editorFor();
    await user.click(await screen.findByRole('button', { name: '1 comentário' }));

    const item = await within(panel()).findByRole('article', { name: 'Comentário' });
    expect(item).toHaveTextContent('Trecho apagado');
    expect(item).toHaveTextContent('frase cortada');
    expect(item).toHaveTextContent('Este trecho foi cortado.');
  });

  it('resolve, reabre, edita e exclui com confirmação', async () => {
    const { user, callsTo, manuscript } = start({ comments: [orphanSeed] });
    await editorFor();
    await user.click(await screen.findByRole('button', { name: '1 comentário' }));
    const side = within(panel());

    await user.click(await side.findByRole('button', { name: 'Resolver' }));
    expect(await side.findByText('1 resolvido')).toBeInTheDocument();
    expect(side.queryByRole('list', { name: 'Comentários e notas abertos' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Comentários' })).toBeInTheDocument();
    await user.click(side.getByText('1 resolvido'));
    await user.click(side.getByRole('button', { name: 'Reabrir' }));
    expect(await side.findByRole('list', { name: 'Comentários e notas abertos' })).toBeVisible();

    await user.click(side.getByRole('button', { name: 'Editar' }));
    const field = side.getByLabelText('Texto');
    await user.clear(field);
    await user.type(field, 'Cortar mesmo.');
    await user.click(side.getByRole('button', { name: 'Salvar' }));
    expect(await side.findByTestId('comment-body')).toHaveTextContent('Cortar mesmo.');
    expect(callsTo('comment_update')[0]?.args).toMatchObject({ body: 'Cortar mesmo.' });

    await user.click(side.getByRole('button', { name: 'Excluir' }));
    const dialog = await screen.findByRole('dialog', { name: 'Excluir este comentário?' });
    await user.click(within(dialog).getByRole('button', { name: 'Excluir' }));
    expect(await side.findByText('Nenhum comentário ou nota neste texto.')).toBeInTheDocument();
    expect(manuscript.comments).toEqual([]);
  });

  it('excluir um comentário tira a marca do texto', async () => {
    const { user } = start();
    const editor = await editorFor();
    act(() => {
      editor.chain().focus().setTextSelection({ from: 1, to: 2 }).run();
    });
    fireEvent.keyDown(editor.view.dom, { key: 'm', ctrlKey: true, altKey: true });
    await user.type(await within(await panelReady()).findByLabelText('Seu comentário'), 'Artigo?');
    await user.click(within(panel()).getByRole('button', { name: 'Comentar' }));
    await within(panel()).findByTestId('comment-body');
    expect(anchors(editor)).toHaveLength(1);

    await user.click(within(panel()).getByRole('button', { name: 'Excluir' }));
    const dialog = await screen.findByRole('dialog', { name: 'Excluir este comentário?' });
    await user.click(within(dialog).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => {
      expect(anchors(editor)).toEqual([]);
    });
    expect(editor.getText()).toBe('A estação estava vazia.');
  });

  it('cria uma nota sobre o texto inteiro, sem trecho', async () => {
    const { user, callsTo } = start();
    await editorFor();
    await user.click(screen.getByRole('button', { name: 'Comentários' }));
    const side = within(panel());
    await user.click(side.getByRole('button', { name: 'Nova nota' }));
    await user.click(side.getByRole('button', { name: 'Adicionar nota' }));
    expect(await side.findByText('Escreva alguma coisa.')).toBeInTheDocument();
    expect(callsTo('comment_create')).toHaveLength(0);

    await user.type(side.getByLabelText('Sua nota'), 'Encurtar a abertura.');
    await user.click(side.getByRole('button', { name: 'Adicionar nota' }));
    const note = await side.findByRole('article', { name: 'Nota' });
    expect(note).toHaveTextContent('Encurtar a abertura.');
    expect(note).not.toHaveTextContent('Trecho apagado');
    expect(callsTo('comment_create')[0]?.args).toMatchObject({
      comment: { kind: 'note', body: 'Encurtar a abertura.', quote: '' },
    });
  });
});
