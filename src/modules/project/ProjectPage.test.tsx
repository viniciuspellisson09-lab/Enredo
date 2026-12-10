import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp } from '@/test/app';

const mares = projectFixture();
const path = `/projects/${mares.id}`;

describe('Projeto', () => {
  it('mostra os dados que o núcleo devolveu ao abrir', async () => {
    const { callsTo } = renderApp({ path, core: { projects: [mares] } });

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'A Casa das Marés' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Três irmãs voltam à casa da avó, no litoral.')).toBeInTheDocument();
    expect(screen.getByText('Romance')).toBeInTheDocument();
    expect(screen.getByText('Criado em 2 de nov. de 2026')).toBeInTheDocument();
    expect(callsTo('project_open')).toHaveLength(1);
  });

  it('mantém a Biblioteca marcada na navegação', async () => {
    renderApp({ path, core: { projects: [mares] } });

    const nav = await screen.findByRole('navigation', { name: 'Navegação principal' });
    expect(within(nav).getByRole('link', { name: 'Biblioteca' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(nav).getByRole('link', { name: 'Configurações' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('diz com honestidade que os livros ainda não fazem parte desta etapa', async () => {
    renderApp({ path, core: { projects: [mares] } });

    const livros = await screen.findByRole('region', { name: 'Livros' });
    expect(livros).toHaveTextContent('entram na próxima etapa');
    // Nada clicável que ainda não funcione.
    expect(within(livros).queryByRole('button')).not.toBeInTheDocument();
    expect(within(livros).queryByRole('link')).not.toBeInTheDocument();
  });

  it('edita as informações sem sair da tela', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares] } });

    await user.click(await screen.findByRole('button', { name: 'Editar informações' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar informações' });
    const description = within(dialog).getByLabelText(/Descrição/);
    await user.clear(description);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Sem descrição.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(callsTo('library_update_project')[0]?.args).toEqual({
      id: mares.id,
      details: { name: 'A Casa das Marés', genre: 'Romance', description: '' },
    });
  });

  it('avisa quando o projeto está arquivado e permite desarquivar', async () => {
    const { user } = renderApp({
      path,
      core: { projects: [projectFixture({ archivedAt: '2026-11-25T10:00:00Z' })] },
    });

    expect(await screen.findByText('Este projeto está arquivado.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Desarquivar' }));

    await waitFor(() => {
      expect(screen.queryByText('Este projeto está arquivado.')).not.toBeInTheDocument();
    });
  });

  it('projeto inexistente: explica e deixa voltar à Biblioteca', async () => {
    const { user } = renderApp({ path: '/projects/nao-existe', core: { projects: [mares] } });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível abrir o projeto');
    expect(alert).toHaveTextContent('O item não foi encontrado');
    expect(alert).toHaveTextContent('NOT_FOUND');

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Biblioteca' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Biblioteca' }),
    ).toBeInTheDocument();
  });

  it('voltar à Biblioteca fecha o projeto no núcleo e mostra a data de abertura', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares] } });

    await screen.findByRole('heading', { level: 1, name: 'A Casa das Marés' });
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Biblioteca' }));

    expect(await screen.findByText(/Aberto em 10 de dez\. de 2026/)).toBeInTheDocument();
    expect(callsTo('project_close')).toHaveLength(1);
  });
});
