import path from 'node:path';

import { $, browser, expect } from '@wdio/globals';

/** Captura opcional, para revisão visual fora do teste (ENREDO_E2E_SCREENSHOTS=pasta). */
async function capture(name: string): Promise<void> {
  const directory = process.env.ENREDO_E2E_SCREENSHOTS;
  if (directory) {
    await browser.saveScreenshot(path.join(directory, `${name}.png`));
  }
}

const dialog = () => $('[role="dialog"]');
const nodeRow = (label: string) =>
  $(`//li[@data-node-id][.//*[@data-row-main][@aria-label="${label}"]]`);
const editor = () => $('[role="textbox"][aria-label="Texto de Um"]');
const saveStatus = () => $('[data-save-status]');
const toolbarButton = (label: string) => $(`[role="toolbar"] button[aria-label="${label}"]`);
const comments = () => $('aside[aria-labelledby="comentarios-titulo"]');
const findBar = () => $('[role="search"]');

async function submitDialog(fields: Record<string, string>): Promise<void> {
  await dialog().waitForDisplayed();
  for (const [name, value] of Object.entries(fields)) {
    await dialog().$(`[name="${name}"]`).setValue(value);
  }
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

async function waitUntilSaved(): Promise<void> {
  await expect(saveStatus()).toHaveAttribute('data-save-status', 'saved', { wait: 10000 });
}

/** Seleciona um trecho pelas posições do editor (WebDriver não arrasta texto bem). */
async function select(from: number, to: number): Promise<void> {
  await browser.execute(
    (element, start, end) => {
      const host = element as unknown as {
        editor: {
          chain: () => {
            focus: () => { setTextSelection: (range: object) => { run: () => void } };
          };
        };
      };
      host.editor.chain().focus().setTextSelection({ from: start, to: end }).run();
    },
    await editor(),
    from,
    to,
  );
}

describe('recursos do editor', () => {
  it('cria um livro com meta de palavras e escreve com separador de cena', async () => {
    await $('button=Criar o primeiro projeto').click();
    await submitDialog({ name: 'Farol' });
    await $('li[data-project-id] h3 a').click();
    await $('button=Criar o primeiro livro').click();
    await submitDialog({ title: 'Mar', wordGoal: '1.000' });
    await expect($('li[data-book-id] [role="progressbar"]')).toHaveAttribute(
      'aria-valuetext',
      expect.stringContaining('de 1.000 palavras'),
    );

    await $('li[data-book-id] h3 a').click();
    await $('button=Novo capítulo').click();
    await submitDialog({ title: 'Um' });
    await nodeRow('Capítulo: Um').$('[data-row-main]').click();
    await editor().click();
    await editor().addValue('Inês chegou ao cais. Inês olhou o mar.');
    await toolbarButton('Separador de cena').click();
    await editor().addValue('Depois.');
    await waitUntilSaved();

    await expect(editor().$('hr[data-scene-break]')).toExist();
    await expect($('[data-testid="words-today"]')).toHaveText('Hoje: 9 palavras');
  });

  it('comenta um trecho e o comentário fica no painel e no texto', async () => {
    await select(1, 5);
    await toolbarButton('Comentar o trecho selecionado').click();
    await comments().waitForDisplayed();
    await comments().$('textarea').setValue('Trocar o nome?');
    await comments().$('button=Comentar').click();

    await expect(comments().$('[data-testid="comment-body"]')).toHaveText('Trocar o nome?');
    await expect(editor().$('span[data-comment-id]')).toHaveText('Inês');
    await expect(editor().$('.enredo-comment')).toExist();
    await waitUntilSaved();
    await capture('fase1-6-comentario');
  });

  it('localiza no texto e substitui no livro inteiro, com confirmação', async () => {
    await toolbarButton('Localizar e substituir').click();
    await findBar().$('input[aria-label="Localizar"]').setValue('Inês');
    await expect(findBar().$('[data-testid="find-counter"]')).toHaveText('1 de 2');

    await findBar().$('button=No livro').click();
    await findBar().$('input[aria-label="Substituir por"]').setValue('Clara');
    await expect(findBar().$('[data-testid="book-total"]')).toHaveText('2 resultados em 1 texto');
    await capture('fase1-6-localizar');
    await findBar().$('button=Substituir no livro…').click();
    await dialog().waitForDisplayed();
    await dialog().$('button=Substituir').click();

    await expect(findBar().$('[role="status"]')).toHaveText(
      expect.stringContaining('2 substituições em 1 texto'),
    );
    await expect(editor()).toHaveHTML(expect.stringContaining('Clara olhou o mar.'));
    // O comentário continua preso ao trecho trocado.
    await expect(editor().$('span[data-comment-id]')).toHaveText('Clara');

    await findBar().$('button[aria-label="Fechar a busca"]').click();
    await expect(findBar()).not.toExist();
  });

  it('o modo foco deixa só o texto, e Esc volta', async () => {
    await $('button=Modo foco').click();
    await expect($('nav[aria-label="Navegação principal"]')).not.toExist();
    await expect($('nav[aria-label="Estrutura do livro"]')).not.toExist();
    await capture('fase1-6-modo-foco');
    await browser.keys(['Escape']);
    await expect($('nav[aria-label="Navegação principal"]')).toExist();
  });

  it('a Biblioteca mostra o progresso gravado ao fechar o projeto', async () => {
    await $('nav[aria-label="Navegação principal"] a[href$="#/"]').click();
    await expect($('h1')).toHaveText('Biblioteca');
    await expect($('li[data-project-id] [role="progressbar"]')).toHaveAttribute(
      'aria-valuetext',
      expect.stringMatching(/^\d+ de 1\.000 palavras/),
    );
    await capture('fase1-7-biblioteca-progresso');
  });
});
