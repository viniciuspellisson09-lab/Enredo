# Esquema do banco de dados

Descreve o esquema **implementado**. Atualizado até a etapa 4.6.

A etapa 4.6 conserva as tabelas e a versão do projeto. O JSON em `app_settings` mantém a chave
histórica `ai.freellmapi`. O último teste e as métricas das conversas incluem `provider` e
`outputTokens`. Registros antigos assumem `freellmapi` e contagem desconhecida. Nenhuma chave
de API acompanha as conversas ou o backup.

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

| Chave              | Valor                                                              | Padrão                                                |
| ------------------ | ------------------------------------------------------------------ | ----------------------------------------------------- |
| `appearance.theme` | `"dark"` ou `"light"`                                              | `"dark"`                                              |
| `backup`           | `{ "autoEnabled": bool, "keep": 1..100, "folder": texto ou null }` | `{ "autoEnabled": true, "keep": 10, "folder": null }` |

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

A migração `app/0003_catalog_progress` acrescenta uma cópia do que a Biblioteca mostra sem abrir
o projeto: `cover_file` (TEXT nulo, nome do arquivo da capa), `word_count` (INTEGER, padrão 0) e
`word_goal` (INTEGER nulo, soma das metas dos livros). A cópia é atualizada ao fechar o projeto,
ao trocar a capa, ao duplicar e ao restaurar; o `project.db` continua sendo a fonte.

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
e resumo até 2000. O texto fica na tabela `documents`, abaixo.

**Lixeira.** Excluir marca o item e tudo o que há dentro com a mesma `deleted_with`; os irmãos
que ficam são renumerados. Restaurar desfaz a marca do grupo e devolve o item à posição antiga
(ou ao fim, se a lista encolheu); é recusado enquanto o pai ou o livro estiver na lixeira.
Apagar de vez remove as linhas, das cenas para as partes.

**Verificador de estrutura.** `Manuscript::check_structure` lê todas as linhas e aponta: livro
ou pai inexistente, pai de outro livro, tipo em lugar não permitido, tipo desconhecido, ciclo,
item visível dentro de item na lixeira e ordem com salto ou repetição. Só lê; roda ao abrir o
projeto (o resultado vai para o log) e pelo botão na tela do projeto.

### `documents` (migração `project/0004_documents`)

O texto de cada item que escreve: cenas, e capítulos enquanto não têm cenas. No máximo um por
item.

| Coluna           | Tipo    | Regra                                                       |
| ---------------- | ------- | ----------------------------------------------------------- |
| `id`             | TEXT    | Chave primária (UUID v7)                                    |
| `node_id`        | TEXT    | Único; referência a `manuscript_nodes`, `ON DELETE CASCADE` |
| `content`        | TEXT    | JSON do editor (`CHECK json_valid`)                         |
| `schema_version` | INTEGER | Versão do formato do conteúdo, a partir de 1                |
| `revision`       | INTEGER | A partir de 1; sobe a cada gravação que muda o conteúdo     |
| `word_count`     | INTEGER | Calculado pelo núcleo ao gravar                             |
| `char_count`     | INTEGER | Calculado pelo núcleo ao gravar                             |
| `content_hash`   | TEXT    | SHA-256 do conteúdo, em hexadecimal (`CHECK length = 64`)   |
| `created_at`     | TEXT    | Data ISO 8601 em UTC                                        |
| `updated_at`     | TEXT    | Data ISO 8601 em UTC                                        |

**Conteúdo aceito.** O núcleo valida o JSON antes de gravar, com uma lista fechada: `doc`,
`paragraph`, `heading` (níveis 1 a 3), `blockquote`, `bulletList`, `orderedList`, `listItem`,
`text`, `hardBreak`; marcas `bold`, `italic` e `underline`. Campo, tipo ou atributo fora da lista
é recusado com `VALIDATION`, assim como conteúdo acima de 5 MB ou com mais de 64 níveis. O teste
de contrato (`crates/author-core/tests/fixtures/editor-all-features.json`) prende o formato do
editor a essa lista.

**Contagens.** Palavras são trechos separados por espaço que têm ao menos uma letra ou número
("guarda-chuva" conta 1, um travessão sozinho conta 0). Caracteres são os que se veem
(agrupamentos Unicode), com espaços, sem contar as quebras entre blocos.

**Revisão.** Gravar exige a revisão em que o texto foi aberto (`0` se ainda não existe). Se a
gravada for outra, nada é gravado e o núcleo devolve `CONFLICT`. Conteúdo igual ao gravado não
cria revisão nova. Ao ler, o núcleo confere o `content_hash` e avisa se não bater.

