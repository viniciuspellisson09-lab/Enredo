import path from 'node:path';

import { $, $$, browser, expect } from '@wdio/globals';

/** Captura opcional, para revisão visual fora do teste (ENREDO_E2E_SCREENSHOTS=pasta). */
async function capture(name: string): Promise<void> {
  const directory = process.env.ENREDO_E2E_SCREENSHOTS;
  if (directory) {
    await browser.saveScreenshot(path.join(directory, `${name}.png`));
  }
}

const dialog = () => $('[role="dialog"]');
const menuItem = (label: string) => $(`//*[@role="menuitem"][normalize-space(.)="${label}"]`);
const bookRow = (title: string) => $(`//li[@data-book-id][.//h3[normalize-space(.)="${title}"]]`);
/** Linha da estrutura pelo rótulo, por exemplo `Capítulo: A chegada`. */
const nodeRow = (label: string) =>
  $(`//li[@data-node-id][.//*[@data-row-main][@aria-label="${label}"]]`);
const trashRow = (title: string) =>
  $(`//li[@data-trash-id][.//button[@aria-label="Restaurar ${title}"]]`);

async function submitDialog(fields: Record<string, string>): Promise<void> {
  await dialog().waitForDisplayed();
  for (const [name, value] of Object.entries(fields)) {
    await dialog().$(`[name="${name}"]`).setValue(value);
  }
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

async function chooseAction(title: string, action: string): Promise<void> {
  await $(`button[aria-label="Ações de ${title}"]`).click();
  await menuItem(action).waitForDisplayed();
  await menuItem(action).click();
}

/** Estrutura como aparece na tela: recuo e rótulo de cada linha. */
async function structure(): Promise<string[]> {
  return browser.execute(() =>
    Array.from(document.querySelectorAll<HTMLElement>('li[data-node-id]')).map((item) => {
      const depth = Math.round(parseFloat(item.style.paddingLeft) / 1.5);
      const label = item.querySelector('[data-row-main]')?.getAttribute('aria-label') ?? '';
      return '  '.repeat(depth) + label;
    }),
  );
}

async function expectStructure(expected: string[]): Promise<void> {
  await browser.waitUntil(
    async () => JSON.stringify(await structure()) === JSON.stringify(expected),
    {
      timeoutMsg: `a estrutura não chegou ao esperado: ${JSON.stringify(expected)}`,
    },
  );
}

async function focusedLabel(): Promise<string | null> {
  return browser.execute(() => document.activeElement?.getAttribute('aria-label') ?? null);
}

/** Põe o foco do teclado em uma linha, sem clicar (clicar abre o texto). */
async function focusRow(label: string): Promise<void> {
  await browser.execute((wanted) => {
    const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-row-main]'));
    rows.find((row) => row.getAttribute('aria-label') === wanted)?.focus();
  }, label);
  expect(await focusedLabel()).toBe(label);
}

async function pressWithAlt(key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight') {
  await browser.keys(['Alt', key]);
}

/**
 * Arrasta uma linha pela alça e solta sobre outra, na metade de cima ou de
 * baixo, com o ponteiro de verdade (as mesmas ações de um mouse).
 */
async function drag(title: string, overLabel: string, side: 'before' | 'after'): Promise<void> {
  const handle = $(`button[aria-label="Arrastar ${title}"]`);
  const target = nodeRow(overLabel);
  await handle.scrollIntoView({ block: 'center' });
  const { height } = await target.getSize();
  const offset = Math.round(height / 4) * (side === 'before' ? -1 : 1);
  await browser
    .action('pointer', { parameters: { pointerType: 'mouse' } })
    .move({ origin: handle })
    .down()
    .pause(50)
    // Um primeiro movimento curto, para passar da distância que inicia o arrasto.
    .move({ origin: handle, x: 0, y: 12, duration: 100 })
    .move({ origin: target, x: 0, y: offset, duration: 250 })
    .pause(150)
    .up()
    .perform();
}

const INITIAL = [
  'Capítulo: Prólogo',
  'Parte: Parte Um',
  '  Capítulo: A chegada',
  '    Cena: A estação',
  '    Cena: A casa',
  '  Capítulo: O sótão',
  'Capítulo: Epílogo',
];

