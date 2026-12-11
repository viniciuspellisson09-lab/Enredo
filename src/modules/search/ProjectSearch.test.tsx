import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const entities: EntitySeed[] = [
  { id: 'ines', categoryId: 'category-character', name: 'Inês', summary: 'Irmã do meio.' },
  { id: 'farol', categoryId: 'category-city', name: 'Farol da Ilha', summary: 'Luz apagada.' },
];

function start(path = '') {
  return renderApp({
    path: `/projects/${mares.id}${path}`,
    core: {
      projects: [mares],
      books: [maresBook({ estacao: 'O farol piscava ao longe quando Inês chegou.' })],
      entities,
    },
  });
}

async function search(app: ReturnType<typeof start>, text: string) {
  const dialog = await screen.findByRole('dialog', { name: 'Buscar no projeto' });
  await app.user.type(within(dialog).getByRole('combobox', { name: 'O que procurar' }), text);
  return dialog;
}

describe('Busca no projeto', () => {
  it('abre pelo item da barra lateral e agrupa texto e fichas, sem olhar acentos', async () => {
    const app = start();
    await app.user.click(await screen.findByRole('button', { name: /Buscar/ }));
    const dialog = await search(app, 'FAROL');

    const list = within(dialog).getByRole('listbox', { name: 'Buscar no projeto' });
    const manuscript = await within(list).findByRole('group', { name: 'Manuscrito' });
    expect(within(manuscript).getByRole('option', { name: /A estação/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const sheets = within(list).getByRole('group', { name: 'Fichas' });
    expect(within(sheets).getByRole('option', { name: /Farol da Ilha/ })).toBeVisible();
    expect(within(dialog).getByRole('status')).toHaveTextContent('2 resultados');
    // O trecho marca a palavra encontrada.
    expect(within(manuscript).getByText('farol', { selector: 'mark' })).toBeVisible();
    expect(app.callsTo('project_search').at(-1)?.args).toMatchObject({ query: 'FAROL' });
  });

  it('abre com Ctrl+K e leva ao item escolhido pelo teclado', async () => {
    const app = start();
    await screen.findByRole('button', { name: /Buscar/ });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = await search(app, 'ines');
    const box = within(dialog).getByRole('combobox', { name: 'O que procurar' });
    const sheets = await within(dialog).findByRole('group', { name: 'Fichas' });

    // A cena vem primeiro (Manuscrito); a seta leva à ficha.
    await app.user.keyboard('{ArrowDown}');
    const sheet = within(sheets).getByRole('option', { name: /Inês/ });
    expect(sheet).toHaveAttribute('aria-selected', 'true');
    expect(box).toHaveAttribute('aria-activedescendant', sheet.id);
    await app.user.keyboard('{Enter}');

    await waitFor(() => {
      expect(app.router.state.location.pathname).toBe(`/projects/${mares.id}/characters`);
    });
    expect(app.router.state.location.search).toEqual({ entity: 'ines' });
    expect(screen.queryByRole('dialog', { name: 'Buscar no projeto' })).toBeNull();
  });

  it('pede duas letras e avisa quando nada é encontrado', async () => {
    const app = start();
    await app.user.click(await screen.findByRole('button', { name: /Buscar/ }));
    const dialog = await search(app, 'x');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Digite ao menos duas letras.');
    await app.user.type(within(dialog).getByRole('combobox'), 'yz');
    expect(await within(dialog).findByText('Nada encontrado para “xyz”.')).toBeVisible();
  });

  it('leva um resultado do manuscrito ao editor', async () => {
    const app = start();
    await app.user.click(await screen.findByRole('button', { name: /Buscar/ }));
    const dialog = await search(app, 'piscava');
    await app.user.click(await within(dialog).findByRole('option', { name: /A estação/ }));
    await waitFor(() => {
      expect(app.router.state.location.pathname).toBe(
        `/projects/${mares.id}/books/livro-mares/write/estacao`,
      );
    });
  });
});
