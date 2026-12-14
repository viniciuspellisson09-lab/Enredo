import type { Editor } from '@tiptap/react';
import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { formatDate, formatTime } from '@/shared/lib/format';
import {
  commandError,
  projectFixture,
  renderApp,
  type FakeCore,
  type VersionSeed,
} from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const bookPath = `/projects/${mares.id}/books/livro-mares`;
const writePath = (nodeId: string) => `${bookPath}/write/${nodeId}`;
const SAVE_WAIT = { timeout: 4000 };

const HISTORY: VersionSeed[] = [
  {
    id: 'v-1',
    kind: 'auto',
    text: 'Rascunho.',
    createdAt: '2026-11-18T14:00:00Z',
  },
  {
    id: 'v-2',
    kind: 'manual',
    label: 'Antes da revisão',
    text: 'A estação vazia, sem ninguém.',
    createdAt: '2026-11-19T10:30:00Z',
  },
];

function start(core: Partial<FakeCore> = {}) {
  return renderApp({
    path: writePath('estacao'),
    core: {
      projects: [mares],
      books: [maresBook({ estacao: 'A estação estava vazia.' }, { estacao: HISTORY })],
      ...core,
    },
  });
}

async function editor(): Promise<Editor> {
  const box = await screen.findByRole('textbox', { name: 'Texto de A estação' });
  return (box as HTMLElement & { editor: Editor }).editor;
}

function write(target: Editor, text: string) {
  act(() => {
    target.chain().focus('end').insertContent(text).run();
  });
}

async function openHistory(user: ReturnType<typeof start>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Histórico' }));
  return screen.findByRole('list', { name: 'Versões deste texto' });
}

describe('Histórico de versões', () => {
  it('lista as versões da mais recente para a mais antiga, com nome, data e tamanho', async () => {
    const { user } = start();

    const list = await openHistory(user);
    const rows = within(list).getAllByRole('button');
    expect(rows.map((row) => row.textContent)).toEqual([
      `Antes da revisão${formatDate('2026-11-19T10:30:00Z')}, ${formatTime('2026-11-19T10:30:00Z')} · 5 palavras`,
      `Automática${formatDate('2026-11-18T14:00:00Z')}, ${formatTime('2026-11-18T14:00:00Z')} · 1 palavra`,
    ]);
    expect(screen.getByRole('button', { name: 'Histórico' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Fechar o histórico' }));
    expect(screen.queryByRole('list', { name: 'Versões deste texto' })).not.toBeInTheDocument();
  });

  it('um texto sem versões explica quando a primeira aparece', async () => {
    const { user } = renderApp({
      path: writePath('carta'),
      core: { projects: [mares], books: [maresBook()] },
    });
    await user.click(await screen.findByRole('button', { name: 'Histórico' }));
    expect(await screen.findByText(/Ainda não há versões/)).toBeInTheDocument();
  });

  it('salvar uma versão com nome grava antes o que está pendente', async () => {
    const { user, calls, manuscript } = start();
    const target = await editor();
    const list = await openHistory(user);

    write(target, ' Ninguém esperava.');
    await user.click(screen.getByRole('button', { name: 'Salvar versão' }));
    const dialog = await screen.findByRole('dialog', { name: 'Salvar uma versão com nome' });

    // Sem nome, nada é criado.
    await user.click(within(dialog).getByRole('button', { name: 'Salvar versão' }));
    expect(within(dialog).getByText('Dê um nome à versão.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Nome da versão'), 'Primeira leitura');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar versão' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const order = calls
      .map((call) => call.command)
      .filter((command) => command === 'document_save' || command === 'version_create');
    expect(order).toEqual(['document_save', 'version_create']);
    expect(calls.find((call) => call.command === 'version_create')?.args).toMatchObject({
      nodeId: 'estacao',
      label: 'Primeira leitura',
    });
    expect(manuscript.storedText('estacao')).toBe('A estação estava vazia. Ninguém esperava.');
    expect(
      await within(list).findByRole('button', { name: /^Primeira leitura/ }),
    ).toHaveTextContent('6 palavras');
  });

  it('mostra uma versão e a restaura, guardando antes o texto atual', async () => {
    const { user, callsTo, manuscript } = start();
    const target = await editor();
    const list = await openHistory(user);

    await user.click(within(list).getByRole('button', { name: /^Antes da revisão/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Antes da revisão' });
    const preview = await within(dialog).findByRole('document', { name: 'Antes da revisão' });
    expect(preview).toHaveTextContent('A estação vazia, sem ninguém.');
    expect(preview).toHaveAttribute('contenteditable', 'false');

    await user.click(within(dialog).getByRole('button', { name: 'Restaurar esta versão' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(callsTo('version_restore')[0]?.args).toMatchObject({
      nodeId: 'estacao',
      versionId: 'v-2',
      baseRevision: 3,
    });
    expect(target.getText()).toBe('A estação vazia, sem ninguém.');
    expect(screen.getByTestId('word-count')).toHaveTextContent('5 palavras');
    expect(manuscript.storedText('estacao')).toBe('A estação vazia, sem ninguém.');
    expect(
      await within(list).findByRole('button', { name: /^Antes de restaurar/ }),
    ).toHaveTextContent('4 palavras');

    // Continuar escrevendo salva sobre a revisão restaurada, sem conflito.
    write(target, ' Fim.');
    await waitFor(() => {
      expect(manuscript.storedText('estacao')).toBe('A estação vazia, sem ninguém. Fim.');
    }, SAVE_WAIT);
    expect(callsTo('document_save').at(-1)?.args).toMatchObject({ baseRevision: 4 });
  });

  it('não oferece restaurar a versão igual ao texto atual', async () => {
    const { user } = start();
    const target = await editor();
    write(target, ' Ninguém esperava.');
    const list = await openHistory(user);
    await user.click(screen.getByRole('button', { name: 'Salvar versão' }));
    const create = await screen.findByRole('dialog', { name: 'Salvar uma versão com nome' });
    await user.type(within(create).getByLabelText('Nome da versão'), 'Agora');
    await user.click(within(create).getByRole('button', { name: 'Salvar versão' }));

    await user.click(await within(list).findByRole('button', { name: /^Agora/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Agora' });
    expect(within(dialog).getByText('Esta versão é igual ao texto atual.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Restaurar esta versão' })).toBeDisabled();
  });

  it('se o texto mudou por fora, a restauração é recusada e nada muda', async () => {
    const { user } = start({
      failures: { version_restore: commandError('CONFLICT', 'document is at revision 2') },
    });
    const target = await editor();
    const list = await openHistory(user);

    await user.click(within(list).getByRole('button', { name: /^Automática/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Automática' });
    await within(dialog).findByRole('document');
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar esta versão' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'O texto mudou enquanto a versão era restaurada',
    );
    expect(target.getText()).toBe('A estação estava vazia.');
  });

  it('ao sair do texto, avisa o núcleo depois do último salvamento', async () => {
    const { user, calls } = start();
    const target = await editor();
    write(target, ' Ninguém esperava.');

    await user.click(screen.getByRole('link', { name: 'Voltar à estrutura' }));

    await waitFor(() => {
      expect(calls.some((call) => call.command === 'document_close')).toBe(true);
    });
    const order = calls
      .map((call) => call.command)
      .filter((command) => command === 'document_save' || command === 'document_close');
    expect(order.at(-1)).toBe('document_close');
    expect(order).toContain('document_save');
    expect(calls.find((call) => call.command === 'document_close')?.args).toEqual({
      projectId: mares.id,
      nodeId: 'estacao',
    });
  });
});
