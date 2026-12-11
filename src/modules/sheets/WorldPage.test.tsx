import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();

function start(entities: EntitySeed[] = [], path = `/projects/${mares.id}/world`) {
  return renderApp({ path, core: { projects: [mares], entities } });
}

describe('Mundo', () => {
  it('mostra o índice por grupos, com quantas fichas há em cada categoria', async () => {
    start([
      { categoryId: 'category-city', name: 'Porto Velho' },
      { categoryId: 'category-city', name: 'Aldeia' },
      { categoryId: 'category-character', name: 'Inês' },
    ]);

    const index = await screen.findByRole('navigation', { name: 'Categorias do mundo' });
    expect(within(index).getByRole('heading', { name: 'Lugares' })).toBeInTheDocument();
    expect(within(index).getByRole('heading', { name: 'Acontecimentos' })).toBeInTheDocument();
    expect(within(index).queryByText('Personagem')).not.toBeInTheDocument();
    expect(within(index).getByRole('button', { name: /Cidade/ })).toHaveTextContent('Cidade2');
    // Sem categoria no endereço, abre a primeira do índice.
    expect(within(index).getByRole('button', { name: /Lugar/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('troca de categoria, cria uma ficha nela e a abre', async () => {
    const app = start([{ categoryId: 'category-city', name: 'Porto Velho' }]);

    const index = await screen.findByRole('navigation', { name: 'Categorias do mundo' });
    await app.user.click(within(index).getByRole('button', { name: /Espécie/ }));
    expect(await screen.findByText('Nenhuma ficha nesta categoria')).toBeInTheDocument();
    expect(screen.getByText('Crie a primeira ficha de espécie.')).toBeInTheDocument();

    await app.user.click(screen.getByRole('button', { name: 'Nova ficha' }));
    await app.user.type(
      screen.getByRole('textbox', { name: 'Nome da nova ficha' }),
      'Sereia{Enter}',
    );
    const sheet = await screen.findByRole('article', { name: 'Sereia' });
    expect(within(sheet).getByText('Espécie')).toBeInTheDocument();
    expect(app.router.state.location.search).toMatchObject({ category: 'category-species' });
    await waitFor(() => {
      expect(within(index).getByRole('button', { name: /Espécie/ })).toHaveTextContent('Espécie1');
    });
  });

  it('a lixeira do projeto mostra as fichas excluídas e pede confirmação para apagar', async () => {
    const app = start(
      [{ id: 'sereia', categoryId: 'category-species', name: 'Sereia', deleted: true }],
      `/projects/${mares.id}/trash`,
    );

    const list = await screen.findByRole('list', { name: 'Fichas' });
    expect(within(list).getByText('Sereia')).toBeInTheDocument();
    await app.user.click(
      within(list).getByRole('button', { name: 'Apagar a ficha Sereia de vez' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Apagar a ficha de vez?' });
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await app.user.click(within(dialog).getByRole('button', { name: 'Apagar de vez' }));
    expect(await screen.findByText('Nenhuma ficha na lixeira.')).toBeInTheDocument();
    expect(app.callsTo('entity_purge')).toHaveLength(1);
  });

  it('restaura uma ficha da lixeira', async () => {
    const app = start(
      [{ id: 'sereia', categoryId: 'category-species', name: 'Sereia', deleted: true }],
      `/projects/${mares.id}/trash`,
    );

    const list = await screen.findByRole('list', { name: 'Fichas' });
    await app.user.click(within(list).getByRole('button', { name: 'Restaurar a ficha Sereia' }));
    expect(await screen.findByText('Nenhuma ficha na lixeira.')).toBeInTheDocument();
    expect(app.callsTo('entity_restore')[0]?.args).toMatchObject({ id: 'sereia' });
  });
});
