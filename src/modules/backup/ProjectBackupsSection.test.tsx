import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { backupFixture, commandError, projectFixture, renderApp } from '@/test/app';

const mares = projectFixture();
const path = `/projects/${mares.id}`;
const manual = backupFixture();
const auto = backupFixture({
  fileName: 'a-casa-das-mares_2026-12-08_1000_auto.enredo',
  kind: 'auto',
  createdAt: '2026-12-08T10:00:00Z',
});

async function backupsRegion() {
  return within(await screen.findByRole('region', { name: 'Backups' }));
}

describe('Projeto › Backups', () => {
  it('lista os backups do projeto com o tipo, a data e o tamanho', async () => {
    renderApp({ path, core: { projects: [mares], backups: [manual, auto] } });

    const region = await backupsRegion();
    const list = await region.findByRole('list', { name: 'Backups do projeto' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(/9 de dez\. de 2026 às/);
    expect(items[0]).toHaveTextContent('Manual');
    expect(items[0]).toHaveTextContent('a-casa-das-mares_2026-12-09_2130.enredo');
    expect(items[0]).toHaveTextContent('47 kB');
    expect(items[1]).toHaveTextContent('Automático');
    expect(
      region.getByText(/Backup automático ligado: .* guardando os 10 mais recentes\./),
    ).toBeInTheDocument();
  });

  it('sem backups, diz isso; com o automático desligado, avisa onde ligar', async () => {
    renderApp({
      path,
      core: { projects: [mares], backupSettings: { autoEnabled: false } },
    });

    const region = await backupsRegion();
    expect(
      await region.findByText('Nenhum backup deste projeto na pasta de backups.'),
    ).toBeInTheDocument();
    expect(
      region.getByText('Backup automático desligado. Você pode ligá-lo em Configurações.'),
    ).toBeInTheDocument();
  });

  it('faz um backup agora e mostra o arquivo criado na lista', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares] } });

    const region = await backupsRegion();
    await user.click(region.getByRole('button', { name: 'Fazer backup agora' }));

    expect(await region.findByRole('status')).toHaveTextContent('Backup feito: backup-1.enredo');
    expect(callsTo('backup_create')).toEqual([
      { command: 'backup_create', args: { projectId: mares.id } },
    ]);
    const list = await region.findByRole('list', { name: 'Backups do projeto' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  it('se o backup falha, explica sem mudar a lista', async () => {
    const { user } = renderApp({
      path,
      core: {
        projects: [mares],
        failures: { backup_create: commandError('IO', 'disk full') },
      },
    });

    const region = await backupsRegion();
    await user.click(region.getByRole('button', { name: 'Fazer backup agora' }));

    expect(await region.findByRole('alert')).toHaveTextContent('Não foi possível fazer o backup');
    expect(
      region.getByText('Nenhum backup deste projeto na pasta de backups.'),
    ).toBeInTheDocument();
  });

  it('restaura um backup como projeto novo, com o nome escolhido, e abre esse projeto', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares], backups: [manual] } });

    const region = await backupsRegion();
    await user.click(
      await region.findByRole('button', { name: /Restaurar o backup de 9 de dez\. de 2026/ }),
    );

    const dialog = await screen.findByRole('dialog', { name: 'Restaurar backup' });
    expect(dialog).toHaveTextContent('Nenhum projeto existente é alterado.');
    expect(dialog).toHaveTextContent(/Backup de “A Casa das Marés”, feito em 9 de dez\. de 2026/);
    const name = within(dialog).getByRole('textbox', { name: 'Nome do novo projeto' });
    expect(name).toHaveValue('A Casa das Marés (restaurado)');

    await user.clear(name);
    await user.type(name, 'Marés de volta');
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Marés de volta' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(callsTo('backup_check')).toEqual([
      { command: 'backup_check', args: { fileName: manual.fileName } },
    ]);
    expect(callsTo('backup_restore')).toEqual([
      {
        command: 'backup_restore',
        args: { token: `token-${manual.fileName}`, name: 'Marés de volta' },
      },
    ]);
  });

  it('o nome do projeto novo é obrigatório', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares], backups: [manual] } });

    const region = await backupsRegion();
    await user.click(await region.findByRole('button', { name: /Restaurar o backup de/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Restaurar backup' });
    await user.clear(within(dialog).getByRole('textbox', { name: 'Nome do novo projeto' }));
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Dê um nome ao projeto.');
    expect(callsTo('backup_restore')).toHaveLength(0);
  });

  it('um backup danificado mostra o motivo e não oferece restaurar', async () => {
    const { user, callsTo } = renderApp({
      path,
      core: {
        projects: [mares],
        backups: [manual],
        invalidBackups: {
          [manual.fileName]: {
            status: 'invalid',
            fileName: manual.fileName,
            problem: 'checksumMismatch',
          },
        },
      },
    });

    const region = await backupsRegion();
    await user.click(await region.findByRole('button', { name: /Restaurar o backup de/ }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Este backup não pode ser restaurado',
    });
    const alert = within(dialog).getByRole('alert');
    expect(alert).toHaveTextContent(
      'O conteúdo do backup não confere com a verificação gravada nele: o arquivo foi alterado ou danificado.',
    );
    expect(alert).toHaveTextContent('Nada foi criado nem alterado.');
    expect(alert).toHaveTextContent(`Arquivo: ${manual.fileName}`);
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Entendi' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(callsTo('backup_restore')).toHaveLength(0);
  });
});

describe('Projeto › Excluir', () => {
  it('só exclui com o nome digitado e mostra onde ficou o backup final', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares] } });

    const region = within(await screen.findByRole('region', { name: 'Excluir projeto' }));
    await user.click(region.getByRole('button', { name: 'Excluir projeto…' }));

    const dialog = await screen.findByRole('dialog', { name: 'Excluir projeto' });
    expect(dialog).toHaveTextContent('Antes, o Enredo faz um backup final');
    const confirm = within(dialog).getByRole('button', { name: 'Excluir projeto' });
    const input = within(dialog).getByRole('textbox', {
      name: 'Para confirmar, digite o nome do projeto',
    });
    expect(confirm).toBeDisabled();
    await user.type(input, 'A Casa das Mares');
    expect(confirm).toBeDisabled();
    await user.clear(input);
    await user.type(input, '  A Casa das Marés ');
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    const done = await screen.findByRole('dialog', { name: 'Projeto excluído' });
    expect(within(done).getByRole('status')).toHaveTextContent(
      'O backup final está na pasta de backups, no arquivo final_antes-de-excluir.enredo.',
    );
    expect(callsTo('library_delete_project')).toEqual([
      {
        command: 'library_delete_project',
        args: { id: mares.id, confirmName: '  A Casa das Marés ' },
      },
    ]);

    await user.click(within(done).getByRole('button', { name: 'Ir para a Biblioteca' }));
    expect(await screen.findByText('Nenhum projeto ainda')).toBeInTheDocument();
  });

  it('se a exclusão falha, explica que nada foi apagado e o projeto continua', async () => {
    const { user } = renderApp({
      path,
      core: {
        projects: [mares],
        failures: { library_delete_project: commandError('IO', 'backup failed') },
      },
    });

    const region = within(await screen.findByRole('region', { name: 'Excluir projeto' }));
    await user.click(region.getByRole('button', { name: 'Excluir projeto…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Excluir projeto' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Para confirmar, digite o nome do projeto' }),
      'A Casa das Marés',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Excluir projeto' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Não foi possível excluir o projeto. Nada foi apagado.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('heading', { level: 1, name: 'A Casa das Marés' })).toBeInTheDocument();
  });
});
