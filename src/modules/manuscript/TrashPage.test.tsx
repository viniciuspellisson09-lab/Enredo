import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { commandError, type FakeCore, projectFixture, renderApp } from '@/test/app';
import { contosBook, maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const projectPath = `/projects/${mares.id}`;
const structurePath = `${projectPath}/books/livro-mares`;

type App = ReturnType<typeof renderApp>;

function start(path = structurePath, failures: NonNullable<FakeCore['failures']> = {}) {
  return renderApp({
    path,
    core: { projects: [mares], books: [maresBook(), contosBook()], failures },
  });
}

/** Exclui um item pela tela de estrutura, como a pessoa faria. */
async function deleteFromStructure(user: App['user'], title: string) {
  await screen.findByRole('list', { name: 'Estrutura do livro' });
  await user.click(screen.getByRole('button', { name: `Ações de ${title}` }));
  const menu = await screen.findByRole('menu');
  await user.click(within(menu).getByRole('menuitem', { name: 'Mover para a lixeira' }));
  await screen.findByText(`“${title}” foi para a lixeira.`);
}

async function goToTrash(app: App) {
  await app.router.navigate({ to: '/projects/$projectId/trash', params: { projectId: mares.id } });
  return screen.findByRole('list', { name: 'Itens na lixeira' });
}

/** Itens da lixeira, mesmo com um diálogo aberto por cima da lista. */
function trashRows(list: HTMLElement): string[] {
  return within(list)
    .getAllByRole('listitem', { hidden: true })
    .map((item) => item.querySelector('p')?.textContent ?? '');
}

describe('Lixeira do projeto', () => {
  it('lixeira vazia diz que está vazia e não oferece ações', async () => {
    start(`${projectPath}/trash`);

    expect(await screen.findByRole('heading', { level: 1, name: 'Lixeira' })).toBeInTheDocument();
    expect(await screen.findByText('A lixeira está vazia.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Esvaziar lixeira' })).not.toBeInTheDocument();
  });

  it('mostra o que foi excluído, de onde veio e o que leva junto', async () => {
    const app = start();
    await deleteFromStructure(app.user, 'A chegada');
    await deleteFromStructure(app.user, 'A carta');

    const list = await goToTrash(app);
    expect(trashRows(list)).toEqual(['Capítulo: A chegada', 'Cena: A carta']);
    const chapter = within(list).getByText('A chegada').closest('li');
    expect(chapter).toHaveTextContent('Do livro “A Casa das Marés”, em “Parte Um”');
    expect(chapter).toHaveTextContent('Leva junto 2 itens');
    expect(chapter).toHaveTextContent('Excluído em 10 de dez. de 2026');
    const scene = within(list).getByText('A carta').closest('li');
    expect(scene).toHaveTextContent('Do livro “A Casa das Marés”, em “O sótão”');
    expect(scene).not.toHaveTextContent('Leva junto');
  });

  it('restaura um item com o que estava dentro, de volta ao lugar', async () => {
    const app = start();
    await deleteFromStructure(app.user, 'A chegada');

    const list = await goToTrash(app);
    await app.user.click(within(list).getByRole('button', { name: 'Restaurar A chegada' }));

    expect(await screen.findByText('A lixeira está vazia.')).toBeInTheDocument();
    expect(app.callsTo('trash_restore')[0]?.args).toEqual({ projectId: mares.id, id: 'chegada' });

    await app.router.navigate({
      to: '/projects/$projectId/books/$bookId',
      params: { projectId: mares.id, bookId: 'livro-mares' },
    });
    const structure = await screen.findByRole('list', { name: 'Estrutura do livro' });
    await waitFor(() => {
      expect(
        within(structure)
          .getAllByRole('listitem')
          .map((item) => item.querySelector('[data-row-main]')?.getAttribute('aria-label')),
      ).toEqual([
        'Capítulo: Prólogo',
        'Parte: Parte Um',
        'Capítulo: A chegada',
        'Cena: A estação',
        'Cena: A casa',
        'Capítulo: O sótão',
        'Cena: A carta',
        'Capítulo: Epílogo',
      ]);
    });
  });

  it('item cujo lugar de origem também está na lixeira não pode ser restaurado antes dele', async () => {
    const app = start();
    await deleteFromStructure(app.user, 'A carta');
    await deleteFromStructure(app.user, 'O sótão');

    const list = await goToTrash(app);
    const scene = within(list).getByText('A carta').closest('li') as HTMLElement;
    expect(scene).toHaveTextContent('O lugar de onde este item saiu também está na lixeira');
    expect(within(scene).getByRole('button', { name: 'Restaurar A carta' })).toBeDisabled();

    // Restaurado o capítulo, a cena pode voltar.
    await app.user.click(within(list).getByRole('button', { name: 'Restaurar O sótão' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Restaurar A carta' })).toBeEnabled();
    });
    expect(screen.queryByText(/também está na lixeira/)).not.toBeInTheDocument();
  });

  it('apagar de vez pede confirmação, com o foco em Cancelar', async () => {
    const app = start();
    await deleteFromStructure(app.user, 'A chegada');
    await deleteFromStructure(app.user, 'A carta');

    const list = await goToTrash(app);
    await app.user.click(within(list).getByRole('button', { name: 'Apagar A chegada de vez' }));
    let dialog = await screen.findByRole('dialog', { name: 'Apagar de vez?' });
    expect(dialog).toHaveTextContent('“A chegada” e tudo o que há dentro serão apagados');
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    });

    // Cancelar não apaga nada.
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(app.callsTo('trash_purge')).toHaveLength(0);
    expect(trashRows(list)).toHaveLength(2);

    await app.user.click(within(list).getByRole('button', { name: 'Apagar A chegada de vez' }));
    dialog = await screen.findByRole('dialog', { name: 'Apagar de vez?' });
    await app.user.click(within(dialog).getByRole('button', { name: 'Apagar de vez' }));

    await waitFor(() => {
      expect(trashRows(list)).toEqual(['Cena: A carta']);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(app.callsTo('trash_purge')[0]?.args).toEqual({ projectId: mares.id, id: 'chegada' });
  });

  it('se apagar de vez falhar, a confirmação fica aberta com o erro', async () => {
    const app = start(structurePath, { trash_purge: commandError('DATABASE', 'database error') });
    await deleteFromStructure(app.user, 'A carta');

    const list = await goToTrash(app);
    await app.user.click(within(list).getByRole('button', { name: 'Apagar A carta de vez' }));
    const dialog = await screen.findByRole('dialog', { name: 'Apagar de vez?' });
    await app.user.click(within(dialog).getByRole('button', { name: 'Apagar de vez' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível apagar');
    expect(alert).toHaveTextContent('DATABASE');
    expect(trashRows(list)).toEqual(['Cena: A carta']);
  });

  it('esvaziar a lixeira pede confirmação e diz quantos itens somem', async () => {
    const app = start();
    await deleteFromStructure(app.user, 'A chegada');
    await deleteFromStructure(app.user, 'A carta');

    await goToTrash(app);
    await app.user.click(screen.getByRole('button', { name: 'Esvaziar lixeira' }));
    const dialog = await screen.findByRole('dialog', { name: 'Esvaziar a lixeira?' });
    expect(dialog).toHaveTextContent('2 itens serão apagados de vez');
    await app.user.click(within(dialog).getByRole('button', { name: 'Esvaziar lixeira' }));

    expect(await screen.findByText('A lixeira está vazia.')).toBeInTheDocument();
    expect(app.callsTo('trash_empty')).toHaveLength(1);
  });

  it('livro excluído aparece na lixeira e volta para o projeto ao ser restaurado', async () => {
    const app = start(projectPath);

    await app.user.click(await screen.findByRole('button', { name: 'Ações de A Casa das Marés' }));
    const menu = await screen.findByRole('menu');
    await app.user.click(within(menu).getByRole('menuitem', { name: 'Mover para a lixeira' }));
    await screen.findByText('“A Casa das Marés” foi para a lixeira.');

    const list = await goToTrash(app);
    expect(trashRows(list)).toEqual(['Livro: A Casa das Marés']);
    expect(within(list).getByRole('listitem')).toHaveTextContent('Leva junto 8 itens');
    await app.user.click(within(list).getByRole('button', { name: 'Restaurar A Casa das Marés' }));
    await screen.findByText('A lixeira está vazia.');

    await app.user.click(screen.getByRole('link', { name: 'Voltar ao projeto' }));
    const books = await screen.findByRole('region', { name: 'Livros' });
    const row = (await within(books).findByRole('link', { name: 'A Casa das Marés' })).closest(
      'li',
    );
    expect(row).toHaveTextContent('1 parte · 4 capítulos · 3 cenas');
  });

  it('mostra o erro do núcleo quando a lixeira não carrega', async () => {
    start(`${projectPath}/trash`, { trash_list: commandError('DATABASE', 'database error') });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar a lixeira');
    expect(alert).toHaveTextContent('DATABASE');
  });
});
