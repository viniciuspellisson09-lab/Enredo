import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { formatDate, formatTime } from '@/shared/lib/format';
import { commandError, projectFixture, renderApp } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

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

  it('troca a navegação pelas seções do projeto, com o Manuscrito marcado', async () => {
    renderApp({ path, core: { projects: [mares] } });

    const nav = await screen.findByRole('navigation', { name: 'Navegação principal' });
    expect(await within(nav).findByText('A Casa das Marés')).toBeInTheDocument();
    const sections = within(nav).getByRole('list', { name: 'Seções do projeto' });
    expect(within(sections).getByRole('link', { name: 'Manuscrito' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(sections).getByRole('link', { name: 'Personagens' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(within(nav).getByRole('link', { name: 'Biblioteca' })).toHaveAttribute('href', '/');
    expect(within(nav).getByRole('link', { name: 'Configurações' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('mostra os livros e a manutenção do projeto', async () => {
    const { callsTo } = renderApp({ path, core: { projects: [mares] } });

    const livros = await screen.findByRole('region', { name: 'Livros' });
    expect(await within(livros).findByText('Nenhum livro neste projeto')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Manutenção' })).toBeInTheDocument();
    // O conteúdo é pedido pelo id do projeto, sem depender de ele estar aberto.
    expect(callsTo('books_list')[0]?.args).toEqual({ projectId: mares.id });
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

    await user.click(
      within(screen.getByRole('navigation', { name: 'Navegação principal' })).getByRole('link', {
        name: 'Biblioteca',
      }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Biblioteca' }),
    ).toBeInTheDocument();
  });

  it('voltar à Biblioteca fecha o projeto no núcleo e mostra a data de abertura', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares] } });

    await screen.findByRole('heading', { level: 1, name: 'A Casa das Marés' });
    await user.click(
      within(screen.getByRole('navigation', { name: 'Navegação principal' })).getByRole('link', {
        name: 'Biblioteca',
      }),
    );

    expect(await screen.findByText(/Aberto em 10 de dez\. de 2026/)).toBeInTheDocument();
    expect(callsTo('project_close')).toHaveLength(1);
  });

  describe('quando o Enredo não foi fechado normalmente', () => {
    const previousSession = {
      startedAt: '2026-11-20T08:00:00Z',
      changedTexts: [
        {
          nodeId: 'estacao',
          bookId: 'livro-mares',
          bookTitle: 'A Casa das Marés',
          kind: 'scene' as const,
          title: 'A estação',
          savedAt: '2026-11-20T09:15:00Z',
        },
        {
          nodeId: 'epilogo',
          bookId: 'livro-mares',
          bookTitle: 'A Casa das Marés',
          kind: 'chapter' as const,
          title: '',
          savedAt: '2026-11-20T09:01:00Z',
        },
      ],
    };

    it('avisa e lista os textos alterados, com a hora do último salvamento', async () => {
      const { user, router } = renderApp({
        path,
        core: {
          projects: [mares],
          books: [maresBook({ estacao: 'A estação estava vazia.' })],
          previousSession,
        },
      });

      const notice = await screen.findByRole('region', {
        name: 'O Enredo não foi fechado normalmente da última vez',
      });
      const items = within(
        within(notice).getByRole('list', { name: 'Textos alterados na sessão anterior' }),
      ).getAllByRole('listitem');
      expect(items.map((item) => item.textContent)).toEqual([
        `A estaçãoA Casa das Marés · último salvamento: ${formatDate('2026-11-20T09:15:00Z')}, ${formatTime('2026-11-20T09:15:00Z')}`,
        `Capítulo sem títuloA Casa das Marés · último salvamento: ${formatDate('2026-11-20T09:01:00Z')}, ${formatTime('2026-11-20T09:01:00Z')}`,
      ]);

      // Cada texto abre direto na escrita.
      await user.click(within(notice).getByRole('link', { name: 'A estação' }));
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(
          `/projects/${mares.id}/books/livro-mares/write/estacao`,
        );
      });
    });

    it('o aviso some depois de dispensado', async () => {
      const { user, callsTo } = renderApp({
        path,
        core: { projects: [mares], previousSession },
      });

      const notice = await screen.findByRole('region', {
        name: 'O Enredo não foi fechado normalmente da última vez',
      });
      await user.click(within(notice).getByRole('button', { name: 'Entendi' }));

      await waitFor(() => {
        expect(screen.queryByRole('region', { name: /não foi fechado normalmente/ })).toBeNull();
      });
      expect(callsTo('project_dismiss_previous_session')[0]?.args).toEqual({
        projectId: mares.id,
      });
    });

    it('sem sessão interrompida, ou se o aviso não puder ser lido, nada aparece', async () => {
      renderApp({
        path,
        core: {
          projects: [mares],
          failures: { project_previous_session: commandError('IO', 'disk') },
        },
      });
      await screen.findByRole('region', { name: 'Livros' });
      expect(screen.queryByRole('region', { name: /não foi fechado normalmente/ })).toBeNull();
    });
  });

  it('define e tira a meta diária de palavras', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares] } });

    const region = await screen.findByRole('region', { name: 'Escrita de hoje' });
    expect(await within(region).findByTestId('words-today')).toHaveTextContent(
      'Hoje: nenhuma palavra',
    );
    const field = within(region).getByLabelText('Meta diária de palavras');
    await user.type(field, '0');
    await user.click(within(region).getByRole('button', { name: 'Salvar' }));
    expect(
      await within(region).findByText('Use um número inteiro de 1 a 100.000.'),
    ).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, '1.500');
    await user.click(within(region).getByRole('button', { name: 'Salvar' }));
    expect(
      await within(region).findByRole('progressbar', { name: 'Progresso da meta diária' }),
    ).toHaveAttribute('aria-valuetext', 'Hoje: 0 de 1.500 palavras');
    expect(callsTo('writing_set_daily_goal')[0]?.args).toEqual({
      projectId: mares.id,
      goal: 1500,
    });

    await user.clear(field);
    await user.click(within(region).getByRole('button', { name: 'Salvar' }));
    expect(await within(region).findByTestId('words-today')).toBeInTheDocument();
    expect(callsTo('writing_set_daily_goal')[1]?.args).toMatchObject({ goal: null });
  });
});
