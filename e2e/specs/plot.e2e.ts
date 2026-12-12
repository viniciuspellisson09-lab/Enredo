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
const chapterRow = (title: string) =>
  $(`//li[@data-node-id][.//*[@data-row-main][@aria-label="Capítulo: ${title}"]]`);
const lane = (title: string) => $(`section[aria-label="Capítulo ${title}"]`);
const card = (title: string) => $(`article[aria-label="${title}"]`);
const planning = () => $('section[aria-labelledby="cena-planejamento"]');

async function submitDialog(fields: Record<string, string>): Promise<void> {
  await dialog().waitForDisplayed();
  for (const [name, value] of Object.entries(fields)) {
    await dialog().$(`[name="${name}"]`).setValue(value);
  }
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

/** Cenas de cada capítulo, como aparecem no Storyboard. */
async function storyboard(): Promise<Record<string, string[]>> {
  return browser.execute(() =>
    Object.fromEntries(
      Array.from(document.querySelectorAll<HTMLElement>('section[aria-label^="Capítulo "]')).map(
        (section) => [
          (section.getAttribute('aria-label') ?? '').replace('Capítulo ', ''),
          Array.from(section.querySelectorAll('article')).map(
            (article) => article.getAttribute('aria-label') ?? '',
          ),
        ],
      ),
    ),
  );
}

async function expectStoryboard(expected: Record<string, string[]>): Promise<void> {
  let last: Record<string, string[]> = {};
  await browser
    .waitUntil(
      async () => {
        last = await storyboard();
        const sorted = (value: Record<string, string[]>) =>
          JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
        return sorted(last) === sorted(expected);
      },
      { timeout: 5000 },
    )
    .catch(() => {
      throw new Error(
        `o Storyboard não chegou ao esperado: ${JSON.stringify(expected)}; ficou ${JSON.stringify(last)}`,
      );
    });
}

async function focusCard(title: string): Promise<void> {
  await browser.execute((wanted) => {
    document
      .querySelector<HTMLElement>(`article[aria-label="${wanted}"] [data-card-main]`)
      ?.focus();
  }, title);
}

/** Arrasta uma cena pela alça e solta à esquerda ou à direita de outra. */
async function drag(title: string, over: string, side: 'before' | 'after'): Promise<void> {
  const handle = $(`button[aria-label="Arrastar ${title}"]`);
  const target = card(over);
  await handle.scrollIntoView({ block: 'center' });
  const { width } = await target.getSize();
  const offset = Math.round(width / 4) * (side === 'before' ? -1 : 1);
  await browser
    .action('pointer', { parameters: { pointerType: 'mouse' } })
    .move({ origin: handle })
    .down()
    .pause(50)
    .move({ origin: handle, x: 12, y: 0, duration: 100 })
    .move({ origin: target, x: offset, y: 0, duration: 250 })
    .pause(150)
    .up()
    .perform();
}

/** Cartões de cada casa do quadro, por "coluna, faixa". */
async function boardCells(): Promise<Record<string, string[]>> {
  return browser.execute(() => {
    const cells: Record<string, string[]> = {};
    for (const cell of Array.from(document.querySelectorAll('[role="gridcell"]'))) {
      const add = cell.querySelector('button[aria-label^="Novo cartão em "]');
      const key = (add?.getAttribute('aria-label') ?? '').replace('Novo cartão em ', '');
      const titles = Array.from(cell.querySelectorAll('article')).map(
        (article) => article.getAttribute('aria-label') ?? '',
      );
      if (titles.length > 0) cells[key] = titles;
    }
    return cells;
  });
}

async function expectBoard(expected: Record<string, string[]>): Promise<void> {
  let last: Record<string, string[]> = {};
  const sorted = (value: Record<string, string[]>) =>
    JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  await browser
    .waitUntil(
      async () => {
        last = await boardCells();
        return sorted(last) === sorted(expected);
      },
      { timeout: 5000 },
    )
    .catch(() => {
      throw new Error(
        `o quadro não chegou ao esperado: ${JSON.stringify(expected)}; ficou ${JSON.stringify(last)}`,
      );
    });
}

/** Arrasta um cartão do quadro e solta acima ou abaixo de outro. */
async function dragCard(title: string, over: string, side: 'before' | 'after'): Promise<void> {
  const handle = $(`button[aria-label="Arrastar ${title}"]`);
  const target = card(over);
  await handle.scrollIntoView({ block: 'center' });
  const { height } = await target.getSize();
  const offset = Math.round(height / 4) * (side === 'before' ? -1 : 1);
  await browser
    .action('pointer', { parameters: { pointerType: 'mouse' } })
    .move({ origin: handle })
    .down()
    .pause(50)
    .move({ origin: handle, x: 0, y: 12, duration: 100 })
    .move({ origin: target, x: 0, y: offset, duration: 250 })
    .pause(150)
    .up()
    .perform();
}

async function addCard(column: string, laneName: string, title: string): Promise<void> {
  await $(`button[aria-label="Novo cartão em ${column}, ${laneName}"]`).click();
  await submitDialog({ name: title });
}

async function addScene(chapter: string, title: string): Promise<void> {
  await chapterRow(chapter).$('button[aria-label="Nova cena neste capítulo"]').click();
  await submitDialog({ title });
}

const arcView = (name: string) => $(`article[aria-label="${name}"]`);

/** Estados dos pontos do arco, na ordem da tabela. */
async function arcStates(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLInputElement>('input[aria-label^="Estado do ponto"]'),
    ).map((input) => input.value),
  );
}