**Texto que muda de dono.** A primeira cena criada (ou trazida) para um capítulo que tinha texto
recebe esse texto: na criação, a cena nova fica com ele; ao mover ou restaurar uma cena para lá,
o texto do capítulo vira uma cena nova sem título no início. Texto vazio é só descartado. O
verificador de estrutura aponta texto fora de item que escreve (`TEXT_OUTSIDE_LEAF`) e conteúdo
cuja verificação não confere (`TEXT_INTEGRITY`).

### `document_versions` (migração `project/0005_versions_and_sessions`)

Cópias de um texto em momentos anteriores. Cada versão guarda o conteúdo inteiro (não uma
diferença), para que restaurar nunca dependa de outras versões.

| Coluna           | Tipo    | Regra                                                                        |
| ---------------- | ------- | ---------------------------------------------------------------------------- |
| `id`             | TEXT    | Chave primária (UUID v7)                                                     |
| `document_id`    | TEXT    | Referência a `documents`, `ON DELETE CASCADE`                                |
| `revision`       | INTEGER | Revisão do texto que a versão guarda, a partir de 1                          |
| `content`        | TEXT    | JSON do editor (`CHECK json_valid`), cópia de `documents.content`            |
| `schema_version` | INTEGER | Versão do formato do conteúdo                                                |
| `word_count`     | INTEGER | Contagem do texto guardado                                                   |
| `char_count`     | INTEGER | Contagem do texto guardado                                                   |
| `content_hash`   | TEXT    | SHA-256 do conteúdo (`CHECK length = 64`), conferido antes de restaurar      |
| `kind`           | TEXT    | `auto`, `manual`, `before_restore` ou `before_replace`                       |
| `label`          | TEXT    | Nome dado pelo autor (versões manuais, até 120 caracteres); vazio nas demais |
| `created_at`     | TEXT    | Data ISO 8601 em UTC                                                         |

Índice: `(document_id, created_at)`.

**Quando nasce uma versão.** Automática (`auto`): no primeiro salvamento de um texto e depois,
no máximo, uma a cada 10 minutos de edição (o salvamento que passa dos 10 minutos desde a última
versão cria outra); ao fechar um texto alterado desde a última versão (o editor avisa o núcleo
com `document_close`); e ao fechar o projeto ou o aplicativo, para cada texto alterado. Manual
(`manual`): quando o autor pede, com nome. `before_restore`: o texto atual, logo antes de uma
restauração. `before_replace` fica reservado para a substituição em massa da etapa 1.6.

**Poda.** Só `auto` e `before_replace` são podadas: todas ficam por 24 horas; depois, a mais
recente de cada hora até 7 dias; depois, a mais recente de cada dia até 90 dias; depois disso,
saem. `manual` e `before_restore` nunca saem sozinhas. A poda roda a cada versão criada e, para
todos os textos, ao abrir o projeto.

**Restaurar.** Exige a revisão que a tela tem em mãos (`CONFLICT` se o texto mudou), confere o
`content_hash` da versão (`VALIDATION` se não bater), guarda o texto atual como `before_restore`
e grava o conteúdo da versão como revisão nova. Restaurar a versão igual ao texto atual não faz
nada. As versões acompanham o texto: quando o texto de um capítulo passa para a primeira cena,
o histórico vai junto; apagar o item de vez apaga o texto e as versões.

### `project_session` (migração `project/0005_versions_and_sessions`)

No máximo uma linha (`CHECK id = 1`): a marca de que o projeto está aberto.

| Coluna        | Tipo    | Regra                                    |
| ------------- | ------- | ---------------------------------------- |
| `id`          | INTEGER | Sempre 1                                 |
| `started_at`  | TEXT    | Início da sessão, ISO 8601 em UTC        |
| `app_version` | TEXT    | Versão do aplicativo que abriu o projeto |

Abrir o projeto lê a marca e a grava de novo; fechar normalmente (trocar de projeto, fechar o
projeto ou o aplicativo) cria as versões finais e apaga a marca. Se a marca ainda está lá na
abertura, a sessão anterior não terminou normalmente, e os textos salvos desde `started_at` são
listados no aviso do projeto. Uma cópia de projeto (duplicar) começa sem marca.

### `project_changes` (migração `project/0006_change_counter`)

No máximo uma linha (`CHECK id = 1`): diz se o projeto mudou desde o último backup.

| Coluna                | Tipo    | Regra                                                   |
| --------------------- | ------- | ------------------------------------------------------- |
| `id`                  | INTEGER | Sempre 1                                                |
| `counter`             | INTEGER | Sobe a cada alteração de conteúdo                       |
| `backed_up`           | INTEGER | Valor de `counter` no último backup (padrão 0)          |
| `last_auto_backup_at` | TEXT    | Hora do último backup automático, ISO 8601 em UTC, nula |

