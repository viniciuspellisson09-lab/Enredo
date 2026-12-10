import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { modules } from '@/app/modules';
import { commandError, renderApp } from '@/test/app';

describe('inicialização', () => {
  it('mostra o carregamento e depois a tela inicial com a versão real', async () => {
    renderApp();

    expect(screen.getByRole('status')).toHaveTextContent('Abrindo o Enredo…');
    expect(await screen.findByRole('heading', { level: 1, name: 'Enredo' })).toBeInTheDocument();
    expect(screen.getByText('Versão 0.1.0')).toBeInTheDocument();
  });

  it('aplica o tema salvo ao documento', async () => {
    renderApp({ core: { theme: 'light' } });

    await screen.findByRole('heading', { level: 1, name: 'Enredo' });
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('explica a falha quando o núcleo não inicia, sem mostrar a navegação', async () => {
    renderApp({
      core: {
        bootstrap: () => {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
          throw commandError('DATABASE_CORRUPTED', 'database at `C:\\dados\\app.db` is corrupted');
        },
      },
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('O Enredo não conseguiu iniciar');
    expect(alert).toHaveTextContent('O arquivo não foi alterado.');
    expect(alert).toHaveTextContent(
      'DATABASE_CORRUPTED: database at `C:\\dados\\app.db` is corrupted',
    );
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    // Tentar de novo não mudaria nada: o banco só é reaberto com o aplicativo.
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument();
  });
});

describe('fora do aplicativo', () => {
  it('em um navegador, explica como abrir o Enredo em vez de mostrar um erro', async () => {
    const { calls } = renderApp({ desktop: false });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'O Enredo é um aplicativo de desktop' }),
    ).toBeInTheDocument();
    expect(screen.getByText('pnpm tauri dev')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});

describe('navegação principal', () => {
  it('lista apenas os módulos registrados', async () => {
    renderApp();

    const nav = await screen.findByRole('navigation', { name: 'Navegação principal' });
    const links = within(nav).getAllByRole('link');

    expect(links.map((link) => link.textContent)).toEqual(['Início', 'Configurações']);
    expect(links).toHaveLength(modules.length);
  });

  it('todo item da navegação leva a uma tela com título próprio', async () => {
    const { user } = renderApp();
    const nav = await screen.findByRole('navigation', { name: 'Navegação principal' });

    await user.click(within(nav).getByRole('link', { name: 'Configurações' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Configurações' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Início' })).not.toHaveAttribute('aria-current');

    await user.click(within(nav).getByRole('link', { name: 'Início' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Enredo' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Início' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('os atalhos da tela inicial abrem as seções de Configurações', async () => {
    const { user, router } = renderApp();

    await user.click(await screen.findByRole('link', { name: /Diagnóstico/ }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Diagnóstico' }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ section: 'diagnostico' });
  });

  it('um endereço desconhecido volta para a tela inicial', async () => {
    renderApp({ path: '/nao-existe' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Enredo' })).toBeInTheDocument();
  });

  it('a navegação é alcançável só com o teclado', async () => {
    const { user } = renderApp();
    await screen.findByRole('navigation', { name: 'Navegação principal' });

    await user.tab();
    expect(screen.getByRole('button', { name: 'Pular para o conteúdo' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Início' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Configurações' })).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeInTheDocument();
  });
});
