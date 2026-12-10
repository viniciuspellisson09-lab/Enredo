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

export type NodeKind = "part" | "chapter" | "scene";

export type BookDetails = { title: string, subtitle: string, genre: string, description: string, };

export type Book = { id: string, title: string, subtitle: string, genre: string, description: string, position: number, 
/**
 * Preenchido quando o livro está arquivado.
 */
archivedAt: string | null, createdAt: string, updatedAt: string, 
/**
 * Quantos itens de cada tipo o livro tem, fora da lixeira.
 */
partCount: number, chapterCount: number, sceneCount: number, };

export type NodeDetails = { title: string, summary: string, };

export type NewNode = { kind: NodeKind, 
/**
 * Onde o item entra; `None` é a raiz do livro. Ele vai para o fim.
 */
parentId: string | null, title: string, };

export type ManuscriptNode = { id: string, bookId: string, parentId: string | null, kind: NodeKind, title: string, summary: string, 
/**
 * Ordem entre os irmãos, a partir de zero.
 */
position: number, createdAt: string, updatedAt: string, };

export type BookOutline = { book: Book, nodes: Array<ManuscriptNode>, };

export type TrashKind = "book" | "part" | "chapter" | "scene";

export type TrashItem = { id: string, kind: TrashKind, title: string, deletedAt: string, 
/**
 * Livro a que o item pertence (o próprio, quando o item é um livro).
 */
bookId: string, bookTitle: string, 
/**
 * Onde o item estava, quando não era na raiz do livro.
 */
parentTitle: string | null, 
/**
 * Itens que foram para a lixeira junto com este e voltam com ele.
 */
descendantCount: number, 
/**
 * `false` quando o lugar de origem também está na lixeira: é preciso
 * restaurar antes o livro, a parte ou o capítulo a que o item pertence.
 */
restorable: boolean, };

export type StructureProblemKind = "MISSING_BOOK" | "MISSING_PARENT" | "PARENT_IN_ANOTHER_BOOK" | "INVALID_PLACEMENT" | "UNKNOWN_KIND" | "CYCLE" | "PARENT_IN_TRASH" | "POSITION_OUT_OF_SEQUENCE";

export type StructureProblem = { kind: StructureProblemKind, nodeId: string, };
