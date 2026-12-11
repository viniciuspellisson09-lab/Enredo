import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed, type ThreadSeed } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const entities: EntitySeed[] = [{ id: 'ines', categoryId: 'category-character', name: 'Inês' }];

function start(threads: ThreadSeed[] = [], path = '/plot/threads') {
  return renderApp({
    path: `/projects/${mares.id}${path}`,
    core: { projects: [mares], books: [maresBook()], entities, threads },
  });
}

describe('Linhas de enredo', () => {
  it('cria uma linha, edita os campos e mostra por onde ela passa', async () => {
    const app = start();
    expect(await screen.findByText('Nenhuma linha de enredo ainda.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Enredo' })).toHaveAttribute('aria-current', 'page');

    await app.user.click(screen.getByRole('button', { name: 'Nova linha' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova linha de enredo' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'A herança');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar linha' }));

    const sheet = await screen.findByRole('article', { name: 'A herança' });
    expect(app.callsTo('plot_thread_create')[0]?.args).toMatchObject({
      fields: { name: 'A herança', kind: 'subplot', status: 'open', tone: 0, entityId: null },
    });
    expect(within(sheet).getByText(/Nenhuma cena passa por esta linha/)).toBeVisible();

    await app.user.selectOptions(within(sheet).getByRole('combobox', { name: 'Tipo' }), 'main');
    await app.user.selectOptions(
      within(sheet).getByRole('combobox', { name: 'Personagem' }),
      'ines',
    );
    await waitFor(() => {
      expect(app.callsTo('plot_thread_update').at(-1)?.args).toMatchObject({
        fields: { kind: 'main', entityId: 'ines' },
      });
    });

    // A cena marcada com a linha aparece na ficha dela, com link para o texto.
    app.plot.plans.set('casa', {
      status: null,
      povEntityId: null,
      goal: '',
      conflict: '',
      outcome: '',
      threads: ['linha-1'],
    });
    await app.user.click(screen.getByRole('link', { name: 'Storyboard' }));
    await app.user.click(await screen.findByRole('link', { name: 'Linhas de enredo' }));
    await app.user.click(await screen.findByRole('button', { name: /A herança/ }));
    const scenes = await screen.findByRole('list', { name: 'Cenas' });
    expect(within(scenes).getByRole('link', { name: 'A casa' })).toHaveAttribute(
      'href',
      expect.stringContaining('/books/livro-mares/write/casa'),
    );
  });

  it('manda para a lixeira com desfazer e reordena com Alt + setas', async () => {
    const app = start([
      { id: 'heranca', name: 'A herança', tone: 1 },
      { id: 'farol', name: 'O farol', tone: 2 },
    ]);
    const list = await screen.findByRole('list', { name: 'Linhas de enredo' });
    const first = within(list).getByRole('button', { name: /A herança/ });
    first.focus();
    await app.user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => {
      expect(
        within(list)
          .getAllByRole('button')
          .map((button) => button.textContent),
      ).toEqual([expect.stringContaining('O farol'), expect.stringContaining('A herança')]);
    });
    expect(app.callsTo('plot_thread_move')[0]?.args).toMatchObject({ id: 'heranca', index: 1 });

    await app.user.click(within(list).getByRole('button', { name: /O farol/ }));
    const sheet = await screen.findByRole('article', { name: 'O farol' });
    await app.user.click(within(sheet).getByRole('button', { name: 'Mandar para a lixeira' }));
    expect(await screen.findByText(/“O farol” foi para a lixeira/)).toBeVisible();
    expect(within(list).queryByRole('button', { name: /O farol/ })).toBeNull();
    await app.user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(await screen.findByRole('article', { name: 'O farol' })).toBeVisible();
  });

  it('mostra a linha na Lixeira do projeto, com restaurar', async () => {
    const app = start([{ id: 'heranca', name: 'A herança' }], '/trash');
    const [stored] = app.plot.threads;
    if (stored) stored.deletedAt = '2026-12-10T12:00:00Z';
    const section = await screen.findByRole('region', { name: 'Enredo' });
    await app.user.click(
      await within(section).findByRole('button', { name: 'Restaurar A herança' }),
    );
    expect(await within(section).findByText('Nada do enredo na lixeira.')).toBeVisible();
    expect(app.plot.threads[0]?.deletedAt).toBeNull();
  });
});
