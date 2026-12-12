import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();

const entities: EntitySeed[] = [
  { id: 'ines', categoryId: 'category-character', name: 'Inês' },
  { id: 'bento', categoryId: 'category-character', name: 'Bento' },
  { id: 'porto', categoryId: 'category-city', name: 'Porto Velho' },
  { id: 'naufragio', categoryId: 'category-event', name: 'O naufrágio' },
  { id: 'festa', categoryId: 'category-event', name: 'A festa do farol' },
  { id: 'lenda', categoryId: 'category-event', name: 'A lenda' },
];

function start(search = '') {
  const app = renderApp({
    path: `/projects/${mares.id}/timeline/ruler${search}`,
    core: {
      projects: [mares],
      entities,
      threads: [{ id: 'linha-mar', name: 'O mar', tone: 2 }],
    },
  });
  const timeline = app.sheets.timeline;
  const dates = (id: string, start: object, end: object | null = null) => {
    timeline.handle('event_set_dates', { entityId: id, dates: { start, end } });
  };
  dates('naufragio', { year: 1890, month: 5, day: 12 });
  dates('festa', { year: 1895 }, { year: 1896 });
  const join = (id: string, participantId: string) => {
    timeline.handle('event_participant_add', { entityId: id, participantId, role: '' });
  };
  join('naufragio', 'ines');
  join('naufragio', 'porto');
  join('festa', 'bento');
  timeline.eventThreads.set('festa', ['linha-mar']);
  timeline.handle('period_create', {
    period: { name: 'Anos de seca', description: '', start: { year: 1891 }, end: { year: 1893 } },
  });
  return app;
}

describe('Régua proporcional', () => {
  it('mostra o tempo em escala, os períodos e quem fica sem data', async () => {
    start();
    const all = await screen.findByRole('list', { name: 'Todos os acontecimentos' });
    const links = within(all).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'O naufrágio, 12 de maio de 1890',
      'A festa do farol, 1895 – 1896',
    ]);
    // Cinco anos entre um e outro: a festa fica bem à direita do naufrágio.
    const left = (name: string) =>
      Number.parseFloat(
        (
          within(all)
            .getByRole('link', { name: new RegExp(name) })
            .closest('li') as HTMLElement
        ).style.left,
      );
    expect(left('A festa') - left('O naufrágio')).toBeGreaterThan(400);
    expect(
      within(screen.getByRole('list', { name: 'Períodos' })).getByText('Anos de seca'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('1 acontecimento sem data fica fora da régua.', { exact: false }),
    ).toBeInTheDocument();
  });

  it('separa em faixas por personagem, lugar ou linha e salva a vista', async () => {
    const app = start();
    await screen.findByRole('list', { name: 'Todos os acontecimentos' });

    await app.user.click(screen.getByRole('button', { name: 'Escolher faixas' }));
    let dialog = await screen.findByRole('dialog', { name: 'Personagens nas faixas' });
    await app.user.click(within(dialog).getByRole('checkbox', { name: 'Inês' }));
    await app.user.click(within(dialog).getByRole('checkbox', { name: 'Bento' }));
    await app.user.click(within(dialog).getByRole('button', { name: 'Mostrar' }));
    const ines = await screen.findByRole('list', { name: 'Inês' });
    expect(within(ines).getByRole('link', { name: /O naufrágio/ })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Bento' })).getAllByRole('link')).toHaveLength(
      1,
    );
    expect(screen.queryByRole('list', { name: 'Todos os acontecimentos' })).toBeNull();

    await app.user.click(screen.getByRole('button', { name: 'Salvar vista' }));
    dialog = await screen.findByRole('dialog', { name: 'Salvar vista' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome da vista' }), 'Casal');
    await app.user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(app.callsTo('timeline_view_create').at(-1)?.args).toMatchObject({
        view: { name: 'Casal', laneKind: 'character', laneIds: ['ines', 'bento'] },
      });
    });
    expect(await screen.findByRole('combobox', { name: 'Vista salva' })).toHaveDisplayValue(
      'Casal',
    );

    // Trocar o tipo de faixa limpa as escolhas e deixa gravar na vista.
    await app.user.selectOptions(
      screen.getByRole('combobox', { name: 'Faixas por' }),
      'Faixas por lugar',
    );
    await app.user.click(screen.getByRole('button', { name: 'Escolher faixas' }));
    dialog = await screen.findByRole('dialog', { name: 'Lugares nas faixas' });
    await app.user.click(within(dialog).getByRole('checkbox', { name: 'Porto Velho' }));
    await app.user.click(within(dialog).getByRole('button', { name: 'Mostrar' }));
    expect(
      within(await screen.findByRole('list', { name: 'Porto Velho' })).getAllByRole('link'),
    ).toHaveLength(1);
    await app.user.click(screen.getByRole('button', { name: 'Gravar na vista' }));
    await waitFor(() => {
      expect(app.callsTo('timeline_view_update').at(-1)?.args).toMatchObject({
        view: { name: 'Casal', laneKind: 'place', laneIds: ['porto'] },
      });
    });
  });

  it('abre uma vista salva pelo endereço e exclui com confirmação', async () => {
    const app = renderApp({
      path: `/projects/${mares.id}/timeline/ruler?view=view-x`,
      core: {
        projects: [mares],
        entities,
        threads: [{ id: 'linha-mar', name: 'O mar', tone: 2 }],
      },
    });
    const timeline = app.sheets.timeline;
    timeline.handle('event_set_dates', {
      entityId: 'festa',
      dates: { start: { year: 1895 }, end: null },
    });
    timeline.eventThreads.set('festa', ['linha-mar']);
    timeline.views = [
      {
        id: 'view-x',
        name: 'Linhas',
        laneKind: 'thread',
        laneIds: ['linha-mar'],
        updatedAt: '2026-12-12T12:00:00.000Z',
      },
    ];
    const lane = await screen.findByRole('list', { name: 'O mar' });
    expect(within(lane).getByRole('link', { name: /A festa do farol/ })).toBeInTheDocument();

    await app.user.click(screen.getByRole('button', { name: 'Ações da vista Linhas' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'Excluir' }));
    const confirm = await screen.findByRole('dialog', { name: 'Excluir a vista “Linhas”?' });
    await app.user.click(within(confirm).getByRole('button', { name: 'Excluir vista' }));
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Vista salva' })).toHaveDisplayValue(
        'Sem vista salva',
      );
    });
    expect(app.sheets.timeline.views).toHaveLength(0);
  });

  it('avisa quando não há nada para medir', async () => {
    renderApp({
      path: `/projects/${mares.id}/timeline/ruler`,
      core: { projects: [mares], entities },
    });
    expect(await screen.findByText('Nada para medir ainda')).toBeInTheDocument();
  });
});
