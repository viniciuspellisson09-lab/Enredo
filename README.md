# Enredo

Ambiente desktop para criar, organizar, desenvolver, revisar e publicar obras literárias.
"Author Studio" é o nome de desenvolvimento do projeto; o produto se chama **Enredo**.

Estado atual: **FASE 0 (fundação)**. O aplicativo abre, guarda preferências em SQLite local e
mostra um diagnóstico real da instalação. A biblioteca de projetos e o editor chegam na FASE 1.

## Documentação

| Documento                                                              | Conteúdo                                       |
| ---------------------------------------------------------------------- | ---------------------------------------------- |
| [docs/spec/MASTER_SPECIFICATION.md](docs/spec/MASTER_SPECIFICATION.md) | Requisitos do produto                          |
| [docs/spec/MASTER_PROMPT.md](docs/spec/MASTER_PROMPT.md)               | Regras de engenharia                           |
| [docs/DECISIONS.md](docs/DECISIONS.md)                                 | Decisões aprovadas que ajustam a especificação |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                           | Arquitetura efetivamente implementada          |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)                     | Bancos, tabelas e migrações                    |
| [docs/API_CONTRACTS.md](docs/API_CONTRACTS.md)                         | Comandos entre a interface e o núcleo          |
| [docs/ROADMAP.md](docs/ROADMAP.md)                                     | Fases e situação de cada uma                   |
| [docs/DEVELOPMENT_LOG.md](docs/DEVELOPMENT_LOG.md)                     | Diário de desenvolvimento                      |
| [CHANGELOG.md](CHANGELOG.md)                                           | Mudanças por versão                            |

## Pré-requisitos (Windows)

- [Rust](https://rustup.rs) estável, toolchain MSVC
- Microsoft C++ Build Tools ("Desenvolvimento para desktop com C++")
- WebView2 Runtime (já vem no Windows 11)
- Node.js 22 ou mais novo e pnpm 10 (`corepack enable`)

## Comandos

```sh
pnpm install            # dependências da interface
pnpm tauri dev          # abre o aplicativo em modo de desenvolvimento
pnpm tauri build        # gera o instalador em target/release/bundle/nsis

pnpm check              # formatação, lint, tipagem e testes de interface
cargo test --workspace  # testes do núcleo, do contrato e de segurança
cargo clippy --workspace --all-targets -- -D warnings
cargo deny check        # auditoria das dependências Rust (requer cargo-deny)

pnpm bindings:write     # regenera src/shared/api/bindings.ts a partir do Rust
pnpm build:e2e          # compila o binário usado pelos testes de ponta a ponta
pnpm e2e                # testes de ponta a ponta (ver e2e/wdio.conf.ts)
```

O projeto usa pnpm; com npm, as versões das dependências não são as fixadas em `pnpm-lock.yaml`.
`pnpm dev` sozinho sobe apenas a interface, que aberta em um navegador não tem acesso ao núcleo nem
aos dados. Para usar o aplicativo, rode `pnpm tauri dev`.

## Estrutura

```
src/                  interface (React + TypeScript)
  app/                inicialização, rotas e shell
  modules/            um diretório por módulo do produto
  shared/             design system, cliente de comandos, textos, utilitários
src-tauri/            casca do aplicativo: janela, comandos, permissões, logs
crates/author-core/   domínio, casos de uso e infraestrutura (sem Tauri)
e2e/                  testes de ponta a ponta no aplicativo real
docs/                 documentação técnica
```

## Onde ficam os dados

O banco do aplicativo (`app.db`) fica na pasta de dados do usuário
(`%APPDATA%\com.enredo.desktop` no Windows). Os logs ficam na pasta de logs do aplicativo; a tela
Configurações › Diagnóstico mostra os dois caminhos e abre a pasta de logs.
