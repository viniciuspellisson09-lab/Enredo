import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Board, PlotCard } from '@/shared/api';
import { projectFixture, renderApp, type EntitySeed } from '@/test/app';
import { contosBook, maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const entities: EntitySeed[] = [{ id: 'ines', categoryId: 'category-character', name: 'Inês' }];

function start({ seeded = true }: { seeded?: boolean } = {}) {
  const app = renderApp({
    path: `/projects/${mares.id}/plot/boards`,
    core: {
      projects: [mares],
      books: [maresBook(), contosBook()],
      entities,
      threads: [
        { id: 'heranca', name: 'A herança', tone: 1 },
        { id: 'farol', name: 'O farol', tone: 3 },
      ],
    },
  });
  if (!seeded) return { app, board: null };
  const boards = app.plot.boards;
  const board = boards.handle('board_create', {
    board: { name: 'Estrutura', description: '', starter: 'threeActs', bookId: null },
  }) as Board;
  const withLane = boards.handle('board_lane_add', {
    boardId: board.id,
    threadId: 'heranca',
  }) as Board;
  const [first, second] = withLane.columns;
  const lane = withLane.lanes[0];
  if (!first || !second || !lane) throw new Error('quadro sem colunas');
  const card = (title: string, columnId: string, laneId: string | null) =>
    boards.handle('plot_card_create', {
      boardId: board.id,
      columnId,
      laneId,
      fields: { title, summary: '', kind: 'scene', status: null },
    }) as PlotCard;
  card('A carta chega', first.id, lane.id);
  card('Inês decide ficar', first.id, lane.id);
  card('O farol apaga', second.id, null);
  return { app, board: withLane };
}

/** Títulos dos cartões de uma casa, achada pelo botão de novo cartão. */
const titlesIn = (column: string, lane: string) => {
  const add = screen.getByRole('button', { name: `Novo cartão em ${column}, ${lane}` });
  const cell = add.closest('[role="gridcell"]');
  if (!(cell instanceof HTMLElement)) throw new Error('casa não encontrada');
  return within(cell)
    .queryAllByRole('article')
    .map((card) => card.getAttribute('aria-label'));
};

describe('Quadros de enredo', () => {
  it('cria um quadro de três atos, uma faixa e um cartão', async () => {
    const { app } = start({ seeded: false });
    expect(await screen.findByText('Nenhum quadro ainda.')).toBeVisible();

    await app.user.click(screen.getByRole('button', { name: 'Novo quadro' }));
    const dialog = await screen.findByRole('dialog');
    await app.user.type(within(dialog).getByLabelText('Nome do quadro'), 'Plano geral');
    expect(within(dialog).getByRole('radio', { name: /Três atos/ })).toBeChecked();
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar quadro' }));

    const grid = await screen.findByRole('grid', { name: 'Cartões do quadro Plano geral' });
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((header) => header.textContent.trim())
        .filter(Boolean),
    ).toEqual(['Ato I', 'Ato II', 'Ato III']);

    await app.user.selectOptions(screen.getByLabelText('Faixa para a linha'), 'O farol');
    await app.user.click(screen.getByRole('button', { name: 'Acrescentar faixa' }));
    expect(await within(grid).findByRole('rowheader', { name: /O farol/ })).toBeVisible();

    await app.user.click(screen.getByRole('button', { name: 'Novo cartão em Ato II, O farol' }));
    const cardDialog = await screen.findByRole('dialog');
    await app.user.type(within(cardDialog).getByLabelText('Título'), 'A luz volta');
    await app.user.click(within(cardDialog).getByRole('button', { name: 'Criar cartão' }));
    await waitFor(() => {
      expect(titlesIn('Ato II', 'O farol')).toEqual(['A luz volta']);
    });
    // O cartão novo abre no painel ao lado.
    expect(await screen.findByRole('complementary', { name: /Cartão/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /Plano geral/ })).toHaveTextContent('1 cartão');
  });

  it('move cartões com Alt + setas e pelo menu', async () => {
    const { app } = start();
    await screen.findByRole('grid', { name: 'Cartões do quadro Estrutura' });
    expect(titlesIn('Ato I', 'A herança')).toEqual(['A carta chega', 'Inês decide ficar']);

    screen.getByRole('button', { name: /^A carta chega,/ }).focus();
    await app.user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => {
      expect(titlesIn('Ato I', 'A herança')).toEqual(['Inês decide ficar', 'A carta chega']);
    });
    expect(screen.getByRole('button', { name: /^A carta chega,/ })).toHaveFocus();

    await app.user.keyboard('{Alt>}{ArrowRight}{/Alt}');
    await waitFor(() => {
      expect(titlesIn('Ato II', 'A herança')).toEqual(['A carta chega']);
    });
    expect(app.callsTo('plot_card_move').at(-1)?.args).toMatchObject({
      place: { laneId: expect.any(String) as string, index: 0 },
    });

    await app.user.click(screen.getByRole('button', { name: 'Ações de O farol apaga' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'A herança' }));
    await waitFor(() => {
      expect(titlesIn('Ato II', 'A herança')).toEqual(['A carta chega', 'O farol apaga']);
    });
    expect(titlesIn('Ato II', 'Sem linha')).toEqual([]);
  });

  it('tira uma coluna levando os cartões e tira uma faixa', async () => {
    const { app } = start();
    await screen.findByRole('grid', { name: 'Cartões do quadro Estrutura' });

    await app.user.click(screen.getByRole('button', { name: 'Ações da coluna Ato I' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'Tirar a coluna' }));
    const dialog = await screen.findByRole('dialog');
    await app.user.selectOptions(within(dialog).getByLabelText('Levar os cartões para'), 'Ato III');
    await app.user.click(within(dialog).getByRole('button', { name: 'Tirar a coluna' }));
    await waitFor(() => {
      expect(titlesIn('Ato III', 'A herança')).toEqual(['A carta chega', 'Inês decide ficar']);
    });
    expect(screen.queryByRole('columnheader', { name: /Ato I$/ })).not.toBeInTheDocument();

    await app.user.click(screen.getByRole('button', { name: 'Ações da faixa A herança' }));
    await app.user.click(await screen.findByRole('menuitem', { name: /Tirar a faixa/ }));
    await waitFor(() => {
      expect(titlesIn('Ato III', 'Sem linha')).toEqual(['A carta chega', 'Inês decide ficar']);
    });
  });

  it('abre o cartão, cita fichas e cria a cena a partir dele', async () => {
    const { app } = start();
    await app.user.click(await screen.findByRole('button', { name: /^A carta chega,/ }));
    const panel = await screen.findByRole('complementary', { name: /Cartão/ });

    await app.user.selectOptions(within(panel).getByLabelText('Citar uma ficha'), 'Inês');
    await app.user.click(within(panel).getByRole('button', { name: 'Citar' }));
    expect(await within(panel).findByRole('button', { name: 'Tirar Inês' })).toBeVisible();

    await app.user.selectOptions(within(panel).getByLabelText('Situação'), 'Rascunho');
    await waitFor(() => {
      expect(app.callsTo('plot_card_update')).toHaveLength(1);
    });

    await app.user.selectOptions(within(panel).getByLabelText('Livro'), 'Contos do Farol');
    expect(within(panel).getByText(/Crie um capítulo no Manuscrito/)).toBeVisible();
    await app.user.selectOptions(within(panel).getByLabelText('Livro'), 'A Casa das Marés');
    await app.user.selectOptions(within(panel).getByLabelText('Capítulo'), 'Epílogo');
    await app.user.click(
      within(panel).getByRole('button', { name: 'Criar cena a partir do cartão' }),
    );

    expect(await within(panel).findByRole('link', { name: 'Abrir A carta chega' })).toBeVisible();
    const created = app.callsTo('plot_card_create_scene')[0]?.args;
    expect(created).toMatchObject({ chapterId: 'epilogo' });
    const scene = app.manuscript
      .outline('livro-mares')
      .nodes.find((node) => node.parentId === 'epilogo');
    expect(scene?.title).toBe('A carta chega');
    if (!scene) return;
    expect(app.plot.plans.get(scene.id)).toMatchObject({
      status: 'draft',
      threads: ['heranca'],
    });
    // A situação passa a vir da cena.
    expect(within(panel).getByLabelText('Situação')).toBeDisabled();
    expect(within(panel).getByText('A situação vem da cena ligada.')).toBeVisible();
  });

  it('manda o quadro para a lixeira e desfaz', async () => {
    const { app } = start();
    await screen.findByRole('grid', { name: 'Cartões do quadro Estrutura' });
    await app.user.click(screen.getByRole('button', { name: 'Mandar o quadro para a lixeira' }));
    expect(
      await screen.findByText('“Estrutura” foi para a lixeira, com os cartões.'),
    ).toBeVisible();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(await screen.findByRole('grid', { name: 'Cartões do quadro Estrutura' })).toBeVisible();
  });
});
