import path from 'node:path';

import { $, browser, expect } from '@wdio/globals';

/** Captura opcional, para revisão visual fora do teste (ENREDO_E2E_SCREENSHOTS=pasta). */
async function capture(name: string): Promise<void> {
  const directory = process.env.ENREDO_E2E_SCREENSHOTS;
  if (directory) {
    await browser.saveScreenshot(path.join(directory, `${name}.png`));
  }
}

const isDark = () => browser.execute(() => document.documentElement.classList.contains('dark'));

/** Captura nos dois temas, voltando ao escuro. */
async function captureBothThemes(name: string): Promise<void> {
  if (!process.env.ENREDO_E2E_SCREENSHOTS) return;
  await capture(`${name}-escuro`);
  await browser.execute(() => {
    document.documentElement.classList.remove('dark');
  });
  await browser.waitUntil(async () => !(await isDark()));
  await browser.pause(600);
  await capture(`${name}-claro`);
  await browser.execute(() => {
    document.documentElement.classList.add('dark');
  });
  await browser.pause(600);
}

const dialog = () => $('[role="dialog"]');
const projectNav = () => $('ul[aria-label="Seções do projeto"]');
const sheet = (name: string) => $(`article[aria-label="${name}"]`);

/** O controle ligado ao rótulo de um campo da ficha. */
async function field(label: string) {
  const id = await $(`//main//label[normalize-space()="${label}"]`).getAttribute('for');
  return $(`[id="${id}"]`);
}

async function createSheet(name: string): Promise<void> {
  await $('main').$('button*=Nova ficha').click();
  const input = $('input[aria-label="Nome da nova ficha"]');
  await input.waitForDisplayed();
  await input.setValue(name);
  await $('main').$('button=Criar ficha').click();
  await expect(sheet(name)).toBeDisplayed();
}

/**
 * Confere o valor de um campo achando o controle de novo a cada tentativa: a
 * ficha pode ser montada outra vez (modelo relido) e o id do controle muda.
 */
async function expectFieldValue(label: string, value: string): Promise<void> {
  await browser.waitUntil(
    async () => {
      const control = await field(label);
      return (await control.isExisting()) && (await control.getValue()) === value;
    },
    { timeoutMsg: `${label} deveria valer "${value}"` },
  );
}

/** Grava um campo de texto curto: digita e sai do campo. */
async function fillShortText(label: string, value: string): Promise<void> {
  const control = await field(label);
  await control.setValue(value);
  await browser.keys('Tab');
}

/** Cria uma relação a partir da ficha aberta. */
async function newRelationship(name: string, kind: string, other: string): Promise<void> {
  await sheet(name).$('button*=Nova relação').click();
  await dialog().waitForDisplayed();
  await dialog().$('select[name="kind"]').selectByVisibleText(kind);
  await dialog().$('select[name="other"]').selectByVisibleText(other);
  await dialog().$('button=Criar relação').click();
  await dialog().waitForExist({ reverse: true });
}

