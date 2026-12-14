import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ArcPointFields, PlotArc } from '@/shared/api';
import { projectFixture, renderApp, type EntitySeed } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const entities: EntitySeed[] = [
  { id: 'ines', categoryId: 'category-character', name: 'Inês' },
  { id: 'tempestade', categoryId: 'category-event', name: 'A tempestade' },
];

function start(path = '/plot/arcs') {
  return renderApp({
    path: `/projects/${mares.id}${path}`,
    core: {
      projects: [mares],
      books: [maresBook()],
      entities,
      threads: [{ id: 'heranca', name: 'A herança', tone: 1 }],
    },
  });
}

const point = (state: string, tension: number, mark: ArcPointFields['mark'] = null) => ({
  state,
  tension,
  note: '',
  mark,
});

/** Um arco de Inês com um ponto livre e dois marcados por cenas fora da ordem. */
function seedArc(app: ReturnType<typeof start>): PlotArc {
  const arcs = app.plot.arcs;
  const arc = arcs.handle('arc_create', {
    fields: { name: 'A volta de Inês', description: '', entityId: 'ines', threadId: null },
  }) as PlotArc;
  arcs.handle('arc_point_add', { arcId: arc.id, fields: point('Desconfiada', 2), index: null });
  arcs.handle('arc_point_add', {
    arcId: arc.id,
    fields: point('Lê a carta', 4, { kind: 'scene', id: 'carta' }),
    index: null,
  });
  return arcs.handle('arc_point_add', {
    arcId: arc.id,
    fields: point('Chega à estação', 3, { kind: 'scene', id: 'estacao' }),
    index: null,
  }) as PlotArc;
}

const states = (table: HTMLElement) =>
  within(table)
    .getAllByRole('textbox', { name: /^Estado do ponto/ })
    .map((input) => (input as HTMLInputElement).value);

