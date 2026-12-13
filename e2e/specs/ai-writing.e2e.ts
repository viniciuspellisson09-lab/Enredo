import { $, browser, expect } from '@wdio/globals';

const dialog = () => $('[role="dialog"]');
const editor = () => $('[role="textbox"][aria-label="Texto de Chegada"]');

async function create(field: string, value: string) {
  await dialog().$(`[name="${field}"]`).setValue(value);
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

describe('Assistente de escrita com o gateway simulado', () => {
  it('revê a passagem, pede confirmação, salva e recupera a conversa após reiniciar', async () => {
    await $('nav a[href$="/settings"]').click();
    await $('#ia').scrollIntoView({ block: 'start' });
    await $('#ia input[type=password]').setValue('freellmapi-enredo-e2e');
    await $('button=Listar modelos').click();
    await expect($('#ia select')).toHaveValue('gemini-flash-lite-latest');
    await $('button=Testar e ativar').click();
    await expect($('#ia')).toHaveText(expect.stringContaining('Lume'));
    await expect($('#ia input[type=password]')).not.toExist();
    await $('nav').$('a=Biblioteca').click();
    await $('button=Criar o primeiro projeto').click();
    await create('name', 'O farol');
    await $('li[data-project-id] h3 a').click();
    await $('button=Criar o primeiro livro').click();
    await create('title', 'Ventos');
    await $('li[data-book-id] h3 a').click();
    await $('button=Novo capítulo').click();
    await create('title', 'Chegada');
    await $('[data-row-main][aria-label="Capítulo: Chegada"]').click();
    await editor().click();
    await editor().addValue('Lia correu.');
    await expect($('[data-save-status]')).toHaveAttribute('data-save-status', 'saved');
    await browser.keys(['Control', 'a']);
    await $('button=Fontes da IA').click();
    await dialog().$('button=Reunir fontes').click();
    await expect(dialog().$('blockquote')).toHaveText('Lia correu.');
    await dialog().$('button=Modos literários').click();
    await $('span=Pesquisador').click();
    await expect(dialog().$('select')).toHaveValue('research');
    await dialog().$('textarea').setValue('Quem correu?');
    await dialog().$('button=Enviar ao Gemini').click();
    await expect(dialog().$('article h5')).toHaveText('Referência interna');
    await expect(dialog().$('article').$('button=F1 · Chegada')).toExist();
    await expect(dialog().$('article blockquote')).toHaveText('Lia correu.');
    await expect(dialog().$('button=Inserir sugestão')).not.toExist();
    await expect(editor()).toHaveText('Lia correu.');
    await dialog().$('button=Nova conversa').click();
    await dialog().$('select').selectByAttribute('value', 'revise');
    await dialog().$('textarea').setValue('Reveja o verbo.');
    await dialog().$('button=Enviar ao Gemini').click();
    await expect(dialog().$('ins')).toHaveText(expect.stringContaining('disparou'));
    await expect(editor()).toHaveText('Lia correu.');
    await dialog().$('button=Substituir seleção').click();
    await expect(editor()).toHaveText('Lia disparou.');
    await expect($('[data-save-status]')).toHaveAttribute('data-save-status', 'saved');
    // Um aviso do Guardião precisa mostrar os dois trechos sem mudar o texto.
    const dates = ' Lia nasceu em 2000. Em 1990, Lia tinha nove anos.';
    await dialog().waitForExist({ reverse: true });
    await editor().click();
    await browser.keys(['Control', 'End']);
    await browser.keys(dates);
    await expect(editor()).toHaveText('Lia disparou.' + dates);
    await expect($('[data-save-status]')).toHaveAttribute('data-save-status', 'saved');
    await browser.keys(['Control', 'a']);
    await $('button=Fontes da IA').click();
    await dialog().$('button=Reunir fontes').click();
    await dialog().$('button=Guardião de continuidade').click();
    await dialog().$('textarea').setValue('Compare as datas.');
    await dialog().$('button=Enviar ao Gemini').click();
    await expect(dialog().$('article h5')).toHaveText('Possível contradição 1');
    const evidence = dialog().$('article section').$$('blockquote');
    await expect(evidence).toBeElementsArrayOfSize(2);
    await expect(evidence[0]).toHaveText('Lia nasceu em 2000.');
    await expect(evidence[1]).toHaveText('Em 1990, Lia tinha nove anos.');
    await expect(dialog().$('article')).toHaveText(
      expect.stringContaining('A idade antecede o nascimento.'),
    );
    await dialog().$('button=Dispensar aviso').click();
    await expect(dialog().$('article')).toHaveText(expect.stringContaining('Aviso dispensado.'));
    await expect(editor()).toHaveText('Lia disparou.' + dates);
    await browser.reloadSession();
    await $('li[data-project-id] h3 a').click();
    await $('button=Fontes da IA').click();
    await dialog().$('button=Conversas do projeto').click();
    await dialog().$('button*=Reveja o verbo.').click();
    await expect(dialog().$('article')).toHaveText(expect.stringContaining('Lia disparou.'));
    await expect(dialog().$('button=Substituir seleção')).not.toExist();
    await dialog().$('button=Apagar conversa').click();
    const confirmation = $('[role="dialog"] [data-slot="button"].text-destructive');
    await confirmation.click();
    await expect(dialog().$('button*=Reveja o verbo.')).not.toExist();
    if (process.platform === 'win32') {
      await browser.keys('Escape');
      await $('nav a[href$="/settings"]').click();
      await $('#ia').scrollIntoView({ block: 'start' });
      await $('button=Remover chave').click();
      await dialog().$('button=Remover chave').click();
      await expect($('#ia input[type=password]')).toHaveValue('');
    }
  });
});