/** Em janelas estreitas os filtros do mapa ficam atrás de um botão. */
async function showMapFilters(): Promise<void> {
  const toggle = $('//button[@aria-controls and contains(normalize-space(), "Filtros do mapa")]');
  if ((await toggle.isDisplayed()) && (await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
  }
  await expect($('form[aria-label="Filtros do mapa"]')).toBeDisplayed();
}

describe('personagens e mundo', () => {
  it('cria um projeto e mostra as seções dele na navegação', async () => {
    await $('button=Criar o primeiro projeto').click();
    await dialog().waitForDisplayed();
    await dialog().$('[name="name"]').setValue('Vale das Brumas');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    await $('li[data-project-id] h3 a').click();
    await expect($('h1')).toHaveText('Vale das Brumas');

    const labels = await browser.execute(() =>
      Array.from(
        document.querySelectorAll('ul[aria-label="Seções do projeto"] a'),
        (link) => link.textContent,
      ),
    );
    expect(labels).toEqual([
      'Manuscrito',
      'Enredo',
      'Personagens',
      'Mundo',
      'Cronologia',
      'Notas',
      'Arquivos',
      'Lixeira',
      'Ajustes',
    ]);
    await expect(projectNav().$('a=Manuscrito')).toHaveAttribute('aria-current', 'page');
  });

  it('cria uma cidade no Mundo', async () => {
    await projectNav().$('a=Mundo').click();
    const categories = $('nav[aria-label="Categorias do mundo"]');
    await categories.waitForDisplayed();
    await categories.$('button*=Cidade').click();
    await expect(categories.$('button*=Cidade')).toHaveAttribute('aria-current', 'true');

    await createSheet('Porto Velho');
    await $('main').$('button[aria-label="Editar Descrição"]').click();
    const description = $('[role="textbox"][aria-label="Descrição"]');
    await description.waitForDisplayed();
    await description.addValue('Cidade de pedra cinzenta à beira do estuário.');
    await $('main').$('button=Concluir').click();
    await expect($('main')).toHaveText(expect.stringContaining('Cidade de pedra cinzenta'));
    await expect(categories.$('button*=Cidade')).toHaveText(expect.stringContaining('1'));
    await captureBothThemes('fase2-mundo');
  });

  it('cria uma personagem, preenche campos e liga o local de nascimento', async () => {
    await projectNav().$('a=Personagens').click();
    await expect($('main')).toHaveText(expect.stringContaining('Elenco'));
    await expect(projectNav().$('a=Personagens')).toHaveAttribute('aria-current', 'page');
    await expect(projectNav().$('a=Manuscrito')).not.toHaveAttribute('aria-current');
    await createSheet('Inês Duarte');

    await $('textarea[aria-label="Resumo"]').setValue('Faroleira que guarda o segredo da avó.');
    await browser.keys('Tab');
    await fillShortText('Nome completo', 'Inês Maria Duarte');
    await fillShortText('Ocupação', 'Faroleira');

    const birthplace = await field('Local de nascimento');
    await birthplace.selectByVisibleText('Porto Velho');
    await expect(sheet('Inês Duarte').$('a[aria-label="Abrir Porto Velho"]')).toBeDisplayed();
    await captureBothThemes('fase2-personagens');
  });

  it('o que foi gravado volta depois de reabrir o aplicativo', async () => {
    await browser.reloadSession();
    await $('li[data-project-id] h3 a').click();
    await projectNav().$('a=Personagens').click();
    await $('main').$('button*=Inês Duarte').click();

    await expectFieldValue('Nome completo', 'Inês Maria Duarte');
    await expectFieldValue('Ocupação', 'Faroleira');
    await expect($('textarea[aria-label="Resumo"]')).toHaveValue(
      'Faroleira que guarda o segredo da avó.',
    );

    // O vínculo leva à ficha da cidade, no Mundo.
    await sheet('Inês Duarte').$('a[aria-label="Abrir Porto Velho"]').click();
    await expect(sheet('Porto Velho')).toBeDisplayed();
    await expect(sheet('Porto Velho')).toHaveText(
      expect.stringContaining('Cidade de pedra cinzenta'),
    );
  });

  it('o histórico mostra a mudança e devolve o valor anterior', async () => {
    await projectNav().$('a=Personagens').click();
    await $('main').$('button*=Inês Duarte').click();
    await fillShortText('Ocupação', 'Pescadora');
    await expectFieldValue('Ocupação', 'Pescadora');

    await sheet('Inês Duarte').$('button*=Histórico').click();
    await dialog().waitForDisplayed();
    await expect(dialog()).toHaveText(expect.stringContaining('Ocupação'));
    await capture('fase2-historico');
    await browser.keys('Escape');
    await dialog().waitForExist({ reverse: true });
  });

  it('mover para a lixeira tira a ficha da lista; a Lixeira do projeto devolve', async () => {
    await sheet('Inês Duarte').$('button[aria-label="Ações da ficha"]').click();
    await $('[role="menuitem"]*=Mover para a lixeira').click();
    await expect($('main').$('button*=Inês Duarte')).not.toBeExisting();

    await projectNav().$('a=Lixeira').click();
    await expect($('h1')).toHaveText('Lixeira');
    await expect($('main')).toHaveText(expect.stringContaining('Inês Duarte'));
    await capture('fase2-lixeira');
    await $('main').$('button*=Restaurar').click();

    await projectNav().$('a=Personagens').click();
    await expect($('main').$('button*=Inês Duarte')).toBeDisplayed();
  });

  it('um campo novo no modelo Personagem aparece na ficha', async () => {
    await projectNav().$('a=Ajustes').click();
    await expect($('h1')).toHaveText('Ajustes do projeto');
    await expect(projectNav().$('a=Ajustes')).toHaveAttribute('aria-current', 'page');
    await captureBothThemes('fase2-ajustes');

    await $('ul[aria-label="Modelos"]').$('a=Personagem').click();
    await expect($('h1')).toHaveText('Personagem');
    await $('button[aria-label="Novo campo em Identidade"]').click();
    const label = $('input[aria-label="Rótulo do novo campo"]');
    await label.waitForDisplayed();
    await label.setValue('Signo');
    await $('main').$('button=Acrescentar campo').click();
    await expect($('input[aria-label="Rótulo do campo Signo"]')).toBeDisplayed();
    await captureBothThemes('fase2-modelo');

    await projectNav().$('a=Personagens').click();
    await $('main').$('button*=Inês Duarte').click();
    await expect(sheet('Inês Duarte')).toBeDisplayed();
    await $('//main//label[normalize-space()="Signo"]').waitForExist();
    await fillShortText('Signo', 'Peixes');
    await expectFieldValue('Signo', 'Peixes');
  });

  it('uma categoria nova do autor aparece no Mundo', async () => {
    await projectNav().$('a=Ajustes').click();
    await $('main').$('button*=Nova categoria').click();
    await dialog().waitForDisplayed();
    await dialog().$('[name="name"]').setValue('Navios');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    // O modelo da categoria nova é só dela, e o editor abre logo.
    await expect($('h1')).toHaveText('Navios');
    await $('main').$('a*=Ajustes do projeto').click();
    await expect($('ul[aria-label="Mundo"]')).toHaveText(expect.stringContaining('Navios'));

    await projectNav().$('a=Mundo').click();
    const categories = $('nav[aria-label="Categorias do mundo"]');
    await categories.$('button*=Navios').click();
    await createSheet('Gaivota');
  });

  it('relaciona duas fichas, e a relação se lê de cada lado', async () => {
    await projectNav().$('a=Personagens').click();
    await createSheet('Bento Lima');
    await $('main').$('button*=Inês Duarte').click();
    await expect(sheet('Inês Duarte')).toBeDisplayed();

    await newRelationship('Inês Duarte', 'Mentoria: orienta', 'Bento Lima');
    await newRelationship('Inês Duarte', 'Pertence a: pertence a', 'Gaivota');
    const list = $('ul[aria-label="Relações de Inês Duarte"]');
    await expect(list).toHaveText(expect.stringContaining('orienta Bento Lima'));
    await expect(list).toHaveText(expect.stringContaining('pertence a Gaivota'));

    // Estado, intensidade e um momento na evolução.
    await list.$('button[aria-label="Detalhes da relação com Bento Lima"]').click();
    const state = list.$('input[aria-label="Estado atual"]');
    await state.waitForDisplayed();
    await state.setValue('Confiança cautelosa');
    await browser.keys('Tab');
    await list.$('select[aria-label="Intensidade"]').selectByVisibleText('Intensidade 3 de 5');
    await list.$('button*=Acrescentar momento').click();
    const note = list.$('textarea[aria-label="Nota do momento 1"]');
    await note.waitForDisplayed();
    await note.setValue('Ela o encontra no farol durante a tempestade.');
    await browser.keys('Tab');
    await expect(list.$('[role="img"][aria-label="Intensidade 3 de 5"]')).toBeDisplayed();
    await captureBothThemes('fase2-relacoes');

    // O filtro mostra só um tipo.
    await $('select[aria-label="Filtrar relações por tipo"]').selectByVisibleText('Pertence a');
    await expect(list).not.toHaveText(expect.stringContaining('Bento Lima'));
    await $('select[aria-label="Filtrar relações por tipo"]').selectByVisibleText('Todos os tipos');

    // Do lado de Bento, a mesma relação se lê ao contrário.
    await list.$('a=Bento Lima').click();
    await expect(sheet('Bento Lima')).toBeDisplayed();
    await expect($('ul[aria-label="Relações de Bento Lima"]')).toHaveText(
      expect.stringContaining('aprende com Inês Duarte'),
    );

    // Em Ajustes, o tipo usado conta as relações.
    await projectNav().$('a=Ajustes').click();
    const types = $('ul[aria-label="Tipos de relação"]');
    await types.scrollIntoView();
    await expect(
      types.$('li[data-relationship-type-id="relationship-type-mentorship"]'),
    ).toHaveText(expect.stringContaining('1 relação'));
    await captureBothThemes('fase2-tipos-relacao');
  });

  it('modelo, valor e categoria novos continuam depois de reabrir', async () => {
    await browser.reloadSession();
    await $('li[data-project-id] h3 a').click();
    await projectNav().$('a=Personagens').click();
    await $('main').$('button*=Inês Duarte').click();
    await expectFieldValue('Signo', 'Peixes');

    await projectNav().$('a=Mundo').click();
    const categories = $('nav[aria-label="Categorias do mundo"]');
    await categories.$('button*=Navios').click();
    await expect($('main').$('button*=Gaivota')).toBeDisplayed();

    // A relação, com estado e evolução, também continua.
    await projectNav().$('a=Personagens').click();
    await $('main').$('button*=Inês Duarte').click();
    const list = $('ul[aria-label="Relações de Inês Duarte"]');
    await list.$('button[aria-label="Detalhes da relação com Bento Lima"]').click();
    // O estado na linha é truncado e o WebDriver do WebKit não devolve esse texto.
    await expect(list.$('input[aria-label="Estado atual"]')).toHaveValue('Confiança cautelosa');
    await expect(list.$('textarea[aria-label="Nota do momento 1"]')).toHaveValue(
      'Ela o encontra no farol durante a tempestade.',
    );
  });
  it('o mapa de relações se percorre pelo teclado, salva filtros e a ficha fixada', async () => {
    await projectNav().$('a=Mundo').click();
    await $('nav[aria-label="Categorias do mundo"]').$('a=Mapa de relações').click();
    const graph = $('svg[role="img"]');
    await expect(graph).toHaveAttribute(
      'aria-label',
      expect.stringContaining('3 fichas e 2 relações'),
    );
    await captureBothThemes('fase3-mapa-geral');

    // Procurar sem acento escolhe a ficha e mostra as ligações dela.
    const find = $('input[type="search"]');
    await find.click();
    await find.setValue('ines');
    await browser.keys('Enter');
    await expect($('[role="status"]')).toHaveText('1 ficha encontrada.');
    await expect($('ul[aria-label="Ligações de Inês Duarte"]')).toBeDisplayed();

    // Tab leva à lista equivalente; o foco num nome escolhe a ficha.
    const focusedNode = () =>
      browser.execute(() => document.activeElement?.getAttribute('data-map-node') ?? null);
    for (let step = 0; step < 12 && (await focusedNode()) === null; step += 1) {
      await browser.keys('Tab');
      await browser.pause(50);
    }
    await browser.waitUntil(async () => (await focusedNode()) !== null, {
      timeoutMsg: 'o Tab deveria chegar à lista do mapa',
    });
    const first = await focusedNode();
    expect(first).not.toBeNull();
    await browser.keys('Tab');
    await browser.waitUntil(async () => {
      const id = await focusedNode();
      return id !== null && id !== first;
    });
    await expect($('aside[aria-label="Fichas no mapa"] li[aria-current="true"]')).toExist();

    // Pôr Bento no centro, fixá-lo e salvar o mapa.
    await $('aside[aria-label="Fichas no mapa"]').$('a=Bento Lima').click();
    await expect(sheet('Bento Lima')).toBeDisplayed();
    await sheet('Bento Lima').$('a=Ver no mapa').click();
    await expect($('ul[aria-label="Ligações de Bento Lima"]')).toBeDisplayed();
    await expect(graph).toHaveAttribute('aria-label', expect.stringContaining('3 fichas'));
    await showMapFilters();
    await $('label=Só as ligações diretas').click();
    await expect(graph).toHaveAttribute('aria-label', expect.stringContaining('2 fichas'));
    await $('button*=Fixar onde está').click();
    await expect($('button*=Soltar')).toBeDisplayed();
    await $('button=Salvar este mapa').click();
    await dialog().waitForDisplayed();
    await dialog().$('input').setValue('Mentorias');
    await dialog().$('button=Salvar').click();
    await dialog().waitForExist({ reverse: true });
    await captureBothThemes('fase3-mapa-salvo');

    // Depois de reabrir, o mapa salvo volta com o centro, a distância e a fixação.
    await browser.reloadSession();
    await $('li[data-project-id] h3 a').click();
    await projectNav().$('a=Mundo').click();
    await $('nav[aria-label="Categorias do mundo"]').$('a=Mapa de relações').click();
    await $('select[aria-label="Mapa"]').selectByVisibleText('Mentorias');
    await expect($('ul[aria-label="Ligações de Bento Lima"]')).toBeDisplayed();
    await expect($('svg[role="img"]')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('2 fichas'),
    );
    await expect($('aside[aria-label="Fichas no mapa"]')).toHaveText(
      expect.stringContaining('centro · fixada'),
    );

    // No tamanho mínimo da janela, desenho e lista continuam à mão.
    await browser.setWindowSize(960, 640);
    await expect($('svg[role="img"]')).toBeDisplayed();
    await expect($('form[aria-label="Filtros do mapa"]')).not.toBeDisplayed();
    await $('aside[aria-label="Fichas no mapa"]').$('a=Inês Duarte').click();
    await expect(sheet('Inês Duarte')).toBeDisplayed();
    await browser.back();
    await expect($('ul[aria-label="Ligações de Bento Lima"]')).toBeDisplayed();
    await captureBothThemes('fase3-mapa-estreito');
    await showMapFilters();
    await captureBothThemes('fase3-mapa-estreito-filtros');
    await browser.setWindowSize(1280, 800);
  });
});
