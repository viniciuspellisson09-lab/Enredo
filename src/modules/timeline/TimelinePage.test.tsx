import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();

const entities: EntitySeed[] = [
  { id: 'ines', categoryId: 'category-character', name: 'Inês' },
  { id: 'bento', categoryId: 'category-character', name: 'Bento' },
  { id: 'naufragio', categoryId: 'category-event', name: 'O naufrágio' },
  { id: 'festa', categoryId: 'category-event', name: 'A festa do farol' },
  { id: 'tempestade', categoryId: 'category-event', name: 'A tempestade' },
  { id: 'lenda', categoryId: 'category-event', name: 'A lenda' },
  { id: 'profecia', categoryId: 'category-event', name: 'A profecia' },
];

function start(path: string) {
  const app = renderApp({
    path: `/projects/${mares.id}${path}`,
    core: { projects: [mares], entities },
  });
  app.sheets.nodeAnchors = [
    {
      kind: 'node',
      id: 'chapter-1',
      label: 'A chegada',
      group: 'Marés',
      nodeKind: 'chapter',
      bookId: 'book-1',
    },
  ];
  return app;
}

type App = ReturnType<typeof start>;

function setDates(app: App, id: string, start: object | null, end: object | null = null) {
  app.sheets.timeline.handle('event_set_dates', { entityId: id, dates: { start, end } });
}

function participate(app: App, id: string, participantId: string) {
  app.sheets.timeline.handle('event_participant_add', { entityId: id, participantId, role: '' });
}

describe('Ficha de acontecimento', () => {
  it('grava a data, os participantes com papel e os capítulos ligados', async () => {
    const app = start('/world?category=category-event&entity=naufragio');

    const sheet = await screen.findByRole('article', { name: 'O naufrágio' });
    const when = await within(sheet).findByRole('region', { name: 'Quando' });
    expect(within(when).getByText('Preencha o início antes do fim.')).toBeInTheDocument();

    await app.user.type(within(when).getByRole('textbox', { name: 'Início: Dia' }), '12');
    await app.user.selectOptions(
      within(when).getByRole('combobox', { name: 'Início: Mês' }),
      'Maio',
    );
    await app.user.type(within(when).getByRole('textbox', { name: 'Início: Ano' }), '1890');
    await app.user.click(within(sheet).getByRole('heading', { name: 'Participantes' }));
    await waitFor(() => {
      expect(app.callsTo('event_set_dates').at(-1)?.args).toMatchObject({
        entityId: 'naufragio',
        dates: {
          start: { calendarId: 'calendar-gregorian', year: 1890, month: 5, day: 12 },
          end: null,
        },
      });
    });
    // Com início, o fim pode ser preenchido.
    expect(await within(when).findByRole('group', { name: 'Fim' })).toBeInTheDocument();

    const people = within(sheet).getByRole('region', { name: 'Participantes' });
    await app.user.selectOptions(
      within(people).getByRole('combobox', { name: 'Novo participante' }),
      'Inês',
    );
    await app.user.click(within(people).getByRole('button', { name: 'Acrescentar' }));
    const role = await within(people).findByRole('textbox', { name: 'Papel de Inês' });
    await app.user.type(role, 'sobrevivente{Enter}');
    await waitFor(() => {
      expect(app.callsTo('event_participant_update').at(-1)?.args).toMatchObject({
        participantId: 'ines',
        role: 'sobrevivente',
      });
    });
    expect(within(people).getByRole('link', { name: 'Inês' })).toBeInTheDocument();

    const manuscript = within(sheet).getByRole('region', { name: 'No manuscrito' });
    await app.user.selectOptions(
      await within(manuscript).findByRole('combobox', { name: 'Ligar a um capítulo ou cena' }),
      'Capítulo: A chegada',
    );
    await app.user.click(within(manuscript).getByRole('button', { name: 'Ligar' }));
    const nodes = await within(manuscript).findByRole('list', {
      name: 'Capítulos e cenas de O naufrágio',
    });
    expect(within(nodes).getByText('Capítulo: A chegada')).toBeInTheDocument();
    await app.user.click(
      within(nodes).getByRole('button', { name: 'Desligar Capítulo: A chegada' }),
    );
    await waitFor(() => {
      expect(within(manuscript).getByText('Nenhum capítulo ou cena ligado.')).toBeInTheDocument();
    });
  });

  it('recusa uma data incompleta sem gravar', async () => {
    const app = start('/world?category=category-event&entity=naufragio');
    const sheet = await screen.findByRole('article', { name: 'O naufrágio' });
    const when = await within(sheet).findByRole('region', { name: 'Quando' });
    await app.user.type(within(when).getByRole('textbox', { name: 'Início: Dia' }), '12');
    await app.user.click(within(sheet).getByRole('heading', { name: 'Participantes' }));
    expect(await within(when).findByRole('alert')).toHaveTextContent(
      'Preencha ao menos o ano. O dia exige o mês.',
    );
    expect(app.callsTo('event_set_dates')).toHaveLength(0);
  });
});

