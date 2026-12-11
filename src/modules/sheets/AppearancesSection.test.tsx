import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const entities: EntitySeed[] = [{ id: 'ines', categoryId: 'category-character', name: 'Inês' }];

function start() {
  return renderApp({
    path: `/projects/${mares.id}/characters?entity=ines`,
    core: { projects: [mares], books: [maresBook()], entities },
  });
}

describe('"Aparece em" na ficha', () => {
  it('lista os capítulos e cenas ligados, na ordem do manuscrito, com link para o texto', async () => {
    const app = start();
    app.search.links.set('carta', ['ines']);
    app.search.links.set('estacao', ['ines']);
    const sheet = await screen.findByRole('article', { name: 'Inês' });

    const list = await within(sheet).findByRole('list', { name: 'Capítulos e cenas com Inês' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('A estação'),
      expect.stringContaining('A carta'),
    ]);
    await app.user.click(within(list).getByRole('link', { name: 'A carta' }));
    await waitFor(() => {
      expect(app.router.state.location.pathname).toBe(
        `/projects/${mares.id}/books/livro-mares/write/carta`,
      );
    });
  });

  it('explica como ligar quando a ficha ainda não aparece em nenhum texto', async () => {
    start();
    const sheet = await screen.findByRole('article', { name: 'Inês' });
    expect(
      await within(sheet).findByText(
        'Ainda não ligada a nenhum capítulo ou cena. Ligue pelo painel Fichas do editor.',
      ),
    ).toBeVisible();
  });
});
