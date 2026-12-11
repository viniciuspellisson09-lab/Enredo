import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';
import { contosBook, maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const entities: EntitySeed[] = [{ id: 'ines', categoryId: 'category-character', name: 'Inês' }];

function start() {
  const app = renderApp({
    path: `/projects/${mares.id}/plot/storyboard`,
    core: {
      projects: [mares],
      books: [maresBook({ carta: 'Querida Inês, a casa é tua.' }), contosBook()],
      entities,
      threads: [{ id: 'heranca', name: 'A herança', tone: 1 }],
    },
  });
  app.plot.plans.set('casa', {
    status: 'draft',
    povEntityId: 'ines',
    goal: '',
    conflict: '',
    outcome: '',
    threads: ['heranca'],
  });
  return app;
}

const titlesIn = (lane: HTMLElement) =>
  within(lane)
    .queryAllByRole('article')
    .map((card) => card.getAttribute('aria-label'));

describe('Storyboard', () => {
  it('mostra os capítulos como faixas e as cenas com o planejamento', async () => {
    start();
    const arrival = await screen.findByRole('region', { name: 'Capítulo A chegada' });
    expect(titlesIn(arrival)).toEqual(['A estação', 'A casa']);
    expect(screen.getByText('Parte Um')).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: 'Capítulo Prólogo' })).getByText('Sem cenas.'),
    ).toBeVisible();

    const house = await within(arrival).findByRole('article', { name: 'A casa' });
    expect(within(house).getByText('Rascunho')).toBeVisible();
    expect(within(house).getByText('PDV: Inês')).toBeVisible();
    expect(within(house).getByText('A herança')).toBeVisible();
    const letter = within(screen.getByRole('region', { name: 'Capítulo O sótão' })).getByRole(
      'article',
      { name: 'A carta' },
    );
    expect(within(letter).getByText('6 palavras')).toBeVisible();
  });

  it('move uma cena com Alt + setas e pelo menu, e o manuscrito muda junto', async () => {
    const app = start();
    const arrival = await screen.findByRole('region', { name: 'Capítulo A chegada' });
    within(arrival).getByRole('button', { name: 'A estação' }).focus();
    await app.user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    await waitFor(() => {
      expect(titlesIn(arrival)).toEqual(['A casa', 'A estação']);
    });
    expect(app.callsTo('manuscript_move_node')[0]?.args).toMatchObject({
      id: 'estacao',
      parentId: 'chegada',
      index: 1,
    });
    // O foco continua na cena movida.
    expect(within(arrival).getByRole('button', { name: 'A estação' })).toHaveFocus();

    await app.user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    const attic = screen.getByRole('region', { name: 'Capítulo O sótão' });
    await waitFor(() => {
      expect(titlesIn(attic)).toEqual(['A estação', 'A carta']);
    });

    await app.user.click(within(attic).getByRole('button', { name: 'Ações de A carta' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'Epílogo' }));
    const epilogue = screen.getByRole('region', { name: 'Capítulo Epílogo' });
    await waitFor(() => {
      expect(titlesIn(epilogue)).toEqual(['A carta']);
    });
    expect(app.callsTo('manuscript_move_node').at(-1)?.args).toMatchObject({
      id: 'carta',
      parentId: 'epilogo',
      index: 0,
    });
  });

  it('deixa fora do filtro as cenas que não passam pela linha escolhida', async () => {
    const app = start();
    const arrival = await screen.findByRole('region', { name: 'Capítulo A chegada' });
    await within(arrival).findByText('A herança');
    await app.user.selectOptions(screen.getByRole('combobox', { name: 'Linha' }), 'heranca');
    expect(within(arrival).getByRole('article', { name: 'A estação' })).toHaveTextContent(
      'fora do filtro',
    );
    expect(within(arrival).getByRole('article', { name: 'A casa' })).not.toHaveTextContent(
      'fora do filtro',
    );

    await app.user.selectOptions(screen.getByRole('combobox', { name: 'Livro' }), 'livro-contos');
    expect(await screen.findByText('Este livro ainda não tem capítulos.')).toBeVisible();
  });
});
