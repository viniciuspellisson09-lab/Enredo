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

### Verificações no Windows (CI do GitHub)

Executadas no GitHub Actions, em `windows-latest` (Windows Server 2025, WebView2 158), no branch
`fase-0/fundacao`.

| Verificação                                                                             | Resultado                        |
| --------------------------------------------------------------------------------------- | -------------------------------- |
| Compilação com o alvo MSVC (depuração e distribuição)                                   | Passou                           |
| `cargo test --workspace`                                                                | Passou                           |
| Instalador NSIS (`Enredo_0.1.0_x64-setup.exe`, cerca de 4 MB)                           | Gerado e publicado como artefato |
| Ponta a ponta com WebView2: abertura, tema, diagnóstico, persistência, banco corrompido | 7 de 7                           |
| Ponta a ponta: instância única                                                          | Passou                           |

O job de Linux do mesmo pipeline (formatação, lint, tipagem, testes, auditorias e ponta a ponta)
passou em todas as execuções.

A primeira execução no Windows falhou nos testes de ponta a ponta com "DevToolsActivePort file
doesn't exist": o msedgedriver informa a porta de depuração e a pasta de perfil por variáveis de
ambiente do WebView2, e a janela do Tauri, ao definir os seus próprios argumentos, impedia que elas
chegassem ao WebView2. A correção repassa essas configurações de forma explícita, só em builds de
depuração (`src-tauri/src/window.rs`). O build de distribuição não foi alterado.

### Não verificado

- Instalação do instalador em uma máquina real, inclusive sem WebView2.
- Comportamento em Windows 10 e em Windows 11 de uso comum (o CI usa Windows Server 2025).

### Problemas conhecidos

- O `main` recebeu o pull request #1 antes das duas correções dos testes de ponta a ponta no
  Windows. Enquanto o branch `fase-0/fundacao` não for mesclado de novo, o CI do `main` falha nesse
  passo. O aplicativo em si é o mesmo nos dois.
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

### Ajuste após o primeiro uso no Windows (2026-12-09)

O autor do projeto rodou `npm run dev` e abriu a interface no Chrome, onde ela mostrava "O Enredo
não conseguiu iniciar: erro inesperado". Não era defeito do núcleo: em um navegador não existe o
canal de comandos do Tauri. A interface agora detecta esse caso e explica como abrir o aplicativo
(`src/app/BootstrapGate.tsx`). Verificado com `pnpm test` (88 de 88), lint, tipagem e ponta a ponta
no Linux (7 passaram, 1 ignorado).

### Próximos passos

1. Instalar e conferir o aplicativo no Windows 10 e no Windows 11, com o instalador gerado pelo CI.
2. Com a FASE 0 aceita, apresentar o plano da FASE 1 para aprovação.
