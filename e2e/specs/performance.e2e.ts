/**
 * Medições na tela. FASE 1 (plano, seção 11): abrir um texto de 5.000
 * palavras em menos de 300 ms. FASE 2 (plano, seção 14), com 1.000
 * personagens e 2.000 acontecimentos: abrir ficha, filtrar a lista, a
 * cronologia e a busca. O texto entra pelo próprio editor; as fichas, pelos
 * comandos do núcleo chamados da página (só para montar os dados).
 * A fase 3 usa esse mesmo projeto para a régua, verificação, arco e mapa.
 *
 * O tempo é medido dentro da página, da ação até a tela mostrar o resultado,
 * sem o atraso do WebDriver.
 */
import { $, browser, expect } from '@wdio/globals';

const LAST_WORD = 'fimdotextosintetico';
const dialog = () => $('[role="dialog"]');
const projectNav = () => $('ul[aria-label="Seções do projeto"]');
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

/** Chama um comando do núcleo pela página (só para montar dados de medição). */
async function seed(projectId: string, calls: { command: string; args: object }[]): Promise<void> {
  // Em blocos: cada `execute` tem tempo limite.
  for (let start = 0; start < calls.length; start += 250) {
    await browser.execute(
      async (id, chunk) => {
        const invoke = (
          window as unknown as {
            __TAURI_INTERNALS__: { invoke: (command: string, args: object) => Promise<unknown> };
          }
        ).__TAURI_INTERNALS__.invoke;
        for (const call of chunk) await invoke(call.command, { projectId: id, ...call.args });
      },
      projectId,
      calls.slice(start, start + 250),
    );
  }
}

/** Mede, na página, de `act` até `done` ser verdadeiro (mediana de 5). */
async function measure(name: string, goal: number, act: () => Promise<number>): Promise<void> {
  const times: number[] = [];
  for (let round = 0; round < 5; round += 1) times.push(await act());
  reportTimes(name, goal, times);
}

function reportTimes(name: string, goal: number, times: number[]): void {
  times.sort((left, right) => left - right);
  const median = times[2] ?? Number.POSITIVE_INFINITY;
  console.log(
    `MEDIÇÃO | ${name} (tela) | ${median.toFixed(1)} ms | meta ${String(goal)} ms | rodadas: ${times.map((time) => time.toFixed(0)).join(', ')}`,
  );
  expect(median).toBeLessThan(goal);
}

const pad = (number: number) => String(number).padStart(4, '0');

