/**
 * Testes de ponta a ponta: dirigem o aplicativo real (binário compilado, com
 * SQLite real) pelo WebDriver do Tauri.
 *
 * Pré-requisitos:
 *   - `pnpm tauri build --debug --no-bundle` (gera target/debug/enredo);
 *   - `cargo install tauri-driver --version "^2" --locked`;
 *   - Linux: pacote webkit2gtk-driver; Windows: msedgedriver compatível com o WebView2.
 *
 * Cada arquivo de teste roda em uma sessão própria, com uma pasta de dados
 * temporária e isolada (variável ENREDO_DATA_DIR).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const exe = process.platform === 'win32' ? '.exe' : '';
const application =
  process.env.ENREDO_E2E_BINARY ?? path.join(root, 'target', 'debug', `enredo${exe}`);
const tauriDriverBinary =
  process.env.TAURI_DRIVER ?? path.join(os.homedir(), '.cargo', 'bin', `tauri-driver${exe}`);

const DRIVER_PORT = 4444;

/** Espera o tauri-driver aceitar conexões (no Windows ele pode levar alguns segundos). */
async function waitForDriver(timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const ready = await new Promise<boolean>((resolve) => {
      const socket = net.connect(DRIVER_PORT, '127.0.0.1');
      socket.once('connect', () => {
        socket.end();
        resolve(true);
      });
      socket.once('error', () => {
        socket.destroy();
        resolve(false);
      });
    });
    if (ready) return;
    if (Date.now() > deadline) {
      throw new Error('o tauri-driver não começou a aceitar conexões a tempo');
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

let tauriDriver: ChildProcess | undefined;
let gateway: http.Server | undefined;
let stopping = false;

function stopTauriDriver(): void {
  stopping = true;
  tauriDriver?.kill();
  tauriDriver = undefined;
}

export const config: WebdriverIO.Config = {
  runner: 'local',
  hostname: '127.0.0.1',
  port: DRIVER_PORT,
  specs: ['./specs/**/*.e2e.ts'],
  maxInstances: 1,
  // `tauri:options` é uma capacidade própria do tauri-driver.
  capabilities: [{ 'tauri:options': { application } } as WebdriverIO.Capabilities],
  reporters: ['spec'],
  framework: 'mocha',
  mochaOpts: { ui: 'bdd', timeout: 60_000 },
  logLevel: 'warn',
  waitforTimeout: 10_000,
  // Se a sessão não abre, repetir várias vezes só atrasa o diagnóstico.
  connectionRetryCount: 1,

  onPrepare: () => {
    for (const [label, file] of [
      ['aplicativo', application],
      ['tauri-driver', tauriDriverBinary],
    ] as const) {
      if (!fs.existsSync(file)) {
        throw new Error(
          `${label} não encontrado em ${file}. Veja os pré-requisitos em e2e/wdio.conf.ts.`,
        );
      }
    }
  },

  // Roda no processo de cada arquivo de teste, antes de a sessão abrir o aplicativo.
  beforeSession: async (_config, _capabilities, specs) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'enredo-e2e-'));
    process.env.ENREDO_DATA_DIR = dataDir;
    if (
      specs.some(
        (spec) =>
          spec.includes('ai-writing') ||
          (spec.includes('ai-settings') && process.platform === 'win32'),
      )
    ) {
      gateway = http.createServer((req, res) => {
        if (req.headers.authorization !== 'Bearer freellmapi-enredo-e2e') {
          res.writeHead(401).end();
          return;
        }
        if (req.url === '/v1/models' && req.method === 'GET') {
          res.end(JSON.stringify({ data: [{ id: 'auto' }, { id: 'gemini-flash-lite-latest' }] }));
          return;
        }
        if (req.url === '/v1/chat/completions' && req.method === 'POST') {
          let body = '';
          req.setEncoding('utf8');
          req.on('data', (part: string) => {
            body += part;
          });
          req.on('end', () => {
            const call = JSON.parse(body);
            const test = call.messages.length === 1;
            let research = false;
            let continuity = false;
            if (!test) {
              const input = JSON.parse(call.messages[1].content);
              continuity =
                input.pedido === 'Compare as datas.' &&
                input.tarefa.startsWith('Verifique possíveis contradições');
              research =
                input.pedido === 'Quem correu?' &&
                input.tarefa.startsWith('Pesquisador.') &&
                !!input.formato;
              if (
                call.model !== 'gemini-flash-lite-latest' ||
                input.fontes.length !== 1 ||
                input.fontes[0].trecho !==
                  (continuity
                    ? 'Lia disparou. Lia nasceu em 2000. Em 1990, Lia tinha nove anos.'
                    : 'Lia correu.') ||
                input.histórico !== null ||
                (!continuity && !research && input.pedido !== 'Reveja o verbo.')
              ) {
                res.writeHead(400).end();
                return;
              }
            }
            res.writeHead(200, {
              'Content-Type': 'text/event-stream',
              'X-Routed-Via': 'google/gemini-3.1-flash-lite',
            });
            const event = (content: string) =>
              'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n';
            if (continuity) {
              const issue = {
                first: { source: 1, quote: 'Lia nasceu em 2000.' },
                second: { source: 1, quote: 'Em 1990, Lia tinha nove anos.' },
                reason: 'A idade antecede o nascimento.',
                proposal: null,
              };
              res.end(event(JSON.stringify({ conflicts: [issue] })) + 'data: [DONE]\n\n');
              return;
            }
            if (research) {
              res.write(event('{"items":'));
              const item = {
                focus: 'reference',
                reading: 'A passagem identifica Lia.',
                suggestion: null,
                evidence: [{ source: 1, quote: 'Lia correu.' }],
              };
              res.end(event(JSON.stringify([item]) + ',"gap":null}') + 'data: [DONE]\n\n');
              return;
            }
            res.write(event(test ? 'Lu' : 'Lia '));
            setTimeout(() => res.end(event(test ? 'me' : 'disparou.') + 'data: [DONE]\n\n'), 250);
          });
          return;
        }
        res.writeHead(404).end();
      });
      await new Promise<void>((resolve) => gateway?.listen(0, '127.0.0.1', resolve));
      const address = gateway.address();
      if (!address || typeof address === 'string') throw new Error('Porta de teste inválida');
      process.env.ENREDO_E2E_AI_PORT = String(address.port);
    } else {
      delete process.env.ENREDO_E2E_AI_PORT;
    }

    // Cenário de banco corrompido: o arquivo já existe, e não é um banco SQLite.
    if (specs.some((spec) => spec.includes('corrupted-database'))) {
      fs.writeFileSync(path.join(dataDir, 'app.db'), CORRUPTED_DATABASE_BYTES);
    }

    // Acervo: a importação lê esta pasta no lugar do seletor nativo (só em
    // build de depuração; ver `asset_import` em src-tauri).
    if (specs.some((spec) => spec.includes('notes-files'))) {
      const importDir = path.join(dataDir, 'para-importar');
      fs.mkdirSync(importDir);
      fs.writeFileSync(path.join(importDir, 'farol.png'), Buffer.from(TINY_PNG, 'base64'));
      fs.writeFileSync(path.join(importDir, 'diario.txt'), 'Diário do faroleiro, 1898.\n');
      fs.writeFileSync(path.join(importDir, 'falso.png'), 'isto nao e uma imagem');
      fs.writeFileSync(path.join(importDir, 'programa.exe'), 'MZ');
      process.env.ENREDO_E2E_IMPORT_DIR = importDir;
    } else {
      delete process.env.ENREDO_E2E_IMPORT_DIR;
    }

    stopping = false;
    tauriDriver = spawn(tauriDriverBinary, [], { stdio: [null, process.stdout, process.stderr] });
    tauriDriver.on('error', (error) => {
      console.error('falha ao iniciar o tauri-driver:', error);
      process.exit(1);
    });
    tauriDriver.on('exit', (code) => {
      if (!stopping) {
        console.error('o tauri-driver encerrou antes da hora, código:', code);
        process.exit(1);
      }
    });
    await waitForDriver();
  },

  afterSession: () => {
    gateway?.close();
    gateway = undefined;
    stopTauriDriver();
    const dataDir = process.env.ENREDO_DATA_DIR;
    if (dataDir?.includes('enredo-e2e-')) {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  },
};

/** PNG de 12 × 16 pixels, para a importação do acervo no E2E. */
const TINY_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAQCAIAAACtAwlQAAAAFUlEQVR4nGPQsIkiiBhGFY0qIk4RAKpsjoHRv4chAAAAAElFTkSuQmCC';

export const CORRUPTED_DATABASE_BYTES = Buffer.from(
  'isto nao e um banco SQLite; e um arquivo qualquer, com mais de cem bytes, ' +
    'para que o SQLite leia o cabecalho inteiro e o recuse como banco invalido.',
  'utf8',
);

for (const signal of ['exit', 'SIGINT', 'SIGTERM'] as const) {
  process.on(signal, stopTauriDriver);
}