async function expectArc(expected: string[]): Promise<void> {
  await browser.waitUntil(
    async () => JSON.stringify(await arcStates()) === JSON.stringify(expected),
    { timeoutMsg: `arco diferente do esperado: ${JSON.stringify(await arcStates())}` },
  );
}

async function addPoint(state: string, tension: string): Promise<void> {
  const form = $('form[aria-label="Novo ponto"]');
  await form.$('input').setValue(state);
  await form.$('select').selectByAttribute('value', tension);
  await form.$('button[type="submit"]').click();
  await browser.waitUntil(async () => (await arcStates()).includes(state));
}

async function markPoint(
  number: number,
  kind: string,
  field: string,
  value: string,
): Promise<void> {
  await $(
    `//tr[.//input[@aria-label="Estado do ponto ${String(number)}"]]//button[normalize-space()="Marcar…"]`,
  ).click();
  await dialog().waitForDisplayed();
  await dialog().$(`.//button[@role="radio"][.//span[normalize-space()="${kind}"]]`).click();
  await dialog()
    .$(`.//label[normalize-space()="${field}"]/following-sibling::select`)
    .selectByVisibleText(value);
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

describe('linhas de enredo, Storyboard e quadros', () => {
  it('prepara um livro com cenas e uma personagem', async () => {
    await $('button=Criar o primeiro projeto').click();
    await submitDialog({ name: 'A Casa das Marés' });
    await $('li[data-project-id] h3 a').click();
    await $('button=Criar o primeiro livro').click();
    await submitDialog({ title: 'Livro Um' });
    await $('li[data-book-id] h3 a').click();
    for (const chapter of ['A chegada', 'O sótão']) {
      await $('button=Novo capítulo').click();
      await submitDialog({ title: chapter });
    }
    await addScene('A chegada', 'A estação');
    await addScene('A chegada', 'A casa');
    await addScene('O sótão', 'A carta');

    await projectNav().$('a=Personagens').click();
    await $('main').$('button*=Nova ficha').click();
    await $('input[aria-label="Nome da nova ficha"]').setValue('Inês');
    await $('main').$('button=Criar ficha').click();
    await expect($('article[aria-label="Inês"]')).toBeDisplayed();
  });

  it('cria uma linha de enredo e muda o tipo e o personagem', async () => {
    await projectNav().$('a=Enredo').click();
    await expect($('main')).toHaveText(expect.stringContaining('Nenhuma linha de enredo ainda.'));
    await $('main').$('button*=Nova linha').click();
    await submitDialog({ name: 'A herança' });
    const sheet = $('article[aria-label="A herança"]');
    await expect(sheet).toBeDisplayed();
    await sheet
      .$('.//label[normalize-space()="Tipo"]/following-sibling::select')
      .selectByVisibleText('Trama principal');
    await $(
      '//label[normalize-space()="Personagem"]/following-sibling::select',
    ).selectByVisibleText('Inês');
    await expect($('ul[aria-label="Linhas de enredo"]')).toHaveText(
      expect.stringContaining('Trama principal'),
    );
  });

  it('planeja uma cena no painel do editor', async () => {
    await projectNav().$('a=Manuscrito').click();
    await $('li[data-book-id] h3 a').click();
    await $('//li[@data-node-id]//*[@data-row-main][@aria-label="Cena: A casa"]').click();
    await $('[role="textbox"][aria-label="Texto de A casa"]').waitForDisplayed();
    await $('button=Fichas').click();
    await planning().waitForDisplayed();
    await planning()
      .$('.//label[normalize-space()="Situação"]/following-sibling::select')
      .selectByVisibleText('Rascunho');
    await planning()
      .$('.//label[normalize-space()="Ponto de vista"]/following-sibling::select')
      .selectByVisibleText('Inês');
    await planning().$('select[aria-label="Escolha uma linha"]').selectByVisibleText('A herança');
    await planning().$('button[aria-label="Marcar linha"]').click();
    await expect(planning().$('ul[aria-label="Linhas de enredo"]')).toHaveText(
      expect.stringContaining('A herança'),
    );
    const goal = planning().$('.//label[normalize-space()="Objetivo"]/following-sibling::textarea');
    await goal.setValue('Abrir o testamento');
    await planning().$('h3').click();
    await captureBothThemes('fase3-planejamento');
  });

  it('o Storyboard mostra o planejamento e move cenas pelo teclado', async () => {
    await projectNav().$('a=Enredo').click();
    await $('a=Storyboard').click();
    await expectStoryboard({
      'A chegada': ['A estação', 'A casa'],
      'O sótão': ['A carta'],
    });
    await expect(card('A casa')).toHaveText(expect.stringContaining('PDV: Inês'));
    await expect(card('A casa')).toHaveText(expect.stringContaining('A herança'));
    await expect(card('A casa')).toHaveText(expect.stringContaining('RASCUNHO'), {
      ignoreCase: true,
    });
    await captureBothThemes('fase3-storyboard');

    await focusCard('A estação');
    await browser.keys(['Alt', 'ArrowRight']);
    await expectStoryboard({
      'A chegada': ['A casa', 'A estação'],
      'O sótão': ['A carta'],
    });
    await browser.keys(['Alt', 'ArrowDown']);
    await expectStoryboard({
      'A chegada': ['A casa'],
      'O sótão': ['A estação', 'A carta'],
    });
  });

  it('arrasta uma cena com o mouse para outro capítulo', async () => {
    await drag('A carta', 'A casa', 'before');
    await expectStoryboard({
      'A chegada': ['A carta', 'A casa'],
      'O sótão': ['A estação'],
    });
  });

  it('o manuscrito e a linha seguem a nova ordem', async () => {
    await $('a=Linhas de enredo').click();
    await $('ul[aria-label="Linhas de enredo"]').$('button*=A herança').click();
    await expect($('ol[aria-label="Cenas"]')).toHaveText(expect.stringContaining('A casa'));
    await captureBothThemes('fase3-linhas');

    await projectNav().$('a=Manuscrito').click();
    await $('li[data-book-id] h3 a').click();
    const labels = await browser.execute(() =>
      Array.from(document.querySelectorAll('[data-row-main]')).map(
        (row) => row.getAttribute('aria-label') ?? '',
      ),
    );
    const after = (chapter: string) => labels.slice(labels.indexOf(`Capítulo: ${chapter}`) + 1);
    expect(after('A chegada').slice(0, 2)).toEqual(['Cena: A carta', 'Cena: A casa']);
    expect(after('O sótão')[0]).toBe('Cena: A estação');
  });

  it('monta um quadro de três atos com uma faixa e cartões', async () => {
    await projectNav().$('a=Enredo').click();
    await $('a=Quadros').click();
    await expect($('main')).toHaveText(expect.stringContaining('Nenhum quadro ainda.'));
    await $('main').$('button*=Novo quadro').click();
    await submitDialog({ name: 'Estrutura' });
    await $('[role="grid"][aria-label="Cartões do quadro Estrutura"]').waitForDisplayed();
    await $(
      '//label[normalize-space()="Faixa para a linha"]/following-sibling::select',
    ).selectByVisibleText('A herança');
    await $('button=Acrescentar faixa').click();
    await $('button[aria-label="Novo cartão em Ato I, A herança"]').waitForDisplayed();
    await addCard('Ato I', 'A herança', 'O testamento');
    await addCard('Ato I', 'A herança', 'Inês decide ficar');
    await addCard('Ato II', 'Sem linha', 'O farol apaga');
    await expectBoard({
      'Ato I, A herança': ['O testamento', 'Inês decide ficar'],
      'Ato II, Sem linha': ['O farol apaga'],
    });
    await captureBothThemes('fase3-quadro');
  });

  it('move cartões pelo teclado e com o mouse', async () => {
    await focusCard('O testamento');
    await browser.keys(['Alt', 'ArrowDown']);
    await expectBoard({
      'Ato I, A herança': ['Inês decide ficar', 'O testamento'],
      'Ato II, Sem linha': ['O farol apaga'],
    });
    await browser.keys(['Alt', 'ArrowRight']);
    await expectBoard({
      'Ato I, A herança': ['Inês decide ficar'],
      'Ato II, A herança': ['O testamento'],
      'Ato II, Sem linha': ['O farol apaga'],
    });
    await dragCard('O farol apaga', 'Inês decide ficar', 'before');
    await expectBoard({
      'Ato I, A herança': ['O farol apaga', 'Inês decide ficar'],
      'Ato II, A herança': ['O testamento'],
    });
  });

  it('um cartão vira cena no manuscrito', async () => {
    // Janela no tamanho mínimo: com o cartão aberto, a grade ainda mostra uma coluna inteira.
    await browser.setWindowSize(960, 640);
    const main = card('O testamento').$('[data-card-main]');
    await main.scrollIntoView({ block: 'center', inline: 'center' });
    await main.click();
    const panel = $('aside[aria-labelledby="cartao-titulo"]');
    await panel.waitForDisplayed();
    await panel
      .$('.//label[normalize-space()="Situação"]/following-sibling::select')
      .selectByVisibleText('Ideia');
    await panel
      .$('.//label[normalize-space()="Capítulo"]/following-sibling::select')
      .selectByVisibleText('O sótão');
    await panel.$('button=Criar cena a partir do cartão').click();
    await expect(panel.$('a[aria-label="Abrir O testamento"]')).toBeDisplayed();
    await expect(card('O testamento')).toHaveText(expect.stringContaining('Cena: O testamento'));
    await captureBothThemes('fase3-cartao');

    await browser.setWindowSize(1280, 800);
    await $('a=Storyboard').click();
    await expect(card('O testamento')).toHaveText(expect.stringContaining('A herança'));
    await expect(card('O testamento')).toHaveText(expect.stringContaining('IDEIA'), {
      ignoreCase: true,
    });
  });

  it('abre a linha e o cartão pela busca e volta ao quadro por Nesta cena', async () => {
    const find = async (query: string, group: string) => {
      await browser.keys(['Control', 'k']);
      const box = dialog().$('input[aria-label="O que procurar"]');
      await box.waitForDisplayed();
      await box.setValue(query);
      const option = $(
        `(//div[@role="group"][./div[normalize-space()="${group}"]]//div[@role="option"])[1]`,
      );
      await option.waitForDisplayed();
      await option.click();
      await dialog().waitForExist({ reverse: true });
    };
    await find('heranca', 'Linhas de enredo');
    await expect($('article[aria-label="A herança"]')).toBeDisplayed();
    await find('testamento', 'Cartões');
    const openScene = () =>
      $('aside[aria-labelledby="cartao-titulo"] a[aria-label="Abrir O testamento"]');
    await openScene().waitForDisplayed();
    await openScene().click();
    await $('[role="textbox"][aria-label="Texto de O testamento"]').waitForDisplayed();
    await $('button=Fichas').click();
    const back = $(
      '//section[@aria-labelledby="cena-cartoes"]//a[contains(., "O testamento") and contains(., "Estrutura")]',
    );
    await back.waitForExist();
    await back.scrollIntoView({ block: 'center' });
    await back.click();
    await expect(openScene()).toBeDisplayed();
  });

  it('desenha o arco de Inês com pontos marcados por cena e por cartão', async () => {
    await projectNav().$('a=Enredo').click();
    await $('a=Arcos').click();
    await expect($('main')).toHaveText(expect.stringContaining('Nenhum arco ainda.'));
    await $('main').$('button*=Novo arco').click();
    await dialog().waitForDisplayed();
    await expect(
      dialog().$('.//label[normalize-space()="De quem é o arco"]/following-sibling::select'),
    ).toHaveValue(expect.stringContaining('entity:'));
    await submitDialog({ name: 'Inês muda' });
    await arcView('Inês muda').waitForDisplayed();

    await addPoint('Desconfiada', '2');
    await addPoint('Enfrenta o testamento', '5');
    await addPoint('Lê a carta', '4');
    await markPoint(2, 'Cartão', 'Cartão', 'O testamento');
    await markPoint(3, 'Cena', 'Cena', 'A carta');
    // A carta vem antes do testamento no livro; o ponto livre fica no lugar.
    await expectArc(['Desconfiada', 'Lê a carta', 'Enfrenta o testamento']);
    await expect($('svg[role="img"]')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('em 3 pontos, de 2 a 5'),
    );
    await captureBothThemes('fase3-arco');
  });

  it('o arco segue a nova ordem do livro depois de mover uma cena', async () => {
    await $('a=Storyboard').click();
    // Um passo de cada vez: no Windows, teclas seguidas se perdiam enquanto a cena mudava de lugar.
    await focusCard('A carta');
    await browser.keys(['Alt', 'ArrowDown']);
    await expectStoryboard({
      'A chegada': ['A casa'],
      'O sótão': ['A carta', 'A estação', 'O testamento'],
    });
    await focusCard('A carta');
    await browser.keys(['Alt', 'ArrowRight']);
    await expectStoryboard({
      'A chegada': ['A casa'],
      'O sótão': ['A estação', 'A carta', 'O testamento'],
    });
    await focusCard('A carta');
    await browser.keys(['Alt', 'ArrowRight']);
    await expectStoryboard({
      'A chegada': ['A casa'],
      'O sótão': ['A estação', 'O testamento', 'A carta'],
    });
    await $('a=Arcos').click();
    await arcView('Inês muda').waitForDisplayed();
    await expectArc(['Desconfiada', 'Enfrenta o testamento', 'Lê a carta']);

    // A ficha mostra o arco, com o caminho de volta.
    await projectNav().$('a=Personagens').click();
    await $('//main//li/button[contains(., "Inês")]').click();
    const ines = $('article[aria-label="Inês"]');
    await ines.waitForDisplayed();
    await ines.$('ul[aria-label="Arcos"]').$('a=Inês muda').click();
    await arcView('Inês muda').waitForDisplayed();
  });

  it('tudo continua depois de reabrir o aplicativo', async () => {
    await browser.reloadSession();
    await $('li[data-project-id] h3 a').click();
    await projectNav().$('a=Enredo').click();
    await $('a=Storyboard').click();
    await expect(lane('A chegada')).toBeDisplayed();
    await expect(card('A casa')).toHaveText(expect.stringContaining('PDV: Inês'));
    await $('a=Quadros').click();
    await expectBoard({
      'Ato I, A herança': ['O farol apaga', 'Inês decide ficar'],
      'Ato II, A herança': ['O testamento'],
    });
    await $('a=Arcos').click();
    await arcView('Inês muda').waitForDisplayed();
    await expectArc(['Desconfiada', 'Enfrenta o testamento', 'Lê a carta']);
  });
});
