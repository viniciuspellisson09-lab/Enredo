# Enredo

Ambiente desktop para criar, organizar, desenvolver, revisar e publicar obras literárias.
"Author Studio" é o nome de desenvolvimento do projeto; o produto se chama **Enredo**.

**FASE 3 · Planejamento narrativo.** O Enredo reúne a biblioteca, o editor, as fichas,
a cronologia e o planejamento da obra. Consulte o [relatório da fase 3](docs/RELATORIO_FASE_3.md)
para ver o que foi testado e o que ainda depende de validação manual.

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

## Validação local e instalador

No Windows x64, abra o PowerShell na raiz do repositório e execute o script.

```powershell
.\validar-e-compilar.ps1
```

O script interrompe a execução na primeira falha. Para repetir uma parte, use
`.\validar-e-compilar.ps1 -Etapa Verificacao`. As etapas disponíveis são as seguintes.

| Etapa         | Cobertura                                                                       |
| ------------- | ------------------------------------------------------------------------------- |
| `Verificacao` | Formatação, ESLint, Clippy, tipagem, Vitest e testes do workspace Rust          |
| `Auditoria`   | Dependências de produção com pnpm e política do cargo-deny                      |
| `Desempenho`  | Medições do núcleo em modo release, uma por vez                                 |
| `E2E`         | Aplicativo de depuração com WebView2, incluindo acessibilidade e tempos na tela |
| `Instalador`  | Build de produção e instalador NSIS com arquivo de verificação SHA-256          |
| `Tudo`        | Todas as etapas na ordem acima, opção padrão                                    |

O fluxo usa a internet para resolver dependências, consultar avisos de segurança e obter
ferramentas. O script confere o SHA-256 do pacote do cargo-deny e a assinatura Microsoft do
WebDriver compatível com o WebView2. Os drivers ficam em `target`. Nos testes de ponta a ponta,
o Enredo usa um identificador separado e dados temporários. Durante essa etapa, deixe as janelas
de teste livres para a automação.

O instalador e o arquivo `.sha256` ficam em `target/release/bundle/nsis/`. O script não instala
o aplicativo nem publica arquivos. O repositório continua privado no GitHub. O fluxo em
`.github/workflows/ci.yml` fica disponível para execução manual, sujeita às condições da conta.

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
