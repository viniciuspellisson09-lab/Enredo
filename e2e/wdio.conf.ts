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
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const exe = process.platform === 'win32' ? '.exe' : '';
const application =
  process.env.ENREDO_E2E_BINARY ?? path.join(root, 'target', 'debug', `enredo${exe}`);
const tauriDriverBinary =
  process.env.TAURI_DRIVER ?? path.join(os.homedir(), '.cargo', 'bin', `tauri-driver${exe}`);

let tauriDriver: ChildProcess | undefined;
let stopping = false;

function stopTauriDriver(): void {
  stopping = true;
  tauriDriver?.kill();
  tauriDriver = undefined;
}

export const config: WebdriverIO.Config = {
  runner: 'local',
  hostname: '127.0.0.1',
  port: 4444,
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
  beforeSession: (_config, _capabilities, specs) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'enredo-e2e-'));
    process.env.ENREDO_DATA_DIR = dataDir;

    // Cenário de banco corrompido: o arquivo já existe, e não é um banco SQLite.
    if (specs.some((spec) => spec.includes('corrupted-database'))) {
      fs.writeFileSync(path.join(dataDir, 'app.db'), CORRUPTED_DATABASE_BYTES);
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
  },

  afterSession: () => {
    stopTauriDriver();
    const dataDir = process.env.ENREDO_DATA_DIR;
    if (dataDir?.includes('enredo-e2e-')) {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  },
};

export const CORRUPTED_DATABASE_BYTES = Buffer.from(
  'isto nao e um banco SQLite; e um arquivo qualquer, com mais de cem bytes, ' +
    'para que o SQLite leia o cabecalho inteiro e o recuse como banco invalido.',
  'utf8',
);

for (const signal of ['exit', 'SIGINT', 'SIGTERM'] as const) {
  process.on(signal, stopTauriDriver);
}
