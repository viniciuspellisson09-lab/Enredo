import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { commandError, projectFixture, renderApp } from '@/test/app';
import { contosBook, maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const path = `/projects/${mares.id}/books/livro-mares`;
const emptyPath = `/projects/${mares.id}/books/livro-contos`;

type User = ReturnType<typeof renderApp>['user'];

function start(target = path) {
  return renderApp({
    path: target,
    core: { projects: [mares], books: [maresBook(), contosBook()] },
  });
}

async function structureList() {
  return screen.findByRole('list', { name: 'Estrutura do livro' });
}

/** Itens na ordem em que aparecem, como `tipo: título`. */
function rows(list: HTMLElement): string[] {
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.querySelector('[data-row-main]')?.getAttribute('aria-label') ?? '');
}

/** Itens com o recuo, para conferir quem está dentro de quem. */
function levels(list: HTMLElement): string[] {
  return within(list)
    .getAllByRole('listitem')
    .map((item) => {
      const depth = Math.round(parseFloat(item.style.paddingLeft) / 1.5);
      const title = item.querySelector('[data-row-main]')?.getAttribute('aria-label') ?? '';
      return `${'  '.repeat(depth)}${title}`;
    });
}

async function openMenu(user: User, title: string) {
  await user.click(screen.getByRole('button', { name: `Ações de ${title}` }));
  return screen.findByRole('menu');
}

const INITIAL = [
  'Capítulo: Prólogo',
  'Parte: Parte Um',
  '  Capítulo: A chegada',
  '    Cena: A estação',
  '    Cena: A casa',
  '  Capítulo: O sótão',
  '    Cena: A carta',
  'Capítulo: Epílogo',
];

