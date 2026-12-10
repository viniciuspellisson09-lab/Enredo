import { createMemoryHistory } from '@tanstack/react-router';
import { mockIPC } from '@tauri-apps/api/mocks';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { App } from '@/app/App';
import { createQueryClient } from '@/app/query-client';
import { createAppRouter } from '@/app/router';
import type {
  AppearanceSettings,
  BootstrapInfo,
  CommandError,
  DiagnosticsReport,
  Theme,
} from '@/shared/api';

export const diagnosticsFixture: DiagnosticsReport = {
  appVersion: '0.1.0',
  tauriVersion: '2.13.0',
  webviewVersion: '131.0.2903.86',
  os: 'windows',
  arch: 'x86_64',
  dataDir: 'C:\\Users\\ana\\AppData\\Roaming\\com.enredo.desktop',
  logDir: 'C:\\Users\\ana\\AppData\\Local\\com.enredo.desktop\\logs',
  database: {
    path: 'C:\\Users\\ana\\AppData\\Roaming\\com.enredo.desktop\\app.db',
    sizeBytes: 20480,
    schemaVersion: 1,
    latestSchemaVersion: 1,
    sqliteVersion: '3.46.0',
    journalMode: 'wal',
    integrityOk: true,
    integrityProblems: [],
  },
};

type Handler<T> = () => T | Promise<T>;

/** Comportamento do núcleo simulado. Cada comando pode ser trocado por teste. */
export interface FakeCore {
  theme: Theme;
  bootstrap?: Handler<BootstrapInfo>;
  getAppearance?: Handler<AppearanceSettings>;
  setTheme?: (theme: Theme) => AppearanceSettings | Promise<AppearanceSettings>;
  diagnostics?: Handler<DiagnosticsReport>;
  openLogsFolder?: Handler<null>;
}

export function commandError(code: CommandError['code'], message: string): CommandError {
  return { code, message };
}

/**
 * Renderiza o aplicativo inteiro sobre uma ponte Tauri simulada. Devolve o
 * registro das chamadas, para conferir o que a interface pediu ao núcleo.
 */
export function renderApp({
  path = '/',
  core = {},
  desktop = true,
}: { path?: string; core?: Partial<FakeCore>; desktop?: boolean } = {}) {
  const state = { theme: core.theme ?? 'dark' };
  const calls: { command: string; args: unknown }[] = [];

  const handler = vi.fn((command: string, args: unknown): unknown => {
    calls.push({ command, args });
    switch (command) {
      case 'app_bootstrap':
        return core.bootstrap?.() ?? { appVersion: '0.1.0', appearance: { theme: state.theme } };
      case 'settings_get_appearance':
        return core.getAppearance?.() ?? { theme: state.theme };
      case 'settings_set_theme': {
        const { theme } = args as { theme: Theme };
        if (core.setTheme) return core.setTheme(theme);
        state.theme = theme;
        return { theme };
      }
      case 'diagnostics_get':
        return core.diagnostics?.() ?? diagnosticsFixture;
      case 'diagnostics_open_logs_folder':
        return core.openLogsFolder?.() ?? null;
      default:
        throw new Error(`comando inesperado: ${command}`);
    }
  });
  // `desktop: false` simula a interface aberta em um navegador, sem o Tauri.
  if (desktop) mockIPC(handler);

  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  const view = render(<App queryClient={createQueryClient()} router={router} />);

  return {
    ...view,
    router,
    user: userEvent.setup(),
    calls,
    callsTo: (command: string) => calls.filter((call) => call.command === command),
  };
}
