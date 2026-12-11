import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();
const editorPath = `/projects/${mares.id}/setup/templates/template-character`;

const ines: EntitySeed = {
  id: 'ines',
  categoryId: 'category-character',
  name: 'Inês',
  values: { 'field-character-full_name': 'Inês Maria' },
};

function start(path = editorPath, entities: EntitySeed[] = [ines]) {
  return renderApp({ path, core: { projects: [mares], entities } });
}

async function section(title: string) {
  return screen.findByRole('region', { name: title });
}

async function openSheet(app: ReturnType<typeof start>) {
  await app.user.click(screen.getByRole('link', { name: 'Personagens' }));
  const list = await screen.findByRole('list', { name: 'Elenco' });
  await app.user.click(within(list).getByRole('button', { name: /Inês/ }));
  return screen.findByRole('article', { name: 'Inês' });
}

describe('Editor de modelo', () => {
  it('mostra o modelo, quem usa e as seções na ordem', async () => {
    start();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Personagem' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Usado por Personagem · 1 ficha')).toBeInTheDocument();
    const identity = await section('Identidade');
    expect(
      within(identity).getByRole('textbox', { name: 'Rótulo do campo Nome completo' }),
    ).toHaveValue('Nome completo');
    expect(screen.getByRole('button', { name: 'Subir Identidade' })).toBeDisabled();
  });

  it('acrescenta um campo que já aparece nas fichas e grava o valor', async () => {
    const app = start();

    const identity = await section('Identidade');
    await app.user.click(
      within(identity).getByRole('button', { name: 'Novo campo em Identidade' }),
    );
    const form = within(identity).getByRole('form', { name: 'Novo campo em Identidade' });
    await app.user.type(
      within(form).getByRole('textbox', { name: 'Rótulo do novo campo' }),
      'Signo',
    );
    await app.user.click(within(form).getByRole('button', { name: 'Acrescentar campo' }));

    expect(
      await within(identity).findByRole('textbox', { name: 'Rótulo do campo Signo' }),
    ).toBeInTheDocument();
    expect(app.callsTo('field_add')[0]?.args).toMatchObject({
      sectionId: 'section-character-identity',
      field: { label: 'Signo', fieldType: 'shortText' },
    });

    const sheet = await openSheet(app);
    const sign = within(sheet).getByRole('textbox', { name: 'Signo' });
    await app.user.type(sign, 'Peixes');
    await app.user.tab();
    await waitFor(() => {
      expect(app.callsTo('entity_set_value').at(-1)?.args).toMatchObject({ value: 'Peixes' });
    });
  });

  it('cria um campo de escolha e edita as opções', async () => {
    const app = start();

    const identity = await section('Identidade');
    await app.user.click(
      within(identity).getByRole('button', { name: 'Novo campo em Identidade' }),
    );
    const form = within(identity).getByRole('form', { name: 'Novo campo em Identidade' });
    await app.user.type(
      within(form).getByRole('textbox', { name: 'Rótulo do novo campo' }),
      'Casa',
    );
    await app.user.selectOptions(
      within(form).getByRole('combobox', { name: 'Tipo do novo campo' }),
      'Escolha única',
    );
    await app.user.click(within(form).getByRole('button', { name: 'Acrescentar campo' }));

    const choices = await within(identity).findByRole('group', { name: 'Opções de Casa' });
    await app.user.click(within(choices).getByRole('button', { name: 'Acrescentar opção' }));
    const option = await within(choices).findByRole('textbox', { name: 'Opção 1 de Casa' });
    await app.user.clear(option);
    await app.user.type(option, 'Lobo{Enter}');

    await waitFor(() => {
      expect(app.callsTo('field_update').at(-1)?.args).toMatchObject({
        label: 'Casa',
        options: { choices: [{ label: 'Lobo' }] },
      });
    });
    expect(await within(choices).findByDisplayValue('Lobo')).toBeInTheDocument();
  });

  it('remove um campo depois de confirmar, e o valor vai para "Fora do modelo"', async () => {
    const app = start();

    const identity = await section('Identidade');
    await app.user.click(
      within(identity).getByRole('button', { name: 'Ações do campo Nome completo' }),
    );
    await app.user.click(await screen.findByRole('menuitem', { name: 'Remover o campo' }));
    const confirm = await screen.findByRole('dialog', {
      name: 'Remover o campo “Nome completo”?',
    });
    await app.user.click(within(confirm).getByRole('button', { name: 'Remover' }));

    await waitFor(() => {
      expect(
        within(identity).queryByRole('textbox', { name: 'Rótulo do campo Nome completo' }),
      ).not.toBeInTheDocument();
    });

    const sheet = await openSheet(app);
    const outside = await within(sheet).findByRole('region', { name: 'Fora do modelo' });
    expect(within(outside).getByText('Nome completo')).toBeInTheDocument();
    expect(within(outside).getByText('Inês Maria')).toBeInTheDocument();
  });

  it('acrescenta uma seção, oculta em todas as fichas e muda a ordem', async () => {
    const app = start();

    await app.user.type(
      await screen.findByRole('textbox', { name: 'Título da nova seção' }),
      'Magia',
    );
    await app.user.click(screen.getByRole('button', { name: 'Acrescentar seção' }));
    const magic = await section('Magia');
    expect(within(magic).getByText('Nenhum campo nesta seção.')).toBeInTheDocument();

    await app.user.click(within(magic).getByRole('button', { name: 'Ações da seção Magia' }));
    await app.user.click(
      await screen.findByRole('menuitem', { name: 'Ocultar em todas as fichas' }),
    );
    expect(await within(magic).findByText('Oculta em todas as fichas')).toBeInTheDocument();

    await app.user.click(within(magic).getByRole('button', { name: 'Subir Magia' }));
    await waitFor(() => {
      expect(app.callsTo('section_move').at(-1)?.args).toMatchObject({ index: 1 });
    });
  });
});