describe('livros, estrutura e lixeira', () => {
  it('cria um projeto e o primeiro livro', async () => {
    await $('button=Criar o primeiro projeto').click();
    await submitDialog({ name: 'A Casa das Marés' });
    await $('li[data-project-id] h3 a').click();
    await expect($('h1')).toHaveText('A Casa das Marés');

    await expect($('#livros')).toHaveText(expect.stringContaining('Nenhum livro neste projeto'));
    await $('button=Criar o primeiro livro').click();
    await submitDialog({ title: 'Livro Um', subtitle: 'As irmãs', genre: 'Romance' });

    await expect(bookRow('Livro Um')).toBeDisplayed();
    await expect(bookRow('Livro Um')).toHaveText(expect.stringContaining('As irmãs'));
    await expect(bookRow('Livro Um')).toHaveText(expect.stringContaining('Sem capítulos ainda'));
  });

  it('cria um segundo livro e muda a ordem dos dois', async () => {
    await $('button=Novo livro').click();
    await submitDialog({ title: 'Livro Dois' });
    await expect(bookRow('Livro Dois')).toBeDisplayed();

    const titles = () => $$('li[data-book-id] h3').map((heading) => heading.getText());
    expect(await titles()).toEqual(['Livro Um', 'Livro Dois']);

    await chooseAction('Livro Dois', 'Mover para cima');
    await browser.waitUntil(async () => (await titles()).join() === 'Livro Dois,Livro Um');

    await chooseAction('Livro Dois', 'Mover para baixo');
    await browser.waitUntil(async () => (await titles()).join() === 'Livro Um,Livro Dois');
  });

  it('monta a estrutura: parte, capítulos e cenas', async () => {
    await bookRow('Livro Um').$('h3 a').click();
    await expect($('h1')).toHaveText('Livro Um');
    await expect($('main')).toHaveText(
      expect.stringContaining('Este livro ainda não tem capítulos'),
    );

    await $('button=Novo capítulo').click();
    await submitDialog({ title: 'Prólogo' });
    await $('button=Nova parte').click();
    await submitDialog({ title: 'Parte Um' });

    await nodeRow('Parte: Parte Um').$('button[aria-label="Novo capítulo nesta parte"]').click();
    await submitDialog({ title: 'A chegada' });
    await nodeRow('Parte: Parte Um').$('button[aria-label="Novo capítulo nesta parte"]').click();
    await submitDialog({ title: 'O sótão' });

    const addScene = 'button[aria-label="Nova cena neste capítulo"]';
    await nodeRow('Capítulo: A chegada').$(addScene).click();
    await submitDialog({ title: 'A estação' });
    await nodeRow('Capítulo: A chegada').$(addScene).click();
    await submitDialog({ title: 'A casa' });

    await $('button=Novo capítulo').click();
    await submitDialog({ title: 'Epílogo' });

    await expectStructure(INITIAL);
    await expect($('main')).toHaveText(expect.stringContaining('1 parte · 4 capítulos · 2 cenas'));
    await capture('fase1-estrutura');
  });

  it('edita o título e o resumo de um capítulo', async () => {
    // Clicar no capítulo abre o texto; título e resumo ficam no menu do item.
    await chooseAction('O sótão', 'Editar título e resumo');
    await dialog().waitForDisplayed();
    await expect(dialog().$('[name="title"]')).toHaveValue('O sótão');
    await capture('fase1-editar-capitulo');
    await submitDialog({ title: 'O sótão', summary: 'Uma caixa esquecida muda tudo.' });

    // O resumo é cortado em duas linhas na tela, e o WebDriver do WebKit não
    // devolve texto cortado assim: confere pelo conteúdo da linha.
    await expect(nodeRow('Capítulo: O sótão')).toHaveHTML(
      expect.stringContaining('Uma caixa esquecida muda tudo.'),
    );
  });

  it('reordena pelo teclado, com Alt e as setas, sem perder o foco', async () => {
    await focusRow('Capítulo: A chegada');

    // Para baixo: troca com "O sótão" e leva as cenas junto.
    await pressWithAlt('ArrowDown');
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: O sótão',
      '  Capítulo: A chegada',
      '    Cena: A estação',
      '    Cena: A casa',
      'Capítulo: Epílogo',
    ]);
    await browser.waitUntil(async () => (await focusedLabel()) === 'Capítulo: A chegada');

    // Para fora da parte: logo depois dela.
    await pressWithAlt('ArrowLeft');
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: O sótão',
      'Capítulo: A chegada',
      '  Cena: A estação',
      '  Cena: A casa',
      'Capítulo: Epílogo',
    ]);
    // O atalho não pode virar "voltar" do navegador: a tela continua a mesma.
    await expect($('h1')).toHaveText('Livro Um');
    await browser.waitUntil(async () => (await focusedLabel()) === 'Capítulo: A chegada');

    // De volta para dentro da parte acima, e para cima: tudo como antes.
    await pressWithAlt('ArrowRight');
    await browser.waitUntil(async () => (await structure())[3] === '  Capítulo: A chegada');
    await browser.waitUntil(async () => (await focusedLabel()) === 'Capítulo: A chegada');
    await pressWithAlt('ArrowUp');
    await expectStructure(INITIAL);
  });

  it('cena na borda do capítulo passa ao capítulo vizinho pelo teclado', async () => {
    await focusRow('Cena: A casa');
    await pressWithAlt('ArrowDown');
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: A chegada',
      '    Cena: A estação',
      '  Capítulo: O sótão',
      '    Cena: A casa',
      'Capítulo: Epílogo',
    ]);

    await browser.waitUntil(async () => (await focusedLabel()) === 'Cena: A casa');
    await pressWithAlt('ArrowUp');
    await expectStructure(INITIAL);
  });

  it('reordena arrastando: capítulo dentro da parte', async () => {
    // "O sótão" solto na metade de cima de "A chegada": passa a vir antes.
    await drag('O sótão', 'Capítulo: A chegada', 'before');
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: O sótão',
      '  Capítulo: A chegada',
      '    Cena: A estação',
      '    Cena: A casa',
      'Capítulo: Epílogo',
    ]);
  });

  it('arrastando: cena para outro capítulo e capítulo para dentro da parte', async () => {
    // Cena solta logo abaixo da linha de um capítulo: primeira cena dele.
    await drag('A casa', 'Capítulo: O sótão', 'after');
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: O sótão',
      '    Cena: A casa',
      '  Capítulo: A chegada',
      '    Cena: A estação',
      'Capítulo: Epílogo',
    ]);

    // Capítulo da raiz solto logo abaixo da linha da parte: primeiro capítulo dela.
    await drag('Epílogo', 'Parte: Parte Um', 'after');
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: Epílogo',
      '  Capítulo: O sótão',
      '    Cena: A casa',
      '  Capítulo: A chegada',
      '    Cena: A estação',
    ]);
    await capture('fase1-estrutura-reordenada');
  });

  it('soltar em lugar que a hierarquia não permite não muda nada', async () => {
    const before = await structure();
    // Uma cena não pode ficar logo abaixo de uma parte (ali cabe um capítulo).
    await drag('A casa', 'Parte: Parte Um', 'after');
    await browser.pause(400);
    expect(await structure()).toEqual(before);
  });

  it('exclui um capítulo com as cenas, desfaz, e exclui de novo', async () => {
    await chooseAction('O sótão', 'Mover para a lixeira');
    await expect($('main')).toHaveText(expect.stringContaining('“O sótão” foi para a lixeira.'));
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: Epílogo',
      '  Capítulo: A chegada',
      '    Cena: A estação',
    ]);

    await $('button=Desfazer').click();
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: Epílogo',
      '  Capítulo: O sótão',
      '    Cena: A casa',
      '  Capítulo: A chegada',
      '    Cena: A estação',
    ]);

    await chooseAction('O sótão', 'Mover para a lixeira');
    await chooseAction('A estação', 'Mover para a lixeira');
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: Epílogo',
      '  Capítulo: A chegada',
    ]);
  });

  it('a lixeira mostra o que saiu; restaurar devolve ao lugar', async () => {
    await $('a=Voltar ao projeto').click();
    await expect($('h1')).toHaveText('A Casa das Marés');
    await expect($('#manutencao')).toHaveText(expect.stringContaining('2 itens'));
    await capture('fase1-livros');

    await $('#manutencao a').click();
    await expect($('h1')).toHaveText('Lixeira');
    await expect($$('li[data-trash-id]')).toBeElementsArrayOfSize(2);
    await expect(trashRow('O sótão')).toHaveText(expect.stringContaining('Leva junto 1 item'));
    await expect(trashRow('O sótão')).toHaveText(
      expect.stringContaining('Do livro “Livro Um”, em “Parte Um”'),
    );
    await capture('fase1-lixeira');

    await $('button[aria-label="Restaurar O sótão"]').click();
    await expect($$('li[data-trash-id]')).toBeElementsArrayOfSize(1);
  });

  it('apagar de vez pede confirmação; cancelar não apaga', async () => {
    await $('button[aria-label="Apagar A estação de vez"]').click();
    await dialog().waitForDisplayed();
    await expect(dialog()).toHaveText(expect.stringContaining('Não há como desfazer'));
    await capture('fase1-apagar-de-vez');
    await dialog().$('button=Cancelar').click();
    await dialog().waitForExist({ reverse: true });
    await expect($$('li[data-trash-id]')).toBeElementsArrayOfSize(1);

    await $('button[aria-label="Apagar A estação de vez"]').click();
    await dialog().waitForDisplayed();
    await dialog().$('button=Apagar de vez').click();
    await dialog().waitForExist({ reverse: true });
    await expect($('main')).toHaveText(expect.stringContaining('A lixeira está vazia.'));
  });

  it('a verificação de estrutura não encontra problemas depois de tudo isso', async () => {
    await $('ul[aria-label="Seções do projeto"]').$('a=Manuscrito').click();
    await expect($('h1')).toHaveText('A Casa das Marés');
    await expect(bookRow('Livro Um')).toHaveText(
      expect.stringContaining('1 parte · 4 capítulos · 1 cena'),
    );

    await $('button=Verificar estrutura').click();
    await expect($('#manutencao')).toHaveText(
      expect.stringContaining('Nenhum problema encontrado.'),
    );
  });

  it('livro excluído vai para a lixeira com tudo e volta inteiro', async () => {
    await chooseAction('Livro Um', 'Mover para a lixeira');
    await expect($('#livros')).toHaveText(
      expect.stringContaining('“Livro Um” foi para a lixeira.'),
    );
    await expect(bookRow('Livro Um')).not.toBeExisting();

    await $('button=Desfazer').click();
    await expect(bookRow('Livro Um')).toBeDisplayed();
    await expect(bookRow('Livro Um')).toHaveText(
      expect.stringContaining('1 parte · 4 capítulos · 1 cena'),
    );
  });

  it('depois de fechar e reabrir o aplicativo, a estrutura continua como ficou', async () => {
    await browser.reloadSession();

    await $('li[data-project-id] h3 a').click();
    await expect($('h1')).toHaveText('A Casa das Marés');
    // O livro restaurado volta para o fim da lista.
    const titles = await $$('li[data-book-id] h3').map((heading) => heading.getText());
    expect(titles).toEqual(['Livro Dois', 'Livro Um']);

    await bookRow('Livro Um').$('h3 a').click();
    await expectStructure([
      'Capítulo: Prólogo',
      'Parte: Parte Um',
      '  Capítulo: Epílogo',
      '  Capítulo: O sótão',
      '    Cena: A casa',
      '  Capítulo: A chegada',
    ]);
    // O resumo é cortado em duas linhas na tela, e o WebDriver do WebKit não
    // devolve texto cortado assim: confere pelo conteúdo da linha.
    await expect(nodeRow('Capítulo: O sótão')).toHaveHTML(
      expect.stringContaining('Uma caixa esquecida muda tudo.'),
    );
  });
});