describe('Arcos', () => {
  it('cria o arco de uma ficha e acrescenta pontos com a tensão de cada um', async () => {
    const app = start();
    expect(await screen.findByText('Nenhum arco ainda.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Arcos' })).toHaveAttribute('aria-current', 'page');

    await app.user.click(screen.getByRole('button', { name: 'Novo arco' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo arco' });
    expect(within(dialog).getByRole('combobox', { name: 'De quem é o arco' })).toHaveValue(
      'entity:ines',
    );
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome do arco' }), 'Inês');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar arco' }));

    const arc = await screen.findByRole('article', { name: 'Inês' });
    expect(app.callsTo('arc_create')[0]?.args).toMatchObject({
      fields: { name: 'Inês', entityId: 'ines', threadId: null },
    });
    expect(within(arc).getByText('Acrescente pontos para ver a linha de tensão.')).toBeVisible();

    const form = within(arc).getByRole('form', { name: 'Novo ponto' });
    await app.user.type(within(form).getByRole('textbox', { name: 'Estado' }), 'Chega desconfiada');
    await app.user.selectOptions(within(form).getByRole('combobox', { name: 'Tensão' }), '2');
    await app.user.click(within(form).getByRole('button', { name: 'Acrescentar ponto' }));
    await app.user.type(within(form).getByRole('textbox', { name: 'Estado' }), 'Enfrenta o pai');
    await app.user.selectOptions(within(form).getByRole('combobox', { name: 'Tensão' }), '5');
    await app.user.click(within(form).getByRole('button', { name: 'Acrescentar ponto' }));

    const table = await within(arc).findByRole('table', { name: 'Pontos' });
    await waitFor(() => {
      expect(states(table)).toEqual(['Chega desconfiada', 'Enfrenta o pai']);
    });
    expect(
      within(arc).getByRole('img', { name: /Tensão de Inês em 2 pontos, de 2 a 5/ }),
    ).toBeVisible();
    expect(screen.getByRole('list', { name: 'Arcos' })).toHaveTextContent('Inês · 2 pontos');
  });

  it('põe os pontos marcados por cena na ordem do livro e marca um ponto pelo diálogo', async () => {
    const app = start();
    const seeded = seedArc(app);
    expect(seeded.points.map((item) => item.state)).toEqual([
      'Desconfiada',
      'Chega à estação',
      'Lê a carta',
    ]);

    const arc = await screen.findByRole('article', { name: 'A volta de Inês' });
    const table = within(arc).getByRole('table', { name: 'Pontos' });
    expect(states(table)).toEqual(['Desconfiada', 'Chega à estação', 'Lê a carta']);
    expect(within(table).getByRole('link', { name: 'A estação' })).toHaveAttribute(
      'href',
      expect.stringContaining('/books/livro-mares/write/estacao'),
    );

    // Dois pontos na ordem do livro não trocam de lugar à mão.
    await app.user.click(within(table).getByRole('button', { name: 'Ações do ponto 3' }));
    expect(await screen.findByRole('menuitem', { name: 'Mover para cima' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await app.user.keyboard('{Escape}');

    // O ponto livre ganha a marca de um acontecimento.
    await app.user.click(within(table).getByRole('button', { name: 'Marcar…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Marcar o ponto 1' });
    await app.user.click(within(dialog).getByRole('radio', { name: 'Acontecimento' }));
    await app.user.selectOptions(
      await within(dialog).findByRole('combobox', { name: 'Acontecimento' }),
      'tempestade',
    );
    await app.user.click(within(dialog).getByRole('button', { name: 'Marcar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(within(table).getByRole('link', { name: 'A tempestade' })).toBeVisible();
    expect(app.callsTo('arc_point_update').at(-1)?.args).toMatchObject({
      fields: { state: 'Desconfiada', mark: { kind: 'event', id: 'tempestade' } },
    });
  });

  it('apaga um ponto e o desfazer devolve o ponto ao mesmo lugar', async () => {
    const app = start();
    seedArc(app);
    const arc = await screen.findByRole('article', { name: 'A volta de Inês' });
    const table = within(arc).getByRole('table', { name: 'Pontos' });

    await app.user.click(within(table).getByRole('button', { name: 'Ações do ponto 1' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'Apagar o ponto' }));
    await waitFor(() => {
      expect(states(table)).toEqual(['Chega à estação', 'Lê a carta']);
    });
    await app.user.click(within(arc).getByRole('button', { name: 'Desfazer' }));
    await waitFor(() => {
      expect(states(table)).toEqual(['Desconfiada', 'Chega à estação', 'Lê a carta']);
    });
  });

  it('manda o arco para a lixeira e o traz de volta', async () => {
    const app = start();
    seedArc(app);
    const arc = await screen.findByRole('article', { name: 'A volta de Inês' });
    await app.user.click(within(arc).getByRole('button', { name: 'Mandar o arco para a lixeira' }));
    expect(await screen.findByText('Nenhum arco ainda.')).toBeVisible();
    expect(app.plot.handle('plot_trash', {})).toEqual([
      expect.objectContaining({ kind: 'arc', title: 'A volta de Inês' }),
    ]);
    await app.user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(await screen.findByRole('article', { name: 'A volta de Inês' })).toBeVisible();
  });

  it('a linha de enredo desenha o próprio arco e mostra os arcos dela', async () => {
    const app = start('/plot/threads?thread=heranca');
    const sheet = await screen.findByRole('article', { name: 'A herança' });
    expect(
      await within(sheet).findByText('A linha ainda não tem um arco desenhado.'),
    ).toBeVisible();
    await app.user.click(
      within(sheet).getByRole('button', { name: 'Desenhar o arco desta linha' }),
    );

    const arc = await screen.findByRole('article', { name: 'Arco da linha A herança' });
    expect(within(arc).getByRole('combobox', { name: 'De quem é o arco' })).toHaveValue(
      'thread:heranca',
    );
    await app.user.click(screen.getByRole('link', { name: 'Linhas de enredo' }));
    await app.user.click(await screen.findByRole('button', { name: /A herança/ }));
    const arcs = await screen.findByRole('list', { name: 'Arcos' });
    expect(within(arcs).getByRole('link', { name: 'Arco da linha A herança' })).toBeVisible();
  });

  it('a ficha mostra os arcos dela e desenha um novo', async () => {
    const app = start('/characters?entity=ines');
    const section = await screen.findByRole('region', { name: 'Arcos' });
    expect(
      await within(section).findByText('Nenhum arco desenhado para esta ficha.'),
    ).toBeVisible();
    await app.user.click(within(section).getByRole('button', { name: 'Desenhar um arco' }));
    expect(await screen.findByRole('article', { name: 'Arco de Inês' })).toBeVisible();
  });
});