Gatilhos `AFTER INSERT/UPDATE/DELETE` em `books`, `manuscript_nodes`, `documents` e `comments` (este a partir da 0008), e
`AFTER UPDATE` em `project_meta`, somam 1 a `counter`. O projeto mudou se
`counter > backed_up`. A linha começa com `counter = 1`: um projeto que nunca teve backup conta
como alterado. O backup é feito sobre uma cópia (`VACUUM INTO`) e depois grava `backed_up`.

### Metas (migração `project/0007_goals`)

- `books.word_goal` INTEGER nulo, de 1 a 10.000.000: meta de palavras do livro.
- `project_meta.daily_word_goal` INTEGER nulo, de 1 a 100.000: meta diária do projeto.
- `writing_days (day TEXT PRIMARY KEY, words INTEGER)`, `STRICT, WITHOUT ROWID`: palavras
  escritas por dia local (`AAAA-MM-DD`), somando a diferença de cada salvamento. Pode ser
  negativo num dia de cortes.

### `comments` (migração `project/0008_comments`)

| Coluna        | Tipo | Regra                                                                   |
| ------------- | ---- | ----------------------------------------------------------------------- |
| `id`          | TEXT | Chave; é o id guardado na marca `comment` do texto                      |
| `node_id`     | TEXT | Item do texto (`manuscript_nodes`), apagado junto (`ON DELETE CASCADE`) |
| `kind`        | TEXT | `comment` (preso a um trecho) ou `note` (texto inteiro)                 |
| `body`        | TEXT | De 1 a 10.000 caracteres                                                |
| `quote`       | TEXT | Trecho comentado na criação, até 300 caracteres (vazio numa nota)       |
| `resolved_at` | TEXT | Quando foi resolvido, ou nulo                                           |
| `created_at`  | TEXT | ISO 8601 em UTC                                                         |
| `updated_at`  | TEXT | ISO 8601 em UTC                                                         |

Índice `comments_by_node (node_id, created_at)`. Gatilhos somam 1 a `project_changes.counter`
em toda alteração. A âncora no texto é a marca `{"type":"comment","attrs":{"id":"…"}}`; o núcleo
aceita só um UUID em `attrs.id`.

### `assets` (migração `project/0009_covers`)

| Coluna       | Tipo    | Regra                                                      |
| ------------ | ------- | ---------------------------------------------------------- |
| `id`         | TEXT    | Chave primária                                             |
| `kind`       | TEXT    | `cover` (único tipo por enquanto)                          |
| `file_name`  | TEXT    | `UNIQUE`; `<sha256>.<png\|jpg\|webp>`, dentro de `assets/` |
| `mime`       | TEXT    | `image/png`, `image/jpeg` ou `image/webp`                  |
| `sha256`     | TEXT    | `UNIQUE`; 64 caracteres hexadecimais do conteúdo           |
| `byte_size`  | INTEGER | De 1 a 10.485.760 (10 MB)                                  |
| `width`      | INTEGER | ≥ 1 (o núcleo recusa acima de 12.000)                      |
| `height`     | INTEGER | ≥ 1 (o núcleo recusa acima de 12.000)                      |
| `created_at` | TEXT    | ISO 8601 em UTC                                            |

A mesma migração acrescenta `project_meta.cover_asset_id` e `books.cover_asset_id` (TEXT nulo,
`REFERENCES assets (id)`). A mesma imagem usada em mais de um lugar é guardada uma vez. Ao trocar
ou remover uma capa, linhas que nada mais usa (contando livros na lixeira) saem de `assets` e o
arquivo é apagado da pasta. Gatilhos somam 1 a `project_changes.counter`.

### Fichas (migração `project/0010_sheets`, etapa 2.1)

Um motor só para personagens e para o universo (decisão D8). Valores em JSON, conferidos pelo
núcleo conforme o tipo do campo antes de gravar.

