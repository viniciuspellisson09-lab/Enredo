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

## FASE 1, etapa 1.1: Biblioteca e projetos (2026-12-10)

A FASE 0 foi aceita pelo autor do projeto em 2026-12-10 (aplicativo aberto no computador dele, com
o Diagnóstico conferido). O plano da FASE 1 foi aprovado em 2026-12-09, com as quatro recomendações
aceitas; estão em `DECISIONS.md`.

### O que foi feito

- **Núcleo.** `Library` (`crates/author-core/src/application/library.rs`): criar, editar, arquivar,
  duplicar, abrir e fechar projetos, remover da lista um projeto cuja pasta sumiu, e reconciliar o
  catálogo com as pastas a cada abertura do aplicativo. Identificadores UUID v7.
- **Dados.** Migrações `app/0002_projects` (catálogo) e `project/0002_project_details` (descrição,
  gênero e arquivamento no próprio projeto). O `project.db` é a fonte da verdade.
- **Pastas.** Os projetos ficam em `%LOCALAPPDATA%\com.enredo.desktop\library`, como aprovado no
  plano, separados das preferências (`%APPDATA%`). O Diagnóstico mostra essa pasta.
- **Casca.** Oito comandos (`library_*`, `project_open`, `project_close`), declarados, registrados
  e concedidos; tipos `ProjectDetails` e `ProjectSummary` exportados para o TypeScript.
- **Interface.** Biblioteca como tela inicial (lista, arquivados, estados vazio, de carregamento e
  de erro), diálogos de criar, editar, duplicar e remover da lista, e a tela do projeto. Novos
  componentes: diálogo, campo de formulário, menu e etiqueta.

### Testes executados

| Verificação                                                   | Onde   | Resultado                                                |
| ------------------------------------------------------------- | ------ | -------------------------------------------------------- |
| `cargo test --workspace`                                      | Linux  | 64 passaram (46 + 8 do núcleo, 10 da casca)              |
| `cargo clippy --workspace --all-targets -- -D warnings`       | Linux  | Sem avisos                                               |
| `cargo clippy --target x86_64-pc-windows-gnu -p enredo`       | Linux  | Sem avisos (checagem de tipos para Windows)              |
| `cargo fmt --check`, `cargo deny check`                       | Linux  | Passaram                                                 |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`            | Linux  | Passaram                                                 |
| `pnpm test`                                                   | Linux  | 114 passaram                                             |
| `pnpm e2e` (binário real, SQLite real)                        | Linux  | 15 passaram, 1 ignorado (instância única, só no Windows) |
| CI no Windows (compilação, testes, instalador, ponta a ponta) | GitHub | Ver "Verificação no Windows" abaixo                      |

O roteiro de ponta a ponta da biblioteca confere em disco a pasta e o `project.db` de cada projeto,
a pasta inalterada depois de renomear, a segunda pasta depois de duplicar, o aviso quando a pasta é
tirada do lugar e a volta do projeto quando ela retorna, e a permanência de tudo depois de fechar e
reabrir o aplicativo.

### Não verificado

- Uso manual no Windows do autor. O próximo instalador para teste está previsto para o fim da
  etapa 1.3.
- Duplicação de projetos grandes (com muitos arquivos). Só há arquivos de projeto a partir das
  capas, na etapa 1.7.

### Problemas conhecidos e limites desta etapa

- Ainda não é possível excluir um projeto pelo aplicativo. A exclusão, com confirmação pelo nome e
  backup final, entra na etapa 1.5. Até lá, arquivar é o caminho.
- A tela do projeto mostra só as informações do projeto. Livros, capítulos e cenas entram na
  etapa 1.2; a tela diz isso em texto e não tem controles sem função.
- Renomear um projeto não renomeia a pasta dele. É intencional: o nome da pasta é estável.
- A Biblioteca relê as pastas quando é aberta, não continuamente. Uma pasta movida com a tela já
  aberta só aparece como ausente na próxima entrada na tela.

### Próximos passos

Etapa 1.2: livros e estrutura do manuscrito (partes, capítulos e cenas), com lixeira e verificador
de estrutura.
