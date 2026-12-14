import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();

const ines: EntitySeed = { id: 'ines', categoryId: 'category-character', name: 'Inês' };

const entities: EntitySeed[] = [
  ines,
  { id: 'bento', categoryId: 'category-character', name: 'Bento' },
  { id: 'porto', categoryId: 'category-city', name: 'Porto Velho' },
  { id: 'naufragio', categoryId: 'category-event', name: 'O naufrágio' },
  { id: 'festa', categoryId: 'category-event', name: 'A festa do farol' },
];

function start(entity = 'ines') {
  return renderApp({
    path: `/projects/${mares.id}/characters?entity=${entity}`,
    core: { projects: [mares], entities },
  });
}

type App = ReturnType<typeof start>;

async function relationsOf(name: string) {
  const sheet = await screen.findByRole('article', { name });
  return within(sheet).findByRole('region', { name: /^Relações/ });
}

async function relate(app: App, name: string, kind: string, other: string, state = '') {
  const section = await relationsOf(name);
  await app.user.click(within(section).getByRole('button', { name: 'Nova relação' }));
  const dialog = await screen.findByRole('dialog', { name: 'Nova relação' });
  await app.user.selectOptions(within(dialog).getByRole('combobox', { name: 'Relação' }), kind);
  await app.user.selectOptions(within(dialog).getByRole('combobox', { name: 'Com' }), other);
  if (state)
    await app.user.type(within(dialog).getByRole('textbox', { name: /Estado atual/ }), state);
  await app.user.click(within(dialog).getByRole('button', { name: 'Criar relação' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
}

async function rowWith(name: string, other: string) {
  const list = await screen.findByRole('list', { name: `Relações de ${name}` });
  const row = within(list)
    .getAllByRole('listitem')
    .find((item) => within(item).queryByRole('link', { name: other }) !== null);
  if (!row) throw new Error(`relação com ${other} não encontrada`);
  return row;
}

async function openDetails(app: App, name: string, other: string) {
  const row = await rowWith(name, other);
  await app.user.click(
    within(row).getByRole('button', { name: `Detalhes da relação com ${other}` }),
  );
  return row;
}

describe('Relações da ficha', () => {
  it('cria uma relação com direção e a mostra lida de cada lado', async () => {
    const app = start();

    const section = await relationsOf('Inês');
    expect(await within(section).findByText(/Nenhuma relação ainda\./)).toBeInTheDocument();
    await app.user.click(within(section).getByRole('button', { name: 'Nova relação' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova relação' });
    await app.user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Relação' }),
      'Mentoria: orienta',
    );
    await app.user.selectOptions(within(dialog).getByRole('combobox', { name: 'Com' }), 'Bento');
    expect(within(dialog).getByText('Inês orienta Bento.')).toBeInTheDocument();
    await app.user.selectOptions(
      within(dialog).getByRole('combobox', { name: /Intensidade/ }),
      '4',
    );
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar relação' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(app.callsTo('relationship_create')[0]?.args).toMatchObject({
      entityId: 'ines',
      relationship: {
        typeId: 'relationship-type-mentorship',
        sourceId: 'ines',
        targetId: 'bento',
        intensity: 4,
      },
    });
    const row = await rowWith('Inês', 'Bento');
    expect(row).toHaveTextContent('orienta Bento');
    expect(within(row).getByRole('img', { name: 'Intensidade 4 de 5' })).toBeInTheDocument();

    // Do outro lado, a mesma relação se lê ao contrário.
    await app.user.click(within(row).getByRole('link', { name: 'Bento' }));
    expect(await screen.findByRole('article', { name: 'Bento' })).toBeInTheDocument();
    expect(await rowWith('Bento', 'Inês')).toHaveTextContent('aprende com Inês');
  });

  it('relaciona a partir do lado de chegada e leva à ficha do Mundo', async () => {
    const app = start();

    await relate(app, 'Inês', 'Nasceu em: nasceu em', 'Porto Velho');
    const row = await rowWith('Inês', 'Porto Velho');
    expect(row).toHaveTextContent('nasceu em Porto Velho');

    await app.user.click(within(row).getByRole('link', { name: 'Porto Velho' }));
    await waitFor(() => {
      expect(app.router.state.location.pathname).toBe(`/projects/${mares.id}/world`);
    });
    expect(app.router.state.location.search).toEqual({
      category: 'category-city',
      entity: 'porto',
    });
    expect(await rowWith('Porto Velho', 'Inês')).toHaveTextContent(
      'é o lugar de nascimento de Inês',
    );

    // Escolher o sentido de volta grava a outra ficha como origem.
    await relate(app, 'Porto Velho', 'Nasceu em: é o lugar de nascimento de', 'Bento');
    expect(app.callsTo('relationship_create')[1]?.args).toMatchObject({
      entityId: 'porto',
      relationship: { sourceId: 'bento', targetId: 'porto' },
    });
  });

  it('grava estado, intensidade e textos da relação', async () => {
    const app = start();
    await relate(app, 'Inês', 'Amizade: tem amizade com', 'Bento', 'firme');

    const row = await openDetails(app, 'Inês', 'Bento');
    expect(within(row).getByText('firme')).toBeInTheDocument();
    const state = within(row).getByRole('textbox', { name: 'Estado atual' });
    await app.user.clear(state);
    await app.user.type(state, 'estremecida{Enter}');
    await waitFor(() => {
      expect(app.callsTo('relationship_update')).toHaveLength(1);
    });
    expect(app.callsTo('relationship_update')[0]?.args).toMatchObject({
      entityId: 'ines',
      details: { state: 'estremecida', intensity: null },
    });

    await app.user.selectOptions(
      within(row).getByRole('combobox', { name: 'Intensidade' }),
      'Intensidade 2 de 5',
    );
    await app.user.type(
      within(row).getByRole('textbox', { name: 'História da relação' }),
      'Cresceram juntos no cais.',
    );
    await app.user.tab();
    await waitFor(() => {
      expect(app.callsTo('relationship_update')).toHaveLength(3);
    });
    expect(app.callsTo('relationship_update')[2]?.args).toMatchObject({
      details: { state: 'estremecida', intensity: 2, history: 'Cresceram juntos no cais.' },
    });
    expect(within(row).getByRole('img', { name: 'Intensidade 2 de 5' })).toBeInTheDocument();
  });

  it('acrescenta, ancora, reordena e tira momentos da evolução', async () => {
    const app = start();
    await relate(app, 'Inês', 'Rivalidade: rivaliza com', 'Bento');
    const row = await openDetails(app, 'Inês', 'Bento');

    expect(within(row).getByText(/Nenhum momento ainda\./)).toBeInTheDocument();
    await app.user.click(within(row).getByRole('button', { name: 'Acrescentar momento' }));
    await app.user.click(await within(row).findByRole('button', { name: 'Acrescentar momento' }));
    const points = await within(row).findByRole('list', { name: 'Evolução' });
    await waitFor(() => {
      expect(within(points).getAllByRole('listitem')).toHaveLength(2);
    });

    // Os acontecimentos do Mundo servem de marco.
    await app.user.selectOptions(
      within(points).getByRole('combobox', { name: 'Marco do momento 1' }),
      'O naufrágio',
    );
    await waitFor(() => {
      expect(app.callsTo('relationship_point_update')).toHaveLength(1);
    });
    expect(app.callsTo('relationship_point_update')[0]?.args).toMatchObject({
      entityId: 'ines',
      point: { eventId: 'naufragio', nodeId: null },
    });
    await app.user.type(
      within(points).getByRole('textbox', { name: 'Estado no momento 2' }),
      'rompida{Enter}',
    );
    await waitFor(() => {
      expect(app.callsTo('relationship_point_update')).toHaveLength(2);
    });

    await app.user.click(within(points).getByRole('button', { name: 'Subir o momento 2' }));
    await waitFor(() => {
      expect(within(points).getByRole('textbox', { name: 'Estado no momento 1' })).toHaveValue(
        'rompida',
      );
    });
    expect(within(points).getByRole('combobox', { name: 'Marco do momento 2' })).toHaveValue(
      'event:naufragio',
    );
    expect(within(points).getByRole('button', { name: 'Subir o momento 1' })).toBeDisabled();
    expect(within(points).getByRole('button', { name: 'Descer o momento 2' })).toBeDisabled();

    await app.user.click(within(points).getByRole('button', { name: 'Tirar o momento 1' }));
    await waitFor(() => {
      expect(within(points).getAllByRole('listitem')).toHaveLength(1);
    });
    expect(within(points).getByRole('combobox', { name: 'Marco do momento 1' })).toHaveValue(
      'event:naufragio',
    );
  });

  it('filtra as relações por tipo quando há mais de um', async () => {
    const app = start();
    await relate(app, 'Inês', 'Amizade: tem amizade com', 'Bento');

    const section = await relationsOf('Inês');
    expect(
      within(section).queryByRole('combobox', { name: 'Filtrar relações por tipo' }),
    ).not.toBeInTheDocument();
    await relate(app, 'Inês', 'Nasceu em: nasceu em', 'Porto Velho');

    const filter = await within(section).findByRole('combobox', {
      name: 'Filtrar relações por tipo',
    });
    expect(
      within(filter)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Todos os tipos', 'Amizade', 'Nasceu em']);
    await app.user.selectOptions(filter, 'Nasceu em');
    const list = screen.getByRole('list', { name: 'Relações de Inês' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByRole('link', { name: 'Porto Velho' })).toBeInTheDocument();
    await app.user.selectOptions(filter, 'Todos os tipos');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });

  it('exclui a relação depois de confirmar, e as duas fichas continuam', async () => {
    const app = start();
    await relate(app, 'Inês', 'Familiar: tem laço familiar com', 'Bento');
    const row = await openDetails(app, 'Inês', 'Bento');

    await app.user.click(within(row).getByRole('button', { name: 'Excluir relação' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Excluir a relação com “Bento”?',
    });
    await app.user.click(within(dialog).getByRole('button', { name: 'Excluir relação' }));

    const section = await relationsOf('Inês');
    expect(await within(section).findByText(/Nenhuma relação ainda\./)).toBeInTheDocument();
    expect(app.callsTo('relationship_delete')).toHaveLength(1);
    const cast = screen.getByRole('list', { name: 'Elenco' });
    expect(within(cast).getByRole('button', { name: /Bento/ })).toBeInTheDocument();
  });

  it('sem outra ficha, explica que é preciso criar uma antes', async () => {
    const app = renderApp({
      path: `/projects/${mares.id}/characters?entity=ines`,
      core: { projects: [mares], entities: [ines] },
    });

    const section = await relationsOf('Inês');
    await app.user.click(within(section).getByRole('button', { name: 'Nova relação' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova relação' });
    expect(within(dialog).getByText('Crie outra ficha antes de relacionar.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Criar relação' })).toBeNull();
  });
});
