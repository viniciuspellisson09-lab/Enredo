import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();

const entities: EntitySeed[] = [{ id: 'ines', categoryId: 'category-character', name: 'Inês' }];

function start() {
  return renderApp({
    path: `/projects/${mares.id}/characters?entity=ines`,
    core: { projects: [mares], entities },
  });
}

describe('Imagem, tags, notas e arquivos da ficha', () => {
  it('escolhe a imagem principal no acervo e tira de novo', async () => {
    const app = start();
    app.sheets.library.seedAsset({ name: 'cartas.pdf', group: 'document' });
    const retrato = app.sheets.library.seedAsset({ name: 'retrato.png' });
    const sheet = await screen.findByRole('article', { name: 'Inês' });

    await app.user.click(within(sheet).getByRole('button', { name: 'Escolher imagem' }));
    const picker = await screen.findByRole('dialog', { name: 'Escolher uma imagem do acervo' });
    // Só imagens aparecem para escolher.
    expect(within(picker).queryByRole('button', { name: /cartas\.pdf/ })).not.toBeInTheDocument();
    await app.user.click(within(picker).getByRole('button', { name: /retrato\.png/ }));

    expect(await within(sheet).findByRole('img', { name: 'Imagem de Inês' })).toBeInTheDocument();
    expect(app.callsTo('entity_set_image')[0]?.args).toMatchObject({
      id: 'ines',
      assetId: retrato.id,
    });

    await app.user.click(within(sheet).getByRole('button', { name: 'Tirar imagem' }));
    expect(
      await within(sheet).findByRole('button', { name: 'Escolher imagem' }),
    ).toBeInTheDocument();
    expect(app.callsTo('entity_set_image').at(-1)?.args).toMatchObject({ assetId: null });
  });

  it('acrescenta e tira tags da ficha', async () => {
    const app = start();
    const sheet = await screen.findByRole('article', { name: 'Inês' });
    const input = within(sheet).getByRole('combobox', { name: 'Acrescentar tag' });
    await app.user.type(input, 'família{Enter}');
    await app.user.type(input, 'segredo,');
    const tags = await within(sheet).findByRole('list', { name: 'Tags de Inês' });
    await waitFor(() => {
      expect(within(tags).getAllByRole('listitem')).toHaveLength(2);
    });
    expect(app.callsTo('entity_set_tags').at(-1)?.args).toMatchObject({
      id: 'ines',
      tags: ['família', 'segredo'],
    });

    await app.user.click(within(tags).getByRole('button', { name: 'Tirar a tag família' }));
    await waitFor(() => {
      expect(app.callsTo('entity_set_tags').at(-1)?.args).toMatchObject({ tags: ['segredo'] });
    });
  });

  it('cria uma nota ligada à ficha e abre a nota', async () => {
    const app = start();
    const sheet = await screen.findByRole('article', { name: 'Inês' });
    const section = await within(sheet).findByRole('region', { name: 'Notas e arquivos' });
    expect(within(section).getByText('Nenhuma nota ligada a esta ficha.')).toBeInTheDocument();

    await app.user.click(within(section).getByRole('button', { name: 'Nova nota' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova nota sobre Inês' });
    const title = within(dialog).getByRole('textbox', { name: 'Título' });
    expect(title).toHaveValue('Inês');
    await app.user.clear(title);
    await app.user.type(title, 'Infância de Inês');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar nota' }));

    await screen.findByRole('article', { name: 'Infância de Inês' });
    expect(app.callsTo('note_create')[0]?.args).toMatchObject({
      link: { entityId: 'ines', nodeId: null },
    });
    expect(await screen.findByRole('button', { name: 'Desligar Inês' })).toBeInTheDocument();
  });

  it('liga uma nota existente e anexa um arquivo', async () => {
    const app = start();
    app.sheets.library.seedNote({ title: 'Família', category: '' });
    app.sheets.library.seedAsset({ name: 'carta.pdf', group: 'document' });
    const sheet = await screen.findByRole('article', { name: 'Inês' });
    const section = await within(sheet).findByRole('region', { name: 'Notas e arquivos' });

    await app.user.selectOptions(
      await within(section).findByRole('combobox', { name: 'Ligar uma nota existente…' }),
      'Família',
    );
    await app.user.click(within(section).getByRole('button', { name: 'Ligar' }));
    const notes = await within(section).findByRole('list', { name: 'Notas de Inês' });
    expect(notes).toHaveTextContent('Família');

    await app.user.click(within(section).getByRole('button', { name: 'Anexar arquivo' }));
    const picker = await screen.findByRole('dialog', { name: 'Escolher do acervo' });
    await app.user.click(within(picker).getByRole('button', { name: /carta\.pdf/ }));
    const files = await within(section).findByRole('list', { name: 'Arquivos de Inês' });
    expect(files).toHaveTextContent('carta.pdf');

    await app.user.click(within(section).getByRole('button', { name: 'Desligar a nota Família' }));
    expect(
      await within(section).findByText('Nenhuma nota ligada a esta ficha.'),
    ).toBeInTheDocument();
  });
});
