import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { $, browser, expect } from '@wdio/globals';

const isDark = () => browser.execute(() => document.documentElement.classList.contains('dark'));

/** Captura opcional, para revisão visual fora do teste (ENREDO_E2E_SCREENSHOTS=pasta). */
async function capture(name: string): Promise<void> {
  const directory = process.env.ENREDO_E2E_SCREENSHOTS;
  if (directory) {
    await browser.saveScreenshot(path.join(directory, `${name}.png`));
  }
}

async function openSettings(): Promise<void> {
  await $('nav a[href$="/settings"]').click();
  await expect($('h1')).toHaveText('Configurações');
}

describe('fundação do aplicativo', () => {
  it('abre na Biblioteca, com a navegação da fase', async () => {
    await expect($('h1')).toHaveText('Biblioteca');
    await expect($('main')).toHaveText(expect.stringContaining('Nenhum projeto ainda'));
    await capture('inicio-escuro');

    // textContent em vez de getText: o WebDriver do WebKit devolve texto vazio
    // para rótulos com reticências automáticas, mesmo quando estão visíveis.
    const labels = await browser.execute(() =>
      Array.from(document.querySelectorAll('nav a'), (link) => link.textContent),
    );
    expect(labels).toEqual(['Biblioteca', 'Configurações']);
    await expect($('nav a[href$="/settings"]')).toBeDisplayed();
  });

  it('começa no tema escuro', async () => {
    expect(await isDark()).toBe(true);
  });

  it('mostra no Diagnóstico o estado real do banco criado nesta execução', async () => {
    await openSettings();
    const diagnostics = $('#diagnostico');

    await expect(diagnostics).toHaveText(expect.stringContaining('Íntegro'));
    await expect(diagnostics).toHaveText(expect.stringContaining('3 de 3'));
    await expect(diagnostics).toHaveText(expect.stringContaining('WAL'));

    const dataDir = process.env.ENREDO_DATA_DIR ?? '';
    expect(dataDir).not.toBe('');
    await expect(diagnostics).toHaveText(expect.stringContaining(path.join(dataDir, 'app.db')));
    await expect(diagnostics).toHaveText(expect.stringContaining(path.join(dataDir, 'library')));
    await capture('configuracoes-escuro');
  });

  it('troca o tema na hora e confirma que salvou', async () => {
    await $('button[role="radio"][value="light"]').click();

    await browser.waitUntil(async () => !(await isDark()), {
      timeoutMsg: 'a interface não mudou para o tema claro',
    });
    await expect($('#aparencia')).toHaveText(expect.stringContaining('Preferência salva'));
    await capture('configuracoes-claro');
  });

  it('uma segunda execução não abre outra janela nem outro processo duradouro', async function () {
    // O caminho vem das capacidades pedidas: as devolvidas pelo driver do
    // Windows não repetem `tauri:options`.
    const requested = browser.requestedCapabilities as Record<
      string,
      { application?: string } | undefined
    >;
    const binary = requested['tauri:options']?.application;
    if (!binary) throw new Error('caminho do aplicativo ausente nas capacidades pedidas');

    // No Linux a instância única depende de uma sessão D-Bus, ausente em
    // contêineres. O comportamento é verificado no Windows, que é o alvo.
    if (process.platform !== 'win32') {
      this.skip();
    }

    const second = spawnSync(binary, [], { timeout: 15_000, env: process.env });

    expect(second.error).toBeUndefined();
    expect(second.status).toBe(0);
    expect(await browser.getWindowHandles()).toHaveLength(1);
  });

  it('depois de fechar e reabrir o aplicativo, o tema escolhido permanece', async () => {
    await browser.reloadSession();

    await expect($('h1')).toHaveText('Biblioteca');
    expect(await isDark()).toBe(false);
    await capture('inicio-claro');

    await openSettings();
    await expect($('button[role="radio"][value="light"]')).toHaveAttribute('aria-checked', 'true');
    await expect($('button[role="radio"][value="dark"]')).toHaveAttribute('aria-checked', 'false');
  });
});