describe('desempenho na tela: mundo grande', () => {
  // No Windows do CI, criar 3.000 fichas num só teste passou de 60 s (o limite
  // de cada teste); a preparação vai em partes, cada uma bem abaixo disso.
  let projectId = '';
  let eventIds: string[] = [];

  it('prepara 1.000 personagens', async () => {
    await $('a=Biblioteca').click();
    await $('main').$('button*=Novo projeto').click();
    await submitDialog({ name: 'Mundo sintético' });
    await $('//li[@data-project-id][.//a[normalize-space()="Mundo sintético"]]//h3//a').click();
    await $('button=Criar o primeiro livro').waitForDisplayed();
    projectId = (await browser.getUrl()).split('/projects/')[1]?.split(/[/?#]/)[0] ?? '';
    expect(projectId).not.toBe('');
    await seed(
      projectId,
      Array.from({ length: 1_000 }, (_, index) => ({
        command: 'entity_create',
        args: { categoryId: 'category-character', name: `Pessoa ${pad(index)}` },
      })),
    );
  });

  for (const half of [0, 1]) {
    it(`prepara 1.000 acontecimentos (${String(half + 1)} de 2)`, async () => {
      await seed(
        projectId,
        Array.from({ length: 1_000 }, (_, index) => ({
          command: 'entity_create',
          args: {
            categoryId: 'category-event',
            name: `Acontecimento ${pad(half * 1_000 + index)}`,
          },
        })),
      );
    });
  }

  it('data os 2.000 acontecimentos', async () => {
    eventIds = await browser.execute(async (id) => {
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (command: string, args: object) => Promise<unknown> };
        }
      ).__TAURI_INTERNALS__.invoke;
      const all = (await invoke('entities_list', {
        projectId: id,
        categoryId: 'category-event',
      })) as { id: string }[];
      return all.map((event) => event.id);
    }, projectId);
    expect(eventIds).toHaveLength(2_000);
    await seed(
      projectId,
      eventIds.map((entityId, index) => ({
        command: 'event_set_dates',
        args: {
          entityId,
          dates: {
            start: { year: 1800 + (index % 200), month: 1 + (index % 12), day: 1 + (index % 28) },
            end: null,
          },
        },
      })),
    );
  });

  it('monta o índice da busca e abre a lista de personagens', async () => {
    // A primeira busca monta o índice das fichas novas; as medidas vêm depois.
    await browser.execute(async (id) => {
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (command: string, args: object) => Promise<unknown> };
        }
      ).__TAURI_INTERNALS__.invoke;
      await invoke('project_search', { projectId: id, query: 'Pessoa' });
    }, projectId);
    await projectNav().$('a=Personagens').click();
    await $('button*=Pessoa 0999').waitForExist();
  });

  it('abre uma ficha em menos de 150 ms', async () => {
    let round = 0;
    await measure('abrir ficha com 1.000 fichas na lista', 150, async () => {
      round += 1;
      const name = `Pessoa ${pad(round * 100)}`;
      return browser.execute(async (label) => {
        const button = Array.from(document.querySelectorAll('main li button')).find((item) =>
          item.textContent.includes(label),
        ) as HTMLButtonElement | undefined;
        if (!button) throw new Error(`ficha ${label} não encontrada`);
        const started = performance.now();
        button.click();
        await new Promise<void>((resolve) => {
          const check = () => {
            const sheet = document.querySelector(`article[aria-label="${label}"]`);
            if (sheet?.querySelector('h3')) resolve();
            else requestAnimationFrame(check);
          };
          check();
        });
        return performance.now() - started;
      }, name);
    });
  });

  it('filtra a lista de 1.000 fichas em menos de 200 ms', async () => {
    const filters = ['Pessoa 05', 'Pessoa 0', 'Pessoa 07', 'Pessoa 0', 'Pessoa 03'];
    let round = 0;
    await measure('filtrar 1.000 fichas', 200, async () => {
      const text = filters[round] ?? '';
      round += 1;
      return browser.execute(async (value) => {
        const input = document.querySelector<HTMLInputElement>(
          'input[aria-label="Filtrar fichas"]',
        );
        if (!input) throw new Error('filtro não encontrado');
        const expected = value === 'Pessoa 0' ? 1000 : 100;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        const started = performance.now();
        setter?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise<void>((resolve) => {
          const check = () => {
            if (document.querySelectorAll('main li button').length === expected) resolve();
            else requestAnimationFrame(check);
          };
          check();
        });
        return performance.now() - started;
      }, text);
    });
  });

  it('mostra a cronologia de 2.000 acontecimentos em menos de 300 ms', async () => {
    const complete: number[] = [];
    await measure('cronologia com 2.000 acontecimentos (primeira tela)', 300, async () => {
      await projectNav().$('a=Personagens').click();
      await $('input[aria-label="Filtrar fichas"]').waitForExist();
      const times = await browser.execute(async () => {
        const link = Array.from(
          document.querySelectorAll<HTMLAnchorElement>('ul[aria-label="Seções do projeto"] a'),
        ).find((anchor) => anchor.textContent === 'Cronologia');
        if (!link) throw new Error('Cronologia não encontrada');
        const started = performance.now();
        link.click();
        const count = () =>
          document.querySelectorAll('ol[aria-label="Acontecimentos em ordem"] article').length;
        const until = (enough: number) =>
          new Promise<number>((resolve) => {
            const check = () => {
              if (count() >= enough) resolve(performance.now() - started);
              else requestAnimationFrame(check);
            };
            check();
          });
        const firstScreen = await until(100);
        return { firstScreen, total: await until(2000) };
      });
      complete.push(times.total);
      return times.firstScreen;
    });
    complete.sort((left, right) => left - right);
    const median = complete[2] ?? Number.POSITIVE_INFINITY;
    console.log(
      `MEDIÇÃO | cronologia com 2.000 acontecimentos (lista completa) (tela) | ${median.toFixed(1)} ms | meta 2000 ms | rodadas: ${complete.map((time) => time.toFixed(0)).join(', ')}`,
    );
    expect(median).toBeLessThan(2000);
  });

  it('mede a régua e a verificação com os 2.000 acontecimentos', async () => {
    const switchView = async (view: 'ruler' | 'checks') =>
      browser.execute(async (destination) => {
        const ruler = destination === 'ruler';
        const link = document.querySelector<HTMLAnchorElement>(
          `nav[aria-label="Vistas da cronologia"] a[href*="/timeline/${destination}"]`,
        );
        if (!link) throw new Error('Aba da cronologia não encontrada');
        const started = performance.now();
        link.click();
        await new Promise<void>((resolve) => {
          const check = () => {
            const ready = ruler
              ? document.querySelectorAll('li[data-event-id] a').length === 2000
              : document.querySelector('section#conflitos p');
            if (ready) resolve();
            else requestAnimationFrame(check);
          };
          check();
        });
        return performance.now() - started;
      }, view);
    // Alterna as abas para desmontar a anterior antes de cada nova medição.
    const checks: number[] = [];
    await measure('régua com 2.000 acontecimentos', 300, async () => {
      const elapsed = await switchView('ruler');
      if (checks.length === 4) {
        // Fora do cronômetro, confirme que o navegador revela um link distante ao receber foco.
        const revealed = await browser.execute(async () => {
          const items = Array.from(document.querySelectorAll<HTMLElement>('li[data-event-id]'));
          const far = items.reduce((lowest, item) =>
            item.offsetTop > lowest.offsetTop ? item : lowest,
          );
          const link = far.querySelector('a');
          if (!link) return false;
          link.focus();
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
          const bounds = link.getBoundingClientRect();
          return (
            document.activeElement === link &&
            bounds.width > 0 &&
            bounds.top >= 0 &&
            bounds.bottom <= window.innerHeight
          );
        });
        expect(revealed).toBe(true);
      }
      checks.push(await switchView('checks'));
      return elapsed;
    });
    reportTimes('verificação temporal', 1000, checks);
  });

  it('a busca responde em menos de 300 ms, contando a pausa da digitação', async () => {
    let round = 0;
    await measure('busca com 3.000 fichas (com a pausa de digitação)', 300, async () => {
      round += 1;
      await $('body').click();
      await browser.keys(['Control', 'k']);
      await $('[role="dialog"] input[aria-label="O que procurar"]').waitForDisplayed();
      const took = await browser.execute(
        async (value) => {
          const input = document.querySelector<HTMLInputElement>(
            '[role="dialog"] input[aria-label="O que procurar"]',
          );
          if (!input) throw new Error('busca não encontrada');
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          const started = performance.now();
          setter?.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise<void>((resolve) => {
            const check = () => {
              const option = Array.from(document.querySelectorAll('[role="option"]')).find((item) =>
                item.textContent.includes(value),
              );
              if (option) resolve();
              else requestAnimationFrame(check);
            };
            check();
          });
          return performance.now() - started;
        },
        `Acontecimento ${pad(round * 300)}`,
      );
      await browser.keys(['Escape']);
      await $('[role="dialog"]').waitForExist({ reverse: true });
      return took;
    });
  });

  let people: string[] = [];
  let typeId = '';

  it('prepara um arco com 50 estados', async () => {
    const data = await browser.execute(async (id) => {
      const invoke = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke: (command: string, args: object) => Promise<unknown> };
        }
      ).__TAURI_INTERNALS__.invoke;
      const all = (await invoke('entities_list', {
        projectId: id,
        categoryId: 'category-character',
      })) as { id: string }[];
      const types = (await invoke('relationship_types_list', { projectId: id })) as {
        id: string;
      }[];
      const arc = (await invoke('arc_create', {
        projectId: id,
        fields: { name: 'A travessia', description: '', entityId: all[0]?.id, threadId: null },
      })) as { id: string };
      return { ids: all.map((entity) => entity.id), type: types[0]?.id, arcId: arc.id };
    }, projectId);
    people = data.ids;
    typeId = data.type ?? '';
    expect(people).toHaveLength(1000);
    expect(typeId).not.toBe('');
    await seed(
      projectId,
      Array.from({ length: 50 }, (_, index) => ({
        command: 'arc_point_add',
        args: {
          arcId: data.arcId,
          fields: { state: `Estado ${String(index + 1)}`, tension: 3, mark: null, note: '' },
          index: null,
        },
      })),
    );
  });

  it('abre o arco de 50 pontos', async () => {
    await projectNav().$('a=Enredo').click();
    await measure('arco com 50 pontos', 150, async () => {
      await $('a=Linhas de enredo').click();
      await $('main').$('button*=Nova linha').waitForExist();
      return browser.execute(async () => {
        const link = Array.from(document.links).find((a) => a.textContent === 'Arcos');
        if (!link) throw new Error('Aba Arcos não encontrada');
        const started = performance.now();
        link.click();
        await new Promise<void>((resolve) => {
          const check = () => {
            if (document.querySelector('input[aria-label="Estado do ponto 50"]')) resolve();
            else requestAnimationFrame(check);
          };
          check();
        });
        return performance.now() - started;
      });
    });
  });

  // Dez ligações por ficha. Os saltos distintos evitam arestas repetidas.
  for (const offset of [1, 7, 29, 89, 243]) {
    it(`prepara 1.000 relações com salto de ${String(offset)}`, async () => {
      await seed(
        projectId,
        people.map((sourceId, index) => ({
          command: 'relationship_create',
          args: {
            entityId: sourceId,
            relationship: {
              sourceId,
              targetId: people[(index + offset) % people.length],
              typeId,
              state: '',
              intensity: null,
            },
          },
        })),
      );
    });
  }

  it('alterna entre o mapa geral e uma ficha a dois passos', async () => {
    await projectNav().$('a=Mundo').click();
    await $('nav[aria-label="Categorias do mundo"]').$('a=Mapa de relações').click();
    const filters = $(
      '//button[@aria-controls and contains(normalize-space(), "Filtros do mapa")]',
    );
    if (await filters.isDisplayed()) await filters.click();
    await $('input[name="distancia"]').waitForDisplayed();
    await $('svg [data-node-id]').waitForExist();
    const changeCenter = async (id: string) =>
      browser.execute(async (center) => {
        const input = Array.from(document.querySelectorAll('select')).find(
          (select) => select.options[0]?.textContent === 'Nenhuma (mapa geral)',
        );
        if (!input) throw new Error('Seletor de centro não encontrado');
        const started = performance.now();
        input.value = center;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise<void>((resolve) => {
          const check = () => {
            const count = document.querySelectorAll('svg [data-node-id]').length;
            if (center ? count > 11 && count < 150 : count === 1000) resolve();
            else requestAnimationFrame(check);
          };
          check();
        });
        return performance.now() - started;
      }, id);
    const local: number[] = [];
    await measure('mapa geral com 1.000 fichas e 5.000 relações', 1500, async () => {
      const elapsed = await changeCenter('');
      local.push(await changeCenter(people[100 * (local.length + 1)] ?? ''));
      return elapsed;
    });
    reportTimes('mapa a dois passos', 500, local);
  });
});
