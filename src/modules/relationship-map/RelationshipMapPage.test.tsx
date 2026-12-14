import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();

const entities: EntitySeed[] = [
  { id: 'ines', categoryId: 'category-character', name: 'Inês' },
  { id: 'bento', categoryId: 'category-character', name: 'Bento' },
  { id: 'dora', categoryId: 'category-character', name: 'Dora' },
  { id: 'porto', categoryId: 'category-city', name: 'Porto Velho' },
  { id: 'sozinho', categoryId: 'category-character', name: 'Ulisses' },
];

const details = (state = '', intensity: number | null = null) => ({
  description: '',
  history: '',
  state,
  intensity,
});

function start(path = '/world/map') {
  const app = renderApp({
    path: `/projects/${mares.id}${path}`,
    core: { projects: [mares], entities },
  });
  app.sheets.nodeAnchors = [
    {
      kind: 'node',
      id: 'cap-1',
      label: 'A chegada',
      group: 'Marés',
      nodeKind: 'chapter',
      bookId: 'b',
    },
    {
      kind: 'node',
      id: 'cena-1',
      label: 'No cais',
      group: 'Marés',
      nodeKind: 'scene',
      bookId: 'b',
    },
    {
      kind: 'node',
      id: 'cap-2',
      label: 'A tempestade',
      group: 'Marés',
      nodeKind: 'chapter',
      bookId: 'b',
    },
  ];
  const point = (nodeId: string, state: string) => ({
    id: `p-${nodeId}-${state}`,
    details: { eventId: null, nodeId, state, intensity: null, note: '' },
  });
  app.sheets.relationships.push(
    {
      id: 'r1',
      typeId: 'relationship-type-mentorship',
      sourceId: 'ines',
      targetId: 'bento',
      details: details('confiança', 4),
      points: [point('cena-1', 'desconfiança'), point('cap-2', 'confiança')],
      updatedAt: '2026-12-12T12:00:00.000Z',
    },
    {
      id: 'r2',
      typeId: 'relationship-type-friendship',
      sourceId: 'bento',
      targetId: 'dora',
      details: details(),
      points: [],
      updatedAt: '2026-12-12T12:00:00.000Z',
    },
    {
      id: 'r3',
      typeId: 'relationship-type-born_in',
      sourceId: 'dora',
      targetId: 'porto',
      details: details(),
      points: [point('cap-2', 'saudade')],
      updatedAt: '2026-12-12T12:00:00.000Z',
    },
  );
  return app;
}

function nodeList() {
  return screen.findByRole('list', { name: /^Fichas no mapa/ });
}

