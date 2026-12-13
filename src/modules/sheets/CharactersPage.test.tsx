import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { commands, type CanonLabel } from '@/shared/api';
import { commandError, projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();
const path = `/projects/${mares.id}/characters`;

function start(entities: EntitySeed[] = [], failures = {}) {
  return renderApp({ path, core: { projects: [mares], entities, failures } });
}

const ines: EntitySeed = {
  id: 'ines',
  categoryId: 'category-character',
  name: 'Inês',
  aliases: ['Nena'],
  summary: 'Faroleira de Porto Velho.',
};

async function openSheet(app: ReturnType<typeof start>, name: string) {
  const list = await screen.findByRole('list', { name: 'Elenco' });
  await app.user.click(within(list).getByRole('button', { name: new RegExp(name) }));
  return screen.findByRole('article', { name });
}

describe('Personagens', () => {
  it('distingue uma exceção de campo da classificação herdada e permite voltar a herdar', async () => {
    let labels: CanonLabel[] = [];
    vi.spyOn(commands, 'canonLabels').mockResolvedValue([]);
    const save = vi
      .spyOn(commands, 'canonSet')
      .mockImplementation((_project, _entity, target, status) => {
        labels = labels.filter((item) => item.target !== target);
        if (status) labels.push({ target, status });
        return Promise.resolve(labels);
      });
    const app = start([ines]);
    const view = within(await openSheet(app, 'Inês'));
    await app.user.click(view.getByRole('button', { name: 'Cânone' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Cânone de Inês' }));
    const base = await dialog.findByRole('combobox', { name: 'Padrão da ficha' });
    expect(base).toHaveValue('unclassified');
    await app.user.selectOptions(base, 'canon');
    const field = dialog.getByRole('combobox', { name: 'Nome completo' });
    await waitFor(() => {
      expect(field).toHaveDisplayValue('Herdar · Canônico');
    });
    await app.user.selectOptions(field, 'provisional');
    expect(save).toHaveBeenLastCalledWith(
      mares.id,
      'ines',
      'field-character-full_name',
      'provisional',
    );
    await waitFor(() => {
      expect(field).toHaveValue('provisional');
    });
    await app.user.selectOptions(field, '');
    await waitFor(() => {
      expect(field).toHaveDisplayValue('Herdar · Canônico');
    });
    expect(save).toHaveBeenLastCalledWith(mares.id, 'ines', 'field-character-full_name', null);
    expect(app.callsTo('entity_set_value')).toHaveLength(0);
  });
  it('sem personagens, explica o que é a ficha e cria a primeira', async () => {
    const app = start();

    expect(await screen.findByText('Nenhum personagem ainda')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Nova ficha' }));
    await app.user.type(
      screen.getByRole('textbox', { name: 'Nome da nova ficha' }),
      '  Bento {Enter}',
    );

    const sheet = await screen.findByRole('article', { name: 'Bento' });
    expect(within(sheet).getByRole('textbox', { name: 'Nome' })).toHaveValue('Bento');
    expect(within(sheet).getByRole('heading', { name: 'Identidade' })).toBeInTheDocument();
    expect(app.callsTo('entity_create')[0]?.args).toMatchObject({
      categoryId: 'category-character',
      name: '  Bento ',
    });
    // A ficha nova fica marcada no elenco e no endereço.
    const list = screen.getByRole('list', { name: 'Elenco' });
    expect(within(list).getByRole('button', { name: /Bento/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(app.router.state.location.search).toEqual({ entity: 'entity-1' });

    // Na navegação, só Personagens fica marcado (o Manuscrito não).
    const sections = screen.getByRole('list', { name: 'Seções do projeto' });
    expect(within(sections).getByRole('link', { name: 'Personagens' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(sections).getByRole('link', { name: 'Manuscrito' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('mostra apelidos e resumo no elenco e filtra por apelido', async () => {
    const app = start([ines, { categoryId: 'category-character', name: 'Bento' }]);

    const list = await screen.findByRole('list', { name: 'Elenco' });
    expect(within(list).getByText('Nena')).toBeInTheDocument();
    expect(within(list).getByText('Faroleira de Porto Velho.')).toBeInTheDocument();
    await app.user.type(screen.getByRole('searchbox', { name: 'Filtrar fichas' }), 'nena');
    expect(within(list).queryByText('Bento')).not.toBeInTheDocument();
    expect(within(list).getByText('Inês')).toBeInTheDocument();
  });

  it('grava cada campo ao sair dele, com o tipo certo', async () => {
    const app = start([ines]);
    const sheet = await openSheet(app, 'Inês');

    const fullName = within(sheet).getByRole('textbox', { name: 'Nome completo' });
    await app.user.type(fullName, 'Inês Maria');
    await app.user.tab();
    await waitFor(() => {
      expect(app.callsTo('entity_set_value').at(-1)?.args).toMatchObject({
        id: 'ines',
        fieldId: 'field-character-full_name',
        value: 'Inês Maria',
      });
    });

    const height = within(sheet).getByRole('textbox', { name: 'Altura (cm)' });
    await app.user.type(height, 'alta');
    await app.user.tab();
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Digite um número');
    await app.user.clear(height);
    await app.user.type(height, '1,68');
    await app.user.tab();
    await waitFor(() => {
      expect(app.callsTo('entity_set_value').at(-1)?.args).toMatchObject({ value: 1.68 });
    });

    await app.user.selectOptions(
      within(sheet).getByRole('combobox', { name: 'Papel na história' }),
      'Protagonista',
    );
    await waitFor(() => {
      expect(app.callsTo('entity_set_value').at(-1)?.args).toMatchObject({
        fieldId: 'field-character-narrative_role',
        value: 'role-1',
      });
    });

    const day = within(sheet).getByRole('textbox', { name: 'Data de nascimento: Dia' });
    await app.user.type(day, '5');
    await app.user.selectOptions(
      within(sheet).getByRole('combobox', { name: 'Data de nascimento: Mês' }),
      'Março',
    );
    await app.user.type(
      within(sheet).getByRole('textbox', { name: 'Data de nascimento: Ano' }),
      '302',
    );
    // A data grava quando o foco sai do grupo inteiro (dia, mês, ano, era, hora).
    const phrases = within(sheet).getByRole('textbox', { name: 'Bordões' });
    await app.user.click(phrases);
    await waitFor(() => {
      expect(app.callsTo('entity_set_value').at(-1)?.args).toMatchObject({
        fieldId: 'field-character-birth_date',
        value: { calendarId: 'calendar-gregorian', year: 302, month: 3, day: 5 },
      });
    });

    await app.user.type(phrases, 'Que maré!{Enter}{Enter}Vai passar');
    await app.user.tab();
    await waitFor(() => {
      expect(app.callsTo('entity_set_value').at(-1)?.args).toMatchObject({
        value: ['Que maré!', 'Vai passar'],
      });
    });
  });

  it('mostra o erro do núcleo e mantém o que foi digitado', async () => {
    const app = start([ines], {
      entity_set_value: commandError('VALIDATION', 'value: has 600 characters'),
    });
    const sheet = await openSheet(app, 'Inês');

    const fullName = within(sheet).getByRole('textbox', { name: 'Nome completo' });
    await app.user.type(fullName, 'Inês Maria');
    await app.user.tab();
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Não foi possível gravar');
    expect(fullName).toHaveValue('Inês Maria');
  });

  it('liga o local de nascimento a uma cidade e leva até a ficha dela', async () => {
    const app = start([
      ines,
      { id: 'porto', categoryId: 'category-city', name: 'Porto Velho' },
      { categoryId: 'category-species', name: 'Sereia' },
    ]);
    const sheet = await openSheet(app, 'Inês');

    const birthplace = within(sheet).getByRole('combobox', { name: 'Local de nascimento' });
    // Só as categorias aceitas pelo campo aparecem.
    expect(within(birthplace).queryByRole('option', { name: 'Sereia' })).not.toBeInTheDocument();
    await app.user.selectOptions(birthplace, 'Porto Velho');
    const link = await within(sheet).findByRole('link', { name: 'Abrir Porto Velho' });
    await app.user.click(link);

    expect(await screen.findByRole('article', { name: 'Porto Velho' })).toBeInTheDocument();
    expect(app.router.state.location.pathname).toBe(`/projects/${mares.id}/world`);
    expect(app.router.state.location.search).toEqual({
      category: 'category-city',
      entity: 'porto',
    });
  });

  it('edita texto longo só ao clicar, e grava ao concluir', async () => {
    const app = start([ines]);
    const sheet = await openSheet(app, 'Inês');

    await app.user.click(within(sheet).getByRole('button', { name: 'Editar Arco' }));
    const editor = await within(sheet).findByRole('textbox', { name: 'Arco' });
    // O editor abre com o cursor dentro (o jsdom não mede cliques no texto).
    await waitFor(() => {
      expect(editor).toHaveFocus();
    });
    await app.user.keyboard('Aprende a deixar o farol.');
    await app.user.click(within(sheet).getByRole('button', { name: 'Concluir' }));
    await waitFor(() => {
      expect(app.callsTo('entity_set_value').at(-1)?.args).toMatchObject({
        fieldId: 'field-character-arc',
        value: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Aprende a deixar o farol.' }] },
          ],
        },
      });
    });
    expect(await within(sheet).findByRole('button', { name: 'Editar Arco' })).toHaveTextContent(
      'Aprende a deixar o farol.',
    );
  });

  it('oculta uma seção só nesta ficha e mostra de novo', async () => {
    const app = start([ines]);
    const sheet = await openSheet(app, 'Inês');

    const narrative = within(sheet).getByRole('region', { name: 'Narrativa' });
    await app.user.click(within(narrative).getByRole('button', { name: 'Ocultar nesta ficha' }));
    await waitFor(() => {
      expect(within(sheet).queryByRole('region', { name: 'Narrativa' })).not.toBeInTheDocument();
    });
    await app.user.click(within(sheet).getByRole('button', { name: 'Mostrar Narrativa' }));
    expect(await within(sheet).findByRole('region', { name: 'Narrativa' })).toBeInTheDocument();
  });

  it('histórico mostra o antes e o depois e volta ao valor anterior', async () => {
    const app = start([ines]);
    const sheet = await openSheet(app, 'Inês');
    const name = within(sheet).getByRole('textbox', { name: 'Nome' });
    await app.user.clear(name);
    await app.user.type(name, 'Inês Maria{Enter}');
    await screen.findByRole('article', { name: 'Inês Maria' });

    await app.user.click(within(sheet).getByRole('button', { name: 'Histórico' }));
    const dialog = await screen.findByRole('dialog', { name: 'Histórico de “Inês Maria”' });
    const items = await within(dialog).findAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Nome');
    expect(items[0]).toHaveTextContent('Antes Inês');
    expect(items[0]).toHaveTextContent('Depois Inês Maria');
    await app.user.click(
      within(dialog).getByRole('button', { name: 'Voltar Nome ao valor anterior' }),
    );
    // A ficha atrás do diálogo já mostra o nome de antes.
    expect(await screen.findByRole('article', { name: 'Inês', hidden: true })).toBeInTheDocument();
  });

  it('manda para a lixeira com aviso e deixa restaurar', async () => {
    const app = start([ines]);
    const sheet = await openSheet(app, 'Inês');

    await app.user.click(within(sheet).getByRole('button', { name: 'Ações da ficha' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'Mover para a lixeira' }));
    expect(await screen.findByText('“Inês” foi para a lixeira.')).toBeInTheDocument();
    expect(await screen.findByText('Nenhum personagem ainda')).toBeInTheDocument();

    await app.user.click(screen.getByRole('button', { name: 'Restaurar' }));
    expect(await screen.findByRole('article', { name: 'Inês' })).toBeInTheDocument();
  });

  it('duplica a ficha e abre a cópia', async () => {
    const app = start([ines]);
    const sheet = await openSheet(app, 'Inês');

    await app.user.click(within(sheet).getByRole('button', { name: 'Ações da ficha' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'Duplicar' }));
    expect(await screen.findByRole('article', { name: 'Inês (cópia)' })).toBeInTheDocument();
  });

  it('com mais de uma categoria de personagens, troca entre elas', async () => {
    const app = renderApp({
      path: `/projects/${mares.id}/setup`,
      core: { projects: [mares], entities: [ines] },
    });

    await app.user.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova categoria' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Deuses');
    await app.user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Onde aparece' }),
      'Personagens',
    );
    await app.user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Modelo das fichas' }),
      'O mesmo modelo de “Personagem”',
    );
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await app.user.click(screen.getByRole('link', { name: 'Personagens' }));
    const tabs = await screen.findByRole('navigation', { name: 'Categorias de personagens' });
    expect(within(tabs).getByRole('button', { name: 'Personagem' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(await screen.findByRole('heading', { name: 'Personagem' })).toBeInTheDocument();

    await app.user.click(within(tabs).getByRole('button', { name: 'Deuses' }));
    expect(await screen.findByRole('heading', { name: 'Deuses' })).toBeInTheDocument();
    expect(screen.getByText('Nenhum personagem ainda')).toBeInTheDocument();
    expect(app.router.state.location.search).toHaveProperty('category');
  });
});
