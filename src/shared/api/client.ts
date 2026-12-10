/**
 * Cliente de comandos: a única porta entre a interface e o núcleo Rust.
 *
 * Os tipos vêm de `bindings.ts`, gerado a partir do Rust. Os nomes dos
 * comandos são conferidos com o lado Rust pelos testes de `src-tauri`.
 */
import { invoke } from '@tauri-apps/api/core';

import type {
  AppearanceSettings,
  BootstrapInfo,
  CommandError,
  DiagnosticsReport,
  ErrorCode,
  ProjectDetails,
  ProjectSummary,
  Theme,
} from './bindings';

/** Erro de um comando, com o código estável que a interface traduz. */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

/**
 * Indica se a interface está dentro do aplicativo, com acesso ao núcleo.
 *
 * Aberta em um navegador comum (por exemplo, pelo endereço do servidor de
 * desenvolvimento), a interface não tem o canal de comandos do Tauri.
 */
export function isDesktopRuntime(): boolean {
  const internals = (globalThis as { __TAURI_INTERNALS__?: { invoke?: unknown } })
    .__TAURI_INTERNALS__;
  return typeof internals?.invoke === 'function';
}

function isCommandError(value: unknown): value is CommandError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>).code === 'string' &&
    typeof (value as Record<string, unknown>).message === 'string'
  );
}

export function toAppError(reason: unknown): AppError {
  if (reason instanceof AppError) return reason;
  if (isCommandError(reason)) return new AppError(reason.code, reason.message);
  if (reason instanceof Error) return new AppError('INTERNAL', reason.message);
  return new AppError('INTERNAL', typeof reason === 'string' ? reason : 'unknown error');
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (reason) {
    throw toAppError(reason);
  }
}

export const commands = {
  appBootstrap: () => call<BootstrapInfo>('app_bootstrap'),
  settingsGetAppearance: () => call<AppearanceSettings>('settings_get_appearance'),
  settingsSetTheme: (theme: Theme) => call<AppearanceSettings>('settings_set_theme', { theme }),
  diagnosticsGet: () => call<DiagnosticsReport>('diagnostics_get'),
  diagnosticsOpenLogsFolder: () => call<null>('diagnostics_open_logs_folder'),

  libraryList: () => call<ProjectSummary[]>('library_list'),
  libraryCreateProject: (details: ProjectDetails) =>
    call<ProjectSummary>('library_create_project', { details }),
  libraryUpdateProject: (id: string, details: ProjectDetails) =>
    call<ProjectSummary>('library_update_project', { id, details }),
  librarySetProjectArchived: (id: string, archived: boolean) =>
    call<ProjectSummary>('library_set_project_archived', { id, archived }),
  libraryDuplicateProject: (id: string, name: string) =>
    call<ProjectSummary>('library_duplicate_project', { id, name }),
  libraryForgetMissingProject: (id: string) => call<null>('library_forget_missing_project', { id }),

  projectOpen: (id: string) => call<ProjectSummary>('project_open', { id }),
  projectClose: () => call<null>('project_close'),
} as const;
