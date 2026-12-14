# Contratos entre a interface e o núcleo

Descreve os comandos **implementados** até a etapa 5.6.

## Publicação local

Os comandos de publicação usam o projeto aberto. `PublicationOptions` contém `bookId`,
`chapters` (nulo para todo o livro ou IDs `first` e `last` inclusivos), `sceneTitles` e listas
opcionais `opening` e `closing` para sobrescrever elementos em recortes parciais.

| Comando                    | Entrada                                                                                | Resultado                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `publication_edition_get`  | `projectId`, `bookId`                                                                  | `PublicationEdition` salva para o livro (ou padrões vazios no modelo Romance com diagramação padrão)                      |
| `publication_edition_save` | `projectId`, `bookId`, `edition` (`PublicationEditionInput`)                           | `PublicationEdition` gravada com `schemaVersion`, modelo, autoria, ordem/inclusão, textos editoriais, `layout` e `cover`  |
| `publication_preview`      | `projectId`, `options`                                                                 | `reviewId`, `text`, `sections`, `toc`, `emptyElements`, `omittedChapters`, `words`, `print` e `canExport`                 |
| `publication_pdf`          | `projectId`, `options`, `reviewId`, `requestId`, `output`, canal `onResolution`        | PDF binário e sinal de imagem abaixo de 300 ppp. Saídas `interior`, `front` e `spread`                                    |
| `publication_epub`         | `projectId`, `options`, `epub` (`ReadingOptions`), `requestId`                         | `ReadingPreview` com escopo conferido, idioma, sequência de leitura e frente opcional em PNG base64                       |
| `publication_docx`         | `projectId`, `options`, `docx` (`ReadingOptions`), `requestId`                         | `ReadingPreview` com a estrutura, o estilo de abertura e as quebras de seção do documento editável                        |
| `publication_export`       | `projectId`, `options`, `reviewId`, `requestId`, canal `onWriting`, `proofId` opcional | Nome do arquivo ou nulo em cancelamento. Sem `proofId`, exporta TXT. Com ele, grava a prova de PDF, EPUB ou DOCX indicada |
| `publication_cancel`       | `requestId`                                                                            | Cancela a operação correspondente até a substituição final                                                                |
| `publication_reveal`       | `requestId`                                                                            | Revela a última saída concluída no gerenciador de arquivos                                                                |

O seletor nativo e a confirmação ficam no Rust. A interface não fornece caminho nem
conteúdo a gravar. `PUBLICATION_CHANGED` invalida a conferência. `PUBLICATION_CONTENT`
impede salvar uma edição vazia ou inválida. `PUBLICATION_DESTINATION` exige nova seleção.
Falhas de gravação podem retornar `IO`. Ao mudar de projeto, a casca cancela a operação
ativa e descarta o destino anterior.

O `requestId` de `publication_pdf`, `publication_epub` ou `publication_docx` é o `proofId` para exportar. O núcleo retém uma
prova por sessão e a descarta em `publication_cancel` com esse ID ou ao trocar de
projeto. Cada exportação usa outro `requestId`. Antes de gravar, o núcleo confere
a revisão, o destino e os hashes das imagens usadas. A saída `spread` exige livro
inteiro, dimensões de corte da diagramação, sangria, lombada e número de páginas
confirmado. Os códigos `PRINT_SIZE`, `PRINT_PAGES`, `PRINT_IMAGE`, `PRINT_OVERFLOW`,
`PRINT_GLYPH`, `PRINT_STYLE` e `PRINT_LIMIT` identificam falhas na composição.

Em `ReadingOptions`, `language` aceita `pt-BR`, `pt-PT`, `en`, `es`, `fr`, `it` e `de`.
`coverDescription` nulo exclui a capa. Uma string inclui a frente e admite até
1.000 caracteres, com conteúdo obrigatório para uma imagem do acervo. A prova
digital dispensa a prévia paginada. Cada item de `spine` tem `file`, `title`,
`level` e `body` com o fragmento XHTML gerado no núcleo. A interface reconstrói
apenas os elementos conhecidos e resolve links exclusivamente na sequência.
Para DOCX, `word.name` indica o estilo da abertura e `word.pageBreak` a existência de uma
quebra antes dela. O código de geração lê os blocos do editor diretamente. Os fragmentos
de leitura e os identificadores das seções servem apenas à interface.
Quando `canExport` é falso, nenhuma prova é retida.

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

| Código                    | Significado                                               |
| ------------------------- | --------------------------------------------------------- |
| `VALIDATION`              | Valor de entrada inválido                                 |
| `NOT_FOUND`               | O item pedido não existe (por exemplo, um projeto)        |
| `CONFLICT`                | O texto foi gravado em outra revisão desde que foi aberto |
| `DATABASE_CORRUPTED`      | O arquivo não é um banco SQLite válido; não foi alterado  |
| `DATABASE_NEWER_THAN_APP` | Banco criado por versão mais nova do aplicativo           |
| `MIGRATION_FAILED`        | Migração falhou; o banco ficou na versão anterior         |
| `DATABASE`                | Falha de acesso ao banco                                  |
| `IO`                      | Falha de leitura ou escrita em disco                      |
| `STORED_DATA_INVALID`     | Dado salvo em formato inválido                            |
| `INVALID_BACKUP`          | Backup danificado ou incompatível; nada foi criado        |
| `INTERNAL`                | Erro inesperado                                           |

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

### Livros, estrutura e lixeira (FASE 1, etapa 1.2)

Todos estes comandos recebem `projectId`. O núcleo abre o projeto se ele ainda não estiver
aberto, então o resultado não depende da ordem entre `project_open` e `project_close`.

```ts
type BookDetails = { title: string; subtitle: string; genre: string; description: string };

type Book = BookDetails & {
  id: string;
  position: number; // ordem entre os livros do projeto
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  partCount: number; // itens fora da lixeira
  chapterCount: number;
  sceneCount: number;
};

type NodeKind = 'part' | 'chapter' | 'scene';
type NewNode = { kind: NodeKind; parentId: string | null; title: string };
type NodeDetails = { title: string; summary: string };

type ManuscriptNode = {
  id: string;
  bookId: string;
  parentId: string | null; // null: raiz do livro
  kind: NodeKind;
  title: string; // pode ser vazio
  summary: string;
  position: number; // ordem entre os irmãos
  createdAt: string;
  updatedAt: string;
};

type BookOutline = { book: Book; nodes: ManuscriptNode[] }; // nodes em ordem de leitura

type TrashItem = {
  id: string;
  kind: 'book' | NodeKind;
  title: string;
  deletedAt: string;
  bookId: string;
  bookTitle: string;
  parentTitle: string | null; // de onde o item saiu, se tinha pai
  descendantCount: number; // quantos itens foram junto
  restorable: boolean; // false enquanto o pai ou o livro estiver na lixeira
};

type StructureProblem = { kind: StructureProblemKind; nodeId: string };
```

Hierarquia: parte só na raiz; capítulo na raiz ou em uma parte; cena só em um capítulo. Pai e
filho são do mesmo livro. Título de livro vazio ou acima de 200 caracteres, título de item
acima de 200 e resumo acima de 2000 falham com `VALIDATION`, assim como qualquer posição fora
da hierarquia. Um `id` desconhecido ou que está na lixeira falha com `NOT_FOUND`.

