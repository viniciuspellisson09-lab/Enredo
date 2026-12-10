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
  PreviousSession,
  ProjectDetails,
  ProjectSummary,
  StructureProblem,
  Theme,
} from '@/shared/api';

import { type BookSeed, FakeManuscript } from './fake-manuscript';

export type { BookSeed, NodeSeed, VersionSeed } from './fake-manuscript';

export const diagnosticsFixture: DiagnosticsReport = {
  appVersion: '0.1.0',
  tauriVersion: '2.13.0',
  webviewVersion: '131.0.2903.86',
  os: 'windows',
  arch: 'x86_64',
  dataDir: 'C:\\Users\\ana\\AppData\\Roaming\\com.enredo.desktop',
  libraryDir: 'C:\\Users\\ana\\AppData\\Local\\com.enredo.desktop\\library',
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

/** Projeto de exemplo para a biblioteca simulada. */
export function projectFixture(overrides: Partial<ProjectSummary> = {}): ProjectSummary {
  return {
    id: '0193a5b0-0000-7000-8000-000000000001',
    name: 'A Casa das Marés',
    description: 'Três irmãs voltam à casa da avó, no litoral.',
    genre: 'Romance',
    createdAt: '2026-11-02T14:30:00Z',
    updatedAt: '2026-11-20T09:15:00Z',
    lastOpenedAt: null,
    archivedAt: null,
    available: true,
    ...overrides,
  };
}

/** Instante devolvido pela biblioteca simulada em criações e alterações. */
export const FAKE_NOW = '2026-12-10T12:00:00Z';

type Handler<T> = () => T | Promise<T>;

/** Comportamento do núcleo simulado. Cada comando pode ser trocado por teste. */
export interface FakeCore {
  theme: Theme;
  bootstrap?: Handler<BootstrapInfo>;
  getAppearance?: Handler<AppearanceSettings>;
  setTheme?: (theme: Theme) => AppearanceSettings | Promise<AppearanceSettings>;
  diagnostics?: Handler<DiagnosticsReport>;
  openLogsFolder?: Handler<null>;
  /** Projetos já existentes na biblioteca simulada. */
  projects?: ProjectSummary[];
  /** Livros (com a estrutura) já existentes no projeto simulado. */
  books?: BookSeed[];
  /** Problemas que a verificação de estrutura do projeto devolve. */
  structureProblems?: StructureProblem[];
  /** Sessão anterior do projeto que não terminou normalmente. */
  previousSession?: PreviousSession | null;
  /** Comandos que falham com o erro indicado, como o núcleo falharia. */
  failures?: Partial<Record<string, CommandError>>;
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
  const state = {
    theme: core.theme ?? 'dark',
    projects: (core.projects ?? []).map((project) => ({ ...project })),
    created: 0,
    previousSession: core.previousSession ?? null,
  };
  const calls: { command: string; args: unknown }[] = [];
  // Um único projeto com conteúdo basta para os testes de interface.
  const manuscript = new FakeManuscript(FAKE_NOW, core.books ?? []);
  manuscript.structureProblems = core.structureProblems ?? [];

  // Biblioteca em memória com as mesmas regras visíveis do núcleo: textos
  // aparados, projeto inexistente devolve NOT_FOUND.
  const findProject = (id: string): ProjectSummary => {
    const project = state.projects.find((candidate) => candidate.id === id);
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
    if (!project) throw commandError('NOT_FOUND', `project \`${id}\` was not found`);
    return project;
  };
  const addProject = (details: ProjectDetails): ProjectSummary => {
    state.created += 1;
    const project: ProjectSummary = {
      id: `0193a5b0-0000-7000-8000-0000000001${String(state.created).padStart(2, '0')}`,
      name: details.name.trim(),
      description: details.description.trim(),
      genre: details.genre.trim(),
      createdAt: FAKE_NOW,
      updatedAt: FAKE_NOW,
      lastOpenedAt: null,
      archivedAt: null,
      available: true,
    };
    state.projects.push(project);
    return { ...project };
  };

  const handler = vi.fn((command: string, args: unknown): unknown => {
    calls.push({ command, args });
    const failure = core.failures?.[command];
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
    if (failure) throw failure;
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
      case 'library_list':
        return state.projects.map((project) => ({ ...project }));
      case 'library_create_project':
        return addProject((args as { details: ProjectDetails }).details);
      case 'library_update_project': {
        const { id, details } = args as { id: string; details: ProjectDetails };
        const project = findProject(id);
        project.name = details.name.trim();
        project.description = details.description.trim();
        project.genre = details.genre.trim();
        project.updatedAt = FAKE_NOW;
        return { ...project };
      }
      case 'library_set_project_archived': {
        const { id, archived } = args as { id: string; archived: boolean };
        const project = findProject(id);
        project.archivedAt = archived ? FAKE_NOW : null;
        return { ...project };
      }
      case 'library_duplicate_project': {
        const { id, name } = args as { id: string; name: string };
        const source = findProject(id);
        return addProject({ name, description: source.description, genre: source.genre });
      }
      case 'library_forget_missing_project': {
        const { id } = args as { id: string };
        findProject(id);
        state.projects = state.projects.filter((project) => project.id !== id);
        return null;
      }
      case 'project_open': {
        const project = findProject((args as { id: string }).id);
        project.lastOpenedAt = FAKE_NOW;
        return { ...project };
      }
      case 'project_close':
        return null;
      case 'project_previous_session':
        findProject((args as { projectId: string }).projectId);
        return state.previousSession;
      case 'project_dismiss_previous_session':
        state.previousSession = null;
        return null;
      case 'app_close_window':
        return null;
      default: {
        const result = manuscript.handle(command, (args ?? {}) as Record<string, unknown>);
        if (result === undefined) throw new Error(`comando inesperado: ${command}`);
        return result;
      }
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
    manuscript,
    callsTo: (command: string) => calls.filter((call) => call.command === command),
  };
}
