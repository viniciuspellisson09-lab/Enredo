import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FAKE_BACKUP_FOLDER, renderApp } from '@/test/app';

async function section() {
  return within(await screen.findByRole('region', { name: 'Backups' }));
}

describe('Configurações › Backups', () => {
  it('mostra a pasta em uso e as preferências salvas', async () => {
    renderApp({ path: '/settings', core: { backupSettings: { keep: 7 } } });

    const region = await section();
    expect(await region.findByText(FAKE_BACKUP_FOLDER)).toBeInTheDocument();
    expect(region.getByText('Pasta padrão')).toBeInTheDocument();
    expect(region.getByRole('checkbox', { name: /Fazer backups automáticos/ })).toBeChecked();
    expect(
      region.getByRole('textbox', { name: 'Backups automáticos guardados por projeto' }),
    ).toHaveValue('7');
    // Na pasta padrão, não há o que restaurar.
    expect(region.queryByRole('button', { name: 'Usar a pasta padrão' })).not.toBeInTheDocument();
  });

  it('troca a pasta pelo seletor do sistema e volta à padrão', async () => {
    const { user, callsTo } = renderApp({
      path: '/settings',
      core: { chosenFolder: 'D:\\Cópias\\Enredo' },
    });

    const region = await section();
    await user.click(await region.findByRole('button', { name: 'Escolher pasta…' }));
    expect(await region.findByText('D:\\Cópias\\Enredo')).toBeInTheDocument();
    expect(region.getByText('Pasta escolhida por você')).toBeInTheDocument();
    // A interface só pede o seletor; o caminho nunca vai dela para o núcleo.
    expect(callsTo('settings_choose_backup_folder')).toEqual([
      { command: 'settings_choose_backup_folder', args: {} },
    ]);

    await user.click(region.getByRole('button', { name: 'Usar a pasta padrão' }));
    expect(await region.findByText(FAKE_BACKUP_FOLDER)).toBeInTheDocument();
  });

  it('cancelar o seletor de pastas mantém a pasta', async () => {
    const { user, callsTo } = renderApp({ path: '/settings', core: { chosenFolder: null } });

    const region = await section();
    await user.click(await region.findByRole('button', { name: 'Escolher pasta…' }));

    await waitFor(() => {
      expect(callsTo('settings_choose_backup_folder')).toHaveLength(1);
    });
    expect(region.getByText(FAKE_BACKUP_FOLDER)).toBeInTheDocument();
  });

  it('liga e desliga o backup automático', async () => {
    const { user, callsTo } = renderApp({ path: '/settings' });

    const region = await section();
    const auto = await region.findByRole('checkbox', { name: /Fazer backups automáticos/ });
    await user.click(auto);

    await waitFor(() => {
      expect(auto).not.toBeChecked();
    });
    expect(callsTo('settings_set_backup_options')).toEqual([
      {
        command: 'settings_set_backup_options',
        args: { options: { autoEnabled: false, keep: 10 } },
      },
    ]);
  });

  it('muda quantos backups automáticos guardar, de 1 a 100', async () => {
    const { user, callsTo } = renderApp({ path: '/settings' });

    const region = await section();
    const keep = await region.findByRole('textbox', {
      name: 'Backups automáticos guardados por projeto',
    });
    const save = region.getByRole('button', { name: 'Salvar' });
    expect(save).toBeDisabled();

    await user.clear(keep);
    await user.type(keep, '0');
    await user.click(save);
    expect(await region.findByRole('alert')).toHaveTextContent('Use um número inteiro de 1 a 100.');
    expect(callsTo('settings_set_backup_options')).toHaveLength(0);

    await user.clear(keep);
    await user.type(keep, '25');
    await user.click(save);
    expect(await region.findByText('Preferência salva')).toBeInTheDocument();
    expect(callsTo('settings_set_backup_options')).toEqual([
      {
        command: 'settings_set_backup_options',
        args: { options: { autoEnabled: true, keep: 25 } },
      },
    ]);
  });
});