| Comando                                                    | Devolve              | Efeito                                                                                       |
| ---------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------- |
| `books_list({ projectId })`                                | `Book[]`             | Livros fora da lixeira, em ordem, com a contagem de partes, capítulos e cenas.               |
| `books_create({ projectId, details })`                     | `Book`               | Cria o livro no fim da lista.                                                                |
| `books_update({ projectId, id, details })`                 | `Book`               | Altera título, subtítulo, gênero e descrição.                                                |
| `books_set_archived({ projectId, id, archived })`          | `Book`               | Arquiva ou desarquiva. Não muda a ordem nem o conteúdo.                                      |
| `books_move({ projectId, id, index })`                     | `Book[]`             | Leva o livro à posição `index` (limitada ao fim) e devolve a lista na nova ordem.            |
| `books_delete({ projectId, id })`                          | `null`               | Manda o livro e toda a estrutura dele para a lixeira.                                        |
| `manuscript_outline({ projectId, bookId })`                | `BookOutline`        | O livro e a estrutura, em ordem de leitura.                                                  |
| `manuscript_create_node({ projectId, bookId, node })`      | `ManuscriptNode`     | Cria parte, capítulo ou cena no fim do lugar indicado.                                       |
| `manuscript_update_node({ projectId, id, details })`       | `ManuscriptNode`     | Altera título e resumo.                                                                      |
| `manuscript_move_node({ projectId, id, parentId, index })` | `ManuscriptNode`     | Reordena ou troca de pai. `index` é contado sem o item movido. O que está dentro vai junto.  |
| `manuscript_delete_node({ projectId, id })`                | `null`               | Manda o item e tudo o que há dentro para a lixeira.                                          |
| `trash_list({ projectId })`                                | `TrashItem[]`        | O que foi excluído, um item por exclusão, do mais recente para o mais antigo.                |
| `trash_restore({ projectId, id })`                         | `null`               | Devolve o item e o que foi junto. `VALIDATION` se o pai ou o livro ainda estiver na lixeira. |
| `trash_purge({ projectId, id })`                           | `null`               | Apaga de vez um item da lixeira e o que há dentro. Sem volta: a interface pede confirmação.  |
| `trash_empty({ projectId })`                               | `number`             | Apaga de vez tudo o que está na lixeira; devolve quantos itens da lista foram apagados.      |
| `project_check_structure({ projectId })`                   | `StructureProblem[]` | Confere a estrutura inteira do projeto. Só lê. Lista vazia significa nenhum problema.        |

`StructureProblemKind`: `MISSING_BOOK`, `MISSING_PARENT`, `PARENT_IN_ANOTHER_BOOK`,
`INVALID_PLACEMENT`, `UNKNOWN_KIND`, `CYCLE`, `PARENT_IN_TRASH`, `POSITION_OUT_OF_SEQUENCE`,
`TEXT_OUTSIDE_LEAF`, `TEXT_INTEGRITY` (os dois últimos desde a etapa 1.3).

`Book.wordCount` soma as palavras dos itens do livro fora da lixeira; `ManuscriptNode.wordCount`
é só o texto do próprio item (a interface soma o que há dentro).

Toda alteração roda em uma transação de escrita (`BEGIN IMMEDIATE`): ou vale inteira, ou não
muda nada.

### Texto e salvamento (FASE 1, etapa 1.3)

```ts
type TextDocument = {
  nodeId: string;
  content: unknown; // JSON do editor
  schemaVersion: number;
  revision: number; // 0 = nunca foi salvo
  wordCount: number;
  charCount: number;
  updatedAt: string | null;
  intact: boolean; // false se a verificação do conteúdo gravado não confere
};

type DocumentSaved = {
  nodeId: string;
  revision: number;
  wordCount: number;
  charCount: number;
  updatedAt: string;
};
```

| Comando                                                       | Devolve         | Efeito                                                                                                       |
| ------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------ |
| `document_get({ projectId, nodeId })`                         | `TextDocument`  | O texto do item. Item sem texto ainda devolve um documento vazio na revisão 0.                               |
| `document_save({ projectId, nodeId, baseRevision, content })` | `DocumentSaved` | Valida, conta e grava. `CONFLICT` se `baseRevision` não for a gravada. Conteúdo igual não cria revisão nova. |
| `app_close_window()`                                          | `null`          | Fecha a janela principal. Chamado pela interface depois do último salvamento.                                |

Só cenas e capítulos sem cenas têm texto: pedir ou gravar o texto de uma parte ou de um capítulo
com cenas falha com `VALIDATION` (campo `nodeId`).

**Fechamento da janela.** No primeiro pedido de fechar, o lado Rust segura a janela e chama
`window.__ENREDO_CLOSE_REQUESTED__()` na interface, que salva o que estiver pendente e chama
`app_close_window`. Se a interface não responder em 5 segundos, a janela fecha assim mesmo; um
segundo pedido de fechar também fecha na hora. Ao sair, o lado Rust fecha o projeto em uso (o
que cria as versões finais e marca a sessão como encerrada) antes de o processo terminar.

### Histórico de versões e sessão interrompida (FASE 1, etapa 1.4)

```ts
type VersionKind = 'auto' | 'manual' | 'beforeRestore' | 'beforeReplace';

type DocumentVersion = {
  id: string;
  revision: number; // revisão do texto que a versão guarda
  kind: VersionKind;
  label: string; // nome dado pelo autor; vazio fora das manuais
  wordCount: number;
  charCount: number;
  createdAt: string;
};

type VersionContent = { version: DocumentVersion; content: unknown };

type ChangedText = {
  nodeId: string;
  bookId: string;
  bookTitle: string;
  kind: NodeKind;
  title: string;
  savedAt: string; // último salvamento confirmado
};

type PreviousSession = { startedAt: string; changedTexts: ChangedText[] };
```

| Comando                                                           | Devolve                   | Efeito                                                                                                                                          |
| ----------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `document_close({ projectId, nodeId })`                           | `null`                    | O editor deixou o texto. Se ele mudou desde a última versão, o núcleo cria uma versão automática.                                               |
| `versions_list({ projectId, nodeId })`                            | `DocumentVersion[]`       | Versões do texto, da mais recente para a mais antiga. Texto nunca salvo: lista vazia.                                                           |
| `version_get({ projectId, versionId })`                           | `VersionContent`          | A versão com o conteúdo, para visualizar. `NOT_FOUND` se não existir.                                                                           |
| `version_create({ projectId, nodeId, label })`                    | `DocumentVersion`         | Versão manual do texto como está gravado. Nome aparado, de 1 a 120 caracteres; texto nunca salvo é `VALIDATION`.                                |
| `version_restore({ projectId, nodeId, versionId, baseRevision })` | `TextDocument`            | Guarda o texto atual como `beforeRestore` e grava a versão como revisão nova. `CONFLICT` se o texto mudou; versão de outro texto é `NOT_FOUND`. |
| `project_previous_session({ projectId })`                         | `PreviousSession \| null` | A sessão anterior, se ela não terminou normalmente e teve textos salvos. Fica disponível até ser dispensada ou até o projeto fechar.            |
| `project_dismiss_previous_session({ projectId })`                 | `null`                    | Dispensa o aviso.                                                                                                                               |

Antes de criar ou restaurar uma versão, a interface salva o que estiver pendente; se não
conseguir, não pede nada ao núcleo e avisa.

### Backups, restauração e exclusão de projeto (FASE 1, etapa 1.5)

```ts
type BackupKind = 'manual' | 'auto' | 'beforeDelete';

type BackupEntry = {
  fileName: string; // só o nome, sem pasta
  projectId: string;
  projectName: string;
  kind: BackupKind;
  createdAt: string;
  appVersion: string;
  sizeBytes: number;
};

type BackupProblem =
  | 'notAnArchive'
  | 'missingManifest'
  | 'invalidManifest'
  | 'unsupportedFormat'
  | 'unexpectedEntry'
  | 'tooLarge'
  | 'checksumMismatch'
  | 'newerThanApp'
  | 'damagedDatabase';

type BackupCheck =
  | { status: 'valid'; token: string; backup: BackupEntry }
  | { status: 'invalid'; fileName: string; problem: BackupProblem };

type BackupSettingsView = {
  autoEnabled: boolean;
  keep: number;
  folder: string;
  customFolder: boolean;
};
type BackupOptions = { autoEnabled: boolean; keep: number };
```

