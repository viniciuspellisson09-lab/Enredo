/**
 * Auditoria automática de acessibilidade (axe-core, regras WCAG 2.1 A e AA)
 * nas telas do aplicativo, com o aplicativo real, nos temas escuro e claro.
 *
 * O axe entra pela sessão do WebDriver só durante o teste: ele não faz
 * parte do aplicativo.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';

import { $, browser, expect } from '@wdio/globals';

const axeSource = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core'), 'utf8');

interface Violation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string[]; failureSummary?: string }[];
}

const dialog = () => $('[role="dialog"]');

async function submitDialog(fields: Record<string, string>): Promise<void> {
  await dialog().waitForDisplayed();
  for (const [name, value] of Object.entries(fields)) {
    await dialog().$(`[name="${name}"]`).setValue(value);
  }
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

/** Roda o axe na tela atual e devolve as violações, em texto legível. */
async function audit(screen: string): Promise<string[]> {
  // O código vai como script do próprio WebDriver: na página, a política de
  // conteúdo (sem `unsafe-eval`) recusaria carregá-lo.
  const injected = await browser.execute(
    `if (!window.axe) { ${axeSource}\n } return Boolean(window.axe);`,
  );
  if (!injected) throw new Error('não foi possível carregar o axe-core');
  const violations = await browser.execute(async () => {
    const axe = (
      window as unknown as {
        axe: { run: (context: Document, options: object) => Promise<{ violations: Violation[] }> };
      }
    ).axe;
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      resultTypes: ['violations'],
    });
    return result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        failureSummary: node.failureSummary,
      })),
    }));
  });
  return violations.map(
    (violation) =>
      `${screen}: ${violation.id} (${violation.impact ?? '?'}) ${violation.help} em ${violation.nodes
        .map(
          (node) =>
            `${node.target.join(' ')} [${(node.failureSummary ?? '').replaceAll('\n', ' ')}]`,
        )
        .join(', ')}`,
  );
}

const problems: string[] = [];

async function setTheme(dark: boolean): Promise<void> {
  await browser.execute((useDark: boolean) => {
    // Sem transições nem animações (o diálogo aparece com fade), as cores
    // ficam na hora: o axe mediria a cor do meio do caminho (a página permite
    // estilo próprio, `unsafe-inline`).
    if (!document.getElementById('sem-transicoes')) {
      const style = document.createElement('style');
      style.id = 'sem-transicoes';
      style.textContent =
        '*, *::before, *::after { transition: none !important; animation: none !important; }';
      document.head.append(style);
    }
    document.documentElement.classList.toggle('dark', useDark);
  }, dark);
}

async function auditBothThemes(screen: string): Promise<void> {
  problems.push(...(await audit(`${screen}, tema escuro`)));
  await setTheme(false);
  problems.push(...(await audit(`${screen}, tema claro`)));
  await setTheme(true);
}