async function namesInList() {
  const list = await nodeList();
  return within(list)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

describe('Mapa de relações', () => {
  it('mostra o mapa geral com a lista equivalente e as fichas sem relação de fora', async () => {
    start();

    expect(
      await screen.findByRole('img', { name: /Mapa com 4 fichas e 3 relações/ }),
    ).toBeVisible();
    expect(await namesInList()).toEqual(['Bento', 'Dora', 'Inês', 'Porto Velho']);
    expect(screen.getByText('1 ficha sem relação fica de fora.')).toBeInTheDocument();
  });

  it('centra numa ficha, limita a distância e mostra as ligações da escolhida', async () => {
    const app = start('/world/map?center=ines');

    expect(await namesInList()).toEqual(['Inês', 'Bento', 'Dora']);
    const connections = await screen.findByRole('list', { name: 'Ligações de Inês' });
    expect(within(connections).getByText(/orienta/)).toBeInTheDocument();
    expect(within(connections).getByText(/confiança · 4\/5/)).toBeInTheDocument();

    await app.user.click(screen.getByRole('radio', { name: 'Só as ligações diretas' }));
    await waitFor(async () => {
      expect(await namesInList()).toEqual(['Inês', 'Bento']);
    });

    // Ir para outra ficha pela lista de ligações leva o foco à lista.
    await app.user.click(
      within(connections).getByRole('button', { name: 'Ir para Bento no mapa' }),
    );
    expect(await screen.findByRole('list', { name: 'Ligações de Bento' })).toBeInTheDocument();
    expect(within(await nodeList()).getByRole('link', { name: 'Bento' })).toHaveFocus();
  });

  it('foco na lista escolhe a ficha e Enter abre a ficha', async () => {
    const app = start();

    const list = await nodeList();
    within(list).getByRole('link', { name: 'Dora' }).focus();
    expect(await screen.findByRole('list', { name: 'Ligações de Dora' })).toBeInTheDocument();
    await app.user.keyboard('{Enter}');
    expect(await screen.findByRole('article', { name: 'Dora' })).toBeInTheDocument();
    expect(app.router.state.location.pathname).toBe(`/projects/${mares.id}/characters`);
  });

  it('filtra por categoria e por tipo de relação', async () => {
    const app = start();
    await nodeList();

    const categories = screen.getByRole('group', { name: /Categorias/ });
    await app.user.click(within(categories).getByRole('checkbox', { name: 'Personagem' }));
    // Sem personagens, Porto Velho fica sem relação e o mapa fica vazio.
    expect(
      await screen.findByText('Nenhuma relação para mostrar com estes filtros.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /^Fichas no mapa/ })).not.toBeInTheDocument();
    expect(screen.getByText('1 ficha sem relação fica de fora.')).toBeInTheDocument();
    await app.user.click(within(categories).getByRole('checkbox', { name: 'Personagem' }));

    const types = screen.getByRole('group', { name: /Tipos de relação/ });
    await app.user.click(within(types).getByRole('checkbox', { name: 'Amizade' }));
    await waitFor(async () => {
      expect(await namesInList()).toEqual(['Bento', 'Dora', 'Inês', 'Porto Velho']);
    });
    expect(await screen.findByRole('img', { name: /2 relações/ })).toBeInTheDocument();
  });

  it('mostra as relações como estavam até um capítulo', async () => {
    const app = start('/world/map?center=ines');
    await nodeList();

    await app.user.selectOptions(
      screen.getByRole('combobox', { name: 'Como estavam até' }),
      'A chegada',
    );
    const connections = await screen.findByRole('list', { name: 'Ligações de Inês' });
    await waitFor(() => {
      expect(within(connections).getByText(/desconfiança · 4\/5/)).toBeInTheDocument();
    });
    // Dora nasce em Porto Velho só no capítulo 2: a relação ainda não começou.
    expect(
      await screen.findByText('1 relação ainda não começou neste ponto do livro.'),
    ).toBeInTheDocument();
    expect(await namesInList()).toEqual(['Inês', 'Bento', 'Dora']);
  });

  it('procura uma ficha pelo nome sem acento', async () => {
    const app = start();
    await nodeList();

    await app.user.type(screen.getByRole('searchbox', { name: 'Procurar no mapa' }), 'ines{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('1 ficha encontrada.');
    expect(await screen.findByRole('list', { name: 'Ligações de Inês' })).toBeInTheDocument();
  });

  it('salva o mapa com os filtros e a ficha fixada, renomeia e apaga', async () => {
    const app = start('/world/map?center=bento');
    await nodeList();

    await app.user.click(await screen.findByRole('button', { name: 'Fixar onde está' }));
    expect(screen.getByRole('button', { name: 'Soltar' })).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Salvar este mapa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Salvar o mapa' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome do mapa' }), 'Família');
    await app.user.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(app.router.state.location.search).toEqual({ map: 'map-1' });
    });
    const [stored] = app.sheets.map.maps;
    expect(stored?.query.centerId).toBe('bento');
    expect(stored?.pins.map((pin) => pin.entityId)).toEqual(['bento']);
    expect(await screen.findByRole('combobox', { name: 'Mapa' })).toHaveDisplayValue('Família');

    // Num mapa salvo, cada mudança grava na hora.
    await app.user.click(await screen.findByRole('button', { name: 'Soltar' }));
    await waitFor(() => {
      expect(app.sheets.map.maps[0]?.pins).toEqual([]);
    });
    await app.user.click(screen.getByRole('radio', { name: 'Só as ligações diretas' }));
    await waitFor(() => {
      expect(app.sheets.map.maps[0]?.query.distance).toBe(1);
    });

    await app.user.click(screen.getByRole('button', { name: 'Renomear' }));
    const rename = await screen.findByRole('dialog', { name: 'Renomear o mapa' });
    const name = within(rename).getByRole('textbox', { name: 'Nome do mapa' });
    await app.user.clear(name);
    await app.user.type(name, 'Os Lobos');
    await app.user.click(within(rename).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('combobox', { name: 'Mapa' })).toHaveDisplayValue('Os Lobos');

    await app.user.click(screen.getByRole('button', { name: 'Apagar o mapa' }));
    const confirm = await screen.findByRole('dialog', { name: /Apagar o mapa “Os Lobos”/ });
    await app.user.click(within(confirm).getByRole('button', { name: 'Apagar o mapa' }));
    await waitFor(() => {
      expect(app.sheets.map.maps).toEqual([]);
    });
    expect(await screen.findByRole('combobox', { name: 'Mapa' })).toHaveDisplayValue(
      'Mapa sem nome (não salvo)',
    );
  });

  it('abre a partir do Mundo e da seção de relações da ficha', async () => {
    const app = start('/characters?entity=dora');

    const sheet = await screen.findByRole('article', { name: 'Dora' });
    const section = await within(sheet).findByRole('region', { name: /^Relações/ });
    await app.user.click(await within(section).findByRole('link', { name: 'Ver no mapa' }));
    expect(await namesInList()).toEqual(['Dora', 'Bento', 'Porto Velho', 'Inês']);
  });
});
