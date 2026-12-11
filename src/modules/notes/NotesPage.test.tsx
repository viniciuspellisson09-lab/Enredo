import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();

const entities: EntitySeed[] = [{ id: 'ines', categoryId: 'category-character', name: 'Inês' }];

function start(path = '/notes') {
  return renderApp({ path: `/projects/${mares.id}${path}`, core: { projects: [mares], entities } });
}

describe('Notas', () => {
  it('cria uma nota e agrupa a lista por categoria', async () => {
    const app = start();
    app.sheets.library.seedNote({ title: 'Marés de agosto', category: 'Pesquisa' });
    await app.user.click(await screen.findByRole('button', { name: 'Nova nota' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova nota' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Título' }), 'Ideia do farol');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar nota' }));

    const note = await screen.findByRole('article', { name: 'Ideia do farol' });
    expect(app.callsTo('note_create')[0]?.args).toMatchObject({
      fields: { title: 'Ideia do farol', category: '' },
      link: null,
    });

    const list = screen.getByRole('navigation', { name: 'Notas do projeto' });
    expect(within(list).getByRole('region', { name: 'Pesquisa' })).toHaveTextContent(
      'Marés de agosto',
    );
    const loose = within(list).getByRole('region', { name: 'Sem categoria' });
    expect(within(loose).getByRole('button', { name: /Ideia do farol/ })).toHaveAttribute(
      'aria-current',
      'true',
    );

    const category = within(note).getByRole('combobox', { name: 'Categoria' });
    await app.user.type(category, 'Ideias');
    await app.user.tab();
    await waitFor(() => {
      expect(app.callsTo('note_update').at(-1)?.args).toMatchObject({
        fields: { title: 'Ideia do farol', category: 'Ideias' },
      });
    });
    expect(await within(list).findByRole('region', { name: 'Ideias' })).toHaveTextContent(
      'Ideia do farol',
    );
  });

  it('guarda links externos e só abre no navegador depois de confirmar', async () => {
    const app = start();
    const note = app.sheets.library.seedNote({ title: 'Fontes', category: '' });
    await app.router.navigate({
      to: '/projects/$projectId/notes',
      params: { projectId: mares.id },
      search: { note: note.id },
    });
    await screen.findByRole('article', { name: 'Fontes' });

    const url = screen.getByRole('textbox', { name: 'Endereço do link' });
    await app.user.type(url, 'farol.com.br');
    await app.user.click(screen.getByRole('button', { name: 'Acrescentar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Use um endereço completo, que comece com http:// ou https://.',
    );

    await app.user.clear(url);
    await app.user.type(url, 'https://farol.com.br/historia');
    await app.user.type(screen.getByRole('textbox', { name: 'Título do link' }), 'História');
    await app.user.click(screen.getByRole('button', { name: 'Acrescentar' }));

    const open = await screen.findByRole('button', { name: 'Abrir História no navegador' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await app.user.click(open);
    const confirm = await screen.findByRole('dialog', { name: 'Abrir no navegador?' });
    expect(confirm).toHaveTextContent('https://farol.com.br/historia');
    expect(app.sheets.library.opened).toEqual([]);
    await app.user.click(within(confirm).getByRole('button', { name: 'Abrir' }));
    await waitFor(() => {
      expect(app.sheets.library.opened).toEqual(['https://farol.com.br/historia']);
    });
  });

  it('liga a nota a uma ficha e anexa um arquivo do acervo', async () => {
    const app = start();
    const note = app.sheets.library.seedNote({ title: 'Família', category: '' });
    app.sheets.library.seedAsset({ name: 'retrato.png' });
    await app.router.navigate({
      to: '/projects/$projectId/notes',
      params: { projectId: mares.id },
      search: { note: note.id },
    });
    await screen.findByRole('article', { name: 'Família' });

    await app.user.selectOptions(
      await screen.findByRole('combobox', { name: 'Ligar a uma ficha…' }),
      'Inês',
    );
    await app.user.click(screen.getByRole('button', { name: 'Ligar a ficha escolhida' }));
    expect(await screen.findByRole('button', { name: 'Desligar Inês' })).toBeInTheDocument();
    expect(app.callsTo('note_link_add')[0]?.args).toMatchObject({
      target: { entityId: 'ines', nodeId: null },
    });

    await app.user.click(screen.getByRole('button', { name: 'Anexar do acervo' }));
    const picker = await screen.findByRole('dialog', { name: 'Escolher do acervo' });
    await app.user.click(within(picker).getByRole('button', { name: /retrato\.png/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const attachments = screen.getByRole('list', { name: 'Anexos' });
    expect(
      within(attachments).getByRole('button', { name: 'Tirar retrato.png da nota' }),
    ).toBeInTheDocument();
  });

  it('manda a nota para a lixeira, desfaz e restaura pela Lixeira', async () => {
    const app = start();
    const note = app.sheets.library.seedNote({ title: 'Rascunho', category: '' });
    await app.router.navigate({
      to: '/projects/$projectId/notes',
      params: { projectId: mares.id },
      search: { note: note.id },
    });
    await screen.findByRole('article', { name: 'Rascunho' });

    await app.user.click(screen.getByRole('button', { name: 'Mover para a lixeira' }));
    expect(await screen.findByText('A nota “Rascunho” foi para a lixeira.')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Rascunho' })).not.toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Desfazer' }));
    const list = screen.getByRole('navigation', { name: 'Notas do projeto' });
    expect(await within(list).findByRole('button', { name: /Rascunho/ })).toBeInTheDocument();

    await app.user.click(within(list).getByRole('button', { name: /Rascunho/ }));
    await app.user.click(await screen.findByRole('button', { name: 'Mover para a lixeira' }));
    await screen.findByText('A nota “Rascunho” foi para a lixeira.');

    await app.router.navigate({
      to: '/projects/$projectId/trash',
      params: { projectId: mares.id },
    });
    const restore = await screen.findByRole('button', { name: 'Restaurar a nota Rascunho' });
    await app.user.click(restore);
    await waitFor(() => {
      // O primeiro veio do Desfazer.
      expect(app.callsTo('note_restore')).toHaveLength(2);
    });
    expect(await screen.findByText('Nenhuma nota na lixeira.')).toBeInTheDocument();
  });
});
