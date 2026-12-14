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
const fileList = () => $('ul[aria-label="Arquivos do acervo"]');
/**
 * Botão pelo texto. Um seletor `button*=farol.png` não serve: o WebdriverIO
 * trata o que termina em `.png` como caminho de imagem.
 */
const buttonWith = (text: string) => `.//button[contains(., "${text}")]`;

/** Abre a ficha de Inês pelo Elenco. */
async function openInes(): Promise<void> {
  await projectNav().$('a=Personagens').click();
  await $('main').$('button*=Inês').click();
  await expect(sheet('Inês')).toBeDisplayed();
}

describe('notas e acervo de arquivos', () => {
  it('prepara um projeto com uma personagem', async () => {
    await $('button=Criar o primeiro projeto').click();
    await dialog().waitForDisplayed();
    await dialog().$('[name="name"]').setValue('Ilha do Farol');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    await $('li[data-project-id] h3 a').click();

    await projectNav().$('a=Personagens').click();
    await $('main').$('button*=Nova ficha').click();
    const input = $('input[aria-label="Nome da nova ficha"]');
    await input.waitForDisplayed();
    await input.setValue('Inês');
    await $('main').$('button=Criar ficha').click();
    await expect(sheet('Inês')).toBeDisplayed();
  });

  it('importa arquivos, recusa os que não servem e mostra os dados', async () => {
    await projectNav().$('a=Arquivos').click();
    await expect($('main')).toHaveText(expect.stringContaining('O acervo ainda está vazio.'));

    await $('main').$('button=Importar arquivos').click();
    const report = $('main').$('[role="status"]');
    await expect(report).toHaveText(expect.stringContaining('2 arquivos importados.'));
    await expect(report).toHaveText(expect.stringContaining('2 arquivos recusados:'));
    await expect(report).toHaveText(expect.stringContaining('falso.png'));
    await expect(report).toHaveText(expect.stringContaining('programa.exe'));
    await expect(fileList().$$('li')).toBeElementsArrayOfSize(2);

    // Importar de novo os mesmos arquivos não duplica nada.
    await $('main').$('button=Importar arquivos').click();
    await expect(report).toHaveText(expect.stringContaining('Nenhum arquivo novo importado.'));
    await expect(fileList().$$('li')).toBeElementsArrayOfSize(2);

    await fileList().$(buttonWith('farol.png')).click();
    const details = $('article[aria-label="farol.png"]');
    await expect(details).toBeDisplayed();
    await expect(details).toHaveText(expect.stringContaining('12 × 16 px'));
    await details.$('textarea').setValue('O farol visto do cais, ao entardecer.');
    await browser.keys('Tab');
    await captureBothThemes('fase2-arquivos');
  });

  it('usa a imagem do acervo na ficha e protege o arquivo em uso', async () => {
    await openInes();
    await sheet('Inês').$('button=Escolher imagem').click();
    await dialog().waitForDisplayed();
    await dialog().$(buttonWith('farol.png')).click();
    await dialog().waitForExist({ reverse: true });
    await expect(sheet('Inês').$('img[alt="Imagem de Inês"]')).toBeDisplayed();

    const tag = sheet('Inês').$('input[aria-label="Acrescentar tag"]');
    await tag.setValue('família');
    await browser.keys('Enter');
    // A lista de tags usa `display: contents`; o WebDriver não lê o texto dela.
    await expect(sheet('Inês').$('button[aria-label="Tirar a tag família"]')).toBeExisting();

    await projectNav().$('a=Arquivos').click();
    await fileList().$(buttonWith('farol.png')).click();
    const details = $('article[aria-label="farol.png"]');
    await expect(details.$('section[aria-labelledby="arquivo-usos"]')).toHaveText(
      expect.stringContaining('Inês'),
    );
    await expect(details.$('button*=Mover para a lixeira')).toBeDisabled();
  });

  it('cria uma nota ligada à ficha, escreve e guarda um link', async () => {
    await openInes();
    await sheet('Inês').$('button=Nova nota').click();
    await dialog().waitForDisplayed();
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });

    const note = $('article[aria-label="Inês"]');
    await expect(note).toBeDisplayed();
    await expect(projectNav().$('a=Notas')).toHaveAttribute('aria-current', 'page');
    await expect($('main').$('button[aria-label="Desligar Inês"]')).toBeDisplayed();

    const text = note.$('[role="textbox"]');
    await text.click();
    await text.addValue('Nasceu na ilha, filha do faroleiro.');
    await $('main').$('input[aria-label="Categoria"]').click();
    await browser.waitUntil(
      async () => (await $('nav[aria-label="Notas do projeto"]').getText()).includes('6 palavras'),
      { timeoutMsg: 'a contagem de palavras da nota deveria chegar a 6' },
    );

    await $('input[aria-label="Endereço do link"]').setValue('https://example.org/farois');
    await $('input[aria-label="Título do link"]').setValue('Faróis do Brasil');
    await $('main').$('button=Acrescentar').click();
    await expect($('button[aria-label="Abrir Faróis do Brasil no navegador"]')).toBeDisplayed();

    // A nota aparece na ficha.
    await captureBothThemes('fase2-notas');
    await openInes();
    await expect(sheet('Inês').$('ul[aria-label="Notas de Inês"]')).toHaveText(
      expect.stringContaining('Inês'),
    );
    await captureBothThemes('fase2-ficha-imagem');
  });
});
