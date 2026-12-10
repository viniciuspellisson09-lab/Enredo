// Arquivo gerado a partir dos tipos Rust. Não edite à mão.
// Fonte: crates/author-core e src-tauri/src/commands.
// Para regenerar: pnpm bindings:write

export type Theme = "dark" | "light";

export type AppearanceSettings = { theme: Theme, };

export type ErrorCode = "VALIDATION" | "NOT_FOUND" | "DATABASE_CORRUPTED" | "DATABASE_NEWER_THAN_APP" | "MIGRATION_FAILED" | "DATABASE" | "IO" | "STORED_DATA_INVALID" | "INTERNAL";

export type CommandError = { code: ErrorCode, message: string, };

export type BootstrapInfo = { appVersion: string, appearance: AppearanceSettings, };

export type DatabaseDiagnostics = { 
/**
 * Caminho absoluto do arquivo.
 */
path: string, 
/**
 * Tamanho do arquivo principal em bytes.
 */
sizeBytes: number, 
/**
 * Última migração aplicada.
 */
schemaVersion: number, 
/**
 * Última migração conhecida por esta versão do aplicativo.
 */
latestSchemaVersion: number, sqliteVersion: string, journalMode: string, integrityOk: boolean, 
/**
 * Problemas relatados pelo SQLite; vazio quando `integrity_ok`.
 */
integrityProblems: Array<string>, };

export type DiagnosticsReport = { appVersion: string, tauriVersion: string, 
/**
 * Versão do motor de renderização; ausente se não puder ser lida.
 */
webviewVersion: string | null, os: string, arch: string, dataDir: string, 
/**
 * Pasta que guarda os projetos.
 */
libraryDir: string, logDir: string, database: DatabaseDiagnostics, };

export type ProjectDetails = { name: string, description: string, genre: string, };

export type ProjectSummary = { id: string, name: string, description: string, genre: string, createdAt: string, updatedAt: string, lastOpenedAt: string | null, 
/**
 * Preenchido quando o projeto está arquivado.
 */
archivedAt: string | null, 
/**
 * `false` quando a pasta do projeto não foi encontrada no disco.
 */
available: boolean, };
