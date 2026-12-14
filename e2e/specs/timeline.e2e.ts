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
const dated = () => $('ol[aria-label="Acontecimentos em ordem"]');
const views = () => $('nav[aria-label="Vistas da cronologia"]');

/**
 * Preenche uma data pelas partes e grava saindo do grupo (clique num ponto
 * neutro da tela). `month` é o nome do mês no calendário.
 */
async function fillDate(
  label: string,
  date: { day?: string; month?: string; year: string },
  outside: string,
): Promise<void> {
  if (date.day) await $(`input[aria-label="${label}: Dia"]`).setValue(date.day);
  if (date.month) await $(`select[aria-label="${label}: Mês"]`).selectByVisibleText(date.month);
  await $(`input[aria-label="${label}: Ano"]`).setValue(date.year);
  await $(outside).click();
}

/** Cria um acontecimento pela Cronologia; a ficha dele abre no Mundo. */
async function newEvent(name: string): Promise<void> {
  await projectNav().$('a=Cronologia').click();
  await $('main').$('button*=Novo acontecimento').click();
  await dialog().waitForDisplayed();
  await dialog().$('[name="name"]').setValue(name);
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
  await expect(sheet(name)).toBeDisplayed();
}

describe('cronologia', () => {
  it('prepara um projeto com um capítulo e uma personagem com nascimento', async () => {
    await $('button=Criar o primeiro projeto').click();
    await dialog().waitForDisplayed();
    await dialog().$('[name="name"]').setValue('Ilha do Farol');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    await $('li[data-project-id] h3 a').click();

    await $('button=Criar o primeiro livro').click();
    await dialog().waitForDisplayed();
    await dialog().$('[name="title"]').setValue('Marés');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    await $('li[data-book-id] h3 a').click();
    await $('button=Novo capítulo').click();
    await dialog().waitForDisplayed();
    await dialog().$('[name="title"]').setValue('A chegada');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });

    await projectNav().$('a=Personagens').click();
    await $('main').$('button*=Nova ficha').click();
    await $('input[aria-label="Nome da nova ficha"]').setValue('Inês');
    await $('main').$('button=Criar ficha').click();
    await expect(sheet('Inês')).toBeDisplayed();
    await fillDate('Data de nascimento', { year: '1900' }, 'article[aria-label="Inês"] header');
    await expect($('input[aria-label="Data de nascimento: Ano"]')).toHaveValue('1900');
  });

  it('um acontecimento ganha data, participante e capítulo', async () => {
    await newEvent('O naufrágio');
    await fillDate(
      'Início',
      { day: '12', month: 'Maio', year: '1890' },
      'h3[id^="participantes-"]',
    );
    await expect($('[role="group"][aria-label="Fim"]')).toBeDisplayed();

    const people = sheet('O naufrágio').$('section[aria-labelledby^="participantes-"]');
    await people.$('select[aria-label="Novo participante"]').selectByVisibleText('Inês');
    await people.$('button*=Acrescentar').click();
    const role = people.$('input[aria-label="Papel de Inês"]');
    await role.waitForDisplayed();
    await role.setValue('testemunha');
    await browser.keys('Enter');

    const manuscript = sheet('O naufrágio').$('section[aria-labelledby^="manuscrito-"]');
    await manuscript
      .$('select[aria-label="Ligar a um capítulo ou cena"]')
      .selectByVisibleText('Capítulo: A chegada');
    await manuscript.$('button*=Ligar').click();
    await expect(manuscript.$('ul[aria-label="Capítulos e cenas de O naufrágio"]')).toHaveText(
      expect.stringContaining('Capítulo: A chegada'),
    );
    await captureBothThemes('fase2-acontecimento');
  });

  it('a Cronologia ordena, junta os simultâneos e avisa o que não fecha', async () => {
    await newEvent('A festa do farol');
    await fillDate(
      'Início',
      { day: '12', month: 'Maio', year: '1890' },
      'h3[id^="participantes-"]',
    );
    await expect($('[role="group"][aria-label="Fim"]')).toBeDisplayed();
    await newEvent('A tempestade');
    await fillDate('Início', { year: '1889' }, 'h3[id^="participantes-"]');
    await expect($('[role="group"][aria-label="Fim"]')).toBeDisplayed();
    await newEvent('A lenda');

    await projectNav().$('a=Cronologia').click();
    await expect($('h1')).toHaveText('Cronologia');
    const row = (index: number) => dated().$$('li')[index];
    await expect(dated().$$('li')).toBeElementsArrayOfSize(2);
    await expect(row(0)).toHaveText(expect.stringContaining('A tempestade'));
    await expect(row(1)).toHaveText(expect.stringContaining('12 de maio de 1890'));
    await expect(row(1)).toHaveText(expect.stringMatching(/simultâneos/i));
    await expect(row(1)).toHaveText(expect.stringContaining('Com Inês'));
    await expect($('main')).toHaveText(
      expect.stringContaining('Em aberto na verificação: 1 conflito e nenhum aviso.'),
    );
    await expect($('ol[aria-label="Sem data"]')).toHaveText(expect.stringContaining('A lenda'));

    // Um período que cobre o naufrágio e a festa, mas não a tempestade.
    await $('main').$('button*=Novo período').click();
    await dialog().waitForDisplayed();
    await dialog().$('[name="name"]').setValue('Era dos faróis');
    await dialog().$('input[aria-label="Início do período: Ano"]').setValue('1890');
    await dialog().$('input[aria-label="Fim do período: Ano"]').setValue('1910');
    await dialog().$('[name="description"]').click();
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    await expect(row(1)).toHaveText(expect.stringMatching(/começa: era dos faróis/i));
    await expect($('ul[aria-label="Períodos"]')).toHaveText(expect.stringContaining('1890 a 1910'));
    await $('main').scrollIntoView();
    await captureBothThemes('fase2-cronologia');

    // Filtrar pela personagem deixa só o naufrágio.
    await $('select[aria-label="Filtrar por ficha"]').selectByVisibleText('Inês');
    await expect(dated().$$('article')).toBeElementsArrayOfSize(1);
    await $('select[aria-label="Filtrar por ficha"]').selectByVisibleText('Todas as fichas');
  });

  it('a verificação explica o conflito e aceita marcar como intencional', async () => {
    await views().$('a*=Verificação').click();
    const conflicts = $('ul[aria-label="Conflitos"]');
    await expect(conflicts).toHaveText(
      expect.stringContaining('Inês participa de “O naufrágio” antes de nascer.'),
    );
    await expect(conflicts.$('a=Inês')).toBeDisplayed();
    await expect(conflicts.$('a=O naufrágio')).toBeDisplayed();
    await captureBothThemes('fase3-verificacao');

    // O motivo é obrigatório.
    await conflicts.$('button=Marcar como intencional').click();
    await dialog().waitForDisplayed();
    await expect(dialog().$('button[type="submit"]')).toBeDisabled();
    await dialog().$('[name="reason"]').setValue('Ela conta a lenda que ouviu da avó');
    await captureBothThemes('fase3-marcar-intencional');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    await expect($('main')).toHaveText(expect.stringContaining('Nenhum conflito.'));
    const ignored = $('ul[aria-label="Marcados como intencionais"]');
    await expect(ignored).toHaveText(
      expect.stringContaining('Intencional: Ela conta a lenda que ouviu da avó'),
    );
    await ignored.$('button=Voltar a avisar').click();
    await expect(conflicts).toHaveText(expect.stringContaining('antes de nascer'));
  });

  it('a régua mostra o tempo em escala, com faixas e uma vista salva', async () => {
    await views().$('a=Régua').click();
    const all = $('ul[aria-label="Todos os acontecimentos"]');
    await expect(all.$$('li')).toBeElementsArrayOfSize(3);
    await expect($('ul[aria-label="Períodos"]')).toBeDisplayed();
    const width = async () => (await all.getSize()).width;
    const fitted = await width();
    await $('button[aria-label="Aproximar"]').click();
    await browser.waitUntil(async () => (await width()) > fitted * 1.5);
    await $('button=Ajustar').click();

    await $('button=Escolher faixas').click();
    await dialog().waitForDisplayed();
    await dialog().$('label*=Inês').click();
    await dialog().$('button=Mostrar').click();
    await dialog().waitForExist({ reverse: true });
    const ines = $('ul[aria-label="Inês"]');
    await expect(ines.$$('li')).toBeElementsArrayOfSize(1);
    await expect(ines.$('a')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('O naufrágio, 12 de maio de 1890'),
    );
    await $('button*=Salvar vista').click();
    await dialog().waitForDisplayed();
    await dialog().$('[name="name"]').setValue('Inês');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    await expect($('select[aria-label="Vista salva"]')).toHaveValue(expect.stringMatching(/.+/));
    await captureBothThemes('fase3-regua');
    await browser.setWindowSize(960, 640);
    await captureBothThemes('fase3-regua-960');
    await browser.setWindowSize(1280, 800);
    await views().$('a=Lista').click();
  });

  it('um calendário inventado entra na mesma linha do tempo', async () => {
    await projectNav().$('a=Ajustes').click();
    const section = $('section#calendarios');
    await section.scrollIntoView();
    await section.$('button*=Novo calendário').click();
    await dialog().waitForDisplayed();
    await dialog().$('[name="name"]').setValue('Calendário das Marés');
    await dialog().$('input[aria-label="Nome do mês 1"]').setValue('Cheia');
    await dialog().$('button*=Acrescentar mês').click();
    await dialog().$('input[aria-label="Nome do mês 2"]').setValue('Vazante');
    await dialog().$('button*=Acrescentar era').click();
    await dialog().$('input[aria-label="Nome da era 1"]').setValue('Era da Maré');
    await dialog().$('input[aria-label="Abreviação da era 1"]').setValue('EM');
    await fillDate(
      'Dia 1 do ano 1 cai em',
      { day: '1', month: 'Janeiro', year: '1800' },
      '[role="dialog"] h2',
    );
    await captureBothThemes('fase2-calendario-editor');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    await expect($('ul[aria-label="Calendários"]')).toHaveText(
      expect.stringContaining('Calendário das Marés'),
    );
    await captureBothThemes('fase2-calendarios');

    // 1/1/1800 é o dia 1 do ano 1 das Marés; 60 dias por ano.
    await projectNav().$('a=Cronologia').click();
    await $('label*=Datas em').$('select').selectByVisibleText('Calendário das Marés');
    await expect(dated().$$('li')[0]).toHaveText(expect.stringContaining('EM'));
  });

  it('tudo continua depois de reabrir o aplicativo', async () => {
    await browser.reloadSession();
    await $('li[data-project-id] h3 a').click();
    await projectNav().$('a=Cronologia').click();
    await expect(dated().$$('li')).toBeElementsArrayOfSize(2);
    await expect($('ul[aria-label="Períodos"]')).toHaveText(
      expect.stringContaining('Era dos faróis'),
    );
    await views().$('a=Régua').click();
    await expect($('select[aria-label="Vista salva"]')).toHaveText(expect.stringContaining('Inês'));
    await views().$('a=Lista').click();
    await dated().$('a=O naufrágio').click();
    await expect(sheet('O naufrágio')).toBeDisplayed();
    await expect($('input[aria-label="Início: Ano"]')).toHaveValue('1890');
    await expect($('input[aria-label="Papel de Inês"]')).toHaveValue('testemunha');
    await expect($('ul[aria-label="Capítulos e cenas de O naufrágio"]')).toHaveText(
      expect.stringContaining('A chegada'),
    );
  });
});
