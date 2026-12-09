# Esquema do banco de dados

Descreve o esquema **implementado**. Última atualização: FASE 0.

## Bancos

| Banco        | Local                                      | Conteúdo                                              | Migrações                               |
| ------------ | ------------------------------------------ | ----------------------------------------------------- | --------------------------------------- |
| `app.db`     | Pasta de dados do aplicativo               | Preferências; catálogo de projetos a partir da FASE 1 | `crates/author-core/migrations/app`     |
| `project.db` | Pasta de cada projeto (a partir da FASE 1) | Todos os dados de um projeto                          | `crates/author-core/migrations/project` |

Na FASE 0, o `project.db` existe apenas nos testes do migrador.

## Convenções

- Chave primária `id` em texto, UUID versão 7 gerado no Rust.
- Datas em texto ISO 8601, UTC, largura fixa: `2026-12-09T20:25:53.123Z`. A ordenação textual
  coincide com a cronológica.
- Tabelas `STRICT`, com `CHECK` para enumerações e JSON.
- `revision` inteiro em registros editáveis (a partir da FASE 1).
- `deleted_at` para exclusão lógica de conteúdo do escritor (a partir da FASE 1).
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
