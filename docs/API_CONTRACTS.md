# Contratos entre a interface e o núcleo

Descreve os comandos **implementados**. Última atualização: FASE 1, etapa 1.1.

## Como o contrato é mantido

- Os tipos são definidos em Rust e exportados para `src/shared/api/bindings.ts` com `ts-rs`.
  O teste `bindings_are_up_to_date` falha se o arquivo versionado estiver desatualizado.
  Para regenerar: `pnpm bindings:write`.
- As chamadas ficam em `src/shared/api/client.ts`, o único arquivo que usa `invoke`.
- Os nomes dos comandos são conferidos em três lugares por `src-tauri/src/security.rs`:
  `build.rs` (manifesto de permissões), `lib.rs` (registro) e `capabilities/main.json`.
- Convenção de nomes: `<módulo>_<ação>` em Rust (`settings_set_theme`) e camelCase no cliente
  (`settingsSetTheme`). Campos em camelCase no JSON.

## Para adicionar um comando

1. Escreva a função em `src-tauri/src/commands/<módulo>.rs`, delegando ao núcleo.
2. Registre em `generate_handler!` (`lib.rs`) e em `APP_COMMANDS` (`build.rs`).
3. Conceda `allow-<nome-com-hifens>` em `capabilities/main.json`.
4. Inclua os tipos novos em `src-tauri/src/bindings.rs` e rode `pnpm bindings:write`.
5. Adicione a chamada em `client.ts` e os testes.

## Erros

Todo comando falha com `CommandError`:

```ts
type CommandError = { code: ErrorCode; message: string };
```

`code` é estável e é o que a interface traduz (`errors.<CODE>` em `pt-BR.ts`). `message` é
técnica, em inglês, e aparece apenas em "Detalhes técnicos".

| Código                    | Significado                                              |
| ------------------------- | -------------------------------------------------------- |
| `VALIDATION`              | Valor de entrada inválido                                |
| `NOT_FOUND`               | O item pedido não existe (por exemplo, um projeto)       |
| `DATABASE_CORRUPTED`      | O arquivo não é um banco SQLite válido; não foi alterado |
| `DATABASE_NEWER_THAN_APP` | Banco criado por versão mais nova do aplicativo          |
| `MIGRATION_FAILED`        | Migração falhou; o banco ficou na versão anterior        |
| `DATABASE`                | Falha de acesso ao banco                                 |
| `IO`                      | Falha de leitura ou escrita em disco                     |
| `STORED_DATA_INVALID`     | Dado salvo em formato inválido                           |
| `INTERNAL`                | Erro inesperado                                          |

Se o núcleo não iniciou, todos os comandos que dependem dele devolvem o erro da inicialização.

## Comandos

### `app_bootstrap() → BootstrapInfo`

Primeira chamada da interface.

```ts
type BootstrapInfo = { appVersion: string; appearance: AppearanceSettings };
```

### `settings_get_appearance() → AppearanceSettings`

```ts
type Theme = 'dark' | 'light';
type AppearanceSettings = { theme: Theme };
```

### `settings_set_theme({ theme: Theme }) → AppearanceSettings`

Grava o tema e devolve as preferências resultantes. Qualquer valor fora de `dark` ou `light` é
recusado na desserialização, antes de chegar ao núcleo.

### `diagnostics_get() → DiagnosticsReport`

Estado real da instalação.

```ts
type DiagnosticsReport = {
  appVersion: string;
  tauriVersion: string;
  webviewVersion: string | null; // null se não puder ser lida
  os: string;
  arch: string;
  dataDir: string; // preferências (app.db)
  libraryDir: string; // pastas dos projetos
  logDir: string;
  database: DatabaseDiagnostics;
};

type DatabaseDiagnostics = {
  path: string;
  sizeBytes: number;
  schemaVersion: number; // última migração aplicada
  latestSchemaVersion: number; // última migração conhecida por esta versão
  sqliteVersion: string;
  journalMode: string;
  integrityOk: boolean; // PRAGMA integrity_check e foreign_key_check
  integrityProblems: string[];
};
```

### `diagnostics_open_logs_folder() → null`

Abre a pasta de logs no gerenciador de arquivos. Não recebe caminho: o destino é decidido no
Rust, então a interface não consegue abrir um local arbitrário.

### Biblioteca e projetos (FASE 1, etapa 1.1)

A interface identifica projetos apenas pelo `id`. Ela nunca envia nem recebe caminhos: a pasta de
cada projeto é resolvida no núcleo.

```ts
type ProjectDetails = { name: string; description: string; genre: string };

type ProjectSummary = {
  id: string;
  name: string;
  description: string;
  genre: string;
  createdAt: string; // ISO 8601, UTC
  updatedAt: string;
  lastOpenedAt: string | null;
  archivedAt: string | null; // preenchido quando arquivado
  available: boolean; // false quando a pasta do projeto não foi encontrada
};
```

Os textos são aparados pelo núcleo. Nome vazio ou acima de 120 caracteres, gênero acima de 80 e
descrição acima de 2000 falham com `VALIDATION`. Um `id` desconhecido falha com `NOT_FOUND`.

| Comando                                          | Devolve            | Efeito                                                                                           |
| ------------------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------ |
| `library_list()`                                 | `ProjectSummary[]` | Lista o catálogo e confere, a cada chamada, se a pasta de cada projeto existe.                   |
| `library_create_project({ details })`            | `ProjectSummary`   | Cria a pasta e o `project.db`. Se algo falha, a pasta recém-criada é desfeita.                   |
| `library_update_project({ id, details })`        | `ProjectSummary`   | Grava no `project.db` e atualiza o catálogo. A pasta não é renomeada.                            |
| `library_set_project_archived({ id, archived })` | `ProjectSummary`   | Arquiva ou desarquiva. Não move nem apaga arquivos.                                              |
| `library_duplicate_project({ id, name })`        | `ProjectSummary`   | Copia o banco (`VACUUM INTO`) e os arquivos para uma pasta nova, com identidade e nome próprios. |
| `library_forget_missing_project({ id })`         | `null`             | Tira do catálogo um projeto cuja pasta sumiu. Falha com `VALIDATION` se a pasta existir.         |
| `project_open({ id })`                           | `ProjectSummary`   | Abre o projeto (aplica migrações, com backup antes) e registra a data de abertura.               |
| `project_close()`                                | `null`             | Fecha o projeto aberto, se houver.                                                               |

Só um projeto fica aberto por vez: abrir outro fecha o anterior. Não existe ainda comando para
excluir um projeto; ele entra na etapa 1.5, com o backup final.
