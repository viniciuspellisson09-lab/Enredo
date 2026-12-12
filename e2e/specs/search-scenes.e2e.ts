import path from 'node:path';

import { $, $$, browser, expect } from '@wdio/globals';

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
const editor = (title: string) => $(`[role="textbox"][aria-label="Texto de ${title}"]`);
const searchBox = () => $('[role="dialog"] input[aria-label="O que procurar"]');
const castPanel = () => $('aside[aria-labelledby="cena-titulo"]');
/** Opções de um grupo de resultados (o nome do grupo está no DOM sem versal). */
const optionsIn = (group: string) =>
  $$(`//div[@role="group"][./div[normalize-space()="${group}"]]//div[@role="option"]`);
const firstIn = (group: string) =>
  $(`(//div[@role="group"][./div[normalize-space()="${group}"]]//div[@role="option"])[1]`);

async function submitDialog(fields: Record<string, string>): Promise<void> {
  await dialog().waitForDisplayed();
  for (const [name, value] of Object.entries(fields)) {
    await dialog().$(`[name="${name}"]`).setValue(value);
  }
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

/** Abre a busca pelo atalho e digita. */
async function search(text: string): Promise<void> {
  await $('body').click();
  await browser.keys(['Control', 'k']);
  await searchBox().waitForDisplayed();
  await searchBox().setValue(text);
}

describe('busca no projeto e fichas das cenas', () => {
  it('prepara um capítulo com texto e uma personagem', async () => {
    await $('button=Criar o primeiro projeto').click();
    await submitDialog({ name: 'Ilha do Farol' });
    await $('li[data-project-id] h3 a').click();
    await $('button=Criar o primeiro livro').click();
    await submitDialog({ title: 'Marés' });
    await $('li[data-book-id] h3 a').click();
    await $('button=Novo capítulo').click();
    await submitDialog({ title: 'A chegada' });
    await $('//li[@data-node-id][.//*[@data-row-main][@aria-label="Capítulo: A chegada"]]')
      .$('[data-row-main]')
      .click();
    await editor('A chegada').click();
    await editor('A chegada').addValue('Inês desceu no cais quando o farol se apagou.');
    await expect($('[data-save-status]')).toHaveAttribute('data-save-status', 'saved', {
      wait: 10000,
    });

    await projectNav().$('a=Personagens').click();
    await $('main').$('button*=Nova ficha').click();
    await $('input[aria-label="Nome da nova ficha"]').setValue('Inês');
    await $('main').$('button=Criar ficha').click();
    await expect(sheet('Inês')).toBeDisplayed();
    await expect(sheet('Inês')).toHaveText(
      expect.stringContaining('Ainda não ligada a nenhum capítulo ou cena.'),
    );
  });

  it('Ctrl+K encontra o texto sem acento e leva ao editor', async () => {
    await search('CAIS');
    await expect(optionsIn('Manuscrito')).toBeElementsArrayOfSize(1);
    await expect($('[role="dialog"] mark')).toHaveText('cais');
    await captureBothThemes('fase2-busca');
    await browser.keys(['Enter']);
    await dialog().waitForExist({ reverse: true });
    await expect(editor('A chegada')).toBeDisplayed();
  });

  it('o painel de fichas sugere quem é citado e liga só quando pedido', async () => {
    await $('button=Fichas').click();
    await castPanel().waitForDisplayed();
    await expect(castPanel().$('h2')).toHaveText('Neste capítulo');
    await expect(castPanel()).toHaveText(
      expect.stringContaining('Nenhuma ficha ligada a este capítulo.'),
    );
    const suggestion = castPanel().$('button[aria-label="Ligar Inês"]');
    await expect(suggestion).toBeDisplayed();
    await captureBothThemes('fase2-nesta-cena');
    await suggestion.click();
    await expect(castPanel().$('ul[aria-label="Ligadas"]')).toHaveText(
      expect.stringContaining('Inês'),
    );
    await expect($('button=1 ficha')).toBeDisplayed();
  });

  it('revê as fontes da IA, exclui a ficha e volta a incluí-la antes de abrir a origem', async () => {
    await $('button=Fontes da IA').click();
    await dialog().$('input[value="entity"]').click();
    await dialog().$('button=Reunir fontes').click();
    await expect(dialog().$('blockquote')).toHaveText(
      'Inês desceu no cais quando o farol se apagou.',
    );
    const remove = dialog().$('button[aria-label="Remover Inês"]');
    await remove.waitForDisplayed();
    await captureBothThemes('fontes-ia');
    await remove.click();
    await expect(dialog().$('button=Reincluir Inês')).toBeDisplayed();
    await expect(dialog().$('button[aria-label="Abrir F2 Inês"]')).not.toExist();
    await dialog().$('button=Reincluir Inês').click();
    await dialog().$('button[aria-label="Abrir F2 Inês"]').click();
    await expect(sheet('Inês')).toBeDisplayed();
    await $('button=Fontes da IA').click();
    await dialog().$('input[type="search"]').setValue('CAIS');
    await dialog().$('button=Reunir fontes').click();
    await dialog().$('button[aria-label="Abrir F1 A chegada"]').click();
    await expect(editor('A chegada')).toBeDisplayed();
  });

  it('a ficha mostra onde aparece, e a busca chega a ela sem o acento', async () => {
    await search('ines');
    await expect(optionsIn('Fichas')).toBeElementsArrayOfSize(1);
    await firstIn('Fichas').click();
    await dialog().waitForExist({ reverse: true });
    await expect(sheet('Inês')).toBeDisplayed();
    const appearances = $('ol[aria-label="Capítulos e cenas com Inês"]');
    await expect(appearances).toHaveText(expect.stringContaining('A chegada'));
    await appearances.scrollIntoView();
    await captureBothThemes('fase2-aparece-em');
  });

  it('tudo continua depois de reabrir o aplicativo', async () => {
    await browser.reloadSession();
    await $('li[data-project-id] h3 a').click();
    await search('farol apagou');
    await expect(optionsIn('Manuscrito')).toBeElementsArrayOfSize(1);
    await browser.keys(['Escape']);
    await dialog().waitForExist({ reverse: true });
    await search('INÊS');
    await firstIn('Fichas').click();
    await dialog().waitForExist({ reverse: true });
    await expect($('ol[aria-label="Capítulos e cenas com Inês"]')).toHaveText(
      expect.stringContaining('A chegada'),
    );
  });
});