describe('Cronologia', () => {
  it('mostra os acontecimentos em ordem, os simultâneos juntos e a conta dos conflitos', async () => {
    const app = start('/timeline');
    setDates(app, 'naufragio', { year: 1890, month: 5, day: 12 });
    setDates(app, 'festa', { year: 1890, month: 5, day: 12 });
    setDates(app, 'tempestade', { year: 1889 }, { year: 1880 });
    participate(app, 'festa', 'ines');

    const list = await screen.findByRole('list', { name: 'Acontecimentos em ordem' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    const [first, second] = rows;
    if (!first || !second) throw new Error('faltam linhas');
    expect(within(first).getByText('1889')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'A tempestade' })).toBeInTheDocument();
    expect(within(first).getByText('até 1880', { exact: false })).toBeInTheDocument();
    expect(within(second).getByText('12 de maio de 1890', { exact: false })).toBeInTheDocument();
    expect(within(second).getByText('Simultâneos')).toBeInTheDocument();
    expect(within(second).getByRole('link', { name: 'O naufrágio' })).toBeInTheDocument();
    expect(within(second).getByText('Com Inês')).toBeInTheDocument();

    // Os conflitos ficam na Verificação; a lista só conta e leva até lá.
    expect(
      await screen.findByText('Em aberto na verificação: 1 conflito e nenhum aviso.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver a verificação' })).toHaveAttribute(
      'href',
      `/projects/${mares.id}/timeline/checks`,
    );

    // Filtro por ficha: só onde Inês participa.
    await app.user.selectOptions(
      screen.getByRole('combobox', { name: 'Filtrar por ficha' }),
      'Inês',
    );
    const filtered = screen.getByRole('list', { name: 'Acontecimentos em ordem' });
    expect(
      within(filtered)
        .getAllByRole('article')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual(['A festa do farol']);
  });

  it('reordena os acontecimentos sem data', async () => {
    const app = start('/timeline');
    setDates(app, 'naufragio', { year: 1890 });
    setDates(app, 'festa', { year: 1891 });
    setDates(app, 'tempestade', { year: 1892 });

    const undated = await screen.findByRole('list', { name: 'Sem data' });
    const names = () =>
      within(screen.getByRole('list', { name: 'Sem data' }))
        .getAllByRole('link')
        .map((link) => link.textContent);
    expect(names()).toEqual(['A lenda', 'A profecia']);
    expect(within(undated).getByRole('button', { name: 'Subir A lenda' })).toBeDisabled();
    await app.user.click(within(undated).getByRole('button', { name: 'Subir A profecia' }));
    await waitFor(() => {
      expect(names()).toEqual(['A profecia', 'A lenda']);
    });
    expect(app.callsTo('event_move_undated').at(-1)?.args).toMatchObject({
      entityId: 'profecia',
      index: 0,
    });
  });

  it('cria, edita e exclui um período, que marca os acontecimentos dele', async () => {
    const app = start('/timeline');
    setDates(app, 'naufragio', { year: 1890 });
    setDates(app, 'festa', { year: 1950 });

    await screen.findByRole('list', { name: 'Acontecimentos em ordem' });
    expect(screen.getByText('Nenhum período ainda.')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Novo período' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo período' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Era dos faróis');
    await app.user.type(
      within(dialog).getByRole('textbox', { name: 'Início do período: Ano' }),
      '1880',
    );
    await app.user.type(
      within(dialog).getByRole('textbox', { name: 'Fim do período: Ano' }),
      '1900',
    );
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(app.callsTo('period_create').at(-1)?.args).toMatchObject({
      period: {
        name: 'Era dos faróis',
        start: { year: 1880 },
        end: { year: 1900 },
      },
    });

    const periods = screen.getByRole('list', { name: 'Períodos' });
    expect(within(periods).getByText('1880 a 1900')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Acontecimentos em ordem' });
    expect(within(list).getByText('Começa: Era dos faróis')).toBeInTheDocument();

    // Filtro por período: só o que está dentro dele.
    await app.user.selectOptions(
      screen.getByRole('combobox', { name: 'Filtrar por período' }),
      'Era dos faróis',
    );
    expect(
      within(screen.getByRole('list', { name: 'Acontecimentos em ordem' })).getAllByRole('article'),
    ).toHaveLength(1);
    await app.user.selectOptions(
      screen.getByRole('combobox', { name: 'Filtrar por período' }),
      'Todos os períodos',
    );

    await app.user.click(
      within(periods).getByRole('button', { name: 'Ações do período Era dos faróis' }),
    );
    await app.user.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    const edit = await screen.findByRole('dialog', { name: 'Editar “Era dos faróis”' });
    const end = within(edit).getByRole('textbox', { name: 'Fim do período: Ano' });
    await app.user.clear(end);
    await app.user.click(within(edit).getByRole('textbox', { name: /Descrição/ }));
    await app.user.click(within(edit).getByRole('button', { name: 'Gravar' }));
    await waitFor(() => {
      expect(
        within(screen.getByRole('list', { name: 'Períodos' })).getByText('desde 1880'),
      ).toBeInTheDocument();
    });

    await app.user.click(
      within(screen.getByRole('list', { name: 'Períodos' })).getByRole('button', {
        name: 'Ações do período Era dos faróis',
      }),
    );
    await app.user.click(await screen.findByRole('menuitem', { name: 'Excluir' }));
    const confirm = await screen.findByRole('dialog', {
      name: 'Excluir o período “Era dos faróis”?',
    });
    await app.user.click(within(confirm).getByRole('button', { name: 'Excluir período' }));
    await waitFor(() => {
      expect(screen.getByText('Nenhum período ainda.')).toBeInTheDocument();
    });
  });

  it('cria um acontecimento e abre a ficha dele no Mundo', async () => {
    const app = start('/timeline');
    await app.user.click(await screen.findByRole('button', { name: 'Novo acontecimento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo acontecimento' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'O eclipse');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));
    expect(await screen.findByRole('article', { name: 'O eclipse' })).toBeInTheDocument();
    expect(app.router.state.location.pathname).toBe(`/projects/${mares.id}/world`);
  });
});

describe('Calendários nos Ajustes', () => {
  it('cria um calendário inventado, torna padrão e exclui quando não tem datas', async () => {
    const app = start('/setup');
    const section = await screen.findByRole('region', { name: 'Calendários' });
    const list = within(section).getByRole('list', { name: 'Calendários' });
    expect(within(list).getByText('Gregoriano')).toBeInTheDocument();
    expect(within(list).getByText('Padrão')).toBeInTheDocument();

    await app.user.click(within(section).getByRole('button', { name: 'Novo calendário' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo calendário' });
    await app.user.type(
      within(dialog).getByRole('textbox', { name: 'Nome' }),
      'Calendário das Marés',
    );
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome do mês 1' }), 'Cheia');
    await app.user.click(within(dialog).getByRole('button', { name: 'Acrescentar mês' }));
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome do mês 2' }), 'Vazante');
    const days = within(dialog).getByRole('textbox', { name: 'Dias do mês 2' });
    await app.user.clear(days);
    await app.user.type(days, '20');
    await app.user.click(within(dialog).getByRole('button', { name: 'Acrescentar era' }));
    await app.user.type(
      within(dialog).getByRole('textbox', { name: 'Nome da era 1' }),
      'Era da Maré',
    );
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Abreviação da era 1' }), 'EM');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar calendário' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(app.callsTo('calendar_create').at(-1)?.args).toMatchObject({
      calendar: {
        name: 'Calendário das Marés',
        months: [
          { name: 'Cheia', days: 30 },
          { name: 'Vazante', days: 20 },
        ],
        eras: [
          { id: '', name: 'Era da Maré', abbreviation: 'EM', backward: false, lengthYears: null },
        ],
        weekDays: [],
        hoursPerDay: 24,
        leap: { kind: 'none' },
        startsOn: { calendarId: 'calendar-gregorian', year: 1, month: 1, day: 1 },
      },
    });
    const row = await within(list).findByText('Calendário das Marés');
    const item = row.closest('li');
    if (!item) throw new Error('linha do calendário não encontrada');
    expect(
      within(item).getByText(/2 meses · 50 dias no ano · 1 era · nenhuma data/),
    ).toBeInTheDocument();

    await app.user.click(
      within(item).getByRole('button', { name: 'Ações do calendário Calendário das Marés' }),
    );
    await app.user.click(await screen.findByRole('menuitem', { name: 'Tornar padrão' }));
    await waitFor(() => {
      expect(within(item).getByText('Padrão')).toBeInTheDocument();
    });
    // Padrão não se exclui: volta o gregoriano e então exclui.
    await app.user.click(
      within(list).getByRole('button', { name: 'Ações do calendário Gregoriano' }),
    );
    expect(await screen.findByRole('menuitem', { name: 'Tornar padrão' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Excluir' })).not.toBeInTheDocument();
    await app.user.click(screen.getByRole('menuitem', { name: 'Tornar padrão' }));
    await waitFor(() => {
      expect(within(item).queryByText('Padrão')).not.toBeInTheDocument();
    });
    await app.user.click(
      within(item).getByRole('button', { name: 'Ações do calendário Calendário das Marés' }),
    );
    await app.user.click(await screen.findByRole('menuitem', { name: 'Excluir' }));
    const confirm = await screen.findByRole('dialog', {
      name: 'Excluir o calendário “Calendário das Marés”?',
    });
    await app.user.click(within(confirm).getByRole('button', { name: 'Excluir calendário' }));
    await waitFor(() => {
      expect(within(list).queryByText('Calendário das Marés')).not.toBeInTheDocument();
    });
  });
});