| Tabela                   | Conteúdo                                                                                                                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `templates`              | Modelos de ficha: `id`, `name` (1 a 120), `built_in_key` (`UNIQUE`, nulo nos do autor), datas.                                                                                                                                     |
| `template_sections`      | Seções: `template_id` (`CASCADE`), `key`, `title`, `position`, `hidden` (0/1, oculta em todas as fichas do modelo), `removed_at`.                                                                                                  |
| `template_fields`        | Campos: `section_id` (`CASCADE`), `key`, `label`, `field_type` (`short_text`, `long_text`, `number`, `boolean`, `date`, `choice`, `multi_choice`, `text_list`, `entity_ref`, `image`), `options` (JSON), `position`, `removed_at`. |
| `categories`             | `name` (1 a 80), `built_in_key` (`UNIQUE`), `group_key` (`characters` ou `world`), `template_id` (modelo das fichas novas), `position`, `hidden_at`, datas.                                                                        |
| `entities`               | Fichas: `category_id`, `template_id`, `name` (1 a 200), `summary` (até 2.000), `image_asset_id` (→ `assets`), datas, `deleted_at` (lixeira).                                                                                       |
| `entity_aliases`         | Apelidos: chave (`entity_id`, `position`), `alias` (1 a 200). `CASCADE`.                                                                                                                                                           |
| `entity_values`          | Chave (`entity_id`, `field_id`), `value` (JSON válido), `updated_at`. Valores de campos removidos ficam guardados.                                                                                                                 |
| `entity_hidden_sections` | Seções ocultas numa ficha só: (`entity_id`, `section_id`).                                                                                                                                                                         |
| `entity_changes`         | Histórico: `target` (`name`, `summary`, `aliases`, `field`), `field_id` (só com `field`), `old_value`/`new_value` (JSON ou nulo = vazio), `changed_at`.                                                                            |

Formatos de valor: texto curto (até 500 caracteres, uma linha); texto longo no formato do editor;
número finito; verdadeiro/falso; data como objeto `{calendarId?, era?, year, month?, day?, hour?,
minute?}` (cada parte exige a anterior); escolha pelo `id` da opção; escolha múltipla e lista de
textos como listas (até 100 itens); referência e imagem pelo `id`. Valor vazio retira a linha.

A migração insere 19 categorias prontas (`category-<chave>`), cada uma com o seu modelo
(`template-<chave>`), seções (`section-<chave>-<seção>`) e campos (`field-<chave>-<campo>`), 112
campos no total. Elas entram antes dos gatilhos, então atualizar um projeto não conta como
alteração para o backup automático. Gatilhos somam 1 a `project_changes.counter` em toda
alteração das tabelas acima, menos `entity_changes`. `remove_unused_assets` passa a considerar
imagens de fichas, também as que o histórico pode restaurar.

### Relações (migração `project/0011_relationships`, etapa 2.4)

Relações ligam fichas pelo `id`, nunca pelo nome.

| Tabela                | Conteúdo                                                                                                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `relationship_types`  | `name` (1 a 80), `built_in_key` (`UNIQUE`, nulo nos do autor), `directed` (0/1), `forward_label` e `reverse_label` (1 a 120; `reverse_label` só existe quando `directed = 1`, por `CHECK`), `position`, `hidden_at`, datas.        |
| `relationships`       | `type_id`, `source_id` e `target_id` (→ `entities`, `CASCADE`, diferentes entre si), `description` (até 2.000), `history` (até 20.000), `intensity` (1 a 5 ou nulo), `state` (até 200), datas. Índices por origem, destino e tipo. |
| `relationship_points` | Evolução: `relationship_id` (`CASCADE`), `position`, marco opcional em `event_id` (→ `entities`) ou `node_id` (→ `manuscript_nodes`), nunca os dois, ambos `SET NULL`; `state`, `intensity`, `note` (até 2.000), datas.            |

A migração insere 14 tipos prontos (`relationship-type-<chave>`): `family`, `friendship`,
`romance`, `rivalry`, `enmity`, `professional`, `alliance` (iguais dos dois lados) e
`mentorship`, `belongs_to`, `born_in`, `owns`, `controls`, `located_in`, `modifies` (com leitura
de volta, como "orienta" / "aprende com"). Eles entram antes dos gatilhos, então atualizar um
projeto não conta como alteração. Gatilhos somam 1 a `project_changes.counter` em toda alteração
das três tabelas. Uma relação com um lado na lixeira não é mostrada nem contada; apagar a ficha de
vez apaga as relações dela (`CASCADE`).

### Cronologia (migração `project/0012_timeline`, etapa 2.5)

