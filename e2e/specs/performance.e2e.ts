/**
 * Medição na tela: abrir um texto de 5.000 palavras (meta: menos de 300 ms,
 * plano da FASE 1, seção 11). O texto é sintético e entra pelo próprio
 * editor, que o salva como se o autor tivesse escrito.
 *
 * O tempo é medido dentro da página, do clique na estrutura até o editor
 * mostrar a última palavra, sem o atraso do WebDriver.
 */
import { $, browser, expect } from '@wdio/globals';

const LAST_WORD = 'fimdotextosintetico';
const dialog = () => $('[role="dialog"]');
const structureNav = () => $('nav[aria-label="Estrutura do livro"]');
const editor = (title: string) => $(`[role="textbox"][aria-label="Texto de ${title}"]`);

async function submitDialog(fields: Record<string, string>): Promise<void> {
  await dialog().waitForDisplayed();
  for (const [name, value] of Object.entries(fields)) {
    await dialog().$(`[name="${name}"]`).setValue(value);
  }
  await dialog().$('button[type="submit"]').click();
  await dialog().waitForExist({ reverse: true });
}

/** Documento do editor com 5.000 palavras sintéticas, em parágrafos de 100. */
function syntheticDocument(): object {
  const syllables = ['ma', 're', 'ca', 'sa', 'ven', 'to', 'ni', 'te', 'lo', 'da', 'pe', 'no'];
  let seed = 7;
  const next = (below: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % below;
  };
  const word = () =>
    Array.from({ length: 1 + next(3) }, () => syllables[next(syllables.length)]).join('');
  const paragraphs = Array.from({ length: 50 }, (_, index) => {
    const words = Array.from({ length: 100 }, word);
    if (index === 49) words[99] = LAST_WORD;
    return { type: 'paragraph', content: [{ type: 'text', text: words.join(' ') }] };
  });
  return { type: 'doc', content: paragraphs };
}

/** Clica no texto na estrutura e mede até a última palavra aparecer. */
async function measureOpen(title: string): Promise<number> {
  return browser.execute(
    async (label, lastWord) => {
      const link = Array.from(
        document.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Estrutura do livro"] a'),
      ).find((anchor) => anchor.textContent.includes(label));
      if (!link) throw new Error('texto não encontrado na estrutura');
      const started = performance.now();
      link.click();
      await new Promise<void>((resolve) => {
        const check = () => {
          const box = document.querySelector(`[role="textbox"][aria-label="Texto de ${label}"]`);
          if (box?.textContent.endsWith(lastWord)) resolve();
          else requestAnimationFrame(check);
        };
        check();
      });
      return performance.now() - started;
    },
    title,
    LAST_WORD,
  );
}

describe('desempenho na tela', () => {
  it('abre um texto de 5.000 palavras em menos de 300 ms', async () => {
    await $('button=Criar o primeiro projeto').click();
    await submitDialog({ name: 'Sintético' });
    await $('li[data-project-id] h3 a').click();
    await $('button=Criar o primeiro livro').click();
    await submitDialog({ title: 'Livro' });
    await $('li[data-book-id] h3 a').click();
    for (const title of ['Longo', 'Curto']) {
      await $('button=Novo capítulo').click();
      await submitDialog({ title });
    }

    // O texto longo entra pelo editor e é salvo pelo caminho normal.
    await $('//li[@data-node-id][.//*[@data-row-main][@aria-label="Capítulo: Longo"]]')
      .$('[data-row-main]')
      .click();
    await editor('Longo').waitForDisplayed();
    await browser.execute(
      (element, content) => {
        const host = element as unknown as {
          editor: { commands: { setContent: (value: object, options: object) => void } };
        };
        host.editor.commands.setContent(content, { emitUpdate: true });
      },
      await editor('Longo'),
      syntheticDocument(),
    );
    await expect($('[data-save-status]')).toHaveAttribute('data-save-status', 'saved', {
      wait: 15000,
    });
    await expect($('[data-testid="word-count"]')).toHaveText(
      expect.stringContaining('5.000 palavras'),
    );

    const times: number[] = [];
    for (let round = 0; round < 5; round += 1) {
      await structureNav().$('a*=Curto').click();
      await editor('Curto').waitForDisplayed();
      times.push(await measureOpen('Longo'));
    }
    times.sort((left, right) => left - right);
    const median = times[2] ?? Number.POSITIVE_INFINITY;
    console.log(
      `MEDIÇÃO | abrir texto de 5.000 palavras (tela) | ${median.toFixed(1)} ms | meta 300 ms | rodadas: ${times.map((time) => time.toFixed(0)).join(', ')}`,
    );
    expect(median).toBeLessThan(300);
  });
});
