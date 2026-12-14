import { createMemoryHistory } from '@tanstack/react-router';
import { mockIPC } from '@tauri-apps/api/mocks';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { App } from '@/app/App';
import { createQueryClient } from '@/app/query-client';
import { createAppRouter } from '@/app/router';
import type {
  AiPreferences,
  AppearanceSettings,
  BackupCheck,
  BackupEntry,
  BackupOptions,
  BackupSettingsView,
  BootstrapInfo,
  CommandError,
  Comment,
  DiagnosticsReport,
  PreviousSession,
  ProjectDetails,
  ProjectSummary,
  StructureProblem,
  Theme,
} from '@/shared/api';

import { type BookSeed, FakeManuscript } from './fake-manuscript';
import { FakePlot, type ThreadSeed } from './fake-plot';
import { FakeSearch } from './fake-search';
import { type EntitySeed, FakeSheets } from './fake-sheets';

export type { BookSeed, NodeSeed, VersionSeed } from './fake-manuscript';
export type { EntitySeed } from './fake-sheets';
export type { ThreadSeed } from './fake-plot';

export const diagnosticsFixture: DiagnosticsReport = {
  appVersion: '0.5.7',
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
    cover: null,
    wordCount: 0,
    wordGoal: null,
    ...overrides,
  };
}

/** Nome de capa guardada, como o núcleo devolve (`<sha256>.<ext>`). */
export function coverFile(letter = 'a', extension = 'png'): string {
  return `${letter.repeat(64)}.${extension}`;
}

/** Backup de exemplo, do projeto de `projectFixture`. */
export function backupFixture(overrides: Partial<BackupEntry> = {}): BackupEntry {
  return {
    fileName: 'a-casa-das-mares_2026-12-09_2130.enredo',
    projectId: '0193a5b0-0000-7000-8000-000000000001',
    projectName: 'A Casa das Marés',
    kind: 'manual',
    createdAt: '2026-12-09T21:30:00Z',
    appVersion: '0.5.7',
    sizeBytes: 48_128,
    ...overrides,
  };
}