| Tabela               | Conteúdo                                                                                                                                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `calendars`          | `name`, `built_in_key` (`gregorian` no pronto), `is_default` (índice parcial: um só padrão), `week_days` (JSON), `week_offset`, `hours_per_day`, `leap_rule` (`none`/`gregorian`/`every`) com `leap_years`, `leap_month`, `leap_days`, `epoch_day`, `position`, datas. |
| `calendar_months`    | `calendar_id` (`CASCADE`), `position`, `name`, `days` (1 a 1.000). Chave: calendário + posição.                                                                                                                                                                        |
| `calendar_eras`      | `calendar_id` (`CASCADE`), `position`, `name`, `abbreviation`, `backward` (só a primeira), `length_years` (nulo na última).                                                                                                                                            |
| `event_dates`        | `entity_id` (→ `entities`, `CASCADE`, chave), `start_value` e `end_value` (JSON da data por partes; `CHECK`: fim exige início), `sequence` (ordem dos sem data).                                                                                                       |
| `event_participants` | `event_id` e `entity_id` (→ `entities`, `CASCADE`, chave dupla), `role` (até 200), datas.                                                                                                                                                                              |
| `node_entities`      | `node_id` (→ `manuscript_nodes`) e `entity_id` (→ `entities`), ambos `CASCADE`. Hoje liga acontecimentos a capítulos e cenas; a etapa 2.7 usa a mesma tabela para a participação nas cenas.                                                                            |
| `periods`            | `name` (1 a 120), `description` (até 2.000), `start_value` (JSON, obrigatório), `end_value` (JSON ou nulo: período aberto), datas.                                                                                                                                     |

Uma data é guardada pelas partes, em JSON: `{ "calendarId", "era", "year", "month", "day",
"hour", "minute" }` (só `year` é obrigatório). A posição na linha do tempo nunca é gravada: o
núcleo a calcula ao ler. A migração cria o calendário gregoriano (`calendar-gregorian`, padrão,
12 meses, eras `era-gregorian-bc` e `era-gregorian-ad`) e põe `calendarId: calendar-gregorian`
nas datas que as fichas e o histórico já tinham, restaurando o contador de alterações: atualizar
o projeto não conta como alteração do autor. Gatilhos somam 1 a `project_changes.counter` em
toda alteração das sete tabelas.

### Notas e acervo (migração `project/0013_notes_files`, etapa 2.6)

| Tabela          | Conteúdo                                                                                                                                                                                                                                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assets`        | Refeita. `kind` `cover` ou `file`; 12 tipos (`mime`) de imagem, documento e áudio; `byte_size` até 52.428.800 (50 MB); `width`/`height` juntos ou nulos (capa exige); `name` (até 255), `folder_id` (→ `asset_folders`, `SET NULL`), `source` (até 500), `description` (até 2.000), `updated_at`, `deleted_at` (lixeira). |
| `asset_folders` | `name` (1 a 80), `position`, datas.                                                                                                                                                                                                                                                                                       |
| `tags`          | `name` (1 a 40, `UNIQUE` sem diferença de maiúsculas).                                                                                                                                                                                                                                                                    |
| `taggings`      | `tag_id` (`CASCADE`), `target_kind` (`entity`, `note`, `asset`), `target_id`. Chave tripla.                                                                                                                                                                                                                               |
| `notes`         | `title` (1 a 200), `category` (até 80), `content` (JSON do editor), `word_count`, datas, `deleted_at`.                                                                                                                                                                                                                    |
| `note_links`    | `note_id` (`CASCADE`) e exatamente um de `entity_id` ou `node_id` (ambos `CASCADE`).                                                                                                                                                                                                                                      |
| `note_urls`     | `note_id` (`CASCADE`), `position`, `title` (até 200), `url` (8 a 2.000, `http://` ou `https://`).                                                                                                                                                                                                                         |
| `asset_links`   | `asset_id` (`CASCADE`) e exatamente um de `entity_id` ou `note_id` (ambos `CASCADE`).                                                                                                                                                                                                                                     |

Refazer `assets` com chaves estrangeiras ligadas faria o SQLite acusar violação no fim da
transação, porque `project_meta`, `books` e `entities` apontam para ela. A migração guarda essas
referências numa tabela auxiliar, esvazia, troca a tabela e devolve, e restaura o contador de
alterações: atualizar o projeto não conta como alteração do autor. As capas antigas ganham
`updated_at = created_at`. Gatilhos somam 1 a `project_changes.counter` em toda alteração das
tabelas novas. A limpeza de capas sem uso só apaga linhas `cover`; arquivos do acervo saem só
pela lixeira.

### Modelos próprios do Mundo (migração `project/0014_world_templates`, ajuste da etapa 2.6)

Só acrescenta dados: 71 seções e 264 campos nos 18 modelos prontos do Mundo (ids fixos
`section-<categoria>-<chave>` e `field-<categoria>-<chave>`), depois das seções que o modelo já
tem, inclusive as que o autor criou. Cada inserção confere que o modelo ainda existe. Nada muda
nem sai, e os valores gravados ficam onde estão. O contador de alterações volta ao valor de antes.

### Pesquisa do projeto (migração `project/0015_project_search`, etapa 2.7)

- `search_docs (id INTEGER PK, kind, target_id, UNIQUE(kind, target_id))`: o que é cada linha do
  índice (`kind`: `node`, `entity`, `relationship`, `note`).
