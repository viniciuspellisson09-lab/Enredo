import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();
const path = `/projects/${mares.id}/setup`;

function start(entities: EntitySeed[] = []) {
  return renderApp({ path, core: { projects: [mares], entities } });
}

async function categoryRow(group: 'Personagens' | 'Mundo', name: string) {
  const list = await screen.findByRole('list', { name: group });
  const row = within(list)
    .getAllByRole('listitem')
    .find((item) => within(item).queryByText(name, { selector: 'span' }) !== null);
  if (!row) throw new Error(`categoria ${name} não encontrada`);
  return row;
}

async function openMenu(app: ReturnType<typeof start>, scope: HTMLElement, name: string) {
  await app.user.click(within(scope).getByRole('button', { name: `Ações de ${name}` }));
  return screen.findByRole('menu');
}

describe('Ajustes do projeto', () => {
  it('lista as categorias por parte, com modelo e fichas, e marca a seção na navegação', async () => {
    start([{ categoryId: 'category-character', name: 'Inês' }]);

    expect(await screen.findByRole('heading', { name: 'Ajustes do projeto' })).toBeInTheDocument();
    const person = await categoryRow('Personagens', 'Personagem');
    expect(within(person).getByText('Modelo “Personagem” · 1 ficha')).toBeInTheDocument();
    const city = await categoryRow('Mundo', 'Cidade');
    expect(within(city).getByText('Modelo “Cidade” · nenhuma ficha')).toBeInTheDocument();

    const sections = screen.getByRole('list', { name: 'Seções do projeto' });
    expect(within(sections).getByRole('link', { name: 'Ajustes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(sections).getByRole('link', { name: 'Manuscrito' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('cria uma categoria do Mundo com modelo próprio, e ela aparece no atlas', async () => {
    const app = start();

    await app.user.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova categoria' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), '  Navios ');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));

    // O editor do modelo novo abre logo, para acrescentar seções e campos.
    expect(await screen.findByRole('heading', { level: 1, name: 'Navios' })).toBeInTheDocument();
    expect(app.callsTo('category_create')[0]?.args).toMatchObject({
      category: { name: '  Navios ', group: 'world', templateId: null, copyTemplate: false },
    });
    await app.user.click(screen.getByRole('link', { name: 'Ajustes do projeto' }));
    const row = await categoryRow('Mundo', 'Navios');
    expect(within(row).getByText('Modelo “Navios” · nenhuma ficha')).toBeInTheDocument();
    // O modelo novo também entra na lista de modelos.
    const templates = screen.getByRole('list', { name: 'Modelos' });
    expect(within(templates).getByRole('link', { name: 'Navios' })).toBeInTheDocument();

    await app.user.click(screen.getByRole('link', { name: 'Mundo' }));
    const index = await screen.findByRole('navigation', { name: 'Categorias do mundo' });
    expect(within(index).getByRole('button', { name: /Navios/ })).toBeInTheDocument();
  });

  it('cria uma categoria com uma cópia própria de outro modelo', async () => {
    const app = start();

    await app.user.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova categoria' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Deuses');
    await app.user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Onde aparece' }),
      'Personagens',
    );
    await app.user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Modelo das fichas' }),
      'Cópia de “Personagem”',
    );
    expect(dialog).toHaveTextContent('A categoria ganha um modelo só dela.');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Deuses' })).toBeInTheDocument();
    expect(app.callsTo('category_create')[0]?.args).toMatchObject({
      category: { templateId: 'template-character', copyTemplate: true },
    });
    expect(screen.getByRole('textbox', { name: /Título da seção Identidade/ })).toBeInTheDocument();
  });

  it('cria uma categoria que divide o modelo, sem abrir o editor', async () => {
    const app = start();

    await app.user.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova categoria' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Heróis');
    await app.user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Modelo das fichas' }),
      'O mesmo modelo de “Personagem”',
    );
    expect(dialog).toHaveTextContent('As duas categorias dividem o modelo');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));

    const row = await categoryRow('Mundo', 'Heróis');
    expect(within(row).getByText('Modelo “Personagem” · nenhuma ficha')).toBeInTheDocument();
    expect(app.callsTo('category_create')[0]?.args).toMatchObject({
      category: { templateId: 'template-character', copyTemplate: false },
    });
  });

  it('oculta a categoria de personagens e mostra o caminho de volta', async () => {
    const app = start();

    const row = await categoryRow('Personagens', 'Personagem');
    const menu = await openMenu(app, row, 'Personagem');
    await app.user.click(within(menu).getByRole('menuitem', { name: 'Ocultar' }));
    await waitFor(async () => {
      expect(
        within(await categoryRow('Personagens', 'Personagem')).getByText('Oculta'),
      ).toBeInTheDocument();
    });
    expect(app.callsTo('category_set_hidden')[0]?.args).toMatchObject({
      id: 'category-character',
      hidden: true,
    });

    await app.user.click(screen.getByRole('link', { name: 'Personagens' }));
    expect(await screen.findByText('Nenhuma categoria visível')).toBeInTheDocument();
    await app.user.click(screen.getByRole('link', { name: 'Organizar categorias e modelos' }));
    expect(await screen.findByRole('heading', { name: 'Ajustes do projeto' })).toBeInTheDocument();
  });

  it('muda a ordem e só oferece excluir nas categorias do autor', async () => {
    const app = start();

    const place = await categoryRow('Mundo', 'Lugar');
    expect(within(place).getByRole('button', { name: 'Subir Lugar' })).toBeDisabled();
    await app.user.click(within(place).getByRole('button', { name: 'Descer Lugar' }));
    expect(app.callsTo('category_move')[0]?.args).toMatchObject({
      id: 'category-place',
      index: 1,
    });
    await waitFor(() => {
      const names = within(screen.getByRole('list', { name: 'Mundo' }))
        .getAllByRole('listitem')
        .map((item) => item.getAttribute('data-category-id'));
      expect(names.slice(0, 2)).toEqual(['category-city', 'category-place']);
    });

    const menu = await openMenu(app, await categoryRow('Mundo', 'Cidade'), 'Cidade');
    expect(within(menu).queryByRole('menuitem', { name: 'Excluir' })).not.toBeInTheDocument();
  });

  it('exclui uma categoria vazia criada pelo autor, depois de confirmar', async () => {
    const app = start();

    await app.user.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova categoria' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Navios');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));
    await screen.findByRole('heading', { level: 1, name: 'Navios' });
    await app.user.click(screen.getByRole('link', { name: 'Ajustes do projeto' }));
    const row = await categoryRow('Mundo', 'Navios');

    const menu = await openMenu(app, row, 'Navios');
    await app.user.click(within(menu).getByRole('menuitem', { name: 'Excluir' }));
    const confirm = await screen.findByRole('dialog', { name: 'Excluir a categoria?' });
    await app.user.click(within(confirm).getByRole('button', { name: 'Excluir categoria' }));

    await waitFor(() => {
      expect(
        within(screen.getByRole('list', { name: 'Mundo' })).queryByText('Navios'),
      ).not.toBeInTheDocument();
    });
    expect(app.callsTo('category_delete')).toHaveLength(1);
  });

  it('duplica um modelo e abre o editor pelo nome', async () => {
    const app = start();

    const templates = await screen.findByRole('list', { name: 'Modelos' });
    const row = templates.querySelector<HTMLElement>('[data-template-id="template-character"]');
    if (!row) throw new Error('modelo Personagem não encontrado');
    const menu = await openMenu(app, row, 'Personagem');
    await app.user.click(within(menu).getByRole('menuitem', { name: 'Duplicar' }));
    expect(
      await within(templates).findByRole('link', { name: 'Personagem (cópia)' }),
    ).toBeInTheDocument();
    expect(app.callsTo('template_create')[0]?.args).toMatchObject({
      name: 'Personagem (cópia)',
      copyFrom: 'template-character',
    });

    await app.user.click(within(templates).getByRole('link', { name: 'Personagem (cópia)' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Personagem (cópia)' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Identidade' })).toBeInTheDocument();
  });

  it('lista os tipos de relação prontos, com a leitura de cada lado', async () => {
    start();

    const list = await screen.findByRole('list', { name: 'Tipos de relação' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(14);
    const mentorship = list.querySelector<HTMLElement>(
      '[data-relationship-type-id="relationship-type-mentorship"]',
    );
    if (!mentorship) throw new Error('tipo Mentoria não encontrado');
    expect(
      within(mentorship).getByText('“orienta” · “aprende com” · nenhuma relação'),
    ).toBeInTheDocument();
    const friendship = list.querySelector<HTMLElement>(
      '[data-relationship-type-id="relationship-type-friendship"]',
    );
    if (!friendship) throw new Error('tipo Amizade não encontrado');
    expect(
      within(friendship).getByText('“tem amizade com”, igual dos dois lados · nenhuma relação'),
    ).toBeInTheDocument();
  });

  it('cria, edita, oculta e exclui um tipo de relação do autor', async () => {
    const app = start();

    await app.user.click(await screen.findByRole('button', { name: 'Novo tipo' }));
    let dialog = await screen.findByRole('dialog', { name: 'Novo tipo de relação' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Dívida');
    await app.user.click(
      within(dialog).getByRole('checkbox', { name: /Lê-se diferente de cada lado/ }),
    );
    await app.user.type(
      within(dialog).getByRole('textbox', { name: 'Como se lê a partir da primeira ficha' }),
      'deve a',
    );
    await app.user.type(
      within(dialog).getByRole('textbox', { name: 'Como se lê a partir da segunda ficha' }),
      'cobra de',
    );
    expect(within(dialog).getByText('A deve a B · B cobra de A')).toBeInTheDocument();
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(app.callsTo('relationship_type_create')[0]?.args).toMatchObject({
      relationshipType: {
        name: 'Dívida',
        directed: true,
        forwardLabel: 'deve a',
        reverseLabel: 'cobra de',
      },
    });

    const list = screen.getByRole('list', { name: 'Tipos de relação' });
    const row = () => {
      const found = within(list)
        .getAllByRole('listitem')
        .find((item) => within(item).queryByText('Dívida') !== null);
      if (!found) throw new Error('tipo Dívida não encontrado');
      return found;
    };
    await waitFor(() => {
      expect(row()).toHaveTextContent('“deve a” · “cobra de”');
    });

    // Editar troca nomes e leituras, mas não a direção.
    let menu = await openMenu(app, row(), 'Dívida');
    await app.user.click(within(menu).getByRole('menuitem', { name: 'Editar…' }));
    dialog = await screen.findByRole('dialog', { name: 'Editar “Dívida”' });
    expect(
      within(dialog).getByRole('checkbox', { name: /Lê-se diferente de cada lado/ }),
    ).toBeDisabled();
    const reverse = within(dialog).getByRole('textbox', {
      name: 'Como se lê a partir da segunda ficha',
    });
    await app.user.clear(reverse);
    await app.user.type(reverse, 'é credor de');
    await app.user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(row()).toHaveTextContent('“deve a” · “é credor de”');
    });

    menu = await openMenu(app, row(), 'Dívida');
    await app.user.click(within(menu).getByRole('menuitem', { name: 'Ocultar' }));
    await waitFor(() => {
      expect(within(row()).getByText('Oculta')).toBeInTheDocument();
    });

    menu = await openMenu(app, row(), 'Dívida');
    await app.user.click(within(menu).getByRole('menuitem', { name: 'Excluir' }));
    const confirm = await screen.findByRole('dialog', { name: 'Excluir o tipo “Dívida”?' });
    await app.user.click(within(confirm).getByRole('button', { name: 'Excluir tipo' }));
    await waitFor(() => {
      expect(within(list).queryByText('Dívida')).not.toBeInTheDocument();
    });
    expect(app.callsTo('relationship_type_delete')).toHaveLength(1);
  });

  it('não oferece excluir os tipos prontos', async () => {
    const app = start();

    const list = await screen.findByRole('list', { name: 'Tipos de relação' });
    const family = list.querySelector<HTMLElement>(
      '[data-relationship-type-id="relationship-type-family"]',
    );
    if (!family) throw new Error('tipo Familiar não encontrado');
    const menu = await openMenu(app, family, 'Familiar');
    expect(within(menu).getByRole('menuitem', { name: 'Ocultar' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'Excluir' })).not.toBeInTheDocument();
  });
});
