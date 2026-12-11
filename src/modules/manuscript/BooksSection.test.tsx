import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { commandError, projectFixture, renderApp } from '@/test/app';
import { contosBook, maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const path = `/projects/${mares.id}`;

async function booksRegion() {
  return screen.findByRole('region', { name: 'Livros' });
}

function bookTitles(region: HTMLElement): string[] {
  return within(region)
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent)
    .filter((title) => title !== 'Livros arquivados');
}

async function openMenu(user: ReturnType<typeof renderApp>['user'], title: string) {
  await user.click(await screen.findByRole('button', { name: `Ações de ${title}` }));
  return screen.findByRole('menu');
}

describe('Livros do projeto', () => {
  it('projeto sem livros: explica e oferece criar o primeiro', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares] } });

    const region = await booksRegion();
    expect(await within(region).findByText('Nenhum livro neste projeto')).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Criar o primeiro livro' }));

    const dialog = await screen.findByRole('dialog', { name: 'Novo livro' });
    await user.type(within(dialog).getByLabelText('Título'), '  A Casa das Marés  ');
    await user.type(within(dialog).getByLabelText(/Subtítulo/), 'Volume um');
    await user.click(within(dialog).getByRole('button', { name: 'Criar livro' }));

    expect(await within(region).findByRole('link', { name: 'A Casa das Marés' })).toBeVisible();
    expect(within(region).getByText('Volume um')).toBeInTheDocument();
    expect(within(region).getByText('Sem capítulos ainda')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Quem apara os espaços é o núcleo; a tela mostra o que ele devolveu.
    expect(callsTo('books_create')[0]?.args).toEqual({
      projectId: mares.id,
      details: {
        title: '  A Casa das Marés  ',
        subtitle: 'Volume um',
        genre: '',
        description: '',
        wordGoal: null,
      },
    });
  });

  it('não cria livro sem título', async () => {
    const { user, callsTo } = renderApp({ path, core: { projects: [mares] } });

    await user.click(await screen.findByRole('button', { name: 'Criar o primeiro livro' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo livro' });
    await user.click(within(dialog).getByRole('button', { name: 'Criar livro' }));

    expect(await within(dialog).findByText('Dê um título ao livro.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Título')).toHaveAttribute('aria-invalid', 'true');
    expect(callsTo('books_create')).toHaveLength(0);
  });

  it('mostra cada livro com o tamanho da estrutura', async () => {
    renderApp({ path, core: { projects: [mares], books: [maresBook(), contosBook()] } });

    const region = await booksRegion();
    const row = (await within(region).findByRole('link', { name: 'A Casa das Marés' })).closest(
      'li',
    );
    expect(row).toHaveTextContent('1 parte · 4 capítulos · 3 cenas');
    expect(row).toHaveTextContent('Romance');
    expect(bookTitles(region)).toEqual(['A Casa das Marés', 'Contos do Farol']);
  });

  it('edita as informações de um livro', async () => {
    const { user, callsTo } = renderApp({
      path,
      core: { projects: [mares], books: [maresBook()] },
    });

    const menu = await openMenu(user, 'A Casa das Marés');
    await user.click(within(menu).getByRole('menuitem', { name: 'Editar informações' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar livro' });
    const title = within(dialog).getByLabelText('Título');
    expect(title).toHaveValue('A Casa das Marés');
    await user.clear(title);
    await user.type(title, 'A Casa do Farol');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByRole('link', { name: 'A Casa do Farol' })).toBeInTheDocument();
    expect(callsTo('books_update')[0]?.args).toMatchObject({
      projectId: mares.id,
      id: 'livro-mares',
      details: { title: 'A Casa do Farol', subtitle: 'Volume um', genre: 'Romance' },
    });
  });

  it('define a meta de palavras do livro e mostra o progresso', async () => {
    const { user, callsTo } = renderApp({
      path,
      core: { projects: [mares], books: [maresBook()] },
    });

    const region = await booksRegion();
    await within(region).findByRole('link', { name: 'A Casa das Marés' });
    expect(within(region).queryByRole('progressbar')).not.toBeInTheDocument();

    const menu = await openMenu(user, 'A Casa das Marés');
    await user.click(within(menu).getByRole('menuitem', { name: 'Editar informações' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar livro' });
    const goal = within(dialog).getByLabelText(/Meta de palavras/);
    await user.type(goal, 'muitas');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(
      await within(dialog).findByText('Use um número inteiro de 1 a 10.000.000.'),
    ).toBeInTheDocument();
    expect(callsTo('books_update')).toHaveLength(0);

    await user.clear(goal);
    await user.type(goal, '80.000');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    const bar = await within(region).findByRole('progressbar', {
      name: 'Progresso da meta do livro',
    });
    expect(bar.getAttribute('aria-valuetext')).toMatch(/de 80\.000 palavras/);
    expect(callsTo('books_update')[0]?.args).toMatchObject({ details: { wordGoal: 80_000 } });
  });

  it('muda a ordem dos livros pelo menu', async () => {
    const { user, callsTo } = renderApp({
      path,
      core: { projects: [mares], books: [maresBook(), contosBook()] },
    });

    const region = await booksRegion();
    let menu = await openMenu(user, 'A Casa das Marés');
    // O primeiro livro não tem para onde subir.
    expect(within(menu).getByRole('menuitem', { name: 'Mover para cima' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.click(within(menu).getByRole('menuitem', { name: 'Mover para baixo' }));

    await waitFor(() => {
      expect(bookTitles(region)).toEqual(['Contos do Farol', 'A Casa das Marés']);
    });
    expect(callsTo('books_move')[0]?.args).toEqual({
      projectId: mares.id,
      id: 'livro-mares',
      index: 1,
    });

    menu = await openMenu(user, 'A Casa das Marés');
    expect(within(menu).getByRole('menuitem', { name: 'Mover para baixo' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('arquiva e desarquiva um livro', async () => {
    const { user } = renderApp({
      path,
      core: { projects: [mares], books: [maresBook(), contosBook()] },
    });

    const region = await booksRegion();
    let menu = await openMenu(user, 'Contos do Farol');
    await user.click(within(menu).getByRole('menuitem', { name: 'Arquivar' }));

    expect(
      await within(region).findByRole('heading', { level: 3, name: 'Livros arquivados' }),
    ).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: 'Contos do Farol' })).toBeInTheDocument();

    menu = await openMenu(user, 'Contos do Farol');
    await user.click(within(menu).getByRole('menuitem', { name: 'Desarquivar' }));
    await waitFor(() => {
      expect(
        within(region).queryByRole('heading', { name: 'Livros arquivados' }),
      ).not.toBeInTheDocument();
    });
  });

  it('exclui para a lixeira sem perguntar e deixa desfazer', async () => {
    const { user, callsTo } = renderApp({
      path,
      core: { projects: [mares], books: [maresBook(), contosBook()] },
    });

    const region = await booksRegion();
    const menu = await openMenu(user, 'A Casa das Marés');
    await user.click(within(menu).getByRole('menuitem', { name: 'Mover para a lixeira' }));

    await within(region).findByText('“A Casa das Marés” foi para a lixeira.');
    await waitFor(() => {
      expect(bookTitles(region)).toEqual(['Contos do Farol']);
    });
    // A lixeira do projeto passa a contar o livro.
    const trash = within(screen.getByRole('main')).getByRole('link', { name: /Lixeira/ });
    await waitFor(() => {
      expect(trash).toHaveTextContent('1 item');
    });

    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => {
      expect(bookTitles(region)).toEqual(['Contos do Farol', 'A Casa das Marés']);
    });
    expect(callsTo('trash_restore')[0]?.args).toEqual({ projectId: mares.id, id: 'livro-mares' });
    expect(screen.queryByText(/foi para a lixeira/)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(trash).toHaveTextContent('Vazia');
    });
  });

  it('abre a estrutura do livro pelo título', async () => {
    const { user } = renderApp({ path, core: { projects: [mares], books: [maresBook()] } });

    await user.click(await screen.findByRole('link', { name: 'A Casa das Marés' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'A Casa das Marés' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: 'Estrutura do livro' })).toBeInTheDocument();
  });

  it('mostra o erro do núcleo quando os livros não carregam e tenta de novo', async () => {
    const failures = { books_list: commandError('DATABASE', 'database error') };
    const { user, callsTo } = renderApp({ path, core: { projects: [mares], failures } });

    const region = await booksRegion();
    const alert = await within(region).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar os livros');
    expect(alert).toHaveTextContent('DATABASE');

    const before = callsTo('books_list').length;
    await user.click(within(alert).getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => {
      expect(callsTo('books_list').length).toBeGreaterThan(before);
    });
  });
});

describe('Manutenção do projeto', () => {
  it('verifica a estrutura e diz quando está tudo certo', async () => {
    const { user, callsTo } = renderApp({
      path,
      core: { projects: [mares], books: [maresBook()] },
    });

    const region = await screen.findByRole('region', { name: 'Manutenção' });
    await user.click(within(region).getByRole('button', { name: 'Verificar estrutura' }));

    expect(await within(region).findByText('Nenhum problema encontrado.')).toBeInTheDocument();
    expect(callsTo('project_check_structure')[0]?.args).toEqual({ projectId: mares.id });
  });

  it('lista os problemas encontrados, agrupados por tipo', async () => {
    const { user } = renderApp({
      path,
      core: {
        projects: [mares],
        books: [maresBook()],
        structureProblems: [
          { kind: 'POSITION_OUT_OF_SEQUENCE', nodeId: 'casa' },
          { kind: 'POSITION_OUT_OF_SEQUENCE', nodeId: 'carta' },
          { kind: 'MISSING_PARENT', nodeId: 'estacao' },
        ],
      },
    });

    const region = await screen.findByRole('region', { name: 'Manutenção' });
    await user.click(within(region).getByRole('button', { name: 'Verificar estrutura' }));

    expect(await within(region).findByText(/3 problemas encontrados/)).toBeInTheDocument();
    expect(within(region).getByText('Ordem com salto ou repetição (2)')).toBeInTheDocument();
    expect(
      within(region).getByText('Item dentro de um lugar que não existe (1)'),
    ).toBeInTheDocument();
  });

  it('leva à lixeira do projeto', async () => {
    const { user } = renderApp({ path, core: { projects: [mares] } });

    const region = await screen.findByRole('region', { name: 'Manutenção' });
    const link = within(region).getByRole('link', { name: /Lixeira/ });
    await waitFor(() => {
      expect(link).toHaveTextContent('Vazia');
    });
    await user.click(link);

    expect(await screen.findByRole('heading', { level: 1, name: 'Lixeira' })).toBeInTheDocument();
    expect(await screen.findByText('A lixeira está vazia.')).toBeInTheDocument();
  });
});