- `search_index`: tabela virtual FTS5 (`title`, `body`; `tokenize = 'unicode61 remove_diacritics
2'`, `prefix = '2 3'`), com o mesmo rowid de `search_docs`.
- `search_dirty (kind, target_id) WITHOUT ROWID`: itens a refazer no índice. Gatilhos em
  `manuscript_nodes`, `documents`, `entities`, `entity_aliases`, `entity_values`,
  `relationships`, `relationship_points`, `notes`, `note_urls` e `taggings` anotam aqui (com
  `WHERE NOT EXISTS`, porque num gatilho a regra de conflito do comando de fora substitui a do
  gatilho). A migração anota tudo o que já existe; o índice é montado na primeira busca.
- Nenhuma destas tabelas tem gatilho de `project_changes`: montar o índice não pede backup.

### Linhas de enredo e planejamento da cena (migração `project/0016_plot_threads`, etapa 3.1)

- `plot_threads`: nome (1 a 120), descrição (até 4.000), `kind` (`main`, `subplot`,
  `character`), `status` (`open`, `resolved`, `dropped`), `tone` (0 a 7, um dos oito tons),
  `entity_id` opcional (personagem da linha; `ON DELETE SET NULL`), `position`, `deleted_at`.
- `scene_plans (node_id PK)`: planejamento de um capítulo ou cena (`status` opcional `idea`,
  `draft`, `revision`, `done`; `pov_entity_id`; `goal`, `conflict`, `outcome` até 2.000). Sai
  junto com o nó (`ON DELETE CASCADE`).
- `scene_threads (node_id, thread_id)`: por onde a cena passa, com `position`. Marcas de linha na
  lixeira continuam guardadas e voltam com ela.
- `plot_changes`: histórico por campo de linhas, cartões e planejamento de cena (`target_kind`
  `thread`, `card`, `scene`; valores antigo e novo em JSON). Mesmas regras do histórico das
  fichas: alterações seguidas em 10 minutos viram uma, guarda 12 meses ou os 50 últimos. Gatilhos
  apagam o histórico de linha e de nó apagados de vez.

### Quadros e cartões (migração `project/0017_plot_boards`, etapa 3.1)

- `boards`: nome (1 a 120), descrição (até 2.000), `position`, `deleted_at`.
- `board_columns`: colunas do quadro (nome 1 a 80, `position`); `board_lanes`: faixas, uma por
  linha de enredo (`UNIQUE(board_id, thread_id)`), saem com a linha apagada de vez.
- `plot_cards`: quadro, coluna, faixa opcional (`NULL` = "sem linha"), `position` dentro da casa,
  título (1 a 200), resumo (até 4.000), `kind` (`scene`, `conflict`, `twist`, `goal`, `reveal`,
  `other`), `status` opcional, `node_id` opcional (cena apontada; `ON DELETE SET NULL`),
  `deleted_at`. Com cena apontada, a situação que vale é a da cena.
- `card_entities` e `card_threads`: fichas e linhas citadas no cartão, com `position`.
- Antes de apagar uma coluna, o núcleo leva os cartões para outra; apagar um quadro de vez leva
  colunas, faixas e cartões junto.
- Todas as tabelas das duas migrações contam alterações em `project_changes` (backup
  automático).

### Arcos (migração `project/0018_plot_arcs`, etapa 3.4)

- `arcs`: nome (1 a 120), descrição (até 4.000), `entity_id` ou `thread_id` (no máximo um;
  `ON DELETE SET NULL`), `position`, `deleted_at`. Sem nenhum dos dois, o assunto foi apagado de
  vez e o arco continua, sem dono. Com a ficha ou a linha na lixeira, o arco some e volta com ela.
- `arc_points`: arco (`ON DELETE CASCADE`), `position` (ordem do autor), `state` (até 200),
  `tension` (1 a 5), `note` (até 2.000) e no máximo uma marca: `node_id` (cena), `card_id` (cartão)
  ou `event_id` (ficha de acontecimento), todas `ON DELETE SET NULL`. Marca na lixeira esconde o
  ponto; apagar a marca de vez deixa o ponto livre.
- A ordem mostrada é calculada ao ler: os pontos marcados por uma cena (direto ou pelo cartão
  ligado a uma cena) ocupam os lugares deles em `position`, ordenados pela ordem do livro; os
  outros ficam onde o autor os pôs. Até 200 pontos por arco.
- `plot_changes` é refeita para aceitar `arc` e `arcPoint` no `target_kind` (nome e descrição do
  arco; estado e nota do ponto), mantendo o histórico existente. As duas tabelas contam alterações
  em `project_changes`.

