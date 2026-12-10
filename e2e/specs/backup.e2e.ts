import fs from 'node:fs';
import path from 'node:path';

import { $, $$, browser, expect } from '@wdio/globals';

/** Captura opcional, para revisão visual fora do teste (ENREDO_E2E_SCREENSHOTS=pasta). */
async function capture(name: string): Promise<void> {
  const directory = process.env.ENREDO_E2E_SCREENSHOTS;
  if (directory) {
    await browser.saveScreenshot(path.join(directory, `${name}.png`));
  }
}

const dataDir = () => process.env.ENREDO_DATA_DIR ?? '';
/** Com ENREDO_DATA_DIR, a pasta de backups padrão fica dentro dela. */
const backupDir = () => path.join(dataDir(), 'Backups');
const backupFiles = () =>
  fs.existsSync(backupDir())
    ? fs
        .readdirSync(backupDir())
        .filter((name) => name.endsWith('.enredo'))
        .sort()
    : [];

const dialog = () => $('[role="dialog"]');
const backupsSection = () => $('section#backups');
const backupItem = (file: string) => $(`li[data-backup-file="${file}"]`);
const nodeRow = (label: string) =>
  $(`//li[@data-node-id][.//*[@data-row-main][@aria-label="${label}"]]`);
const editor = () => $('[role="textbox"][aria-label="Texto de Começo"]');
const saveStatus = () => $('[data-save-status]');

const TEXT = 'Hoje começou a chuva.';
/** Cópia adulterada de um backup válido, colocada na pasta de backups. */
const DAMAGED = 'diario_2000-01-01_0000.enredo';

async function submitDialog(fields: Record<string, string>): Promise<void> {
  await dialog().waitForDisplayed();
  for (const [name, value] of Object.entries(fields)) {
    await dialog().$(`[name="${name}"]`).setValue(value);
  }
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

async function openProject(name: string): Promise<void> {
  await $('nav').$('a=Biblioteca').click();
  await $('main').$(`a=${name}`).click();
  await expect($('h1')).toHaveText(name);
}

describe('backups', () => {
  let original = '';

  it('faz um backup manual do projeto', async () => {
    await $('button=Criar o primeiro projeto').click();
    await submitDialog({ name: 'Diário' });
    await $('li[data-project-id] h3 a').click();
    await $('button=Criar o primeiro livro').click();
    await submitDialog({ title: 'Caderno' });
    await $('li[data-book-id] h3 a').click();
    await $('button=Novo capítulo').click();
    await submitDialog({ title: 'Começo' });
    await nodeRow('Capítulo: Começo').$('[data-row-main]').click();
    await editor().click();
    await editor().addValue(TEXT);
    await expect(saveStatus()).toHaveAttribute('data-save-status', 'saved', { wait: 10000 });

    await openProject('Diário');
    await backupsSection().$('button=Fazer backup agora').click();
    await expect(backupsSection().$('[role="status"]')).toHaveText(
      expect.stringContaining('Backup feito: diario_'),
    );

    // Voltar à Biblioteca fechou o projeto alterado: houve também um backup
    // automático. O manual não tem sufixo no nome.
    const files = backupFiles();
    expect(files.filter((name) => name.endsWith('_auto.enredo'))).toHaveLength(1);
    const manual = files.filter((name) => !name.endsWith('_auto.enredo'));
    expect(manual).toHaveLength(1);
    original = manual[0] ?? '';
    expect(original).toMatch(/^diario_\d{4}-\d{2}-\d{2}_\d{4}\.enredo$/);
    await expect(backupItem(original)).toHaveText(expect.stringContaining('Manual'));
    await backupsSection().scrollIntoView();
    await capture('fase1-backups');
  });

  it('restaura o backup como um projeto novo, com o mesmo texto', async () => {
    await backupItem(original).$('button').click();
    await dialog().waitForDisplayed();
    await expect(dialog()).toHaveText(expect.stringContaining('Backup de “Diário”'));
    await submitDialog({ name: 'Diário restaurado' });

    await expect($('h1')).toHaveText('Diário restaurado');
    await $('li[data-book-id] h3 a').click();
    await nodeRow('Capítulo: Começo').$('[data-row-main]').click();
    await expect(editor()).toHaveText(TEXT);

    // O original continua na biblioteca, intacto.
    await $('nav').$('a=Biblioteca').click();
    await expect($$('li[data-project-id]')).toBeElementsArrayOfSize(2);
  });

  it('um backup danificado é recusado com o motivo, e nada é criado', async () => {
    // Inverte um byte no meio dos dados do projeto (antes do manifesto).
    const bytes = fs.readFileSync(path.join(backupDir(), original));
    bytes[200] = (bytes[200] ?? 0) ^ 0xff;
    fs.writeFileSync(path.join(backupDir(), DAMAGED), bytes);

    await openProject('Diário');
    await backupItem(DAMAGED).$('button').click();
    await dialog().waitForDisplayed();
    await expect(dialog()).toHaveText(expect.stringContaining('não pode ser restaurado'));
    await expect(dialog().$('[role="alert"]')).toHaveText(
      expect.stringContaining('o arquivo foi alterado ou danificado'),
    );
    await expect(dialog().$('[role="alert"]')).toHaveText(
      expect.stringContaining('Nada foi criado nem alterado.'),
    );
    await capture('fase1-backup-danificado');
    await dialog().$('button=Entendi').click();
    await dialog().waitForExist({ reverse: true });

    await $('nav').$('a=Biblioteca').click();
    await expect($$('li[data-project-id]')).toBeElementsArrayOfSize(2);
  });

  it('exclui o projeto só com o nome digitado, depois de um backup final', async () => {
    const libraryDir = path.join(dataDir(), 'library');
    const foldersBefore = fs.readdirSync(libraryDir).length;

    await openProject('Diário');
    await $('section#excluir').$('button').click();
    await dialog().waitForDisplayed();
    const confirm = dialog().$('button[type="submit"]');
    await dialog().$('[name="confirmName"]').setValue('Diario');
    await expect(confirm).toBeDisabled();
    await dialog().$('[name="confirmName"]').setValue('Diário');
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(dialog()).toHaveText(expect.stringContaining('Projeto excluído'));
    const finalBackup = backupFiles().find((name) => name.endsWith('_antes-de-excluir.enredo'));
    expect(finalBackup).toBeDefined();
    await expect(dialog()).toHaveText(expect.stringContaining(finalBackup ?? '?'));
    await dialog().$('button=Ir para a Biblioteca').click();

    await expect($$('li[data-project-id]')).toBeElementsArrayOfSize(1);
    await expect($('li[data-project-id] h3 a')).toHaveText('Diário restaurado');
    expect(fs.readdirSync(libraryDir)).toHaveLength(foldersBefore - 1);
    // Backups anteriores à exclusão continuam na pasta.
    expect(backupFiles()).toEqual(expect.arrayContaining([original, DAMAGED]));
  });

  it('as Configurações mostram a pasta de backups em uso', async () => {
    await $('nav').$('a=Configurações').click();
    const section = $('section#backups');
    await section.scrollIntoView();
    await expect(section).toHaveText(expect.stringContaining(backupDir()));
    await expect(section).toHaveText(expect.stringContaining('Pasta padrão'));
    await capture('fase1-config-backups');
  });
});
