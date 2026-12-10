import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { $, $$, browser, expect } from '@wdio/globals';

const libraryDir = () => path.join(process.env.ENREDO_DATA_DIR ?? '', 'library');

/** Pastas de projeto existentes em disco, em ordem alfabética. */
const projectFolders = () =>
  fs
    .readdirSync(libraryDir(), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

/** Captura opcional, para revisão visual fora do teste (ENREDO_E2E_SCREENSHOTS=pasta). */
async function capture(name: string): Promise<void> {
  const directory = process.env.ENREDO_E2E_SCREENSHOTS;
  if (directory) {
    await browser.saveScreenshot(path.join(directory, `${name}.png`));
  }
}

const card = (name: string) => $(`//li[@data-project-id][.//h3[normalize-space(.)="${name}"]]`);
const dialog = () => $('[role="dialog"]');

async function chooseAction(project: string, action: string): Promise<void> {
  await $(`button[aria-label="Ações de ${project}"]`).click();
  const item = $(`//*[@role="menuitem"][normalize-space(.)="${action}"]`);
  await item.waitForDisplayed();
  await item.click();
}

async function goToLibrary(): Promise<void> {
  await $('nav a[href$="#/"]').click();
  await expect($('h1')).toHaveText('Biblioteca');
}

async function goToSettings(): Promise<void> {
  await $('nav a[href$="/settings"]').click();
  await expect($('h1')).toHaveText('Configurações');
}

describe('biblioteca de projetos', () => {
  it('começa vazia, sem nenhuma pasta de projeto', async () => {
    await expect($('h1')).toHaveText('Biblioteca');
    await expect($('main')).toHaveText(expect.stringContaining('Nenhum projeto ainda'));
    expect(projectFolders()).toEqual([]);
    await capture('biblioteca-vazia');
  });

  it('cria um projeto, com pasta e banco próprios em disco', async () => {
    await $('button=Criar o primeiro projeto').click();
    await dialog().waitForDisplayed();
    await dialog().$('input[name="name"]').setValue('A Casa das Marés');
    await dialog().$('input[name="genre"]').setValue('Romance');
    await dialog()
      .$('textarea[name="description"]')
      .setValue('Três irmãs voltam à casa da avó, no litoral.');
    await capture('biblioteca-novo-projeto');
    await dialog().$('button[type="submit"]').click();

    await dialog().waitForExist({ reverse: true });
    await expect(card('A Casa das Marés')).toBeDisplayed();
    await expect(card('A Casa das Marés')).toHaveText(expect.stringContaining('Romance'));

    const folders = projectFolders();
    expect(folders).toHaveLength(1);
    expect(folders[0]).toMatch(/^a-casa-das-mares-[0-9a-z]{8}$/);
    const projectDir = path.join(libraryDir(), folders[0] ?? '');
    expect(fs.existsSync(path.join(projectDir, 'project.db'))).toBe(true);
  });

  it('abre o projeto, mostra os dados gravados e volta para a Biblioteca', async () => {
    await card('A Casa das Marés').$('h3 a').click();

    await expect($('h1')).toHaveText('A Casa das Marés');
    await expect($('main')).toHaveText(
      expect.stringContaining('Três irmãs voltam à casa da avó, no litoral.'),
    );
    await expect($('#livros')).toHaveText(expect.stringContaining('Nenhum livro neste projeto'));
    await capture('projeto');

    await $('main a[href$="#/"]').click();
    await expect($('h1')).toHaveText('Biblioteca');
    await expect(card('A Casa das Marés')).toHaveText(expect.stringContaining('Aberto em'));
  });

  it('edita as informações; a pasta em disco continua a mesma', async () => {
    const before = projectFolders();

    await chooseAction('A Casa das Marés', 'Editar informações');
    await dialog().waitForDisplayed();
    await expect(dialog().$('input[name="name"]')).toHaveValue('A Casa das Marés');
    await dialog().$('input[name="name"]').setValue('A Casa das Marés Altas');
    await dialog().$('button[type="submit"]').click();

    await dialog().waitForExist({ reverse: true });
    await expect(card('A Casa das Marés Altas')).toBeDisplayed();
    await expect(card('A Casa das Marés')).not.toBeExisting();
    expect(projectFolders()).toEqual(before);
  });

  it('duplica: surge um segundo projeto, com outra pasta', async () => {
    await chooseAction('A Casa das Marés Altas', 'Duplicar');
    await dialog().waitForDisplayed();
    await expect(dialog().$('input[name="name"]')).toHaveValue('A Casa das Marés Altas (cópia)');
    await dialog().$('input[name="name"]').setValue('Marés, outra versão');
    await dialog().$('button[type="submit"]').click();

    await dialog().waitForExist({ reverse: true });
    await expect(card('Marés, outra versão')).toBeDisplayed();
    await expect(card('A Casa das Marés Altas')).toBeDisplayed();

    const folders = projectFolders();
    expect(folders).toHaveLength(2);
    expect(folders.some((folder) => folder.startsWith('mares-outra-versao-'))).toBe(true);
  });

  it('arquiva a cópia, que passa para a seção de arquivados', async () => {
    await chooseAction('Marés, outra versão', 'Arquivar');

    const archived = $('#arquivados');
    await archived.waitForDisplayed();
    await expect(archived).toHaveText(expect.stringContaining('Marés, outra versão'));
    await expect($('#projetos')).not.toHaveText(expect.stringContaining('Marés, outra versão'));
    await expect($$('li[data-project-id]')).toBeElementsArrayOfSize(2);
    await capture('biblioteca');
  });

  it('pasta fora do lugar: avisa sem apagar nada, e o projeto volta quando a pasta volta', async () => {
    const folder = projectFolders().find((name) => name.startsWith('mares-outra-versao-'));
    if (!folder) throw new Error('pasta da cópia não encontrada');
    const original = path.join(libraryDir(), folder);
    // Destino dentro da pasta de dados do teste, que é descartada inteira no fim.
    const parking = path.join(process.env.ENREDO_DATA_DIR ?? os.tmpdir(), 'fora-da-biblioteca');
    fs.mkdirSync(parking);
    const away = path.join(parking, folder);
    fs.renameSync(original, away);

    // A Biblioteca relê o disco cada vez que é aberta.
    await goToSettings();
    await goToLibrary();
    const missing = card('Marés, outra versão');
    await expect(missing).toHaveText(expect.stringContaining('Pasta não encontrada'));
    await expect(missing.$('h3 a')).not.toBeExisting();
    await capture('biblioteca-pasta-ausente');

    fs.renameSync(away, original);
    await goToSettings();
    await goToLibrary();
    await expect(card('Marés, outra versão').$('h3 a')).toBeExisting();
    await expect(card('Marés, outra versão')).not.toHaveText(
      expect.stringContaining('Pasta não encontrada'),
    );
  });

  it('depois de fechar e reabrir o aplicativo, os projetos continuam como estavam', async () => {
    await browser.reloadSession();

    await expect($('h1')).toHaveText('Biblioteca');
    await expect($('#projetos')).toHaveText(expect.stringContaining('A Casa das Marés Altas'));
    await expect($('#arquivados')).toHaveText(expect.stringContaining('Marés, outra versão'));
    await expect($$('li[data-project-id]')).toBeElementsArrayOfSize(2);

    await card('A Casa das Marés Altas').$('h3 a').click();
    await expect($('h1')).toHaveText('A Casa das Marés Altas');
    await expect($('main')).toHaveText(expect.stringContaining('Romance'));
  });
});