describe('acessibilidade', () => {
  it('Biblioteca vazia e com um projeto', async () => {
    await expect($('h1')).toHaveText('Biblioteca');
    await auditBothThemes('Biblioteca vazia');
    await $('button=Criar o primeiro projeto').click();
    await dialog().waitForDisplayed();
    await auditBothThemes('Novo projeto (diálogo)');
    await dialog().$('[name="name"]').setValue('Farol');
    await dialog().$('button[type="submit"]').click();
    await dialog().waitForExist({ reverse: true });
    await auditBothThemes('Biblioteca');
  });

  it('Projeto, estrutura e escrita', async () => {
    await $('li[data-project-id] h3 a').click();
    await $('button=Criar o primeiro livro').click();
    await submitDialog({ title: 'Mar', wordGoal: '1.000' });
    await auditBothThemes('Projeto');

    await $('li[data-book-id] h3 a').click();
    await $('button=Novo capítulo').click();
    await submitDialog({ title: 'Um' });
    await auditBothThemes('Estrutura do livro');
    await $('button=Publicar').click();
    await dialog().$('button=Gerar prévia').click();
    await dialog().$('pre').waitForDisplayed();
    await expect(dialog().$('button=Exportar TXT')).toBeDisabled();
    await auditBothThemes('Publicação em TXT');
    await browser.keys('Escape');
    await dialog().waitForExist({ reverse: true });

    await $('//li[@data-node-id][.//*[@data-row-main][@aria-label="Capítulo: Um"]]')
      .$('[data-row-main]')
      .click();
    const editor = $('[role="textbox"][aria-label="Texto de Um"]');
    await editor.click();
    await editor.addValue('Inês chegou ao cais.');
    await expect($('[data-save-status]')).toHaveAttribute('data-save-status', 'saved', {
      wait: 10000,
    });
    await auditBothThemes('Escrita');
    await $('button=Fontes da IA').click();
    await dialog().$('button=Reunir fontes').click();
    await dialog().$('blockquote').waitForDisplayed();
    await auditBothThemes('Fontes da IA');
    await dialog().$('button=Assistente de escrita').click();
    await dialog().$('button=Nova conversa').waitForDisplayed();
    await auditBothThemes('Assistente de escrita');
    await dialog().$('button=Voltar às fontes').click();
    await dialog().$('button=Guardião de continuidade').click();
    await dialog().$('a=Abrir verificação temporal').waitForDisplayed();
    await auditBothThemes('Guardião de continuidade');
    await browser.keys('Escape');
    await dialog().waitForExist({ reverse: true });
  });

  it('Personagens e Mundo', async () => {
    const sections = $('ul[aria-label="Seções do projeto"]');
    await sections.$('a=Personagens').click();
    await $('main').$('button*=Nova ficha').click();
    await $('input[aria-label="Nome da nova ficha"]').setValue('Inês');
    await $('main').$('button=Criar ficha').click();
    await $('article[aria-label="Inês"]').waitForDisplayed();
    await auditBothThemes('Personagens');

    // Uma segunda ficha, ligada à primeira, com os detalhes da relação abertos.
    await $('main').$('button*=Nova ficha').click();
    await $('input[aria-label="Nome da nova ficha"]').setValue('Bento');
    await $('main').$('button=Criar ficha').click();
    await $('article[aria-label="Bento"]').waitForDisplayed();
    await $('article[aria-label="Bento"]').$('button*=Nova relação').click();
    const relation = $('[role="dialog"]');
    await relation.waitForDisplayed();
    await relation.$('select[name="kind"]').selectByVisibleText('Mentoria: aprende com');
    await relation.$('select[name="other"]').selectByVisibleText('Inês');
    await auditBothThemes('Nova relação (diálogo)');
    await relation.$('button=Criar relação').click();
    await relation.waitForExist({ reverse: true });
    await $('button[aria-label="Detalhes da relação com Inês"]').click();
    await $('main').$('button*=Acrescentar momento').click();
    await $('select[aria-label="Marco do momento 1"]').waitForDisplayed();
    await auditBothThemes('Relações da ficha');

    await sections.$('a=Mundo').click();
    await $('nav[aria-label="Categorias do mundo"]').waitForDisplayed();
    await auditBothThemes('Mundo');
    await $('nav[aria-label="Categorias do mundo"]').$('a=Mapa de relações').click();
    await $('svg[role="img"]').waitForDisplayed();
    await auditBothThemes('Mapa de relações');
    await $('button=Salvar este mapa').click();
    await $('[role="dialog"]').waitForDisplayed();
    await auditBothThemes('Salvar o mapa (diálogo)');
    await browser.keys('Escape');
    await $('[role="dialog"]').waitForExist({ reverse: true });

    await sections.$('a=Cronologia').click();
    await $('main').$('button*=Novo acontecimento').click();
    await submitDialog({ name: 'O naufrágio' });
    await $('article[aria-label="O naufrágio"]').waitForDisplayed();
    await $('input[aria-label="Início: Ano"]').setValue('1890');
    await $('h3[id^="participantes-"]').click();
    await $('[role="group"][aria-label="Fim"]').waitForDisplayed();
    await auditBothThemes('Acontecimento');
    await sections.$('a=Cronologia').click();
    await $('ol[aria-label="Acontecimentos em ordem"]').waitForDisplayed();
    await auditBothThemes('Cronologia');
    const timelineViews = $('nav[aria-label="Vistas da cronologia"]');
    await timelineViews.$('a=Régua').click();
    await $('ul[aria-label="Todos os acontecimentos"]').waitForDisplayed();
    await auditBothThemes('Régua da cronologia');
    await $('button=Escolher faixas').click();
    await $('[role="dialog"]').waitForDisplayed();
    await auditBothThemes('Faixas da régua (diálogo)');
    await browser.keys('Escape');
    await $('[role="dialog"]').waitForExist({ reverse: true });
    await timelineViews.$('a*=Verificação').click();
    await $('section#conflitos').waitForDisplayed();
    await auditBothThemes('Verificação da cronologia');

    await sections.$('a=Notas').click();
    await $('main').$('button*=Nova nota').click();
    await submitDialog({ name: 'Pesquisa sobre faróis' });
    await $('article[aria-label="Pesquisa sobre faróis"]').waitForDisplayed();
    await auditBothThemes('Notas');

    // Busca no projeto (Ctrl+K) e o painel de fichas do capítulo.
    await $('body').click();
    await browser.keys(['Control', 'k']);
    await $('[role="dialog"] input[aria-label="O que procurar"]').setValue('ines');
    await $('[role="dialog"] [role="option"]').waitForDisplayed();
    await auditBothThemes('Busca no projeto (diálogo)');
    await $('[role="dialog"] [role="option"]').click();
    await dialog().waitForExist({ reverse: true });
    await $('[role="textbox"][aria-label="Texto de Um"]').waitForDisplayed();
    await $('button=Fichas').click();
    await $(
      'aside[aria-labelledby="cena-titulo"] button[aria-label="Ligar Inês"]',
    ).waitForDisplayed();
    await auditBothThemes('Fichas do capítulo');
    await $('aside[aria-labelledby="cena-titulo"] button[aria-label="Ligar Inês"]').click();
    await $('aside[aria-labelledby="cena-titulo"] ul[aria-label="Ligadas"]').waitForDisplayed();

    // A ficha com "Aparece em", o histórico dela e a escolha de arquivo do acervo.
    await sections.$('a=Personagens').click();
    await $('//main//li/button[contains(., "Inês")]').click();
    const ines = $('article[aria-label="Inês"]');
    await ines.waitForDisplayed();
    await ines.$('ol[aria-label="Capítulos e cenas com Inês"]').waitForDisplayed();
    await auditBothThemes('Ficha com "Aparece em"');
    await ines.$('button=Cânone').click();
    await dialog().$('select').waitForDisplayed();
    await auditBothThemes('Cânone da ficha');
    await browser.keys('Escape');
    await dialog().waitForExist({ reverse: true });
    await ines.$('button=Histórico').click();
    await dialog().waitForDisplayed();
    await auditBothThemes('Histórico da ficha (diálogo)');
    await browser.keys(['Escape']);
    await dialog().waitForExist({ reverse: true });
    await ines.$('button*=Anexar arquivo').click();
    await dialog().waitForDisplayed();
    await auditBothThemes('Escolher arquivo do acervo (diálogo)');
    await browser.keys(['Escape']);
    await dialog().waitForExist({ reverse: true });

    await sections.$('a=Arquivos').click();
    await expect($('main')).toHaveText(expect.stringContaining('O acervo ainda está vazio.'));
    await auditBothThemes('Arquivos');
    await $('main').$('button[aria-label="Nova pasta"]').click();
    await submitDialog({ name: 'Mapas' });
    await $('ul[aria-label="Pastas"]').$('button[aria-current="true"]').waitForDisplayed();
    await auditBothThemes('Arquivos (pasta)');

    // Enredo: linhas, Storyboard e o planejamento no painel de uma cena.
    await sections.$('a=Enredo').click();
    await $('main').$('button*=Nova linha').click();
    await submitDialog({ name: 'A herança' });
    await $('article[aria-label="A herança"]').waitForDisplayed();
    await auditBothThemes('Linhas de enredo');
    await sections.$('a=Manuscrito').click();
    await $('li[data-book-id] h3 a').click();
    await $('button=Novo capítulo').click();
    await submitDialog({ title: 'Dois' });
    await $('//li[@data-node-id][.//*[@data-row-main][@aria-label="Capítulo: Dois"]]')
      .$('button[aria-label="Nova cena neste capítulo"]')
      .click();
    await submitDialog({ title: 'Cais' });
    await sections.$('a=Enredo').click();
    await $('a=Storyboard').click();
    await $('article[aria-label="Cais"]').waitForDisplayed();
    await auditBothThemes('Storyboard');
    await $('a=Quadros').click();
    await $('main').$('button*=Novo quadro').click();
    await dialog().waitForDisplayed();
    await auditBothThemes('Novo quadro (diálogo)');
    await submitDialog({ name: 'Estrutura' });
    await $(
      '//label[normalize-space()="Faixa para a linha"]/following-sibling::select',
    ).selectByVisibleText('A herança');
    await $('button=Acrescentar faixa').click();
    await $('button[aria-label="Novo cartão em Ato I, A herança"]').click();
    await submitDialog({ name: 'O testamento' });
    await $('aside[aria-labelledby="cartao-titulo"]').waitForDisplayed();
    await auditBothThemes('Quadro com cartão aberto');
    const panel = $('aside[aria-labelledby="cartao-titulo"]');
    await panel
      .$('.//label[normalize-space()="Capítulo"]/following-sibling::select')
      .selectByVisibleText('Dois');
    await panel.$('button=Criar cena a partir do cartão').click();
    await panel.$('a[aria-label="Abrir O testamento"]').waitForDisplayed();
    await browser.keys(['Control', 'k']);
    await dialog().$('input[aria-label="O que procurar"]').setValue('testamento');
    await $(
      '//div[@role="group"][./div[normalize-space()="Cartões"]]//div[@role="option"]',
    ).waitForDisplayed();
    await auditBothThemes('Busca com cartão e cena');
    await browser.keys('Escape');
    await dialog().waitForExist({ reverse: true });
    await $('a=Arcos').click();
    await $('main').$('button*=Novo arco').click();
    await dialog().waitForDisplayed();
    await auditBothThemes('Novo arco (diálogo)');
    await submitDialog({ name: 'A volta de Inês' });
    const arc = $('article[aria-label="A volta de Inês"]');
    await arc.$('form[aria-label="Novo ponto"] input').waitForDisplayed();
    await arc.$('form[aria-label="Novo ponto"] input').setValue('Desconfiada');
    await arc.$('button*=Acrescentar ponto').click();
    await arc.$('form[aria-label="Novo ponto"] input').setValue('Decide ficar');
    await arc.$('button*=Acrescentar ponto').click();
    await arc.$('input[aria-label="Estado do ponto 2"]').waitForDisplayed();
    await auditBothThemes('Arco com linha de tensão e tabela');
    await arc
      .$('//tr[.//input[@aria-label="Estado do ponto 1"]]//button[normalize-space()="Marcar…"]')
      .click();
    await dialog().waitForDisplayed();
    await auditBothThemes('Marcar ponto do arco (diálogo)');
    await browser.keys(['Escape']);
    await dialog().waitForExist({ reverse: true });
    await $('a=Storyboard').click();
    await $('article[aria-label="Cais"]').waitForDisplayed();
    await $('article[aria-label="O testamento"]').$('button=O testamento').click();
    await $('[role="textbox"][aria-label="Texto de O testamento"]').waitForDisplayed();
    await $('button=Fichas').click();
    await $('section[aria-labelledby="cena-planejamento"] select').waitForDisplayed();
    await $(
      '//section[@aria-labelledby="cena-cartoes"]//a[contains(., "O testamento") and contains(., "Estrutura")]',
    ).waitForExist();
    await auditBothThemes('Planejamento da cena com links de linha e cartão');

    await sections.$('a=Lixeira').click();
    await expect($('h1')).toHaveText('Lixeira');
    await auditBothThemes('Lixeira');

    await sections.$('a=Ajustes').click();
    await expect($('h1')).toHaveText('Ajustes do projeto');
    await auditBothThemes('Ajustes do projeto');
    await $('section#calendarios').$('button*=Novo calendário').click();
    await dialog().waitForDisplayed();
    await auditBothThemes('Novo calendário (diálogo)');
    await dialog().$('button=Cancelar').click();
    await dialog().waitForExist({ reverse: true });

    await $('ul[aria-label="Modelos"]').$('a=Personagem').click();
    await expect($('h1')).toHaveText('Personagem');
    await auditBothThemes('Editor de modelo');
  });

  it('Configurações', async () => {
    await $('nav[aria-label="Navegação principal"]').$('a*=Configurações').click();
    await expect($('h1')).toHaveText('Configurações');
    await auditBothThemes('Configurações');
    await $('#ia').$('label=Ollama local').click();
    await $('#ia').$('button=Listar modelos').waitForDisplayed();
    await expect($('#ia input[type="password"]')).not.toExist();
    await auditBothThemes('Configurações com Ollama local');
    await $('#ia').$('label=Gemini direto').click();
    await $('#ia input[type="password"]').waitForDisplayed();
    await auditBothThemes('Configurações com Gemini direto');
  });

  it('nenhuma violação das regras WCAG 2.1 A e AA', () => {
    if (problems.length > 0) console.log(problems.join('\n'));
    expect(problems).toEqual([]);
  });
});
