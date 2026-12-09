import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { commandError, renderApp } from '@/test/app';

describe('Configurações › Aparência', () => {
  it('marca o tema salvo', async () => {
    renderApp({ path: '/settings', core: { theme: 'light' } });

    expect(await screen.findByRole('radio', { name: /Claro/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Escuro/ })).not.toBeChecked();
  });

  it('trocar o tema grava no núcleo, muda a interface e confirma o salvamento', async () => {
    const { user, callsTo } = renderApp({ path: '/settings' });
    expect(document.documentElement).toHaveClass('dark');

    await user.click(await screen.findByRole('radio', { name: /Claro/ }));

    await waitFor(() => {
      expect(document.documentElement).not.toHaveClass('dark');
    });
    expect(await screen.findByText('Preferência salva')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Claro/ })).toBeChecked();
    expect(callsTo('settings_set_theme')).toEqual([
      { command: 'settings_set_theme', args: { theme: 'light' } },
    ]);
  });

  it('escolher o tema que já está ativo não grava nada', async () => {
    const { user, callsTo } = renderApp({ path: '/settings' });

    await user.click(await screen.findByRole('radio', { name: /Escuro/ }));

    expect(callsTo('settings_set_theme')).toHaveLength(0);
  });

  it('se a gravação falha, volta ao tema anterior e permite tentar de novo', async () => {
    let attempts = 0;
    const { user, callsTo } = renderApp({
      path: '/settings',
      core: {
        setTheme: (theme) => {
          attempts += 1;
          if (attempts === 1) {
            // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
            throw commandError('DATABASE', 'database operation failed');
          }
          return { theme };
        },
      },
    });

    await user.click(await screen.findByRole('radio', { name: /Claro/ }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível salvar o tema.');
    expect(alert).toHaveTextContent('Houve uma falha ao acessar o banco de dados.');
    // Nunca mostrar como ativo um tema que não está salvo.
    expect(document.documentElement).toHaveClass('dark');
    expect(screen.getByRole('radio', { name: /Escuro/ })).toBeChecked();
    expect(screen.queryByText('Preferência salva')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByText('Preferência salva')).toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass('dark');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(callsTo('settings_set_theme')).toHaveLength(2);
  });
});
