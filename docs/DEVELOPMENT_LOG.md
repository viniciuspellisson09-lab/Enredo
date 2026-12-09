# Diário de desenvolvimento

Registro por sessão: o que foi feito, o que foi verificado e o que ficou em aberto. Só entra como
"passou" o que foi executado; o que não foi executado aparece como não verificado.

## 2026-12-09: FASE 0 (Fundação)

### Contexto

A análise técnica do mesmo dia propôs os ajustes D1 a D8 à especificação. O autor do projeto
aprovou os ajustes, definiu o nome do produto (Enredo), o alvo (Windows 10 e 11), repositório
privado e instalador sem assinatura. Ver `DECISIONS.md`.

### O que foi feito

- Workspace Rust com dois crates: `author-core` (domínio, casos de uso e SQLite, sem Tauri) e
  `enredo` (casca Tauri 2).
- Núcleo: abertura do banco com PRAGMAs de segurança, migrações embutidas e transacionais, backup
  por `VACUUM INTO` antes de migrar banco com dados, recusa de banco corrompido e de banco de versão
  mais nova, verificação de integridade, serviço de preferências e diagnóstico.
- Casca: cinco comandos tipados, permissões limitadas a esses comandos e à janela principal, CSP
  restritiva, instância única, logs diários em arquivo, tema aplicado antes da primeira pintura.
- Contratos: tipos TypeScript gerados do Rust com `ts-rs`, com teste que falha se o arquivo gerado
  estiver desatualizado.
- Interface: tokens de design para os dois temas, componentes base, navegação montada a partir do
  registro de módulos, telas Início e Configurações (Aparência e Diagnóstico), estados de
  carregamento, vazio e erro, textos em pt-BR por arquivo de tradução.
- Testes de ponta a ponta com WebdriverIO e `tauri-driver` sobre o binário real, com pasta de dados
  isolada por execução.
- Pipeline de CI (Linux e Windows) e configuração do instalador NSIS.
- Documentação: `README.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_CONTRACTS.md`,
  `DECISIONS.md`, `ROADMAP.md`, `CHANGELOG.md` e este diário.

### Verificações executadas

Todas no ambiente de desenvolvimento, Linux (Ubuntu 24.04, WebKitGTK), depois da última alteração
de código.

| Verificação              | Comando                                                 | Resultado                                                   |
| ------------------------ | ------------------------------------------------------- | ----------------------------------------------------------- |
| Formatação da interface  | `pnpm format:check`                                     | Passou                                                      |
| Lint da interface        | `pnpm lint`                                             | Passou, sem avisos                                          |
| Tipagem                  | `pnpm typecheck`                                        | Passou                                                      |
| Testes de interface      | `pnpm test`                                             | 87 de 87 em 8 arquivos                                      |
| Formatação Rust          | `cargo fmt --all --check`                               | Passou                                                      |
| Lint Rust                | `cargo clippy --workspace --all-targets -- -D warnings` | Passou                                                      |
| Testes do núcleo         | `cargo test --workspace` (`author-core`)                | 22 de 22 (16 unitários, 6 de integração)                    |
| Testes da casca          | `cargo test --workspace` (`enredo`)                     | 8 de 8 (contrato, segurança, tema inicial)                  |
| Ponta a ponta            | `xvfb-run -a pnpm e2e`                                  | 7 passaram, 1 ignorado (instância única, só Windows)        |
| Auditoria de pacotes npm | `pnpm audit --prod`                                     | Nenhuma vulnerabilidade conhecida                           |
| Auditoria de crates      | `cargo deny check`                                      | Passou: avisos de segurança, licenças, origens e proibições |
| Tipagem para Windows     | `cargo check --target x86_64-pc-windows-gnu -p enredo`  | Passou                                                      |

A checagem de tipos para Windows usou o alvo GNU (MinGW), não o alvo MSVC usado na distribuição, e
não inclui a etapa de ligação nem a execução. Ela confirma apenas que o código específico de Windows
compila. A tentativa com o alvo MSVC (`cargo xwin`) não pôde rodar: o ambiente não alcança os
servidores de onde o SDK do Windows é baixado.

### Não verificado

- Compilação com o alvo MSVC, execução e testes no Windows.
- Geração e instalação do instalador NSIS, inclusive em máquina sem WebView2.
- Instância única (depende do Windows; o teste é ignorado no Linux).
- O pipeline de CI, que nunca foi executado porque o repositório ainda não está no GitHub.
- Comportamento em Windows 10 e em Windows 11.

### Problemas conhecidos

- No Linux de teste, o WebKitWebDriver devolve texto vazio para os itens da navegação em
  `getText()`, embora estejam visíveis. Os testes de ponta a ponta leem `textContent` e conferem a
  visibilidade em separado. Pode não ocorrer no WebView2.
- O ícone do aplicativo é provisório (monograma "E").
- Os componentes de interface seguem o padrão do shadcn/ui, mas foram escritos à mão, porque o
  registro do shadcn não era alcançável do ambiente de desenvolvimento.

### Desvios em relação ao plano

Listados em `ARCHITECTURE.md`, seção "Desvios em relação ao plano da FASE 0": `ts-rs` no lugar de
`tauri-specta`, `zustand` e `zod` não instalados, componentes escritos à mão e consultas SQLx em
tempo de execução.

### Próximos passos

1. Publicar o repositório no GitHub, executar o CI e corrigir o que falhar no Windows.
2. Instalar e conferir o aplicativo no Windows 10 e no Windows 11.
3. Com a FASE 0 aceita, apresentar o plano da FASE 1 para aprovação.