| Comando                                       | Devolve                      | Efeito                                                                                                                                                             |
| --------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backups_list({ projectId })`                 | `BackupEntry[]`              | Backups do projeto na pasta de backups, do mais recente para o mais antigo. Lê só o manifesto de cada arquivo.                                                     |
| `backup_create({ projectId })`                | `BackupEntry`                | Backup manual agora.                                                                                                                                               |
| `backup_check({ fileName })`                  | `BackupCheck`                | Confere por inteiro um backup da pasta de backups. Nome fora do padrão é `VALIDATION`; arquivo ausente, `NOT_FOUND`.                                               |
| `backup_choose_file()`                        | `BackupCheck \| null`        | Abre o seletor de arquivos do sistema (filtro `.enredo`) e confere o escolhido. `null` se o autor cancelar.                                                        |
| `backup_restore({ token, name })`             | `ProjectSummary`             | Restaura o backup conferido como projeto novo chamado `name`. O token vale uma vez. Confere tudo de novo ao extrair; falha é `INVALID_BACKUP` e nada é criado.     |
| `backups_open_folder()`                       | `null`                       | Abre a pasta de backups no Explorador (cria se faltar).                                                                                                            |
| `library_delete_project({ id, confirmName })` | `BackupEntry`                | Exige o nome exato (aparado). Faz o backup final (`beforeDelete`), fecha o projeto se aberto, apaga a pasta e tira do catálogo. Se o backup falha, nada é apagado. |
| `settings_get_backup()`                       | `BackupSettingsView`         | Preferências de backup e a pasta em uso.                                                                                                                           |
| `settings_set_backup_options({ options })`    | `BackupSettingsView`         | Liga ou desliga o automático e define quantos guardar (1 a 100; fora disso, `VALIDATION`).                                                                         |
| `settings_choose_backup_folder()`             | `BackupSettingsView \| null` | Abre o seletor de pastas do sistema. Pasta dentro da biblioteca de projetos é `VALIDATION`. `null` se o autor cancelar.                                            |
| `settings_reset_backup_folder()`              | `BackupSettingsView`         | Volta à pasta padrão (`Documentos\Enredo\Backups`).                                                                                                                |

A interface nunca envia caminhos: arquivos e pastas vêm dos seletores do sistema, abertos pelo
lado Rust, e os backups da pasta são identificados só pelo nome do arquivo. O backup automático
não tem comando: a casca pergunta ao núcleo a cada 5 minutos se ele é devido, e o núcleo também o
faz ao fechar um projeto alterado.

### Recursos do editor (FASE 1, etapa 1.6)

```ts
// Livros: BookDetails e Book ganham `wordGoal: number | null` (1 a 10.000.000).
// DocumentSaved ganha `wordsToday: number` (palavras do dia local, já com este salvamento).
type WritingProgress = { day: string; wordsToday: number; dailyGoal: number | null };

