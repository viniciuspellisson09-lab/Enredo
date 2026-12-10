# Esquema do banco de dados

Descreve o esquema **implementado**. Última atualização: FASE 1, etapa 1.2.

## Bancos

| Banco        | Local                         | Conteúdo                            | Migrações                               |
| ------------ | ----------------------------- | ----------------------------------- | --------------------------------------- |
| `app.db`     | Pasta de dados do aplicativo  | Preferências e catálogo de projetos | `crates/author-core/migrations/app`     |
| `project.db` | `library/<pasta do projeto>/` | Todos os dados de um projeto        | `crates/author-core/migrations/project` |

Cada projeto é uma pasta em `%LOCALAPPDATA%\com.enredo.desktop\library\`, com o `project.db`, a subpasta `assets/`
(criada quando houver o primeiro arquivo) e a subpasta `backups/` (cópias feitas antes de migrar).
O nome da pasta é `<nome simplificado>-<8 últimos caracteres do id>` e não muda quando o projeto é
renomeado.

**Fonte da verdade:** os dados de um projeto vivem no `project.db` dele. A tabela `projects` do
`app.db` é um índice, reconstruído a partir das pastas a cada abertura do aplicativo.

## Convenções

- Chave primária `id` em texto, UUID versão 7 gerado no Rust.
- Datas em texto ISO 8601, UTC, largura fixa: `2026-12-09T20:25:53.123Z`. A ordenação textual
  coincide com a cronológica.
- Tabelas `STRICT`, com `CHECK` para enumerações e JSON.
- `revision` inteiro em registros de texto editável (entra com o editor, na etapa 1.3).
- `deleted_at` para exclusão lógica de conteúdo do escritor: o item fica na lixeira do
  projeto até ser restaurado ou apagado de vez.
- Chaves estrangeiras com `ON DELETE RESTRICT`, salvo filhos estritamente dependentes.
- Em toda conexão: `foreign_keys=ON`, `journal_mode=WAL`, `synchronous=FULL`,
  `busy_timeout=5000`.

## `app.db`

### `app_settings` (migração `app/0001_init`)

| Coluna       | Tipo | Regra                       |
| ------------ | ---- | --------------------------- |
| `key`        | TEXT | Chave primária              |
| `value`      | TEXT | `CHECK (json_valid(value))` |
| `updated_at` | TEXT | Data ISO 8601 em UTC        |

`STRICT, WITHOUT ROWID`. As chaves aceitas são um enum fechado no domínio (`SettingKey`).

| Chave              | Valor                 | Padrão   |
| ------------------ | --------------------- | -------- |
| `appearance.theme` | `"dark"` ou `"light"` | `"dark"` |

### `projects` (migração `app/0002_projects`)

Catálogo da Biblioteca. Uma linha por projeto conhecido.

| Coluna           | Tipo | Regra                                                 |
| ---------------- | ---- | ----------------------------------------------------- |
| `id`             | TEXT | Chave primária; igual ao `project_meta.id` do projeto |
| `name`           | TEXT | `CHECK (length(trim(name)) > 0)`                      |
| `folder_name`    | TEXT | `UNIQUE`; nome da pasta dentro de `library/`          |
| `description`    | TEXT | Padrão `''`                                           |
| `genre`          | TEXT | Padrão `''`                                           |
| `created_at`     | TEXT | Data ISO 8601 em UTC                                  |
| `updated_at`     | TEXT | Data ISO 8601 em UTC                                  |
| `last_opened_at` | TEXT | Nulo até a primeira abertura. Só existe no catálogo   |
| `archived_at`    | TEXT | Preenchido quando o projeto está arquivado            |

Ao abrir o aplicativo, o núcleo compara o catálogo com as pastas (`Library::reconcile`): registra
projetos que não conhecia, acompanha pastas renomeadas e corrige nome, descrição, gênero e
arquivamento pelo que está no `project.db`. Pastas ilegíveis e identificadores repetidos são
ignorados e registrados no log. Nenhuma pasta é alterada ou apagada nesse processo.

## `project.db`

### `project_meta` (migração `project/0001_baseline`)

Tabela de linha única com a identidade do projeto.

| Coluna           | Tipo    | Regra                                    |
| ---------------- | ------- | ---------------------------------------- |
| `id`             | TEXT    | Chave primária (UUID v7)                 |
| `name`           | TEXT    | `CHECK (length(trim(name)) > 0)`         |
| `format_version` | INTEGER | Versão do formato do pacote              |
| `created_with`   | TEXT    | Versão do aplicativo que criou o projeto |
| `created_at`     | TEXT    | Data ISO 8601 em UTC                     |
| `updated_at`     | TEXT    | Data ISO 8601 em UTC                     |
| `description`    | TEXT    | Padrão `''` (migração `project/0002`)    |
| `genre`          | TEXT    | Padrão `''` (migração `project/0002`)    |
| `archived_at`    | TEXT    | Nulo ou data (migração `project/0002`)   |

Limites validados no domínio: nome até 120 caracteres, gênero até 80, descrição até 2000.

### `books` (migração `project/0003_manuscript_structure`)

Os livros de um projeto, em ordem.

| Coluna        | Tipo    | Regra                                                   |
| ------------- | ------- | ------------------------------------------------------- |
| `id`          | TEXT    | Chave primária (UUID v7)                                |
| `title`       | TEXT    | `CHECK (length(trim(title)) > 0)`                       |
| `subtitle`    | TEXT    | Padrão `''`                                             |
| `genre`       | TEXT    | Padrão `''`                                             |
| `description` | TEXT    | Padrão `''`                                             |
| `position`    | INTEGER | Ordem entre os livros que não estão na lixeira, de zero |
| `archived_at` | TEXT    | Preenchido quando o livro está arquivado                |
| `deleted_at`  | TEXT    | Preenchido quando o livro está na lixeira               |
| `created_at`  | TEXT    | Data ISO 8601 em UTC                                    |
| `updated_at`  | TEXT    | Data ISO 8601 em UTC                                    |

Limites validados no domínio: título e subtítulo até 200 caracteres, gênero até 80, descrição
até 2000.

### `manuscript_nodes` (migração `project/0003_manuscript_structure`)

A estrutura de cada livro, como árvore: parte, capítulo e cena (decisão D6).

| Coluna         | Tipo    | Regra                                                                 |
| -------------- | ------- | --------------------------------------------------------------------- |
| `id`           | TEXT    | Chave primária (UUID v7)                                              |
| `book_id`      | TEXT    | Referência a `books`, `ON DELETE RESTRICT`                            |
| `parent_id`    | TEXT    | Nulo na raiz do livro; referência a `manuscript_nodes`, `RESTRICT`    |
| `kind`         | TEXT    | `part`, `chapter` ou `scene`                                          |
| `title`        | TEXT    | Padrão `''` (um item pode ficar sem título)                           |
| `summary`      | TEXT    | Padrão `''`                                                           |
| `position`     | INTEGER | Ordem entre os irmãos que não estão na lixeira, de zero               |
| `deleted_at`   | TEXT    | Preenchido quando o item está na lixeira                              |
| `deleted_with` | TEXT    | `id` do item cuja exclusão levou este junto (ele mesmo, pai ou livro) |
| `created_at`   | TEXT    | Data ISO 8601 em UTC                                                  |
| `updated_at`   | TEXT    | Data ISO 8601 em UTC                                                  |

Regras no banco (`CHECK`): um item não é pai de si mesmo; parte só fica na raiz; cena sempre tem
pai; `deleted_at` e `deleted_with` são preenchidos juntos. Índices por
`(book_id, parent_id, position)` e por `deleted_with`.

Regras no domínio (o SQLite não as expressa em `CHECK`): capítulo fica na raiz ou dentro de
parte; cena fica dentro de capítulo; pai e filho são do mesmo livro; título até 200 caracteres
e resumo até 2000. O texto de capítulos e cenas ainda não existe: entra na etapa 1.3, em tabela
própria.

**Lixeira.** Excluir marca o item e tudo o que há dentro com a mesma `deleted_with`; os irmãos
que ficam são renumerados. Restaurar desfaz a marca do grupo e devolve o item à posição antiga
(ou ao fim, se a lista encolheu); é recusado enquanto o pai ou o livro estiver na lixeira.
Apagar de vez remove as linhas, das cenas para as partes.

**Verificador de estrutura.** `Manuscript::check_structure` lê todas as linhas e aponta: livro
ou pai inexistente, pai de outro livro, tipo em lugar não permitido, tipo desconhecido, ciclo,
item visível dentro de item na lixeira e ordem com salto ou repetição. Só lê; roda ao abrir o
projeto (o resultado vai para o log) e pelo botão na tela do projeto.

## Migrações

- Arquivos `NNNN_descricao.sql`, embutidos no binário (`sqlx::migrate!`).
- O controle fica na tabela `_sqlx_migrations`, do SQLx, com checksum de cada arquivo.
- **Uma migração publicada nunca é editada.** Correções entram como nova migração.
- Cada migração roda em transação.
- Ao abrir um banco: versão mais nova que a conhecida é recusada; havendo migração pendente em
  banco com dados, é criada antes uma cópia em `backups/<nome>-pre-migration-v<N>-<data>.db`.
- Toda migração nova vem com um teste que parte de um banco da versão anterior, com dados.

## Modelo-alvo

As tabelas das próximas fases estão descritas, como rascunho a aprovar fase a fase, na análise
técnica e em [DECISIONS.md](DECISIONS.md) (D6 e D8). Este documento só lista o que existe.
