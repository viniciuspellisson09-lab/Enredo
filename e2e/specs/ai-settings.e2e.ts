import fs from 'node:fs';
import path from 'node:path';
import { $, browser, expect } from '@wdio/globals';

async function openSettings() {
  await $('nav a[href$="/settings"]').click();
  await expect($('#ia')).toHaveText(expect.stringContaining('FreeLLMAPI Desktop'));
  await $('#ia').scrollIntoView({ block: 'start' });
}

describe('Configurações da IA com FreeLLMAPI simulado', () => {
  it('testa, guarda a chave no Windows, reabre e remove a conexão', async function () {
    if (process.platform !== 'win32') this.skip();
    await openSettings();
    const key = 'freellmapi-enredo-e2e';
    await $('#ia input[type=password]').setValue(key);
    await $('button=Listar modelos').click();
    await expect($('#ia select')).toHaveValue('gemini-flash-lite-latest');
    await $('button=Testar e ativar').click();
    await expect($('#ia')).toHaveText(expect.stringContaining('Lume'));
    await expect($('#ia')).toHaveText(expect.stringContaining('google/gemini-3.1-flash-lite'));
    await expect($('#ia input[type=password]')).not.toExist();
    const screenshots = process.env.ENREDO_E2E_SCREENSHOTS;
    if (screenshots) await browser.saveScreenshot(path.join(screenshots, 'ia-ativada.png'));
    await browser.reloadSession();
    await openSettings();
    await expect($('#ia')).toHaveText(expect.stringContaining('Chave salva no Windows'));
    await expect($('#ia')).toHaveText(expect.stringContaining('google/gemini-3.1-flash-lite'));
    await $('button=Desativar IA').click();
    await expect($('#ia')).toHaveText(expect.stringContaining('Desativada'));
    await $('button=Listar modelos').click();
    await expect($('#ia select')).toHaveValue('gemini-flash-lite-latest');
    await $('button=Remover chave').click();
    await $('[role="dialog"]').$('button=Remover chave').click();
    await expect($('#ia input[type=password]')).toHaveValue('');
    const dir = process.env.ENREDO_DATA_DIR;
    if (!dir) throw new Error('Sem pasta de dados isolada');
    for (const file of fs.readdirSync(dir, { recursive: true })) {
      const full = path.join(dir, String(file));
      if (fs.statSync(full).isFile() && /app\.db|\.log/.test(full)) {
        expect(fs.readFileSync(full).includes(key)).toBe(false);
      }
    }
  });
});