### Mapas de relações salvos (migração `project/0019_relationship_maps`, etapa 3.5)

O mapa em si não é guardado: ele é calculado a cada pedido a partir das fichas e relações vivas.
Um mapa salvo guarda só os filtros e as posições que o autor fixou.

- `relationship_maps`: nome (1 a 120), `center_entity_id` (ficha central, `ON DELETE SET NULL`),
  `distance` (1 ou 2), `until_node_id` (capítulo do recorte "como estavam até", `ON DELETE SET
NULL`), `position`, datas.
- `relationship_map_categories` e `relationship_map_types`: filtros (mapa + categoria ou tipo,
  `ON DELETE CASCADE` dos dois lados). Nenhuma linha quer dizer "todas".
- `relationship_map_pins`: mapa, ficha (`ON DELETE CASCADE`), `x` e `y` (`REAL`, até 100.000 em
  valor absoluto). Fichas na lixeira não aparecem nos pinos lidos e voltam com elas.
- As quatro tabelas contam alterações em `project_changes`.

### Verificação temporal e vistas da régua (migração `project/0020_timeline_checks`, etapa 3.6)

Os conflitos e avisos não são guardados: são calculados a cada pedido. Fica guardado só o que o
autor decidiu.

- `timeline_checks_ignored`: `check_key` (chave primária, 1 a 1.000 caracteres: a regra e os
  itens envolvidos, como `sceneOutOfOrder:<cena>:<outra>`), `kind` (uma das sete regras),
  `reason` (1 a 500, sem espaços nas pontas), `created_at`. Uma marca cuja situação deixou de
  existir não tem efeito; se a situação voltar igual, volta marcada.
- `timeline_views`: vistas salvas da régua. Nome (1 a 120), `lane_kind` (`character`, `place` ou
  `thread`), `position`, datas.
- `timeline_view_lanes`: vista (`ON DELETE CASCADE`), `position` e exatamente uma de
  `entity_id` (ficha, `ON DELETE CASCADE`) ou `thread_id` (linha de enredo, `ON DELETE CASCADE`).
  Sem cópia de acontecimentos. Fichas e linhas na lixeira não aparecem nas faixas lidas e voltam
  com elas.
- As três tabelas contam alterações em `project_changes`.

### Busca de linhas e cartões (migração `project/0021_plot_search`, etapa 3.7)

Os campos `kind` de `search_docs` e `search_dirty` passam a aceitar `thread` e `card`. A migração
preserva os identificadores do FTS5 e as alterações pendentes, inclusive exclusões. Enfileira
as linhas e os cartões existentes sem alterar o contador de backup.

Gatilhos de `plot_threads` e `plot_cards` acompanham criação, edição de texto, lixeira,
restauração e exclusão definitiva. Ao excluir ou restaurar um quadro, o gatilho em `boards`
enfileira os cartões dele. A busca indexa nome e descrição da linha, título e resumo do cartão.
Lê o nome do quadro ao apresentar o resultado, por isso renomeá-lo dispensa reindexação.

### Conversas do projeto (migração `project/0022_ai_conversations`, etapa 4.3)

- `ai_conversations` guarda o UUID, o título derivado dos primeiros 80 caracteres do
  pedido inicial e a data da última troca.
- `ai_turns` usa `sequence` para a ordem e um UUID único para cada troca. A coluna
  `conversation_id` aponta para a conversa com exclusão em cascata. O índice cobre a
  leitura ordenada por conversa. O JSON `payload` contém o `AiTurn` completo, com pedido,
  resposta, modo, metadados de execução e as cópias das fontes com versão e destino.
- Os trechos enviados ficam preservados independentemente da edição ou exclusão das
  origens. O histórico não alimenta a pesquisa FTS nem as fontes automáticas.
  A inserção de um turno e a exclusão de uma conversa incrementam `project_changes`.
  Uma restauração leva as conversas para o novo projeto com os destinos internos
  resolvidos nesse projeto. O histórico não inclui credenciais nem o texto de sistema.

### Cânone e decisões (migração `project/0023_canon`, etapa 4.4)

- `canon_labels(entity_id, target, status)` tem chave composta por ficha e alvo.
  O alvo vazio é o padrão da ficha. Os alvos `summary`, `eventStart`, `eventEnd` e
  IDs de campos são exceções. A exclusão definitiva da ficha apaga as respectivas
  classificações. Duplicar a ficha copia suas classificações.
- Cada turno pode conter `issues` com as duas referências, citações, motivo, proposta
  opcional, decisão e instante da decisão. Os índices das evidências referem-se ao
  retrato das fontes no mesmo turno. `facts` registra os campos completos disponíveis
  na revisão. Ambos os vetores são vazios ao ler uma conversa da 4.3.
