import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';
import { warningOf } from '@/test/fake-timeline';

const mares = projectFixture();

const entities: EntitySeed[] = [
  { id: 'ines', categoryId: 'category-character', name: 'Inês' },
  { id: 'bento', categoryId: 'category-character', name: 'Bento' },
  { id: 'naufragio', categoryId: 'category-event', name: 'O naufrágio' },
  { id: 'tempestade', categoryId: 'category-event', name: 'A tempestade' },
];

function start() {
  const app = renderApp({
    path: `/projects/${mares.id}/timeline/checks`,
    core: { projects: [mares], entities },
  });
  const timeline = app.sheets.timeline;
  timeline.handle('event_set_dates', {
    entityId: 'tempestade',
    dates: { start: { year: 1889 }, end: { year: 1880 } },
  });
  const scene = (id: string, label: string) => ({
    kind: 'node' as const,
    id,
    label,
    group: 'Marés',
    nodeKind: 'scene' as const,
    bookId: 'book-1',
  });
  timeline.extraWarnings = [
    {
      ...warningOf('sceneOutOfOrder', ['cena-2', 'cena-1']),
      scenes: [scene('cena-2', 'No cais'), scene('cena-1', '')],
    },
    {
      ...warningOf('relationshipOutOfOrder', ['rel-1', 'ponto-2']),
      relationshipId: 'rel-1',
      entity: { id: 'ines', name: 'Inês', categoryId: 'category-character' },
      otherEntity: { id: 'bento', name: 'Bento', categoryId: 'category-character' },
      event: { id: 'naufragio', name: 'O naufrágio', categoryId: 'category-event' },
      otherEvent: { id: 'tempestade', name: 'A tempestade', categoryId: 'category-event' },
    },
  ];
  return app;
}

describe('Verificação temporal', () => {
  it('separa conflitos de avisos, com o porquê e os links para conferir', async () => {
    start();
    const conflicts = await screen.findByRole('list', { name: 'Conflitos' });
    const items = within(conflicts).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    const [period, relation] = items;
    if (!period || !relation) throw new Error('faltam conflitos');
    expect(
      within(period).getByText('“A tempestade” termina antes de começar.'),
    ).toBeInTheDocument();
    expect(within(period).getByRole('link', { name: 'A tempestade' })).toHaveAttribute(
      'href',
      `/projects/${mares.id}/world?category=category-event&entity=tempestade`,
    );
    expect(
      within(relation).getByText(
        'Na relação entre Inês e Bento, o momento em “O naufrágio” está depois do momento em “A tempestade”, mas acontece antes.',
      ),
    ).toBeInTheDocument();
    expect(within(relation).getByRole('link', { name: 'Inês' })).toHaveAttribute(
      'href',
      `/projects/${mares.id}/characters?entity=ines`,
    );

    const notices = screen.getByRole('list', { name: 'Avisos' });
    expect(
      within(notices).getByText(
        '“No cais” vem depois de “sem título” no livro, mas conta algo que acontece antes.',
      ),
    ).toBeInTheDocument();
    expect(within(notices).getByRole('link', { name: 'Cena: No cais' })).toHaveAttribute(
      'href',
      `/projects/${mares.id}/books/book-1/write/cena-2`,
    );
    // A aba da verificação mostra os conflitos em aberto.
    expect(screen.getByRole('link', { name: /Verificação/ })).toHaveTextContent('2');
  });

  it('marca como intencional só com motivo e volta a avisar', async () => {
    const app = start();
    const notices = await screen.findByRole('list', { name: 'Avisos' });
    await app.user.click(within(notices).getByRole('button', { name: 'Marcar como intencional' }));

    const dialog = await screen.findByRole('dialog', { name: 'Marcar como intencional' });
    const confirm = within(dialog).getByRole('button', { name: 'Marcar' });
    expect(confirm).toBeDisabled();
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Motivo' }), 'Flashback');
    await app.user.click(confirm);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(app.callsTo('timeline_check_ignore').at(-1)?.args).toMatchObject({
      key: 'sceneOutOfOrder:cena-2:cena-1',
      reason: 'Flashback',
    });
    expect(screen.getByText('Nenhum aviso.')).toBeInTheDocument();

    const ignored = screen.getByRole('list', { name: 'Marcados como intencionais' });
    expect(within(ignored).getByText('Intencional: Flashback')).toBeInTheDocument();
    await app.user.click(within(ignored).getByRole('button', { name: 'Voltar a avisar' }));
    await waitFor(() => {
      expect(screen.queryByRole('list', { name: 'Marcados como intencionais' })).toBeNull();
    });
    expect(
      within(screen.getByRole('list', { name: 'Avisos' })).getAllByRole('listitem'),
    ).toHaveLength(1);
  });

  it('diz quando não há nada em aberto', async () => {
    renderApp({
      path: `/projects/${mares.id}/timeline/checks`,
      core: { projects: [mares], entities },
    });
    expect(
      await screen.findByText(
        'Nada em aberto: a cronologia fecha com as fichas, as cenas e as relações.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Nenhum conflito.')).toBeInTheDocument();
  });
});
