import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const mares = projectFixture();
const entities: EntitySeed[] = [
  { id: 'ines', categoryId: 'category-character', name: 'Inês', aliases: ['Nena'] },
  { id: 'bento', categoryId: 'category-character', name: 'Bento' },
  { id: 'porto', categoryId: 'category-city', name: 'Porto Velho' },
];

function start(nodeId = 'estacao') {
  return renderApp({
    path: `/projects/${mares.id}/books/livro-mares/write/${nodeId}`,
    core: {
      projects: [mares],
      books: [maresBook({ estacao: 'Nena desceu do trem em Porto Velho. Ninguém a esperava.' })],
      entities,
    },
  });
}

async function openPanel(app: ReturnType<typeof start>, name = 'Nesta cena') {
  await app.user.click(await screen.findByRole('button', { name: 'Fichas' }));
  return screen.findByRole('complementary', { name });
}

describe('Painel "Nesta cena"', () => {
  it('sugere as fichas citadas no texto e só liga quando o autor pede', async () => {
    const app = start();
    const panel = await openPanel(app);

    expect(await within(panel).findByText('Nenhuma ficha ligada a esta cena.')).toBeVisible();
    const suggested = within(panel).getByRole('list', { name: 'Citadas no texto' });
    // O apelido "Nena" basta para sugerir Inês; Bento não aparece no texto.
    expect(
      within(suggested)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([expect.stringContaining('Inês'), expect.stringContaining('Porto Velho')]);
    expect(app.callsTo('scene_link')).toHaveLength(0);

    await app.user.click(within(panel).getByRole('button', { name: 'Ligar Inês' }));
    const linked = await within(panel).findByRole('list', { name: 'Ligadas' });
    expect(within(linked).getByRole('link', { name: 'Inês' })).toBeVisible();
    expect(app.callsTo('scene_link')[0]?.args).toMatchObject({
      nodeId: 'estacao',
      entityId: 'ines',
    });
    expect(screen.getByRole('button', { name: '1 ficha' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(panel).queryByRole('button', { name: 'Ligar Inês' })).toBeNull();
  });

  it('liga qualquer ficha pela lista e desliga com o botão da linha', async () => {
    const app = start();
    const panel = await openPanel(app);
    const picker = await within(panel).findByRole('combobox', { name: 'Ligar outra ficha…' });
    await app.user.selectOptions(picker, 'bento');
    await app.user.click(within(panel).getByRole('button', { name: 'Ligar a ficha escolhida' }));
    const linked = await within(panel).findByRole('list', { name: 'Ligadas' });
    expect(within(linked).getByRole('link', { name: 'Bento' })).toBeVisible();

    await app.user.click(within(panel).getByRole('button', { name: 'Desligar Bento' }));
    expect(await within(panel).findByText('Nenhuma ficha ligada a esta cena.')).toBeVisible();
    expect(app.callsTo('scene_unlink')[0]?.args).toMatchObject({
      nodeId: 'estacao',
      entityId: 'bento',
    });
  });

  it('num capítulo sem cenas o painel fala do capítulo', async () => {
    const app = start('prologo');
    const panel = await openPanel(app, 'Neste capítulo');
    expect(await within(panel).findByText('Nenhuma ficha ligada a este capítulo.')).toBeVisible();
    await app.user.click(within(panel).getByRole('button', { name: 'Fechar o painel de fichas' }));
    await waitFor(() => {
      expect(screen.queryByRole('complementary', { name: 'Neste capítulo' })).toBeNull();
    });
  });
});