type CommentKind = 'comment' | 'note';
type Comment = {
  id: string;
  nodeId: string;
  kind: CommentKind;
  body: string;
  quote: string; // trecho comentado na criação; vazio numa nota
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
type NewComment = { kind: CommentKind; body: string; quote: string };

type SearchQuery = { text: string; matchCase: boolean; wholeWord: boolean };
type SearchSnippet = { before: string; matched: string; after: string };
type TextMatches = { nodeId: string; count: number; snippets: SearchSnippet[] };
type BookSearch = { texts: TextMatches[]; total: number };
type ReplacedText = {
  nodeId: string;
  revision: number;
  replaced: number;
  wordCount: number;
  charCount: number;
};
type BookReplace = { texts: ReplacedText[]; total: number };
```

| Comando                                                   | Devolve           | Efeito                                                                                                     |
| --------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `writing_progress_get({ projectId })`                     | `WritingProgress` | Palavras de hoje e meta diária.                                                                            |
| `writing_set_daily_goal({ projectId, goal })`             | `WritingProgress` | Define a meta diária (`null` tira). Fora de 1 a 100.000: `VALIDATION`.                                     |
| `comments_list({ projectId, nodeId })`                    | `Comment[]`       | Comentários e notas do texto, do mais antigo ao mais novo, inclusive resolvidos e órfãos.                  |
| `comment_create({ projectId, nodeId, comment })`          | `Comment`         | Cria. Texto aparado, de 1 a 10.000 caracteres; trecho encurtado. A interface põe a marca no texto e salva. |
| `comment_update({ projectId, id, body })`                 | `Comment`         | Troca o texto.                                                                                             |
| `comment_set_resolved({ projectId, id, resolved })`       | `Comment`         | Resolve ou reabre. Resolver de novo mantém a data.                                                         |
| `comment_delete({ projectId, id })`                       | `null`            | Exclui de vez (a interface confirma antes e tira a marca do texto).                                        |
| `book_find({ projectId, bookId, query })`                 | `BookSearch`      | Ocorrências nos textos do livro, na ordem de leitura, com até 3 trechos por texto.                         |
| `book_replace({ projectId, bookId, query, replacement })` | `BookReplace`     | Troca em todos os textos numa transação; antes, uma versão `beforeReplace` de cada texto alterado.         |

O conteúdo do editor aceita também o bloco `sceneBreak` (só entre blocos de cima) e a marca
`comment` com `attrs.id`. Termo de busca: de 1 a 500 caracteres, sem caracteres de controle;
espaços nas pontas contam.

### Capas (FASE 1, etapa 1.7)

```ts
// ProjectSummary ganha `cover: string | null`, `wordCount: number` e `wordGoal: number | null`
// (o progresso como estava no último fechamento do projeto).
// Book ganha `cover: string | null`.
// `cover` é o nome do arquivo guardado, `<sha256>.<png|jpg|webp>`, nunca um caminho.
```

| Comando                                    | Devolve                  | Efeito                                                                                                                                                                       |
| ------------------------------------------ | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `project_cover_choose({ projectId })`      | `ProjectSummary \| null` | Abre o seletor de imagens do sistema; `null` se o autor cancelar. Imagem fora de PNG, JPEG ou WebP, acima de 10 MB ou com lado acima de 12.000 px: `VALIDATION`.             |
| `project_cover_remove({ projectId })`      | `ProjectSummary`         | Tira a capa e apaga o arquivo se nada mais o usa.                                                                                                                            |
| `book_cover_choose({ projectId, bookId })` | `Book \| null`           | Como `project_cover_choose`, para um livro. Livro inexistente ou na lixeira: `NOT_FOUND`.                                                                                    |
| `book_cover_remove({ projectId, bookId })` | `Book`                   | Tira a capa do livro.                                                                                                                                                        |
| `cover_get({ projectId, file })`           | bytes (`ArrayBuffer`)    | Os bytes da imagem, como resposta binária. Nome fora do padrão ou arquivo ausente: `NOT_FOUND`. A interface cria um endereço `blob:` e o libera quando a imagem sai da tela. |

### Fichas: Personagens e Mundo (FASE 2, etapa 2.2)

Tipos em `src/shared/api/bindings.ts` (gerados de `domain/sheet.rs`): `Category`, `Template`,
`TemplateSection`, `TemplateField`, `FieldType`, `FieldOptions`, `ChoiceOption`, `EntitySummary`,
`EntitySheet`, `FieldValue`, `OutsideValue`, `EntityChange`, `ChangeTarget`. Todos os comandos
recebem `projectId` (o projeto aberto) e devolvem `NOT_FOUND` para ficha, campo, seção ou categoria
inexistente; ficha na lixeira só aceita `entity_restore` e `entity_purge`.

| Comando                                                           | Devolve           | Efeito                                                                                                                    |
| ----------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `categories_list({ projectId })`                                  | `Category[]`      | Todas as categorias, ocultas inclusive (`hidden`), com grupo (`characters` ou `world`) e contagem de fichas vivas.        |
| `entities_list({ projectId, categoryId })`                        | `EntitySummary[]` | Fichas vivas da categoria, por nome.                                                                                      |
| `entities_all({ projectId })`                                     | `EntitySummary[]` | Todas as fichas vivas do projeto, por nome (para escolher referências).                                                   |
| `entity_get({ projectId, id })`                                   | `EntitySheet`     | A ficha com o modelo, os valores, as seções ocultas e os valores fora do modelo.                                          |
| `entity_create({ projectId, categoryId, name })`                  | `EntitySheet`     | Cria a ficha. Nome vazio ou acima de 200 caracteres: `VALIDATION`.                                                        |
| `entity_rename({ projectId, id, name })`                          | `EntitySheet`     | Troca o nome (mesmas regras).                                                                                             |
| `entity_set_summary({ projectId, id, summary })`                  | `EntitySheet`     | Troca o resumo (até 2.000 caracteres).                                                                                    |
| `entity_set_aliases({ projectId, id, aliases })`                  | `EntitySheet`     | Troca os apelidos; vazios e repetidos são descartados.                                                                    |
| `entity_set_value({ projectId, id, fieldId, value })`             | `EntitySheet`     | Grava um valor (`null` apaga). O núcleo confere o tipo do campo; valor fora do tipo ou referência inválida: `VALIDATION`. |
| `entity_set_section_hidden({ projectId, id, sectionId, hidden })` | `EntitySheet`     | Oculta ou mostra uma seção só nesta ficha.                                                                                |
| `entity_duplicate({ projectId, id })`                             | `EntitySheet`     | Cópia com "(cópia)" no nome, valores e apelidos; sem histórico.                                                           |
| `entity_delete({ projectId, id })`                                | `null`            | Move para a lixeira.                                                                                                      |
| `entities_trash({ projectId })`                                   | `EntitySummary[]` | Fichas na lixeira.                                                                                                        |
| `entity_restore({ projectId, id })`                               | `EntitySheet`     | Tira da lixeira.                                                                                                          |
| `entity_purge({ projectId, id })`                                 | `null`            | Apaga de vez a ficha e o histórico dela; referências a ela em outras fichas ficam vazias.                                 |
| `entity_history({ projectId, id })`                               | `EntityChange[]`  | Histórico da ficha, do mais recente ao mais antigo.                                                                       |
| `entity_change_restore({ projectId, changeId })`                  | `EntitySheet`     | Volta o alvo do registro ao valor anterior, como uma alteração nova.                                                      |

### Categorias e modelos (FASE 2, etapa 2.3)

Tipos novos: `NewCategory`, `NewField`, `TemplateSummary`. Mesmas regras de `projectId` e
`NOT_FOUND` da seção anterior. Rótulos e nomes vazios ou longos demais: `VALIDATION`. Nada aqui
apaga valores de fichas: campos e seções removidos guardam os valores em "Fora do modelo".

| Comando                                                 | Devolve             | Efeito                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `category_create({ projectId, category: NewCategory })` | `Category`          | Cria a categoria no fim do grupo. Com `templateId: null`, ganha um modelo novo com o nome dela (seção "Geral", campo "Descrição"). Com `templateId` e `copyTemplate: true`, ganha uma cópia própria desse modelo, com o nome dela; com `copyTemplate: false`, divide o mesmo modelo. |
| `category_rename({ projectId, id, name })`              | `Category`          | Troca o nome (prontas inclusive).                                                                                                                                                                                                                                                    |
| `category_set_hidden({ projectId, id, hidden })`        | `Category`          | Oculta ou mostra a categoria em Personagens e no Mundo; as fichas ficam guardadas.                                                                                                                                                                                                   |
| `category_set_template({ projectId, id, templateId })`  | `Category`          | Modelo das fichas novas da categoria; as que já existem continuam no modelo delas.                                                                                                                                                                                                   |
| `category_move({ projectId, id, index })`               | `Category[]`        | Muda a posição dentro do grupo e devolve o grupo na ordem nova.                                                                                                                                                                                                                      |
| `category_delete({ projectId, id })`                    | `null`              | Exclui categoria criada pelo autor e sem fichas, lixeira inclusive; senão `VALIDATION`.                                                                                                                                                                                              |
| `templates_list({ projectId })`                         | `TemplateSummary[]` | Modelos, com a contagem de fichas vivas que usam cada um.                                                                                                                                                                                                                            |
| `template_get({ projectId, id })`                       | `Template`          | O modelo com seções e campos, na ordem.                                                                                                                                                                                                                                              |
| `template_create({ projectId, name, copyFrom })`        | `Template`          | Modelo novo, vazio ou cópia das seções e campos de `copyFrom` (sem valores).                                                                                                                                                                                                         |
| `template_rename({ projectId, id, name })`              | `Template`          | Troca o nome.                                                                                                                                                                                                                                                                        |
| `section_add({ projectId, templateId, title })`         | `Template`          | Seção nova no fim.                                                                                                                                                                                                                                                                   |
| `section_update({ projectId, id, title, hidden })`      | `Template`          | Troca o título e/ou oculta em todas as fichas (`null` mantém).                                                                                                                                                                                                                       |
| `section_move({ projectId, id, index })`                | `Template`          | Muda a posição da seção.                                                                                                                                                                                                                                                             |
| `section_remove({ projectId, id })`                     | `Template`          | Tira a seção e os campos dela do modelo.                                                                                                                                                                                                                                             |
| `field_add({ projectId, sectionId, field: NewField })`  | `Template`          | Campo novo no fim da seção. Opções novas vêm com `id` vazio e o núcleo cria o id.                                                                                                                                                                                                    |
| `field_update({ projectId, id, label, options })`       | `Template`          | Troca rótulo e opções; o tipo não muda. Tirar opção em uso em alguma ficha: `VALIDATION`.                                                                                                                                                                                            |
| `field_move({ projectId, id, sectionId, index })`       | `Template`          | Muda a posição, também para outra seção do mesmo modelo.                                                                                                                                                                                                                             |
| `field_remove({ projectId, id })`                       | `Template`          | Tira o campo do modelo.                                                                                                                                                                                                                                                              |
| `entity_change_template({ projectId, id, templateId })` | `EntitySheet`       | Troca o modelo de uma ficha. Os valores antigos vão para "Fora do modelo" e voltam se a ficha voltar ao modelo de antes.                                                                                                                                                             |

### Relações (FASE 2, etapa 2.4)

Tipos novos: `RelationshipType`, `NewRelationshipType`, `RelationshipTypeLabels`,
`RelationshipDirection` (`outgoing`/`incoming`), `RelatedEntity`, `AnchorKind` (`event`/`node`),
`RelationshipAnchor`, `RelationshipPoint`, `EntityRelationship`, `NewRelationship`,
`RelationshipDetails`, `PointDetails`. Os comandos de relação recebem `entityId`, a ficha aberta:
ela precisa ser um dos lados, e os dois lados precisam estar fora da lixeira (senão `NOT_FOUND`).
Eles devolvem a lista de relações dessa ficha, lida a partir dela. Textos longos demais,
intensidade fora de 1 a 5, a mesma ficha nos dois lados ou marco que não existe: `VALIDATION`.

| Comando                                                                  | Devolve                | Efeito                                                                                            |
| ------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------- |
| `relationship_types_list({ projectId })`                                 | `RelationshipType[]`   | Tipos na ordem, com a contagem de relações entre fichas vivas.                                    |
| `relationship_type_create({ projectId, relationshipType })`              | `RelationshipType`     | Tipo do autor no fim da lista. Sem direção, a leitura de volta é ignorada.                        |
| `relationship_type_update({ projectId, id, labels })`                    | `RelationshipType`     | Troca nome e leituras (prontos inclusive). A direção não muda.                                    |
| `relationship_type_set_hidden({ projectId, id, hidden })`                | `RelationshipType`     | Oculta o tipo na criação de relações; as que existem continuam.                                   |
| `relationship_type_delete({ projectId, id })`                            | `null`                 | Exclui tipo do autor sem nenhuma relação, lixeira inclusive; senão `VALIDATION`.                  |
| `entity_relationships({ projectId, entityId })`                          | `EntityRelationship[]` | Relações da ficha nos dois sentidos, por ordem do tipo e nome da outra ficha, com a evolução.     |
| `relationship_create({ projectId, entityId, relationship })`             | `EntityRelationship[]` | Cria a relação entre `sourceId` e `targetId` (um deles é `entityId`).                             |
| `relationship_update({ projectId, entityId, id, details })`              | `EntityRelationship[]` | Grava descrição, história, intensidade e estado.                                                  |
| `relationship_delete({ projectId, entityId, id })`                       | `EntityRelationship[]` | Apaga a relação e a evolução; as fichas continuam.                                                |
| `relationship_point_add({ projectId, entityId, relationshipId, point })` | `EntityRelationship[]` | Momento novo no fim da evolução.                                                                  |
| `relationship_point_update({ projectId, entityId, id, point })`          | `EntityRelationship[]` | Grava marco, estado, intensidade e nota do momento.                                               |
| `relationship_point_move({ projectId, entityId, id, index })`            | `EntityRelationship[]` | Muda a posição do momento.                                                                        |
| `relationship_point_remove({ projectId, entityId, id })`                 | `EntityRelationship[]` | Tira o momento.                                                                                   |
| `relationship_anchors({ projectId })`                                    | `RelationshipAnchor[]` | Marcos possíveis: fichas de Acontecimento e capítulos e cenas dos livros, na ordem do manuscrito. |

### Cronologia (FASE 2, etapa 2.5)

Tipos novos: `Calendar`, `CalendarDraft`, `CalendarMonth`, `CalendarEra`, `LeapRule`,
`DateParts`, `DatePrecision`, `EventDetails`, `EventParticipant`, `EventDatesInput`,
`TimelineEvent`, `Period`, `PeriodInput`, `WarningKind`, `TimelineWarning`, `Timeline`.

`DateParts` é a data por partes (`calendarId`, `era`, `year`, `month`, `day`, `hour`, `minute`;
só `year` é obrigatório; dia exige mês, hora exige dia, minuto exige hora). Sem `calendarId`, o
núcleo grava o calendário padrão. Data que não existe no calendário (mês 13, dia 31 num mês de
30, era de outro calendário): `VALIDATION`. Campos de ficha do tipo data passam pela mesma regra.
Os comandos de acontecimento recebem `entityId`, uma ficha viva da categoria Acontecimento (senão
`NOT_FOUND`), e devolvem `EventDetails`.

| Comando                                                                             | Devolve        | Efeito                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `calendars_list({ projectId })`                                                     | `Calendar[]`   | Calendários na ordem, com `startsOn` (no gregoriano) e a contagem de datas que usam cada um.                                                                                                                          |
| `calendar_create({ projectId, calendar })`                                          | `Calendar`     | Calendário do autor. `startsOn` (data de outro calendário) diz onde cai o dia 1 do ano 1.                                                                                                                             |
| `calendar_update({ projectId, id, calendar })`                                      | `Calendar`     | Troca tudo; recusa o pronto e recusa (`VALIDATION`) se alguma data gravada deixaria de existir.                                                                                                                       |
| `calendar_set_default({ projectId, id })`                                           | `Calendar[]`   | Novo padrão; só vale para datas novas.                                                                                                                                                                                |
| `calendar_delete({ projectId, id })`                                                | `null`         | Exclui calendário do autor que não é o padrão e não tem datas; senão `VALIDATION`.                                                                                                                                    |
| `event_get({ projectId, entityId })`                                                | `EventDetails` | Início, fim, participantes (com papel) e capítulos e cenas ligados, na ordem do manuscrito.                                                                                                                           |
| `event_set_dates({ projectId, entityId, dates })`                                   | `EventDetails` | Grava início e fim (fim exige início). Fim antes do início é aceito e vira aviso.                                                                                                                                     |
| `event_participant_add({ projectId, entityId, participantId, role })`               | `EventDetails` | Qualquer ficha viva, menos o próprio acontecimento; repetida: `CONFLICT`.                                                                                                                                             |
| `event_participant_update({ projectId, entityId, participantId, role })`            | `EventDetails` | Troca o papel (até 200).                                                                                                                                                                                              |
| `event_participant_remove({ projectId, entityId, participantId })`                  | `EventDetails` | Tira o participante.                                                                                                                                                                                                  |
| `event_node_link({ projectId, entityId, nodeId })` / `event_node_unlink`            | `EventDetails` | Liga ou desliga um capítulo ou cena fora da lixeira.                                                                                                                                                                  |
| `event_move_undated({ projectId, entityId, index })`                                | `null`         | Muda a posição de um acontecimento sem data.                                                                                                                                                                          |
| `timeline_get({ projectId, calendarId })`                                           | `Timeline`     | Datados em ordem (com `slot` igual nos simultâneos), sem data na ordem do autor, períodos e marcas da régua; datas convertidas para `calendarId` (nulo: o padrão). Os avisos saíram daqui na 3.6 (`timeline_checks`). |
| `period_create({ projectId, period })` / `period_update({ projectId, id, period })` | `Period`       | Nome (1 a 120), descrição (até 2.000), início obrigatório e fim opcional.                                                                                                                                             |
| `period_delete({ projectId, id })`                                                  | `null`         | Apaga o período; os acontecimentos continuam.                                                                                                                                                                         |

Avisos (`WarningKind`), que nunca bloqueiam: `endBeforeStart` (acontecimento ou período),
`twoPlacesAtOnce` (personagem em dois acontecimentos do mesmo momento, com precisão de dia ou
mais, em lugares diferentes que não ficam um dentro do outro por relações "Fica em"),
`beforeBirth` / `afterDeath` (pelos campos `birth_date` e `death_date` da ficha) e
`outsideCalendar` (data gravada que deixou de caber no calendário).

### Notas e acervo (FASE 2, etapa 2.6)

Tipos novos: `NoteSummary`, `Note`, `NoteFields`, `NoteUrl`, `NoteUrlInput`, `LinkTarget`,
`LinkedItem`, `LinkedKind`, `NoteTrashItem`, `AssetSummary`, `AssetDetails`, `AssetFields`,
`AssetFolder`, `AssetGroup`, `ImportReport`, `RejectedFile`, `RejectReason`, `AssetTrashItem`,
`EntityAttachments`, `NoteRef`. `EntitySummary` e `EntitySheet` ganham `imageAssetId` e `tags`.
Nenhum comando recebe caminho de arquivo: a casca abre o seletor e o núcleo deriva o caminho
pelo id.

| Comando                                                                                      | Devolve                | Efeito                                                                                                                        |
| -------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `notes_list` / `note_get({ projectId, id })`                                                 | `NoteSummary[]`/`Note` | Notas fora da lixeira; a nota com texto, ligações, links e anexos.                                                            |
| `note_create({ projectId, fields, link })`                                                   | `Note`                 | Título (1 a 200), categoria (até 80); `link` opcional já liga a uma ficha ou capítulo/cena.                                   |
| `note_update` / `note_set_content` / `note_set_tags`                                         | `Note`/`NoteSummary`   | Título e categoria; texto (JSON do editor, mesma validação do manuscrito, conta palavras); tags.                              |
| `note_link_add` / `note_link_remove({ projectId, id, target })`                              | `Note`                 | Liga ou desliga uma ficha ou um capítulo/cena (`LinkTarget`: um dos dois ids).                                                |
| `note_url_add` / `note_url_update` / `note_url_remove`                                       | `Note`/`null`          | Links só `http`/`https` (senão `VALIDATION`).                                                                                 |
| `note_url_open({ projectId, urlId })`                                                        | `null`                 | Abre no navegador padrão, depois de conferir de novo o endereço. A interface confirma antes.                                  |
| `note_attach` / `note_detach({ projectId, id, assetId })`                                    | `Note`                 | Anexa ou tira um arquivo vivo do acervo.                                                                                      |
| `note_delete` / `notes_trash` / `note_restore` / `note_purge`                                | vários                 | Lixeira de notas; apagar de vez tira ligações e tags (os arquivos ficam).                                                     |
| `tags_list({ projectId })`                                                                   | `string[]`             | Todas as tags em uso, para sugestão.                                                                                          |
| `assets_list` / `asset_details({ projectId, id })`                                           | `AssetSummary[]`/...   | Arquivos do acervo; detalhes com fichas, notas, uso como imagem e `usedAsCover`.                                              |
| `asset_import({ projectId, folderId })`                                                      | `ImportReport` ou nulo | Seletor nativo (vários). Até 100; confere conteúdo; relatório com importados, repetidos e recusados (motivo). Nulo: cancelou. |
| `asset_update` / `asset_set_tags`                                                            | `AssetSummary`         | Nome, pasta, origem, descrição; tags.                                                                                         |
| `asset_bytes({ projectId, id })`                                                             | binário                | Bytes de imagem ou áudio, para virar `blob:` na tela.                                                                         |
| `asset_open({ projectId, id })`                                                              | `null`                 | Abre um documento no programa padrão (só documentos; nunca executáveis).                                                      |
| `asset_folders_list` / `asset_folder_create` / `asset_folder_rename` / `asset_folder_delete` | `AssetFolder[]`/...    | Pastas com contagem; excluir uma pasta deixa os arquivos sem pasta.                                                           |
| `asset_delete` / `assets_trash` / `asset_restore` / `asset_purge`                            | vários                 | Lixeira de arquivos; arquivo em uso como capa ou imagem: `VALIDATION`. Apagar de vez remove o arquivo do disco.               |
| `entity_attachments({ projectId, id })`                                                      | `EntityAttachments`    | Notas e arquivos ligados à ficha.                                                                                             |
| `entity_asset_link` / `entity_asset_unlink({ projectId, id, assetId })`                      | `EntityAttachments`    | Liga ou desliga um arquivo da ficha.                                                                                          |
| `entity_set_image({ projectId, id, assetId })`                                               | `EntitySheet`          | Imagem principal (só imagem viva do acervo); nulo tira. Não entra no histórico.                                               |
| `entity_set_tags({ projectId, id, tags })`                                                   | `EntitySheet`          | Tags da ficha. Não entram no histórico; duplicar copia.                                                                       |

### Busca e participação nas cenas (etapas 2.7 e 3.7)

Tipos novos: `SearchKind`, `SnippetPart`, `SearchTarget` (por `kind`: `node` com `bookId`,
`nodeId`, `nodeKind`; `entity` e `relationship` com `entityId`, `categoryId`, `group`; `note` com
`noteId`), `SearchHit`, `SceneCast`, `Appearance`.

Na etapa 3.7, `SearchKind` e `SearchTarget` também aceitam `thread` com `threadId` e `card`
com `boardId` e `cardId`. O contexto do cartão é o nome atual do quadro. `SceneCast.cards`
traz os cartões ligados à cena (`ThreadCard[]`), por quadro e posição. Fica vazio para capítulos.
Cartões e quadros na lixeira ficam de fora. Os três comandos que devolvem `SceneCast` seguem
a mesma regra.

| Comando                                                        | Devolve        | Efeito                                                                                                                   |
| -------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `project_search({ projectId, query })`                         | `SearchHit[]`  | Até 200 caracteres; sem palavras, lista vazia (a tela só busca a partir de 2 letras). Até 50, sem a lixeira, com trecho. |
| `scene_cast({ projectId, nodeId })`                            | `SceneCast`    | Fichas ligadas ao capítulo ou cena e as citadas no texto salvo (nome ou apelido) que ainda não estão ligadas.            |
| `scene_link` / `scene_unlink({ projectId, nodeId, entityId })` | `SceneCast`    | Liga ou desliga uma ficha viva de um capítulo ou cena vivo (`NOT_FOUND` se um dos dois não existe ou está na lixeira).   |
| `entity_appearances({ projectId, id })`                        | `Appearance[]` | Capítulos e cenas ligados à ficha, na ordem do manuscrito.                                                               |

`project_open` também põe o índice da busca em dia em segundo plano (etapa 2.8); a resposta não
espera por isso.

### Planejamento narrativo (FASE 3, etapa 3.1)

Tipos novos: `ThreadKind`, `ThreadStatus`, `PlanStatus`, `CardKind`, `PlotTarget`,
`PlotTrashKind`, `BoardStarter` (`blank`, `threeActs`, `fourParts`, `chapters`), `PlotEntity`,
`ThreadRef`, `PlotThread` (com `sceneCount` e `cardCount`), `ThreadFields`, `ScenePlan`,
`ScenePlanFields`, `BoardSummary`, `BoardColumn`, `BoardLane`, `PlotScene`, `PlotCard`, `Board`
(resumo com colunas, faixas e cartões), `BoardFields`, `NewBoard`, `CardFields`, `CardPlace`
(`columnId`, `laneId`, `index`), `PlotChange`, `PlotTrashItem`. Todos recebem `projectId`.

| Comando                                                                                        | Devolve           | Efeito                                                                                                   |
| ---------------------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------- |
| `plot_threads_list`                                                                            | `PlotThread[]`    | Linhas fora da lixeira, na ordem do autor.                                                               |
| `plot_thread_create({ fields })` / `plot_thread_update({ id, fields })`                        | `PlotThread`      | Valida nome, tom (0 a 7) e personagem vivo; a alteração entra no histórico.                              |
| `plot_thread_move({ id, index })`                                                              | `PlotThread[]`    | Reordena.                                                                                                |
| `plot_thread_delete` / `restore` / `purge({ id })`                                             | `null`            | Lixeira: a linha some das cenas, cartões e quadros e volta com tudo; apagar de vez tira marcas e faixas. |
| `scene_plan_get({ nodeId })` / `scene_plan_set({ nodeId, fields })`                            | `ScenePlan`       | Capítulo ou cena vivo; situação, ponto de vista, objetivo, conflito e desfecho, com histórico.           |
| `scene_plan_set_threads({ nodeId, threadIds })`                                                | `ScenePlan`       | Troca as linhas da cena (até 50, sem repetir).                                                           |
| `boards_list`                                                                                  | `BoardSummary[]`  | Quadros fora da lixeira.                                                                                 |
| `board_get({ id })`                                                                            | `Board`           | Quadro inteiro.                                                                                          |
| `board_create({ board })`                                                                      | `Board`           | Ponto de partida em branco, três atos, quatro partes ou capítulos de um livro (`bookId`).                |
| `board_update({ id, fields })`, `board_move({ id, index })`                                    | `Board` / lista   | Nome, descrição e ordem.                                                                                 |
| `board_delete` / `restore` / `purge({ id })`                                                   | `null`            | Lixeira; apagar de vez leva colunas, faixas e cartões. Cenas, fichas e linhas continuam.                 |
| `board_column_add({ boardId, name })`, `rename({ id, name })`, `move({ id, index })`           | `Board`           | Até 200 colunas.                                                                                         |
| `board_column_delete({ id, moveTo })`                                                          | `Board`           | Os cartões vão para o fim das mesmas faixas na coluna `moveTo` (do mesmo quadro).                        |
| `board_lane_add({ boardId, threadId })`, `move({ id, index })`, `remove({ id })`               | `Board`           | Uma faixa por linha; tirar a faixa leva os cartões para "sem linha".                                     |
| `plot_card_create({ boardId, place, fields })`, `plot_card_get({ id })`                        | `PlotCard`        | Cria no fim da casa (coluna e faixa).                                                                    |
| `plot_card_update({ id, fields })`                                                             | `PlotCard`        | Título, resumo, tipo e situação (com cena apontada vale a da cena).                                      |
| `plot_card_move({ id, place })`                                                                | `Board`           | Outra casa ou posição no mesmo quadro.                                                                   |
| `plot_card_set_scene({ id, nodeId })`, `set_entities({ id, ids })`, `set_threads({ id, ids })` | `PlotCard`        | Cena viva ou nenhuma; fichas e linhas vivas, até 50.                                                     |
| `plot_card_delete` / `restore` / `purge({ id })`                                               | `null`            | Restaurar devolve o cartão ao fim da casa onde estava.                                                   |
| `plot_trash`                                                                                   | `PlotTrashItem[]` | Linhas, quadros e cartões na lixeira, do mais recente ao mais antigo.                                    |
| `plot_changes({ target, id })`, `plot_change_restore({ changeId })`                            | `PlotChange[]`    | Histórico por campo; restaurar volta o valor anterior e entra como alteração nova.                       |

Etapa 3.2: tipos `ThreadCard` e `ThreadUses`; `plot_thread_uses({ id })` devolve as cenas por
onde a linha passa (na ordem dos livros e do manuscrito) e os cartões com a linha (na faixa ou
marcada); `book_scene_plans({ bookId })` devolve o planejamento das cenas do livro que têm algo
gravado, para o Storyboard (`NOT_FOUND` se o livro não existe ou está na lixeira). Mover uma cena
no Storyboard usa o `manuscript_move_node` de sempre.

Etapa 3.3: `plot_card_create_scene({ id, chapterId })` devolve o `PlotCard` já apontando para uma
cena nova no fim do capítulo, com o título e o resumo do cartão (o resumo cortado no limite das
cenas). A cena nasce com a situação do cartão, as linhas dele (a da faixa primeiro) e as fichas
citadas ligadas a ela. Se for a primeira cena do capítulo, o texto do capítulo passa para ela, como
em `manuscript_create_node`. `VALIDATION` se o cartão já aponta para uma cena; `NOT_FOUND` se o
capítulo não existe, está na lixeira ou não é capítulo.

Etapa 3.4 (arcos). Tipos novos: `ArcMarkKind` (`scene`, `card`, `event`), `ArcRef`,
`ArcSummary` (com `entity` ou `thread` e `pointCount`), `ArcCard` (o cartão com a cena dele),
`ArcPoint` (estado, tensão, nota, marca e `inBookOrder`), `PlotArc` (resumo + pontos na ordem
mostrada), `ArcFields`, `ArcMark`, `ArcPointFields`. `ThreadUses` ganha `arcs`; `plot_trash`
traz `kind: 'arc'`; `PlotTarget` ganha `arc` e `arcPoint` (histórico por campo).

| Comando                                                             | Devolve          | Efeito                                                                                                |
| ------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------- |
| `arcs_list`                                                         | `ArcSummary[]`   | Arcos fora da lixeira e com o assunto fora dela, na ordem do autor.                                   |
| `arc_get({ id })`                                                   | `PlotArc`        | O arco com os pontos à vista: os marcados por cena seguem a ordem do livro, os outros ficam no lugar. |
| `arc_create({ fields })` / `arc_update({ id, fields })`             | `PlotArc`        | Exatamente um assunto vivo (ficha ou linha); nome e descrição entram no histórico.                    |
| `arc_move({ id, index })`                                           | `ArcSummary[]`   | Reordena.                                                                                             |
| `arc_delete` / `arc_purge({ id })`, `arc_restore({ id })`           | `null`/`PlotArc` | Lixeira; restaurar põe o arco no fim da lista; apagar de vez leva os pontos.                          |
| `arc_point_add({ arcId, fields, index })`                           | `PlotArc`        | `index` na ordem mostrada (nulo = fim); marca viva; até 200 pontos.                                   |
| `arc_point_update({ id, fields })`, `arc_point_move({ id, index })` | `PlotArc`        | Estado e nota entram no histórico. Dois pontos na ordem do livro não trocam de lugar à mão.           |
| `arc_point_delete({ id })`                                          | `PlotArc`        | Apaga de vez (a tela oferece Desfazer, que recria o ponto no mesmo lugar).                            |
| `entity_arcs({ entityId })`                                         | `ArcSummary[]`   | Arcos da ficha e das linhas ligadas a ela, para "Arcos" na ficha.                                     |

Etapa 3.5 (mapa de relações). Tipos novos: `MapQuery` (`centerId`, `distance` 1 ou 2,
`categoryIds`, `typeIds`, `untilNodeId`; listas vazias = todas), `MapNode` (com `distance` até a
ficha central, nula no mapa geral, e `degree`), `MapEdge` (estado e intensidade no ponto do
recorte), `MapChapter`, `RelationshipGraph` (`nodes`, `edges`, `centerId`, `until`, `notYet`,
`unconnected`), `MapPin`, `SavedMapSummary`, `SavedMap`.

| Comando                                          | Devolve             | Efeito                                                                                                                                                                       |
| ------------------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `relationship_graph({ query })`                  | `RelationshipGraph` | Fichas e relações vivas. Com ficha central, até `distance` passos; sem ela, as fichas com pelo menos uma relação. Central na lixeira vale como mapa geral (`centerId` nulo). |
| `relationship_maps_list`                         | `SavedMapSummary[]` | Mapas salvos na ordem.                                                                                                                                                       |
| `relationship_map_get({ id })`                   | `SavedMap`          | Filtros e posições fixadas (só de fichas vivas).                                                                                                                             |
| `relationship_map_create({ name, query, pins })` | `SavedMap`          | Salva o mapa com as posições fixadas até então.                                                                                                                              |
| `relationship_map_update({ id, name, query })`   | `SavedMap`          | Troca nome e filtros; os pinos ficam.                                                                                                                                        |
| `relationship_map_pin({ id, pin })`              | `SavedMap`          | Fixa (ou move) uma ficha viva no desenho.                                                                                                                                    |
| `relationship_map_unpin({ id, entityId })`       | `SavedMap`          | Solta a ficha.                                                                                                                                                               |
| `relationship_map_delete({ id })`                | `null`              | Apaga de vez (a tela confirma); fichas e relações continuam.                                                                                                                 |

"Até o capítulo X": só capítulos recortam (outro item vale como sem recorte); as cenas de um
capítulo contam como dele e a ordem atravessa os livros do manuscrito. Uma relação aparece a
partir do capítulo do primeiro momento da evolução dela, com o estado e a intensidade do último
momento até o capítulo escolhido (sem estado no momento, valem os da relação). As que ainda não
começaram são contadas em `notYet`. `VALIDATION` para distância fora de 1 e 2, nome vazio ou longo
demais, posição fora do limite, ou `untilNodeId` que não é capítulo ao salvar; `NOT_FOUND` para
ficha, categoria, tipo ou mapa inexistentes.

Etapa 3.6 (verificação temporal e régua). Tipos novos: `CheckSeverity` (`conflict` ou `notice`),
`IgnoredCheck` (`reason`, `at`), `TimelineCheck` (`warning`, `severity`, `ignored`),
`TimelineChecks` (`checks`, `openConflicts`, `openNotices`), `RulerMark` (`day`, `label`, `level`),
`MarkLevel`, `LaneKind`, `TimelineView`, `TimelineViewInput`. Mudanças: `TimelineEvent` ganha
`startDay`, `endDay` (dias da linha comum), `placeIds` (lugares e os que os contêm) e `threadIds`
(linhas das cenas ligadas, inclusive as cenas de um capítulo ligado); `Period` ganha `startDay` e
`endDay`; `Timeline` perde `warnings` e ganha `marks`; `TimelineWarning` ganha `key`,
`otherEntity`, `relationshipId` e `scenes`; `WarningKind` ganha `sceneOutOfOrder` (aviso) e
`relationshipOutOfOrder` (conflito); `RelationshipAnchor` ganha `bookId` (nos itens do livro).

| Comando                                             | Devolve          | Efeito                                                                                           |
| --------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------ |
| `timeline_checks({ projectId })`                    | `TimelineChecks` | Conflitos em aberto, avisos em aberto, depois os marcados como intencionais.                     |
| `timeline_check_ignore({ projectId, key, reason })` | `TimelineChecks` | Marca como intencional; motivo de 1 a 500. Chave que não está na verificação atual: `NOT_FOUND`. |
| `timeline_check_restore({ projectId, key })`        | `TimelineChecks` | Volta a avisar; chave não marcada: `NOT_FOUND`.                                                  |
| `timeline_views_list({ projectId })`                | `TimelineView[]` | Vistas salvas na ordem, só com faixas vivas.                                                     |
| `timeline_view_create({ projectId, view })`         | `TimelineView`   | Nome de 1 a 120; até 40 faixas, sem repetir, do tipo da vista (personagem, lugar ou linha viva). |
| `timeline_view_update({ projectId, id, view })`     | `TimelineView`   | Troca nome, tipo e faixas.                                                                       |
| `timeline_view_delete({ projectId, id })`           | `null`           | Apaga de vez (a tela confirma); fichas, linhas e acontecimentos continuam.                       |

Regras da verificação: as cinco da etapa 2.5 (conflitos), mais `sceneOutOfOrder` (num mesmo livro,
um capítulo ou cena cujo acontecimento ligado mais antigo é anterior ao de um item que vem antes:
aviso, porque pode ser flashback) e `relationshipOutOfOrder` (na evolução de uma relação, um
momento posto depois de outro mas que acontece antes; acontecimentos se comparam entre si, itens
do livro entre si). Faixa de personagem que não é do grupo Personagens, de lugar que não é de uma
categoria de lugar, ou linha na lixeira: `NOT_FOUND`.

Erros: `NOT_FOUND` para item inexistente ou na lixeira (inclusive coluna ou faixa de outro
quadro); `VALIDATION` para texto vazio ou longo demais, tom fora da faixa, faixa repetida ou coluna
de destino igual à apagada.

## Inteligência artificial · 4.1 e 4.6

| Comando           | Argumentos                                             | Retorno                                                                 |
| ----------------- | ------------------------------------------------------ | ----------------------------------------------------------------------- |
| `ai_get_settings` | Nenhum                                                 | `AiPreferences` com estado, destino, frase fixa, `hasKey` e `savedKeys` |
| `ai_list_models`  | `requestId`, `kind`, `key` opcional                    | IDs reconhecidos no catálogo consultado                                 |
| `ai_test`         | `requestId`, `kind`, `key` opcional, `model`, `onText` | Trechos no canal e `AiPreferences` após ativação                        |
| `ai_cancel`       | `requestId`                                            | Interrompe a leitura local da operação correspondente                   |
| `ai_disable`      | Nenhum                                                 | Preferências desativadas com credenciais preservadas                    |
| `ai_forget_key`   | `kind`                                                 | Remove a credencial indicada e limpa o teste se for da conexão ativa    |

`kind` aceita `freellmapi`, `ollama`, `openai`, `anthropic` e `gemini`. A lista de credenciais
contém apenas os nomes dos provedores. `key: null` usa o cofre do Windows para serviços remotos.
O Ollama só aceita chave nula. O catálogo não grava credenciais. O teste usa “Lume” e só ativa
o par de provedor e modelo após uma conclusão válida. As métricas registram `provider` e, quando
disponível, `outputTokens`. Para Ollama o relógio inclui a revalidação local anterior ao chat.

Quando o gateway fornece [execution_status](https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/api/01-rest-api.md#model-listing),
o Enredo lista apenas as variantes prontas e informa quando a cota se esgotou. O teste
confere o ID no catálogo, envia a frase fixa e exige a resposta “Lume” e o fim do fluxo SSE. A rota
declarada em `X-Routed-Via` deve corresponder à família Gemini Flash Lite. Quando o
cabeçalho está ausente, a rota fica nula. Os tempos em milissegundos começam no POST.
O campo `remainingTokens` vem de `X-RateLimit-Remaining-Tokens`, se disponível.
Cancelar a leitura não garante o estorno de tokens pelo provedor.

O cliente traduz os códigos `AI_AUTHENTICATION`, `AI_CREDENTIAL`, `AI_UNAVAILABLE`,
`AI_TIMEOUT`, `AI_QUOTA`, `AI_RESPONSE`, `AI_MODEL`, `AI_CANCELLED` e `AI_BUSY`.
Nenhum erro contém o corpo HTTP ou a chave. O comando não aceita texto livre, caminho,
URL ou identificador de projeto.

## Revisão local de fontes · 4.2

`ai_context_review(projectId, request)` recebe `ContextRequest` e devolve `ContextReview`.
A sessão do projeto deve estar aberta e continuar a mesma até o fim da consulta.

- `nodeId`, `includeCurrent` e `selection` delimitam o documento em edição. A seleção
  precisa existir no texto salvo. A busca em outros documentos sempre exclui o atual.
- `kinds` autoriza os tipos `node`, `entity`, `note`, `thread` e `card`. Somente as
  palavras de `query` consultam o índice FTS5. O núcleo descarta as chaves de `excluded`
  em todas as etapas e elimina duplicatas.
- `budget` aceita de 256 a 3.072 tokens estimados. A estimativa usa três bytes UTF-8
  por token, inclui título e localização e acrescenta 24 tokens por referência.
  A prévia indica cortes por fonte e avisa quando o limite impede incluir outras.
- Cada fonte contém uma chave de tipo e ID, uma versão SHA-256 do conteúdo considerado,
  o motivo da inclusão, a origem navegável, o trecho e o consumo estimado. A numeração
  F1, F2 e seguintes é local a cada prévia. A revisão não invoca o provedor.

## Conversas e assistência à escrita · 4.3

| Comando                  | Argumentos                                    | Retorno                                                        |
| ------------------------ | --------------------------------------------- | -------------------------------------------------------------- |
| `ai_conversations`       | `projectId`                                   | `AiConversation[]` da mais recente à mais antiga               |
| `ai_history`             | `projectId`, `conversationId`                 | `AiTurn[]` na ordem em que as respostas foram concluídas       |
| `ai_write`               | `projectId`, `requestId`, `request`, `onText` | Canal de texto incremental e um `AiTurn` após gravação         |
| `ai_delete_conversation` | `projectId`, `conversationId`                 | Sem conteúdo. Apaga a conversa e seus turnos no projeto aberto |

`WritingRequest` contém `provider` e `model` exibidos, o `context` da prévia e o `reviewId` devolvido
por `ai_context_review`. O endereço e a eventual chave vêm da configuração local. O núcleo exige o
modelo ativado, a mesma sessão, escopo e fontes, na mesma ordem, com os mesmos trechos e
versões. Só há envio com ao menos uma fonte. `mode` aceita `analyze`, `revise` (seleção
completa), `suggest`, `continuity`, `narrative`, `character`, `planning` e `research`. `instruction` contém de 1 a 600 caracteres.

`conversationId: null` cria a conversa junto com a primeira resposta completa.
Em uma conversa existente, `previousTurnId: null` omite o histórico. Outro valor deve
identificar a última troca desta conversa. Apenas o texto do último pedido e resposta
pode ser reenviado. A numeração `[F1]` recomeça por turno. Só números válidos abrem
as respectivas origens da lista enviada. Isso não verifica a veracidade da afirmação.

O núcleo estima o tamanho do JSON e das instruções a três bytes por token, reserva
64 tokens para o protocolo e destina entre 256 e 1.024 à resposta, dentro de 4.096.
`AI_BUDGET` exige reduzir o pedido. `AI_REVIEW_CHANGED` exige nova prévia ou atualização
da conversa. `AI_DISABLED` sinaliza a conexão desativada. O cancelamento usa
`ai_cancel(requestId)`. Respostas parciais, vazias ou interrompidas não criam turnos.
As preferências e o cofre são dispensáveis para consultar ou apagar o histórico.

## Cânone e Guardião de continuidade · 4.4

| Comando        | Argumentos                                  | Retorno                                                   |
| -------------- | ------------------------------------------- | --------------------------------------------------------- |
| `canon_labels` | `projectId`, `entityId`                     | Classificações explícitas da ficha ativa                  |
| `canon_set`    | `projectId`, `entityId`, `target`, `status` | Lista atualizada após gravar ou remover uma classificação |
| `canon_decide` | `projectId`, `turnId`, `index`, `accept`    | Turno atualizado com a decisão local                      |

`target` aceita a string vazia para a ficha, `summary`, `eventStart` e `eventEnd` em
acontecimentos, ou um campo ativo do modelo da ficha. `status` aceita `unclassified`,
`canon`, `provisional`, `proposal`, `deprecated` ou `null` para remover a exceção.
`ContextRequest.includeDrafts` começa falso. Provisórios e propostas só entram com
autorização. A consulta exclui valores substituídos mesmo com essa opção ligada.

Em `ai_write` com `mode: "continuity"`, a resposta esperada é um objeto com
`conflicts`, até cinco registros com `first` e `second` (cada qual com `source` e
`quote`), `reason` e `proposal` opcional (`source`, `field`, `value`). Os números
de fonte e campo começam em 1. O núcleo exige citações literais distintas.
Uma resposta inválida retorna `AI_RESPONSE` sem salvar o turno.

O índice da decisão começa em 0. `accept: false` dispensa o alerta ou descarta a
proposta. `true` exige uma proposta registrada e pendente. O núcleo determina o
destino e o valor pela cópia gravada. A mudança de valor ou classificação efetiva,
ou a repetição da decisão, retorna `CANON_CHANGED`. Uma origem removida pode retornar
`NOT_FOUND`. A decisão funciona mesmo com IA desativada.

## Modos literários · 4.5

Os quatro modos usam `ai_write`, a mesma revisão de fontes e o mesmo cancelamento.
O provedor transmite o relatório em partes ao núcleo. O canal `onText` da janela não
recebe JSON parcial nesses modos. O retorno concluído inclui `AiTurn.editorial`.

| Modo        | Valores aceitos em `focus`              | `suggestion`         |
| ----------- | --------------------------------------- | -------------------- |
| `narrative` | `pacing`, `dialogue`, `conflict`        | Opcional             |
| `character` | `motivation`, `behavior`, `development` | Opcional             |
| `planning`  | `arc`, `chapter`, `scene`               | Obrigatória por item |
| `research`  | `reference`                             | Ausente ou nula      |

Exemplo de `editorial` para uma consulta ao Pesquisador

```json
{
  "items": [
    {
      "focus": "reference",
      "reading": "O registro contém sete nomes.",
      "suggestion": null,
      "evidence": [{ "source": 2, "quote": "sete passageiros registrados" }]
    }
  ],
  "gap": "O registro não identifica quem ocupava a oitava linha."
}
```

- `items` contém até quatro observações. Se estiver vazio, `gap` deve explicar a lacuna.
  O núcleo limita `reading` a 500 caracteres e `suggestion` e `gap` a 400 cada.
- Cada observação inclui de uma a três citações distintas. `source` é a posição a partir
  de 1 na lista de fontes da troca. `quote` precisa reproduzir um trecho exato do recorte
  indicado, com até 240 caracteres. O cliente resolve o destino na cópia da fonte.
- Campos adicionais, referências ausentes, citações inventadas e focos incompatíveis
  retornam `AI_RESPONSE` sem criar o turno. `issues` permanece vazio, inclusive no
  Planejador. `canon_decide` recusa decisões sobre essas leituras.
- Quando o autor marca a última troca, o pedido seguinte inclui o texto de `answer`
  com leituras, sugestões e lacunas. A lista de evidências não é reutilizada.
