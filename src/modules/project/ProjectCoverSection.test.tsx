import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { commandError, coverFile, projectFixture, renderApp } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const path = `/projects/${mares.id}`;

async function coverRegion() {
  return screen.findByRole('region', { name: 'Capa' });
}

describe('Capas', () => {
  it('escolhe, troca e remove a capa do projeto', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const { user, callsTo } = renderApp({ path, core: { projects: [mares] } });

    const region = await coverRegion();
    expect(within(region).getByText('Este projeto ainda não tem capa.')).toBeInTheDocument();
    expect(within(region).queryByRole('img')).not.toBeInTheDocument();

    await user.click(within(region).getByRole('button', { name: 'Escolher capa…' }));
    const image = await within(region).findByRole('img', { name: 'Capa de A Casa das Marés' });
    await waitFor(() => {
      expect(image.getAttribute('src')).toMatch(/^blob:/);
    });
    // A interface só manda o id: o arquivo é escolhido no seletor do sistema.
    expect(callsTo('project_cover_choose')[0]?.args).toEqual({ projectId: mares.id });
    expect(callsTo('cover_get')[0]?.args).toEqual({ projectId: mares.id, file: coverFile() });
    expect(within(region).getByRole('button', { name: 'Trocar capa…' })).toBeInTheDocument();

    await user.click(within(region).getByRole('button', { name: 'Remover capa' }));
    expect(await within(region).findByText('Este projeto ainda não tem capa.')).toBeInTheDocument();
    expect(within(region).queryByRole('img')).not.toBeInTheDocument();
    expect(callsTo('project_cover_remove')[0]?.args).toEqual({ projectId: mares.id });
    expect(revoke).toHaveBeenCalled();
  });

  it('cancelar o seletor não muda nada', async () => {
    const { user, callsTo } = renderApp({
      path,
      core: { projects: [mares], chosenImage: null },
    });

    const region = await coverRegion();
    await user.click(within(region).getByRole('button', { name: 'Escolher capa…' }));

    await waitFor(() => {
      expect(callsTo('project_cover_choose')).toHaveLength(1);
    });
    expect(within(region).getByText('Este projeto ainda não tem capa.')).toBeInTheDocument();
    expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explica quando a imagem é recusada', async () => {
    const { user } = renderApp({
      path,
      core: {
        projects: [mares],
        failures: {
          project_cover_choose: commandError('VALIDATION', 'the image is larger than 10 MB'),
        },
      },
    });

    const region = await coverRegion();
    await user.click(within(region).getByRole('button', { name: 'Escolher capa…' }));

    const alert = await within(region).findByRole('alert');
    expect(
      within(alert).getByText(
        'Não foi possível usar a imagem. Escolha um PNG, JPEG ou WebP de até 10 MB.',
      ),
    ).toBeInTheDocument();
  });

  it('mostra capa e progresso no cartão da Biblioteca', async () => {
    renderApp({
      core: {
        projects: [
          projectFixture({ cover: coverFile('b', 'jpg'), wordCount: 1200, wordGoal: 2000 }),
          projectFixture({
            id: '0193a5b0-0000-7000-8000-000000000002',
            name: 'Contos do Cais',
            wordCount: 1,
          }),
          projectFixture({ id: '0193a5b0-0000-7000-8000-000000000003', name: 'Rascunho' }),
        ],
      },
    });

    const image = await screen.findByRole('img', { name: 'Capa de A Casa das Marés' });
    await waitFor(() => {
      expect(image.getAttribute('src')).toMatch(/^blob:/);
    });
    const bar = screen.getByRole('progressbar', { name: 'Progresso das metas dos livros' });
    expect(bar).toHaveAttribute('aria-valuenow', '60');
    expect(screen.getByText('1.200 de 2.000 palavras')).toBeInTheDocument();
    // Sem metas, só as palavras; sem palavras, nada.
    expect(screen.getByText('1 palavra')).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
  });

  it('escolhe e remove a capa de um livro pelo menu', async () => {
    const { user, callsTo } = renderApp({
      path,
      core: { projects: [mares], books: [maresBook()] },
    });

    const region = await screen.findByRole('region', { name: 'Livros' });
    await user.click(
      await within(region).findByRole('button', { name: 'Ações de A Casa das Marés' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Escolher capa…' }));

    expect(
      await within(region).findByRole('img', { name: 'Capa de A Casa das Marés' }),
    ).toBeInTheDocument();
    expect(callsTo('book_cover_choose')[0]?.args).toEqual({
      projectId: mares.id,
      bookId: maresBook().id,
    });

    await user.click(within(region).getByRole('button', { name: 'Ações de A Casa das Marés' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remover capa' }));
    await waitFor(() => {
      expect(within(region).queryByRole('img')).not.toBeInTheDocument();
    });
    expect(callsTo('book_cover_remove')[0]?.args).toEqual({
      projectId: mares.id,
      bookId: maresBook().id,
    });
  });

  it('mostra a capa do livro na estrutura', async () => {
    const book = maresBook();
    renderApp({
      path: `${path}/books/${book.id}`,
      core: { projects: [mares], books: [{ ...book, cover: coverFile('c', 'webp') }] },
    });

    expect(await screen.findByRole('img', { name: `Capa de ${book.title}` })).toBeInTheDocument();
  });
});
