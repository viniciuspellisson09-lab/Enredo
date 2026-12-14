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
const editor = () => $('[role="textbox"][aria-label="Texto de Carta"]');
const saveStatus = () => $('[data-save-status]');
const versions = () => $('ul[aria-label="Versões deste texto"]');
const notice = () => $('section[aria-labelledby="sessao-anterior"]');

async function submitDialog(fields: Record<string, string>): Promise<void> {
  await dialog().waitForDisplayed();
  for (const [name, value] of Object.entries(fields)) {
    await dialog().$(`[name="${name}"]`).setValue(value);
  }
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

/** Digita no fim do texto (ver `writing.e2e.ts` sobre o envio de texto). */
async function typeAtEnd(text: string): Promise<void> {
  await editor().click();
  await browser.keys(['Control', 'End']);
  await editor().addValue(text);
}

async function waitUntilSaved(): Promise<void> {
  await expect(saveStatus()).toHaveAttribute('data-save-status', 'saved', { wait: 10000 });
}

describe('histórico de versões', () => {
  it('o primeiro salvamento de um texto já guarda uma versão', async () => {
    await $('button=Criar o primeiro projeto').click();
    await submitDialog({ name: 'Cartas' });
    await $('li[data-project-id] h3 a').click();
    await $('button=Criar o primeiro livro').click();
    await submitDialog({ title: 'Correspondência' });
    await $('li[data-book-id] h3 a').click();
    await $('button=Novo capítulo').click();
    await submitDialog({ title: 'Carta' });
    await nodeRow('Capítulo: Carta').$('[data-row-main]').click();

    await typeAtEnd('Primeira versão do texto.');
    await waitUntilSaved();

    await $('button=Histórico').click();
    await expect(versions()).toBeDisplayed();
    await expect(versions().$$('button')).toBeElementsArrayOfSize(1);
    // O nome fica num trecho com corte por reticências, cujo texto o WebDriver
    // do WebKit não devolve; a busca por conteúdo usa o texto do documento.
    await expect(versions().$('button*=Automática')).toBeDisplayed();
  });

  it('salva uma versão com nome', async () => {
    await $('button=Salvar versão').click();
    await submitDialog({ label: 'Rascunho um' });

    await expect(versions().$('button*=Rascunho um')).toBeDisplayed();
    await expect(versions().$$('button')).toBeElementsArrayOfSize(2);
  });

  it('restaura uma versão, guardando antes o texto atual', async () => {
    await typeAtEnd(' Segunda parte.');
    await waitUntilSaved();
    await expect(editor()).toHaveText('Primeira versão do texto. Segunda parte.');

    await versions().$('button*=Rascunho um').click();
    await dialog().waitForDisplayed();
    await expect(dialog().$('[role="document"]')).toHaveText('Primeira versão do texto.');
    await capture('fase1-historico');
    await dialog().$('button=Restaurar esta versão').click();
    await dialog().waitForExist({ reverse: true });

    await expect(editor()).toHaveText('Primeira versão do texto.');
    await expect(versions().$('button*=Antes de restaurar')).toBeDisplayed();

    // A restauração também pode ser desfeita pelo histórico.
    await versions().$('button*=Antes de restaurar').click();
    await expect(dialog().$('[role="document"]')).toHaveText(
      'Primeira versão do texto. Segunda parte.',
    );
    await dialog().$('button=Fechar').click();
    await dialog().waitForExist({ reverse: true });
  });

  it('depois de um encerramento forçado, o projeto avisa e o texto salvo está lá', async () => {
    await typeAtEnd(' Depois da restauração.');
    await waitUntilSaved();

    // Encerrar a sessão do WebDriver mata o processo, sem o fechamento normal.
    await browser.reloadSession();
    await $('li[data-project-id] h3 a').click();

    await expect(notice()).toBeDisplayed();
    await expect(notice()).toHaveText(expect.stringContaining('não foi fechado normalmente'));
    await expect(notice().$('ul li')).toHaveText(
      expect.stringMatching(/Carta\s*Correspondência · último salvamento: Hoje, \d\d:\d\d/),
    );
    await capture('fase1-sessao-interrompida');

    await notice().$('a=Carta').click();
    await expect(editor()).toHaveText('Primeira versão do texto. Depois da restauração.');
  });

  it('o aviso some depois de dispensado', async () => {
    await $('a=Voltar à estrutura').click();
    await $('a*=Voltar ao projeto').click();
    await notice().$('button=Entendi').click();
    await expect(notice()).not.toBeExisting();
  });
});