describe('Estrutura do livro', () => {
  it('mostra partes, capítulos e cenas na ordem de leitura, com o recuo', async () => {
    start();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'A Casa das Marés' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Volume um')).toBeInTheDocument();
    expect(screen.getByText('1 parte · 4 capítulos · 3 cenas')).toBeInTheDocument();
    const list = await structureList();
    expect(levels(list)).toEqual(INITIAL);
    expect(within(list).getByText('As irmãs chegam à cidade.')).toBeInTheDocument();
  });

  it('livro vazio: explica por onde começar e cria o primeiro capítulo', async () => {
    const { user, callsTo } = start(emptyPath);

    expect(await screen.findByText('Este livro ainda não tem capítulos')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Novo capítulo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo capítulo' });
    await user.type(within(dialog).getByLabelText('Título'), 'O farol');
    await user.click(within(dialog).getByRole('button', { name: 'Criar' }));

    const list = await structureList();
    expect(rows(list)).toEqual(['Capítulo: O farol']);
    expect(callsTo('manuscript_create_node')[0]?.args).toEqual({
      projectId: mares.id,
      bookId: 'livro-contos',
      node: { kind: 'chapter', parentId: null, title: 'O farol' },
    });
    // O foco vai para o item criado, pronto para os atalhos.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Capítulo: O farol' })).toHaveFocus();
    });
  });

  it('cria uma parte, um capítulo dentro dela e uma cena no capítulo', async () => {
    const { user, callsTo } = start(emptyPath);

    await screen.findByText('Este livro ainda não tem capítulos');
    await user.click(screen.getByRole('button', { name: 'Nova parte' }));
    let dialog = await screen.findByRole('dialog', { name: 'Nova parte' });
    await user.type(within(dialog).getByLabelText('Título'), 'Parte Um');
    await user.click(within(dialog).getByRole('button', { name: 'Criar' }));
    const list = await structureList();

    await user.click(within(list).getByRole('button', { name: 'Novo capítulo nesta parte' }));
    dialog = await screen.findByRole('dialog', { name: 'Novo capítulo' });
    // Título em branco é aceito: o item aparece como "sem título".
    await user.click(within(dialog).getByRole('button', { name: 'Criar' }));
    await within(list).findByRole('button', { name: 'Capítulo: Capítulo sem título' });

    await user.click(within(list).getByRole('button', { name: 'Nova cena neste capítulo' }));
    dialog = await screen.findByRole('dialog', { name: 'Nova cena' });
    await user.type(within(dialog).getByLabelText('Título'), 'A chegada');
    await user.click(within(dialog).getByRole('button', { name: 'Criar' }));

    await waitFor(() => {
      expect(levels(list)).toEqual([
        'Parte: Parte Um',
        '  Capítulo: Capítulo sem título',
        '    Cena: A chegada',
      ]);
    });
    expect(screen.getByText('1 parte · 1 capítulo · 1 cena')).toBeInTheDocument();
    const created = callsTo('manuscript_create_node').map(
      (call) => (call.args as { node: { kind: string; parentId: string | null } }).node,
    );
    expect(created.map((node) => node.kind)).toEqual(['part', 'chapter', 'scene']);
    expect(created[0]?.parentId).toBeNull();
    expect(created[1]?.parentId).not.toBeNull();
  });

  it('edita o título e o resumo de um item', async () => {
    const { user, callsTo } = start();

    const list = await structureList();
    const menu = await openMenu(user, 'O sótão');
    await user.click(within(menu).getByRole('menuitem', { name: 'Editar título e resumo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar capítulo' });
    const title = within(dialog).getByLabelText('Título');
    expect(title).toHaveValue('O sótão');
    await user.clear(title);
    await user.type(title, 'O porão');
    await user.type(within(dialog).getByLabelText(/Resumo/), 'Uma caixa esquecida.');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(await within(list).findByRole('button', { name: 'Capítulo: O porão' })).toBeVisible();
    expect(within(list).getByText('Uma caixa esquecida.')).toBeInTheDocument();
    expect(callsTo('manuscript_update_node')[0]?.args).toEqual({
      projectId: mares.id,
      id: 'sotao',
      details: { title: 'O porão', summary: 'Uma caixa esquecida.' },
    });
  });

  it('recusa título maior que o limite antes de chamar o núcleo', async () => {
    const { user, callsTo } = start();

    const list = await structureList();
    await user.click(within(list).getByRole('button', { name: 'Parte: Parte Um' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar parte' });
    const title = within(dialog).getByLabelText('Título');
    fireEvent.change(title, { target: { value: 'a'.repeat(201) } });
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    expect(
      await within(dialog).findByText('O título pode ter até 200 caracteres.'),
    ).toBeInTheDocument();
    expect(callsTo('manuscript_update_node')).toHaveLength(0);
  });

  it('abre o texto de capítulos e cenas ao clicar no item', async () => {
    const { user, router } = start();

    const list = await structureList();
    await user.click(within(list).getByRole('button', { name: 'Cena: A carta' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`${path}/write/carta`);
    });
    expect(await screen.findByRole('textbox', { name: 'Texto de A carta' })).toBeInTheDocument();
  });

  it('mostra as palavras de cada item, somando as das cenas', async () => {
    renderApp({
      path,
      core: {
        projects: [mares],
        books: [maresBook({ estacao: 'Um dois três.', casa: 'Quatro cinco.', epilogo: 'Fim.' })],
      },
    });

    const list = await structureList();
    const row = (label: string) =>
      within(list).getByRole('button', { name: label }).closest('li') as HTMLElement;
    expect(within(row('Cena: A estação')).getByText('3 palavras')).toBeInTheDocument();
    expect(within(row('Capítulo: A chegada')).getByText('5 palavras')).toBeInTheDocument();
    expect(within(row('Parte: Parte Um')).getByText('5 palavras')).toBeInTheDocument();
    expect(within(row('Capítulo: Epílogo')).getByText('1 palavra')).toBeInTheDocument();
    expect(within(row('Capítulo: Prólogo')).queryByText(/palavra/)).toBeNull();
    expect(screen.getByText(/· 6 palavras/)).toBeInTheDocument();
  });

  it('move pelo menu e só oferece os movimentos que existem', async () => {
    const { user, callsTo } = start();

    const list = await structureList();
    let menu = await openMenu(user, 'Prólogo');
    const disabled = (name: string) =>
      within(menu).getByRole('menuitem', { name }).getAttribute('aria-disabled') === 'true';
    expect(disabled('Mover para cima')).toBe(true);
    expect(disabled('Mover para baixo')).toBe(false);
    // Acima do prólogo não há parte; e ele já está fora de qualquer parte.
    expect(disabled('Mover para dentro da parte acima')).toBe(true);
    expect(disabled('Mover para fora da parte')).toBe(true);
    await user.click(within(menu).getByRole('menuitem', { name: 'Mover para baixo' }));

    await waitFor(() => {
      expect(rows(list).slice(0, 2)).toEqual(['Parte: Parte Um', 'Capítulo: A chegada']);
    });
    expect(levels(list)).toContain('Capítulo: Prólogo');
    expect(callsTo('manuscript_move_node')[0]?.args).toEqual({
      projectId: mares.id,
      id: 'prologo',
      parentId: null,
      index: 1,
    });

    // Agora há uma parte logo acima: o prólogo pode entrar nela.
    menu = await openMenu(user, 'Prólogo');
    await user.click(
      within(menu).getByRole('menuitem', { name: 'Mover para dentro da parte acima' }),
    );
    await waitFor(() => {
      expect(levels(list)).toEqual([
        'Parte: Parte Um',
        '  Capítulo: A chegada',
        '    Cena: A estação',
        '    Cena: A casa',
        '  Capítulo: O sótão',
        '    Cena: A carta',
        '  Capítulo: Prólogo',
        'Capítulo: Epílogo',
      ]);
    });

    // Partes e cenas não mudam de nível: o menu nem mostra essas opções.
    menu = await openMenu(user, 'Parte Um');
    expect(
      within(menu).queryByRole('menuitem', { name: 'Mover para fora da parte' }),
    ).not.toBeInTheDocument();
  });

  it('move pelo teclado com Alt e as setas, mantendo o foco no item', async () => {
    const { user, callsTo } = start();

    const list = await structureList();
    const chegada = () => within(list).getByRole('button', { name: 'Capítulo: A chegada' });
    chegada().focus();

    // Para baixo: troca de lugar com "O sótão", levando as cenas junto.
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => {
      expect(levels(list)).toEqual([
        'Capítulo: Prólogo',
        'Parte: Parte Um',
        '  Capítulo: O sótão',
        '    Cena: A carta',
        '  Capítulo: A chegada',
        '    Cena: A estação',
        '    Cena: A casa',
        'Capítulo: Epílogo',
      ]);
    });
    await waitFor(() => {
      expect(chegada()).toHaveFocus();
    });

    // Para fora da parte: vai para logo depois dela.
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    await waitFor(() => {
      expect(levels(list)).toEqual([
        'Capítulo: Prólogo',
        'Parte: Parte Um',
        '  Capítulo: O sótão',
        '    Cena: A carta',
        'Capítulo: A chegada',
        '  Cena: A estação',
        '  Cena: A casa',
        'Capítulo: Epílogo',
      ]);
    });
    await waitFor(() => {
      expect(chegada()).toHaveFocus();
    });

    // De volta para dentro da parte logo acima, e para cima.
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    await waitFor(() => {
      expect(levels(list)[4]).toBe('  Capítulo: A chegada');
    });
    await waitFor(() => {
      expect(chegada()).toHaveFocus();
    });
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await waitFor(() => {
      expect(levels(list)).toEqual(INITIAL);
    });

    expect(
      callsTo('manuscript_move_node').map((call) => {
        const { parentId, index } = call.args as { parentId: string | null; index: number };
        return { parentId, index };
      }),
    ).toEqual([
      { parentId: 'parte-1', index: 1 },
      { parentId: null, index: 2 },
      { parentId: 'parte-1', index: 1 },
      { parentId: 'parte-1', index: 0 },
    ]);
  });

  it('cena na borda do capítulo passa para o capítulo vizinho', async () => {
    const { user } = start();

    const list = await structureList();
    within(list).getByRole('button', { name: 'Cena: A casa' }).focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');

    await waitFor(() => {
      expect(levels(list)).toEqual([
        'Capítulo: Prólogo',
        'Parte: Parte Um',
        '  Capítulo: A chegada',
        '    Cena: A estação',
        '  Capítulo: O sótão',
        '    Cena: A casa',
        '    Cena: A carta',
        'Capítulo: Epílogo',
      ]);
    });
  });

  it('atalho sem movimento possível não chama o núcleo; sem Alt, as setas não movem', async () => {
    const { user, callsTo } = start();

    const list = await structureList();
    within(list).getByRole('button', { name: 'Capítulo: Prólogo' }).focus();
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Control>}{Alt>}{ArrowDown}{/Alt}{/Control}');

    expect(callsTo('manuscript_move_node')).toHaveLength(0);
    expect(levels(list)).toEqual(INITIAL);
  });

  it('exclui para a lixeira com tudo o que há dentro e deixa desfazer no mesmo lugar', async () => {
    const { user, callsTo } = start();

    const list = await structureList();
    const menu = await openMenu(user, 'A chegada');
    await user.click(within(menu).getByRole('menuitem', { name: 'Mover para a lixeira' }));

    await screen.findByText('“A chegada” foi para a lixeira.');
    await waitFor(() => {
      expect(levels(list)).toEqual([
        'Capítulo: Prólogo',
        'Parte: Parte Um',
        '  Capítulo: O sótão',
        '    Cena: A carta',
        'Capítulo: Epílogo',
      ]);
    });
    expect(screen.getByText('1 parte · 3 capítulos · 1 cena')).toBeInTheDocument();
    expect(callsTo('manuscript_delete_node')[0]?.args).toEqual({
      projectId: mares.id,
      id: 'chegada',
    });

    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => {
      expect(levels(list)).toEqual(INITIAL);
    });
    expect(screen.queryByText(/foi para a lixeira/)).not.toBeInTheDocument();
  });

  it('mostra o erro do núcleo quando um movimento é recusado', async () => {
    const failures = {
      manuscript_move_node: commandError('VALIDATION', 'invalid value for `parentId`'),
    };
    const { user } = renderApp({
      path,
      core: { projects: [mares], books: [maresBook()], failures },
    });

    const list = await structureList();
    within(list).getByRole('button', { name: 'Capítulo: Prólogo' }).focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível concluir a ação');
    expect(alert).toHaveTextContent('VALIDATION');
    expect(levels(list)).toEqual(INITIAL);
  });

  it('livro inexistente: explica e deixa voltar ao projeto', async () => {
    const { user } = renderApp({
      path: `/projects/${mares.id}/books/nao-existe`,
      core: { projects: [mares], books: [maresBook()] },
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar a estrutura do livro');
    expect(alert).toHaveTextContent('NOT_FOUND');

    await user.click(screen.getByRole('link', { name: 'Voltar ao projeto' }));
    expect(await screen.findByRole('region', { name: 'Livros' })).toBeInTheDocument();
  });

  it('entrar e sair da estrutura não fecha o projeto; voltar à Biblioteca fecha', async () => {
    const { user, callsTo } = start();

    await structureList();
    await user.click(screen.getByRole('link', { name: 'Voltar ao projeto' }));
    await screen.findByRole('region', { name: 'Livros' });
    expect(callsTo('project_close')).toHaveLength(0);

    await user.click(
      within(screen.getByRole('navigation', { name: 'Navegação principal' })).getByRole('link', {
        name: 'Biblioteca',
      }),
    );
    await screen.findByRole('heading', { level: 1, name: 'Biblioteca' });
    expect(callsTo('project_close')).toHaveLength(1);
  });
});