describe('Modelo a partir da ficha', () => {
  it('troca o modelo da ficha e guarda os valores fora do modelo', async () => {
    const app = start(`/projects/${mares.id}/characters?entity=ines`);

    const sheet = await screen.findByRole('article', { name: 'Inês' });
    await app.user.click(within(sheet).getByRole('button', { name: 'Ações da ficha' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'Trocar de modelo…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar o modelo de “Inês”' });
    await app.user.selectOptions(within(dialog).getByRole('combobox', { name: 'Modelo' }), 'Lugar');
    await app.user.click(within(dialog).getByRole('button', { name: 'Trocar de modelo' }));

    const outside = await within(sheet).findByRole('region', { name: 'Fora do modelo' });
    expect(within(outside).getByText('Inês Maria')).toBeInTheDocument();
    expect(within(sheet).getByRole('heading', { name: 'Geral' })).toBeInTheDocument();
    expect(app.callsTo('entity_change_template')[0]?.args).toMatchObject({
      id: 'ines',
      templateId: 'template-place',
    });
  });

  it('cria um modelo com as seções da ficha e abre o editor', async () => {
    const app = start(`/projects/${mares.id}/characters?entity=ines`);

    const sheet = await screen.findByRole('article', { name: 'Inês' });
    await app.user.click(within(sheet).getByRole('button', { name: 'Ações da ficha' }));
    await app.user.click(
      await screen.findByRole('menuitem', { name: 'Criar modelo a partir desta ficha…' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Modelo a partir de “Inês”' });
    const name = within(dialog).getByRole('textbox', { name: 'Nome' });
    await app.user.clear(name);
    await app.user.type(name, 'Heroína');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Heroína' })).toBeInTheDocument();
    expect(await section('Identidade')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma categoria usa este modelo')).toBeInTheDocument();
  });
});