- Os gatilhos de classificação e decisão atualizam `project_changes`. A aprovação
  também altera `entities` e, conforme o alvo, `entity_values`. Uma entrada própria
  em `entity_changes` preserva o valor anterior, mesmo após a exclusão da conversa.
  O backup do projeto inclui os dados e as decisões pendentes.

### Leituras literárias (etapa 4.5)

O campo opcional `editorial` do JSON de `ai_turns.payload` guarda os itens completos
e a lacuna da leitura. Cada citação aponta para a posição da fonte na própria troca.
`answer` contém a versão em texto que o autor pode conferir e reenviar. As conversas
da 4.3 e da 4.4 continuam legíveis sem esse campo. O esquema permanece na migração 0023. Uma versão anterior do aplicativo pode desconhecer os novos valores de `mode`.
Conserve o backup original caso pretenda voltar para a 4.4.

### Edições de publicação por livro (migração `project/0024_publication_editions`, etapa 5.2)

- `publication_editions(book_id, schema_version, template, author, scene_titles, cover_asset_id, payload, updated_at)`
  guarda a configuração editorial de cada livro (`ON DELETE CASCADE` ao apagar o livro e
  `ON DELETE SET NULL` para `cover_asset_id` referenciando `assets(id)`).
- Livros anteriores sem linha recebem padrões vazios no modelo `novel` ("Romance").
  Modelos aceitos: `novel` e `critique` ("Leitura crítica").
- `payload` guarda JSON com a ordem e a inclusão de `opening` e `closing` e os textos
  editoriais (`credits`, `dedication`, `epigraph`, `preface`, `acknowledgments`, `biography`),
  preservados ao trocar o modelo. Nenhum caminho absoluto ou arquivo exportado é gravado.
- A 5.3 adicionou `payload.layout` e a 5.4 adicionou `payload.cover`, ambos opcionais.
  Sem esses campos, o núcleo usa o modelo do livro e nenhuma composição de capa.
  Cada painel guarda as cores, os textos posicionados e o recorte por ID do acervo.
  O ID da frente corresponde a `cover_asset_id`. A contracapa usa
  `cover.back.crop.assetId`. Imagens em uso não podem ser enviadas à lixeira.
  `measures` inclui sangria, lombada e o total de páginas confirmado, com zero
  indicando confirmação pendente. As provas em PDF ficam apenas na memória da sessão.
- Os gatilhos atualizam `project_changes`, garantindo inclusão nos backups `.enredo` e
  preservação na restauração.

## Arquivo de backup `.enredo` (etapa 1.5)

Um zip comum, com exatamente estas entradas:

| Entrada         | Conteúdo                                                               |
| --------------- | ---------------------------------------------------------------------- |
| `project.db`    | Cópia íntegra do banco do projeto (`VACUUM INTO`), comprimida          |
| `assets/<nome>` | Arquivos da pasta `assets/` do projeto (sem subpastas), sem compressão |
| `manifest.json` | Descrição do backup, gravada por último                                |

```json
{
  "formatVersion": 1,
  "appVersion": "0.1.0",
  "schemaVersion": 6,
  "projectId": "…",
  "projectName": "Minha saga",
  "createdAt": "2026-12-10T21:30:00.000Z",
  "kind": "manual",
  "files": [{ "path": "project.db", "size": 102400, "sha256": "…" }]
}
```

- `kind`: `manual`, `auto` ou `beforeDelete`. Nome do arquivo:
  `<nome simplificado>_<AAAA-MM-DD>_<HHMM>[_auto|_antes-de-excluir].enredo`, com a hora local;
  se já existir, ganha `-2`, `-3`… Nada é sobrescrito: o arquivo é escrito como `.partial` e
  renomeado no fim.
- Credenciais e chaves nunca entram: o backup só leva o banco do projeto e os arquivos dele.
- Na restauração, o núcleo recusa: arquivo que não é zip; manifesto ausente, ilegível ou maior
  que 1 MiB; formato desconhecido; entrada fora da lista acima, com `..`, absoluta ou link;
  manifesto que não descreve exatamente as entradas; mais de 10.000 entradas, entrada acima de
  4 GiB ou total acima de 8 GiB; tamanho ou SHA-256 diferente; banco de versão mais nova; banco
  que falha no `integrity_check`. Se algo falha, a pasta criada é apagada e nenhum projeto
  aparece na biblioteca.
- Restaurar sempre cria um projeto novo, com id e pasta novos (a mesma troca de identidade de
  "duplicar"); o projeto de origem não é tocado.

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