/** Pasta de backups padrão na simulação. */
export const FAKE_BACKUP_FOLDER = 'C:\\Users\\ana\\Documents\\Enredo\\Backups';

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
  ai?: Handler<AiPreferences>;
  aiList?: Handler<string[]>;
  aiTest?: (receive: (text: string) => void) => AiPreferences | Promise<AiPreferences>;
  aiCancel?: Handler<null>;
  openLogsFolder?: Handler<null>;
  /** Projetos já existentes na biblioteca simulada. */
  projects?: ProjectSummary[];
  /** Livros (com a estrutura) já existentes no projeto simulado. */
  books?: BookSeed[];
  /** Problemas que a verificação de estrutura do projeto devolve. */
  structureProblems?: StructureProblem[];
  /** Sessão anterior do projeto que não terminou normalmente. */
  previousSession?: PreviousSession | null;
  /** Backups na pasta de backups. */
  backups?: BackupEntry[];
  /** Backups da pasta que o núcleo recusaria, com o motivo. */
  invalidBackups?: Record<string, BackupCheck & { status: 'invalid' }>;
  /** O que o seletor de arquivos devolve ao importar (`null`: cancelado). */
  chosenBackup?: BackupCheck | null;
  /**
   * Capa que o seletor de imagens devolve, já guardada pelo núcleo
   * (`null`: cancelado). Padrão: `coverFile()`.
   */
  chosenImage?: string | null;
  /** O que o seletor de pastas devolve (`null`: cancelado). */
  chosenFolder?: string | null;
  backupSettings?: Partial<BackupSettingsView>;
  /** Comentários e notas já existentes. */
  comments?: Comment[];
  /** Meta diária de palavras do projeto simulado. */
  dailyGoal?: number | null;
  /** Fichas já existentes no projeto simulado. */
  entities?: EntitySeed[];
  /** Linhas de enredo já existentes. */
  threads?: ThreadSeed[];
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
    backups: (core.backups ?? []).map((backup) => ({ ...backup })),
    backupSettings: {
      autoEnabled: true,
      keep: 10,
      folder: FAKE_BACKUP_FOLDER,
      customFolder: false,
      ...core.backupSettings,
    } satisfies BackupSettingsView,
    pendingRestores: new Map<string, BackupEntry>(),
  };
  const calls: { command: string; args: unknown }[] = [];
  // Um único projeto com conteúdo basta para os testes de interface.
  const manuscript = new FakeManuscript(FAKE_NOW, core.books ?? []);
  manuscript.dailyGoal = core.dailyGoal ?? null;
  manuscript.comments = (core.comments ?? []).map((comment) => ({ ...comment }));
  manuscript.structureProblems = core.structureProblems ?? [];
  manuscript.chosenImage = core.chosenImage === undefined ? coverFile() : core.chosenImage;
  const sheets = new FakeSheets(FAKE_NOW, core.entities ?? []);
  const plot = new FakePlot(FAKE_NOW, manuscript, sheets, core.threads ?? []);
  const search = new FakeSearch(manuscript, sheets, plot);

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
      cover: null,
      wordCount: 0,
      wordGoal: null,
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
        return core.bootstrap?.() ?? { appVersion: '0.5.7', appearance: { theme: state.theme } };
      case 'settings_get_appearance':
        return core.getAppearance?.() ?? { theme: state.theme };
      case 'settings_set_theme': {
        const { theme } = args as { theme: Theme };
        if (core.setTheme) return core.setTheme(theme);
        state.theme = theme;
        return { theme };
      }
      case 'ai_get_settings':
      case 'ai_forget_key':
      case 'ai_disable':
        return command === 'ai_get_settings' && core.ai
          ? core.ai()
          : {
              hasKey: command === 'ai_disable',
              savedKeys: command === 'ai_disable' ? ['freellmapi'] : [],
              settings: { enabled: false, lastTest: null },
              endpoint: 'http://127.0.0.1:31415/v1',
              prompt:
                'Na ilha fictícia de Lume, o farol acendeu. Responda apenas com o nome da ilha.',
            };
      case 'ai_list_models':
        return core.aiList?.() ?? ['gemini-flash-lite-latest'];
      case 'ai_test':
        return core.aiTest?.(
          (args as { onText: { onmessage: (text: string) => void } }).onText.onmessage,
        );
      case 'ai_cancel':
        return core.aiCancel?.() ?? null;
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
      case 'project_cover_choose': {
        const { projectId } = args as { projectId: string };
        const project = findProject(projectId);
        if (manuscript.chosenImage === null) return null;
        project.cover = manuscript.chosenImage;
        return { ...project };
      }
      case 'project_cover_remove': {
        const { projectId } = args as { projectId: string };
        const project = findProject(projectId);
        project.cover = null;
        return { ...project };
      }
      case 'cover_get': {
        const { projectId } = args as { projectId: string; file: string };
        findProject(projectId);
        // Bytes de um PNG qualquer: a tela só cria o endereço `blob:`.
        return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer;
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
      case 'backups_list': {
        const { projectId } = args as { projectId: string };
        findProject(projectId);
        return state.backups.filter((backup) => backup.projectId === projectId);
      }
      case 'backup_create': {
        const project = findProject((args as { projectId: string }).projectId);
        const backup = backupFixture({
          fileName: `backup-${String(state.backups.length + 1)}.enredo`,
          projectId: project.id,
          projectName: project.name,
          createdAt: FAKE_NOW,
        });
        state.backups.unshift(backup);
        return { ...backup };
      }
      case 'backup_check': {
        const { fileName } = args as { fileName: string };
        const invalid = core.invalidBackups?.[fileName];
        if (invalid) return invalid;
        const backup = state.backups.find((candidate) => candidate.fileName === fileName);
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
        if (!backup) throw commandError('NOT_FOUND', `backup \`${fileName}\` was not found`);
        const token = `token-${fileName}`;
        state.pendingRestores.set(token, backup);
        return { status: 'valid', token, backup: { ...backup } } satisfies BackupCheck;
      }
      case 'backup_choose_file': {
        const chosen = core.chosenBackup ?? null;
        if (chosen?.status === 'valid') state.pendingRestores.set(chosen.token, chosen.backup);
        return chosen;
      }
      case 'backup_restore': {
        const { token, name } = args as { token: string; name: string };
        const backup = state.pendingRestores.get(token);
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
        if (!backup) throw commandError('NOT_FOUND', `restore \`${token}\` was not found`);
        state.pendingRestores.delete(token);
        return addProject({ name, description: '', genre: '' });
      }
      case 'backups_open_folder':
        return null;
      case 'library_delete_project': {
        const { id, confirmName } = args as { id: string; confirmName: string };
        const project = findProject(id);
        if (confirmName.trim() !== project.name) {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
          throw commandError('VALIDATION', 'confirmName: does not match the project name');
        }
        const backup = backupFixture({
          fileName: 'final_antes-de-excluir.enredo',
          projectId: project.id,
          projectName: project.name,
          kind: 'beforeDelete',
          createdAt: FAKE_NOW,
        });
        state.backups.unshift(backup);
        state.projects = state.projects.filter((candidate) => candidate.id !== id);
        return { ...backup };
      }
      case 'settings_get_backup':
        return { ...state.backupSettings };
      case 'settings_set_backup_options': {
        const { options } = args as { options: BackupOptions };
        if (options.keep < 1 || options.keep > 100) {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
          throw commandError('VALIDATION', 'keep: out of range');
        }
        state.backupSettings = { ...state.backupSettings, ...options };
        return { ...state.backupSettings };
      }
      case 'settings_choose_backup_folder': {
        const folder = core.chosenFolder ?? null;
        if (folder === null) return null;
        state.backupSettings = { ...state.backupSettings, folder, customFolder: true };
        return { ...state.backupSettings };
      }
      case 'settings_reset_backup_folder':
        state.backupSettings = {
          ...state.backupSettings,
          folder: FAKE_BACKUP_FOLDER,
          customFolder: false,
        };
        return { ...state.backupSettings };
      default: {
        const input = (args ?? {}) as Record<string, unknown>;
        const fromPlot = plot.handle(command, input);
        const fromSearch = fromPlot === undefined ? search.handle(command, input) : fromPlot;
        const fromManuscript =
          fromSearch === undefined ? manuscript.handle(command, input) : fromSearch;
        const result =
          fromManuscript === undefined ? sheets.handle(command, input) : fromManuscript;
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
    sheets,
    search,
    plot,
    callsTo: (command: string) => calls.filter((call) => call.command === command),
  };
}
