import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { backupFixture, commandError, projectFixture, renderApp } from '@/test/app';

const mares = projectFixture();
const arquivado = projectFixture({
  id: '0193a5b0-0000-7000-8000-000000000002',
  name: 'Cartas ao Vento',
  description: '',
  genre: '',
  archivedAt: '2026-11-25T10:00:00Z',
});
const semPasta = projectFixture({
  id: '0193a5b0-0000-7000-8000-000000000003',
  name: 'Rascunhos Perdidos',
  available: false,
});

const card = (name: string) => {
  const item = screen.getByRole('heading', { level: 3, name }).closest('li');
  if (!item) throw new Error(`cartão de ${name} não encontrado`);
  return within(item);
};

describe('Biblioteca › lista', () => {
  it('vazia, explica o que é um projeto e oferece criar o primeiro', async () => {
    renderApp();

    expect(await screen.findByText('Nenhum projeto ainda')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar o primeiro projeto' })).toBeInTheDocument();
    // Um só caminho para criar enquanto não há projetos.
    expect(screen.queryByRole('button', { name: 'Novo projeto' })).not.toBeInTheDocument();
  });

  it('separa os projetos ativos dos arquivados', async () => {
    renderApp({ core: { projects: [mares, arquivado] } });

    const ativos = await screen.findByRole('region', { name: 'Projetos' });
    expect(within(ativos).getByRole('heading', { level: 3 })).toHaveTextContent('A Casa das Marés');
    expect(within(ativos).getByText('Romance')).toBeInTheDocument();
    expect(within(ativos).getByText(/Criado em 2 de nov\. de 2026/)).toBeInTheDocument();

    const arquivados = screen.getByRole('region', { name: 'Arquivados' });
    expect(within(arquivados).getByRole('heading', { level: 3 })).toHaveTextContent(
      'Cartas ao Vento',
    );
  });

  it('se a leitura falha, mostra o erro e tenta de novo a pedido', async () => {
    const { user, callsTo } = renderApp({
      core: { failures: { library_list: commandError('DATABASE', 'disk I/O error') } },
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar a biblioteca');
    expect(alert).toHaveTextContent('DATABASE: disk I/O error');

    await user.click(within(alert).getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => {
      expect(callsTo('library_list')).toHaveLength(2);
    });
  });
});

describe('Biblioteca › criar projeto', () => {
  it('cria pelo diálogo e mostra o projeto que o núcleo gravou', async () => {
    const { user, callsTo } = renderApp();

    await user.click(await screen.findByRole('button', { name: 'Criar o primeiro projeto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo projeto' });
    expect(within(dialog).getByLabelText('Nome')).toHaveFocus();

    await user.type(within(dialog).getByLabelText('Nome'), '  O Último Farol ');
    await user.type(within(dialog).getByLabelText(/Gênero/), 'Fantasia');
    await user.type(within(dialog).getByLabelText(/Descrição/), 'Um faroleiro e um segredo.');
    await user.click(within(dialog).getByRole('button', { name: 'Criar projeto' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(callsTo('library_create_project')).toEqual([
      {
        command: 'library_create_project',
        args: {
          details: {
            name: '  O Último Farol ',
            genre: 'Fantasia',
            description: 'Um faroleiro e um segredo.',
          },
        },
      },
    ]);
    // O cartão mostra o nome como o núcleo devolveu (aparado), relido da biblioteca.
    expect(await screen.findByRole('link', { name: 'O Último Farol' })).toBeInTheDocument();
    expect(card('O Último Farol').getByText('Fantasia')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Novo projeto' })).toBeInTheDocument();
  });

  it('sem nome, avisa no campo e não chama o núcleo', async () => {
    const { user, callsTo } = renderApp();

    await user.click(await screen.findByRole('button', { name: 'Criar o primeiro projeto' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Nome'), '   ');
    await user.click(within(dialog).getByRole('button', { name: 'Criar projeto' }));

    const name = within(dialog).getByLabelText('Nome');
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription('Dê um nome ao projeto.');
    expect(callsTo('library_create_project')).toHaveLength(0);

    // O aviso some quando o campo volta a ser editado.
    await user.type(name, 'Agora sim');
    expect(name).toBeValid();
  });

  it('recusa um nome acima do limite', async () => {
    const { user, callsTo } = renderApp();

    await user.click(await screen.findByRole('button', { name: 'Criar o primeiro projeto' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByLabelText('Nome'));
    await user.paste('n'.repeat(121));
    await user.click(within(dialog).getByRole('button', { name: 'Criar projeto' }));

    expect(within(dialog).getByLabelText('Nome')).toHaveAccessibleDescription(
      'O nome pode ter até 120 caracteres.',
    );
    expect(callsTo('library_create_project')).toHaveLength(0);
  });

  it('se o núcleo recusa, mantém o diálogo aberto com o que foi digitado e o motivo', async () => {
    const { user } = renderApp({
      core: {
        failures: { library_create_project: commandError('IO', 'failed to create directory') },
      },
    });

    await user.click(await screen.findByRole('button', { name: 'Criar o primeiro projeto' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Nome'), 'Sem Disco');
    await user.click(within(dialog).getByRole('button', { name: 'Criar projeto' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível salvar o projeto');
    expect(alert).toHaveTextContent('IO: failed to create directory');
    expect(within(dialog).getByLabelText('Nome')).toHaveValue('Sem Disco');
    expect(screen.getByText('Nenhum projeto ainda')).toBeInTheDocument();
  });

  it('cancelar fecha sem criar, e o diálogo reabre limpo', async () => {
    const { user, callsTo } = renderApp();

    await user.click(await screen.findByRole('button', { name: 'Criar o primeiro projeto' }));
    await user.type(within(await screen.findByRole('dialog')).getByLabelText('Nome'), 'Rascunho');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(callsTo('library_create_project')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Criar o primeiro projeto' }));
    expect(within(await screen.findByRole('dialog')).getByLabelText('Nome')).toHaveValue('');
  });
});

describe('Biblioteca › ações do projeto', () => {
  async function openMenu(user: ReturnType<typeof renderApp>['user'], name: string) {
    await user.click(await screen.findByRole('button', { name: `Ações de ${name}` }));
    return screen.findByRole('menu');
  }

  it('edita as informações pelo menu', async () => {
    const { user, callsTo } = renderApp({ core: { projects: [mares] } });

    const menu = await openMenu(user, 'A Casa das Marés');
    await user.click(within(menu).getByRole('menuitem', { name: 'Editar informações' }));

    const dialog = await screen.findByRole('dialog', { name: 'Editar informações' });
    const name = within(dialog).getByLabelText('Nome');
    expect(name).toHaveValue('A Casa das Marés');
    expect(within(dialog).getByLabelText(/Gênero/)).toHaveValue('Romance');

    await user.clear(name);
    await user.type(name, 'A Casa das Marés Altas');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('link', { name: 'A Casa das Marés Altas' })).toBeInTheDocument();
    expect(callsTo('library_update_project')[0]?.args).toEqual({
      id: mares.id,
      details: {
        name: 'A Casa das Marés Altas',
        genre: 'Romance',
        description: 'Três irmãs voltam à casa da avó, no litoral.',
      },
    });
  });

  it('arquiva e desarquiva, sempre refletindo o que o núcleo gravou', async () => {
    const { user, callsTo } = renderApp({ core: { projects: [mares] } });

    let menu = await openMenu(user, 'A Casa das Marés');
    await user.click(within(menu).getByRole('menuitem', { name: 'Arquivar' }));

    const arquivados = await screen.findByRole('region', { name: 'Arquivados' });
    expect(within(arquivados).getByRole('link', { name: 'A Casa das Marés' })).toBeInTheDocument();
    expect(screen.getByText('Todos os seus projetos estão arquivados.')).toBeInTheDocument();
    expect(callsTo('library_set_project_archived')[0]?.args).toEqual({
      id: mares.id,
      archived: true,
    });

    menu = await openMenu(user, 'A Casa das Marés');
    await user.click(within(menu).getByRole('menuitem', { name: 'Desarquivar' }));

    const ativos = await screen.findByRole('region', { name: 'Projetos' });
    expect(within(ativos).getByRole('link', { name: 'A Casa das Marés' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Arquivados' })).not.toBeInTheDocument();
  });

  it('se arquivar falha, o projeto fica onde estava e o erro aparece', async () => {
    const { user } = renderApp({
      core: {
        projects: [mares],
        failures: { library_set_project_archived: commandError('DATABASE', 'database is locked') },
      },
    });

    const menu = await openMenu(user, 'A Casa das Marés');
    await user.click(within(menu).getByRole('menuitem', { name: 'Arquivar' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível concluir a ação');
    expect(screen.queryByRole('region', { name: 'Arquivados' })).not.toBeInTheDocument();
  });

  it('duplica com um nome sugerido, que pode ser trocado', async () => {
    const { user, callsTo } = renderApp({ core: { projects: [mares] } });

    const menu = await openMenu(user, 'A Casa das Marés');
    await user.click(within(menu).getByRole('menuitem', { name: 'Duplicar' }));

    const dialog = await screen.findByRole('dialog', { name: 'Duplicar projeto' });
    const name = within(dialog).getByLabelText('Nome da cópia');
    expect(name).toHaveValue('A Casa das Marés (cópia)');

    await user.clear(name);
    await user.type(name, 'Marés, versão alternativa');
    await user.click(within(dialog).getByRole('button', { name: 'Duplicar' }));

    expect(
      await screen.findByRole('link', { name: 'Marés, versão alternativa' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'A Casa das Marés' })).toBeInTheDocument();
    expect(callsTo('library_duplicate_project')[0]?.args).toEqual({
      id: mares.id,
      name: 'Marés, versão alternativa',
    });
  });

  it('projeto sem pasta não abre: mostra o aviso e só oferece sair da lista', async () => {
    const { user, callsTo } = renderApp({ core: { projects: [mares, semPasta] } });

    await screen.findByRole('heading', { level: 3, name: 'Rascunhos Perdidos' });
    expect(screen.queryByRole('link', { name: 'Rascunhos Perdidos' })).not.toBeInTheDocument();
    expect(card('Rascunhos Perdidos').getByText('Pasta não encontrada')).toBeInTheDocument();

    const menu = await openMenu(user, 'Rascunhos Perdidos');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Remover da biblioteca']);
    await user.click(within(menu).getByRole('menuitem', { name: 'Remover da biblioteca' }));

    const dialog = await screen.findByRole('dialog', { name: 'Remover da biblioteca?' });
    expect(dialog).toHaveTextContent('Nenhum arquivo é apagado');
    await user.click(within(dialog).getByRole('button', { name: 'Remover da biblioteca' }));

    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { level: 3, name: 'Rascunhos Perdidos' }),
      ).not.toBeInTheDocument();
    });
    expect(callsTo('library_forget_missing_project')[0]?.args).toEqual({ id: semPasta.id });
    expect(screen.getByRole('link', { name: 'A Casa das Marés' })).toBeInTheDocument();
  });

  it('o menu funciona só com o teclado', async () => {
    const { user } = renderApp({ core: { projects: [mares] } });

    const trigger = await screen.findByRole('button', { name: 'Ações de A Casa das Marés' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Abrir' })).toHaveFocus();

    await user.keyboard('{ArrowDown}{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Editar informações' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});

describe('Biblioteca › abrir projeto', () => {
  it('o cartão leva à tela do projeto, que abre o projeto no núcleo', async () => {
    const { user, callsTo, router } = renderApp({ core: { projects: [mares] } });

    await user.click(await screen.findByRole('link', { name: 'A Casa das Marés' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'A Casa das Marés' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/projects/${mares.id}`);
    expect(callsTo('project_open')).toEqual([{ command: 'project_open', args: { id: mares.id } }]);
  });

  it('“Abrir” no menu faz o mesmo', async () => {
    const { user, callsTo } = renderApp({ core: { projects: [mares] } });

    await user.click(await screen.findByRole('button', { name: 'Ações de A Casa das Marés' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Abrir' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'A Casa das Marés' }),
    ).toBeInTheDocument();
    expect(callsTo('project_open')).toHaveLength(1);
  });
});

describe('Biblioteca › importar backup', () => {
  const backup = backupFixture({ projectName: 'Ventos do Sul' });

  it('restaura o arquivo escolhido como projeto novo e abre esse projeto', async () => {
    const { user, callsTo } = renderApp({
      core: {
        projects: [mares],
        chosenBackup: { status: 'valid', token: 'escolhido', backup },
      },
    });

    await user.click(await screen.findByRole('button', { name: 'Importar backup' }));
    const dialog = await screen.findByRole('dialog', { name: 'Restaurar backup' });
    expect(within(dialog).getByRole('textbox', { name: 'Nome do novo projeto' })).toHaveValue(
      'Ventos do Sul (restaurado)',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ventos do Sul (restaurado)' }),
    ).toBeInTheDocument();
    expect(callsTo('backup_choose_file')).toHaveLength(1);
    expect(callsTo('backup_restore')).toEqual([
      {
        command: 'backup_restore',
        args: { token: 'escolhido', name: 'Ventos do Sul (restaurado)' },
      },
    ]);
  });

  it('também está disponível com a biblioteca vazia', async () => {
    renderApp({ core: { chosenBackup: { status: 'valid', token: 'escolhido', backup } } });

    expect(await screen.findByText('Nenhum projeto ainda')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Importar backup' })).toBeInTheDocument();
  });

  it('cancelar o seletor de arquivos não faz nada', async () => {
    const { user, callsTo } = renderApp({ core: { projects: [mares], chosenBackup: null } });

    await user.click(await screen.findByRole('button', { name: 'Importar backup' }));

    await waitFor(() => {
      expect(callsTo('backup_choose_file')).toHaveLength(1);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('um arquivo recusado mostra o motivo em português', async () => {
    const { user, callsTo } = renderApp({
      core: {
        projects: [mares],
        chosenBackup: { status: 'invalid', fileName: 'velho.enredo', problem: 'newerThanApp' },
      },
    });

    await user.click(await screen.findByRole('button', { name: 'Importar backup' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Este backup não pode ser restaurado',
    });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'O backup foi feito por uma versão mais nova do Enredo. Atualize o aplicativo para restaurá-lo.',
    );
    expect(callsTo('backup_restore')).toHaveLength(0);
  });
});

describe('Biblioteca › excluir projeto', () => {
  it('o menu do cartão exclui depois de digitar o nome, e o cartão some', async () => {
    const { user } = renderApp({ core: { projects: [mares, arquivado] } });

    await user.click(await screen.findByRole('button', { name: 'Ações de A Casa das Marés' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Excluir projeto…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Excluir projeto' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Para confirmar, digite o nome do projeto' }),
      'A Casa das Marés',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Excluir projeto' }));

    const done = await screen.findByRole('dialog', { name: 'Projeto excluído' });
    await user.click(within(done).getByRole('button', { name: 'Entendi' }));

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'A Casa das Marés' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { level: 3, name: 'Cartas ao Vento' })).toBeInTheDocument();
  });

  it('um projeto sem pasta não oferece excluir, só remover da lista', async () => {
    const { user } = renderApp({ core: { projects: [semPasta] } });

    await user.click(await screen.findByRole('button', { name: 'Ações de Rascunhos Perdidos' }));
    expect(await screen.findByRole('menuitem', { name: 'Remover da biblioteca' })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: 'Excluir projeto…' })).not.toBeInTheDocument();
  });
});
