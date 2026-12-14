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
const editor = (title: string) => $(`[role="textbox"][aria-label="Texto de ${title}"]`);
const saveStatus = () => $('[data-save-status]');
const wordCount = () => $('[data-testid="word-count"]');

async function submitDialog(fields: Record<string, string>): Promise<void> {
  await dialog().waitForDisplayed();
  for (const [name, value] of Object.entries(fields)) {
    await dialog().$(`[name="${name}"]`).setValue(value);
  }
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

/**
 * Digita no ponto do cursor. Usa o envio de texto do WebDriver: teclas
 * soltas mandadas sem intervalo nenhum fazem o WebKit perder espaços, coisa
 * que não acontece no ritmo de uma pessoa.
 */
async function type(title: string, text: string): Promise<void> {
  await editor(title).addValue(text);
}

/** Leva o cursor ao fim do texto e digita. */
async function typeAtEnd(title: string, text: string): Promise<void> {
  await editor(title).click();
  await browser.keys(['Control', 'End']);
  await type(title, text);
}

async function waitUntilSaved(): Promise<void> {
  await expect(saveStatus()).toHaveAttribute('data-save-status', 'saved', { wait: 10000 });
  await expect(saveStatus()).toHaveText(expect.stringMatching(/^Salvo às \d\d:\d\d$/));
}

async function openBook(): Promise<void> {
  await $('li[data-book-id] h3 a').click();
  await $('[aria-label="Estrutura do livro"]').waitForDisplayed();
}

describe('escrita e salvamento', () => {
  it('cria um projeto com um livro e um capítulo', async () => {
    await $('button=Criar o primeiro projeto').click();
    await submitDialog({ name: 'Diário de Bordo' });
    await $('li[data-project-id] h3 a').click();
    await $('button=Criar o primeiro livro').click();
    await submitDialog({ title: 'O Mar' });
    await $('li[data-book-id] h3 a').click();
    await $('button=Novo capítulo').click();
    await submitDialog({ title: 'Partida' });
    await expect(nodeRow('Capítulo: Partida')).toBeDisplayed();
  });

  it('clicar no capítulo abre o texto, e o que se digita é salvo sozinho', async () => {
    await nodeRow('Capítulo: Partida').$('[data-row-main]').click();
    await expect(editor('Partida')).toBeDisplayed();
    await expect(saveStatus()).toHaveText('Nada escrito ainda');

    // O corretor do sistema fica ligado, em português.
    await expect(editor('Partida')).toHaveAttribute('spellcheck', 'true');
    await expect(editor('Partida')).toHaveAttribute('lang', 'pt-BR');

    await typeAtEnd('Partida', 'Era uma vez um barco.');
    await waitUntilSaved();
    await expect(wordCount()).toHaveText('5 palavras');
    await capture('fase1-escrita');
  });

  it('formata pelo atalho e pela barra de ferramentas', async () => {
    await editor('Partida').click();
    await browser.keys(['Control', 'End']);
    await browser.keys(['Enter']);
    await $('button[aria-label="Negrito"]').click();
    await type('Partida', 'Vento forte');
    await $('button[aria-label="Negrito"]').click();
    await browser.keys(['Enter']);
    await $('button[aria-label="Citação"]').click();
    await type('Partida', 'Diz o capitao.');

    await expect(editor('Partida')).toHaveHTML(
      expect.stringContaining('<strong>Vento forte</strong>'),
    );
    await expect(editor('Partida')).toHaveHTML(
      expect.stringMatching(/<blockquote>\s*<p>Diz o capitao\.<\/p>\s*<\/blockquote>/),
    );
    await waitUntilSaved();
    await expect(wordCount()).toHaveText('10 palavras');
  });

  it('a estrutura mostra as palavras do capítulo e do livro', async () => {
    await $('a=Voltar à estrutura').click();
    await expect(nodeRow('Capítulo: Partida')).toHaveText(expect.stringContaining('10 palavras'));
    await expect($('main header')).toHaveText(expect.stringContaining('1 capítulo · 10 palavras'));
  });

  it('a primeira cena do capítulo fica com o texto que ele já tinha', async () => {
    await nodeRow('Capítulo: Partida').$('button[aria-label="Nova cena neste capítulo"]').click();
    await submitDialog({ title: 'No cais' });
    await nodeRow('Cena: No cais').$('[data-row-main]').click();

    await expect(editor('No cais')).toBeDisplayed();
    await expect(editor('No cais')).toHaveText(expect.stringContaining('Era uma vez um barco.'));
    await expect(editor('No cais')).toHaveHTML(
      expect.stringContaining('<strong>Vento forte</strong>'),
    );

    // O capítulo, agora dividido em cenas, não tem mais texto próprio.
    await $('nav[aria-label="Estrutura do livro"]').$('a*=Partida').click();
    await expect($('main')).toHaveText(expect.stringContaining('dividido em cenas'));
    await expect($('[role="textbox"]')).not.toBeExisting();
  });

  it('ao fechar a janela logo depois de digitar, o texto é salvo antes', async () => {
    await $('main').$('a=No cais').click();
    await typeAtEnd('No cais', ' Fim.');
    // O mesmo caminho do botão de fechar: o lado Rust chama este tratador.
    await browser.execute(() => {
      (window as { __ENREDO_CLOSE_REQUESTED__?: () => void }).__ENREDO_CLOSE_REQUESTED__?.();
    });
    await browser.waitUntil(
      async () => {
        try {
          await browser.getTitle();
          return false;
        } catch {
          return true;
        }
      },
      { timeout: 10000, timeoutMsg: 'a janela não fechou' },
    );
  });

  it('depois de reabrir o aplicativo, o texto e a formatação continuam', async () => {
    await browser.reloadSession();
    await $('li[data-project-id] h3 a').click();
    await $('li[data-book-id] h3 a').waitForDisplayed();
    // O fechamento foi normal: nenhum aviso de sessão interrompida.
    await expect($('section[aria-labelledby="sessao-anterior"]')).not.toBeExisting();
    await openBook();
    await nodeRow('Cena: No cais').$('[data-row-main]').click();

    await expect(editor('No cais')).toHaveText(expect.stringContaining('Era uma vez um barco.'));
    // O fim do texto fica na citação ou no parágrafo vazio depois dela, conforme o
    // sistema leva o cursor com Ctrl+End; o que importa é que "Fim." foi gravado.
    await expect(editor('No cais')).toHaveText(expect.stringContaining('Diz o capitao.'));
    await expect(editor('No cais')).toHaveText(expect.stringMatching(/Fim\.$/));
    await expect(editor('No cais')).toHaveHTML(
      expect.stringContaining('<strong>Vento forte</strong>'),
    );
    await expect(editor('No cais')).toHaveHTML(expect.stringContaining('<blockquote>'));
    await expect(saveStatus()).toHaveText(expect.stringMatching(/^Salvo às \d\d:\d\d$/));
    await expect(wordCount()).toHaveText('11 palavras');
  });
});
