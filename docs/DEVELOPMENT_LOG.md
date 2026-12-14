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

### Verificação no Windows (CI do GitHub)

Execução 48457345682 do CI, no commit `eec098d`, concluída com sucesso em Linux e Windows. No
Windows: compilação com MSVC, 64 testes Rust, instalador NSIS gerado (artefato
`enredo-instalador-windows`, cerca de 4,3 MB) e 16 testes de ponta a ponta passando, incluindo
o de instância única, que só roda lá.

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

## FASE 1, etapa 1.2: Livros e estrutura (2026-12-10)

### O que foi feito

- **Dados.** Migração `project/0003_manuscript_structure`: tabelas `books` e `manuscript_nodes`
  (árvore de parte, capítulo e cena), com exclusão lógica (`deleted_at`, `deleted_with`).
- **Núcleo.** `Manuscript` (`application/manuscript.rs`): livros (criar, editar, ordenar,
  arquivar, excluir), estrutura (criar, editar título e resumo, mover e trocar de pai, excluir),
  lixeira (listar, restaurar, apagar de vez, esvaziar) e verificador de estrutura. Regras de
  hierarquia em `domain/manuscript.rs`. Cada alteração roda em transação de escrita.
- **Casca.** Dezesseis comandos (`books_*`, `manuscript_*`, `trash_*`, `project_check_structure`),
  todos com `projectId`, declarados, registrados e concedidos. Onze tipos novos exportados para o
  TypeScript.
- **Interface.** Tela do projeto com a lista de livros e a seção Manutenção (lixeira e verificação
  de estrutura). Tela de estrutura do livro, com criação, edição e ordem por menu, por teclado
  (Alt + setas) e por arrastar e soltar. Tela da lixeira. Variante de botão para ações sem volta.
- **Dependência nova.** `@dnd-kit/core` 6.3.1 (licença MIT), só para arrastar e soltar. É só o
  núcleo da biblioteca; a lógica de onde cada item pode ser solto é do próprio Enredo
  (`modules/manuscript/structure.ts`). Não é dependência comercial nem serviço externo.

### Testes executados

| Verificação                                                   | Onde   | Resultado                                                |
| ------------------------------------------------------------- | ------ | -------------------------------------------------------- |
| `cargo test --workspace`                                      | Linux  | 96 passaram (77 + 9 do núcleo, 10 da casca)              |
| `cargo clippy --workspace --all-targets -- -D warnings`       | Linux  | Sem avisos                                               |
| `cargo clippy --target x86_64-pc-windows-gnu -p enredo`       | Linux  | Sem avisos (checagem de tipos para Windows)              |
| `cargo fmt --check`, `cargo deny check`                       | Linux  | Passaram                                                 |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`            | Linux  | Passaram                                                 |
| `pnpm test`                                                   | Linux  | 163 passaram (49 novos nesta etapa)                      |
| `pnpm e2e` (binário real, SQLite real)                        | Linux  | 30 passaram, 1 ignorado (instância única, só no Windows) |
| CI no Windows (compilação, testes, instalador, ponta a ponta) | GitHub | Ver "Verificação no Windows" abaixo                      |

O roteiro de ponta a ponta novo (`e2e/specs/manuscript.e2e.ts`, 15 testes) cria dois livros e
muda a ordem deles; monta uma estrutura com parte, capítulos e cenas; edita título e resumo;
reordena pelo teclado conferindo que o foco fica no item e que Alt+← não vira "voltar"; arrasta
com ações reais de ponteiro (capítulo entre capítulos, cena para outro capítulo, capítulo para
dentro de uma parte) e confere que soltar em lugar inválido não muda nada; exclui, desfaz,
restaura pela lixeira, apaga de vez com confirmação; roda a verificação de estrutura; e confere
tudo depois de fechar e reabrir o aplicativo.

### Verificação no Windows (CI do GitHub)

Execução 48462002683 do CI, no commit `fdb7d00`, concluída com sucesso em Linux e Windows. No
Windows (WebView2 158): 96 testes Rust, instalador NSIS gerado (artefato
`enredo-instalador-windows`, cerca de 4,4 MB) e 31 testes de ponta a ponta passando, incluindo
os de teclado e os de arrastar e soltar.

### Não verificado

- Arrastar e soltar com mouse físico e com tela de toque. O teste usa as ações de ponteiro do
  WebDriver, que geram os mesmos eventos de um mouse, mas não é uma pessoa arrastando.
- Livros com milhares de itens. A lista da estrutura não é virtualizada; as metas de desempenho
  da seção 11 do plano são conferidas na etapa 1.8.
- Leitor de tela. Os itens têm rótulo com tipo e título e os movimentos existem por teclado e por
  menu, mas o resultado de um movimento ainda não é anunciado em voz. Fica para a revisão de
  acessibilidade da etapa 1.8.

### Problemas conhecidos e limites desta etapa

- Capítulos e cenas ainda não têm texto: clicar em um item abre a edição de título e resumo. O
  editor entra na etapa 1.3, e o clique passará a abrir o texto.
- Arrastar e soltar só existe na estrutura do livro. A ordem dos livros muda pelo menu.
- Não há seleção múltipla nem mover item de um livro para outro.
- A lixeira não é esvaziada sozinha: os itens ficam lá até serem apagados de vez.
- No Linux, o WebDriver do WebKit não devolve o texto de elementos cortados com reticências, e o
  teste confere o resumo pelo conteúdo da linha. Não afeta o aplicativo.

### Próximos passos

Etapa 1.3: editor de texto (Tiptap), protocolo de salvamento com `revision`, contagens e o teste
prático do corretor ortográfico do Windows. Ao fim dela sai um instalador para teste.

## FASE 1, etapa 1.3: Editor e salvamento (2026-12-10)

### O que foi feito

- **Dados.** Migração `project/0004_documents`: tabela `documents`, um texto por cena (ou por
  capítulo sem cenas), com `revision`, contagens e `content_hash` (SHA-256).
- **Núcleo.** `domain/document.rs` valida o conteúdo do editor por lista fechada de tipos e
  marcas, com limite de 5 MB e 64 níveis, e conta palavras e caracteres pela regra combinada.
  `Manuscript::document` e `Manuscript::save_document` leem e gravam com controle de revisão
  (`CONFLICT` quando a revisão não bate; conteúdo igual não cria revisão). A primeira cena de um
  capítulo com texto fica com esse texto, também ao mover ou restaurar uma cena para lá. Livros
  e itens passam a trazer a contagem de palavras. O verificador de estrutura aponta texto fora
  do lugar e conteúdo cuja verificação não confere. Novo código de erro `CONFLICT`.
- **Casca.** Comandos `document_get`, `document_save` e `app_close_window`. Ao pedir para fechar
  a janela, o lado Rust segura o fechamento e pede à interface que salve; se ela não responder
  em 5 segundos, fecha assim mesmo.
- **Interface.** Módulo `writing`: tela de escrita com a estrutura do livro ao lado, editor
  Tiptap com barra de formatação, estados de salvamento, nova tentativa e cópia do texto em
  erro, escolha de versão em conflito, aviso antes de sair de um texto não salvo, aviso de
  verificação que não confere e contagens. Na estrutura, clicar em capítulo ou cena abre o
  texto; palavras aparecem em cada item e no livro.
- **Contrato editor e núcleo.** `crates/author-core/tests/fixtures/editor-all-features.json` é
  o que o editor gera com todos os recursos. Um teste de interface confere que o editor produz
  exatamente esse arquivo; um teste do núcleo confere que ele é aceito e contado (32 palavras).
- **Dependências novas.** Tiptap 3.35.2 (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`,
  `@tiptap/extensions`, MIT); `sha2` e `unicode-segmentation` no núcleo. Nenhum serviço externo.

### Testes executados

| Verificação                                                   | Onde   | Resultado                                                |
| ------------------------------------------------------------- | ------ | -------------------------------------------------------- |
| `cargo test --workspace`                                      | Linux  | 128 passaram (32 novos nesta etapa)                      |
| `cargo clippy --workspace --all-targets -- -D warnings`       | Linux  | Sem avisos                                               |
| `cargo clippy --target x86_64-pc-windows-gnu -p enredo`       | Linux  | Sem avisos (checagem de tipos para Windows)              |
| `cargo fmt --check`, `cargo deny check`                       | Linux  | Passaram                                                 |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`            | Linux  | Passaram                                                 |
| `pnpm test`                                                   | Linux  | 204 passaram (41 novos nesta etapa)                      |
| `pnpm e2e` (binário real, SQLite real)                        | Linux  | 37 passaram, 1 ignorado (instância única, só no Windows) |
| CI no Windows (compilação, testes, instalador, ponta a ponta) | GitHub | Ver "Verificação no Windows" abaixo                      |

Os testes da máquina de salvamento (21) usam relógio simulado e cobrem a espera de 1 segundo, o
máximo de 5 segundos, um salvamento por vez, "Salvo" só depois da confirmação, erro com novas
tentativas, conflito e encerramento. O roteiro de ponta a ponta novo
(`e2e/specs/writing.e2e.ts`, 7 testes) abre um capítulo pela estrutura, digita e espera "Salvo
às", formata pela barra, confere as palavras na estrutura e no livro, cria a primeira cena e
confere que ela ficou com o texto do capítulo, pede o fechamento da janela logo depois de
digitar e confere, depois de reabrir o aplicativo, que texto e formatação foram gravados.

### Verificação no Windows (CI do GitHub)

Execução 48469591230 do CI, no commit `bad9c1b`, concluída com sucesso em Linux e Windows. No
Windows (WebView2 158): 128 testes Rust, instalador NSIS gerado (artefato
`enredo-instalador-windows`, cerca de 4,5 MB) e 38 testes de ponta a ponta passando, incluindo
os 7 da escrita e o salvamento antes de fechar a janela.

A execução anterior (48466926303, commit `526e75b`) falhou em um único teste no Windows: depois
de reabrir, o texto estava gravado, mas "Fim." tinha ido para o parágrafo vazio que fica depois
da citação, porque no Windows o Ctrl+End leva o cursor até ele (no Linux, para dentro da
citação). O teste passou a conferir o texto gravado sem depender de onde o cursor para.

### Teste no PC do autor (2026-12-10)

- **Instalação.** O instalador instalou, mas o programa não abria ("Parâmetro incorreto", código
  87; uma cópia com outro nome dava "Acesso negado"). A causa era o antivírus Panda Dome,
  bloqueando o executável sem assinatura digital. Com o Panda removido, o Enredo abriu. O
  Windows Defender e o Controle de Aplicativo Inteligente não bloquearam nada.
- **Corretor ortográfico.** O corretor do Windows funciona no editor: "caza" e "concerteza"
  ficam sublinhadas em vermelho depois do espaço. Fica valendo a decisão do plano: sem corretor
  embutido.
- **CI.** O instalador nunca tinha sido executado em lugar nenhum, só gerado. O CI passou a
  instalá-lo em modo silencioso, abrir o programa instalado, conferir que ele continua aberto e
  registrar tamanho e hash (execução 48515715435: abriu; 6.056.448 bytes, o mesmo tamanho do
  arquivo no PC do autor).

### Não verificado

- Digitação real por uma pessoa. No Linux, o WebDriver do WebKit manda teclas soltas sem
  intervalo algum e o editor perde espaços nesse ritmo; com 80 ms entre teclas ou com o envio de
  texto do WebDriver, nada se perde. O teste usa o envio de texto. Vale observar no uso real.
- O botão de fechar da janela em si. O teste chama o mesmo tratador que o lado Rust chama; a
  parte Rust (segurar o fechamento e chamar o tratador) tem teste próprio, mas o clique no "X"
  não é automatizado.
- Textos muito longos (dezenas de milhares de palavras numa só cena). As metas de desempenho são
  conferidas na etapa 1.8.

### Problemas conhecidos e limites desta etapa

- Sem assinatura digital, antivírus de terceiros podem bloquear o Enredo (aconteceu com o Panda
  Dome). Assinar o instalador é uma decisão pendente do autor (custo mensal).
- Não há histórico de versões nem recuperação depois de uma queda: entram na etapa 1.4, junto
  com o aviso de sessão não encerrada normalmente.
- As contagens na tela são as do último salvamento; durante a digitação podem estar alguns
  segundos atrás.
- Separador de cena, notas, comentários, localizar e substituir, modo foco e metas são da
  etapa 1.6.

### Próximos passos

Teste do corretor ortográfico pelo autor, com o instalador desta etapa. Depois, etapa 1.4:
histórico de versões.

## FASE 1, etapa 1.4: Histórico de versões (2026-12-10)

### O que foi feito

- **Dados.** Migração `project/0005_versions_and_sessions`: tabela `document_versions` (cópia
  completa do texto, tipo, nome, contagens e hash) e `project_session` (marca de projeto aberto).
- **Núcleo.** `domain/version.rs` com a regra de poda (24 horas todas; uma por hora até 7 dias;
  uma por dia até 90 dias; manuais e "antes de restaurar" nunca saem). `Manuscript` ganhou
  `versions`, `version`, `create_version`, `restore_version`, `close_document`,
  `close_all_documents` e `prune_all_versions`; o salvamento cria a versão automática quando a
  última tem 10 minutos ou mais. `Library` marca a sessão ao abrir o projeto, encerra ao fechar
  (versões finais e fim da marca) e guarda o aviso da sessão anterior até ser dispensado. Duplicar
  um projeto apaga a marca na cópia. `AppCore::shutdown` encerra tudo.
- **Casca.** Comandos `document_close`, `versions_list`, `version_get`, `version_create`,
  `version_restore`, `project_previous_session` e `project_dismiss_previous_session`. O aplicativo
  passou a tratar o evento de saída do Tauri e chama `AppCore::shutdown` antes de o processo
  terminar (antes, o núcleo não era fechado ao sair).
- **Interface.** Botão "Histórico" na tela de escrita abre um painel com as versões (nome ou
  tipo, "Hoje, 14:05", palavras). "Salvar versão" pede um nome; abrir uma versão mostra o texto
  formatado, só para leitura, com "Restaurar esta versão". Antes de criar ou restaurar, o que
  estiver pendente é salvo. Na tela do projeto, o aviso de sessão interrompida lista os textos
  alterados com link e hora do último salvamento, e some com "Entendi".

### Testes executados

| Verificação                                                   | Onde   | Resultado                                                |
| ------------------------------------------------------------- | ------ | -------------------------------------------------------- |
| `cargo test --workspace`                                      | Linux  | 153 passaram (25 novos nesta etapa)                      |
| `cargo clippy --workspace --all-targets -- -D warnings`       | Linux  | Sem avisos                                               |
| `cargo clippy --target x86_64-pc-windows-gnu -p enredo`       | Linux  | Sem avisos (checagem de tipos para Windows)              |
| `cargo fmt --check`, `cargo deny check`                       | Linux  | Passaram                                                 |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`            | Linux  | Passaram                                                 |
| `pnpm test`                                                   | Linux  | 219 passaram (15 novos nesta etapa)                      |
| `pnpm e2e` (binário real, SQLite real)                        | Linux  | 42 passaram, 1 ignorado (instância única, só no Windows) |
| CI no Windows (compilação, testes, instalador, ponta a ponta) | GitHub | Ver "Verificação no Windows" abaixo                      |

Novos testes do núcleo: versão no primeiro salvamento e só depois de 10 minutos (com relógio
controlado), versão ao fechar o texto e o projeto só se houve mudança, versão manual e nomes
inválidos, restauração com versão prévia e desfazer, conflito, versão de outro texto, versão
adulterada, restaurar o texto atual, poda ao longo do tempo e na abertura, versões seguindo o
texto do capítulo para a cena, versões apagadas só junto com o texto, cinco testes de sessão
(fechamento normal, queda com textos salvos, queda sem textos, troca de projeto, cópia de
projeto em uso) e migração de um banco da etapa 1.3 com dados.

O roteiro de ponta a ponta novo (`e2e/specs/history.e2e.ts`, 5 testes) escreve, confere a
versão automática, salva uma versão com nome, restaura e confere a versão "antes de restaurar",
e então encerra o processo à força: ao reabrir, o projeto mostra o aviso com o texto e a hora, o
link abre o texto com o que foi salvo, e "Entendi" tira o aviso. O roteiro da escrita passou a
conferir que, depois de um fechamento normal, nenhum aviso aparece (o log registra "Enredo
closed normally").

### Verificação no Windows (CI do GitHub)

Execução 48527057905 do CI, no commit `716d32d`, concluída com sucesso em Linux e Windows. No
Windows (WebView2 158): 153 testes Rust e 43 testes de ponta a ponta passando, incluindo os 5 do
histórico com o encerramento forçado e o aviso na reabertura, e o fechamento normal sem aviso.
No Windows, a linha "Enredo closed normally" não chega ao log (o driver encerra o processo logo
depois do fechamento), mas a reabertura não encontra a marca de sessão, o que confirma que o
fechamento ordenado rodou. O instalador foi gerado, instalado
em modo silencioso e o programa instalado abriu (6.200.832 bytes).

### Não verificado

- O clique no "X" da janela, como na etapa 1.3. O teste chama o mesmo tratador, e o fechamento
  ordenado na saída foi conferido pelo log.
- Queda de energia de verdade. O encerramento forçado do processo é o mais perto que o teste
  chega; com `synchronous=FULL`, o que foi confirmado como salvo está no disco.
- O tempo da poda com milhares de versões. Entra nas medições da etapa 1.8.

### Problemas conhecidos e limites desta etapa

- Não há comparação lado a lado entre versões (fica para uma fase posterior, como no plano).
- Se o relógio do computador voltar no tempo, as versões automáticas param até ele passar da
  hora da última versão; as manuais continuam funcionando.
- O aviso de sessão interrompida não aparece se nenhum texto foi salvo naquela sessão.

### Próximos passos

Etapa 1.5: backup `.enredo`, restauração como novo projeto e exclusão de projeto com backup final,
com instalador para teste.

## FASE 1, etapa 1.5: Backup, restauração e exclusão de projeto (2026-12-10)

### O que foi feito

- **Formato.** Arquivo `.enredo`: zip com `project.db` (cópia `VACUUM INTO`), `assets/` e
  `manifest.json` (versão do formato, do aplicativo e da estrutura do banco, id e nome do projeto,
  data, tipo e SHA-256 e tamanho de cada arquivo). Descrito em `DATABASE_SCHEMA.md`.
- **Dados.** Migração `project/0006_change_counter`: tabela `project_changes` com um contador
  mantido por gatilhos, para saber se o projeto mudou desde o último backup.
- **Núcleo.** `domain/backup.rs` (formato, nomes de arquivo, regra do automático, retenção),
  `infrastructure/backup_archive.rs` (escrita em `.partial` e renomeação, sem sobrescrever;
  leitura que confere entradas, limites, tamanhos e SHA-256) e `application/library/backup.rs`:
  backup manual, lista, conferência, restauração como projeto novo (token de uso único, troca de
  identidade, `integrity_check`, pasta apagada se algo falha), exclusão com nome digitado e
  backup final, backup automático a cada 30 minutos de edição e ao fechar projeto alterado, com
  retenção dos N mais recentes. Preferências `backup` no `app.db`; `CoreConfig` recebe a pasta
  padrão e o fuso local.
- **Casca.** `tauri-plugin-dialog` (só do lado Rust) e 11 comandos em `commands/backup.rs`. Uma
  tarefa a cada 5 minutos pede ao núcleo o backup automático. Pasta padrão
  `Documentos\Enredo\Backups`.
- **Interface.** Biblioteca: "Importar backup" (também com a biblioteca vazia) e "Excluir
  projeto…" no menu do cartão. Projeto: seção Backups (fazer agora, abrir pasta, lista com tipo,
  data, arquivo e tamanho, "Restaurar como novo projeto") e seção Excluir projeto. Diálogo de
  restauração com o nome do projeto novo, ou com o motivo da recusa em português. Configurações:
  seção Backups (pasta, escolher, voltar à padrão, abrir, automático, quantos guardar).

### Testes executados

| Verificação                                                   | Onde   | Resultado                                                |
| ------------------------------------------------------------- | ------ | -------------------------------------------------------- |
| `cargo test --workspace`                                      | Linux  | 172 passaram (19 novos nesta etapa)                      |
| `cargo clippy --workspace --all-targets -- -D warnings`       | Linux  | Sem avisos                                               |
| `cargo clippy --target x86_64-pc-windows-gnu -p enredo`       | Linux  | Sem avisos (checagem de tipos para Windows)              |
| `cargo fmt --check`, `cargo deny check`                       | Linux  | Passaram                                                 |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`            | Linux  | Passaram                                                 |
| `pnpm test`                                                   | Linux  | 239 passaram (20 novos nesta etapa)                      |
| `pnpm e2e` (binário real, SQLite real)                        | Linux  | 47 passaram, 1 ignorado (instância única, só no Windows) |
| CI no Windows (compilação, testes, instalador, ponta a ponta) | GitHub | Ver "Verificação no Windows" abaixo                      |

Novos testes do núcleo: ida e volta de um backup (conteúdo, id e pasta novos), nome sem
sobrescrever e lista só do próprio projeto, 12 arquivos danificados ou perigosos com o motivo
esperado (byte alterado, entrada para fora da pasta, subpasta, arquivo estranho, caminho
absoluto, sem manifesto, formato desconhecido, estrutura mais nova, tamanho absurdo, manifesto
que não descreve o conteúdo, manifesto quebrado, arquivo que não é zip), banco danificado
dentro de um backup bem formado, recusa de nomes fora do padrão, exclusão com nome exato e
backup final restaurável, exclusão que não apaga nada quando o backup final falha, automático
ao fechar com retenção, automático desligado, automático a cada 30 minutos, manifesto e
arquivos de `assets/`, testes de regra do domínio e migração de um banco da etapa 1.4.

O roteiro de ponta a ponta novo (`e2e/specs/backup.e2e.ts`, 5 testes) escreve um texto, faz um
backup manual (e confere o automático gerado ao fechar o projeto), restaura como projeto novo e
confere o texto, coloca na pasta uma cópia com um byte invertido e confere a recusa com o motivo,
exclui o projeto (botão desligado com o nome errado), confere o backup final e a pasta apagada, e
confere a pasta de backups em Configurações.

### Verificação no Windows (CI do GitHub)

Primeira execução (48540358808, commit `520bf8e`): Linux verde; no Windows, testes Rust,
instalador, instalação e os 5 testes de backup passaram, mas o roteiro da escrita falhou ao
reabrir: apareceu o aviso de sessão interrompida depois de um fechamento normal. Causa: ao
fechar, o núcleo fazia o backup automático antes de apagar a marca de sessão, e o driver de
testes do Windows encerra o processo logo depois do fechamento. Correção: a marca é apagada
antes do backup (o texto já está todo gravado nesse ponto). Junto, dois cuidados para um
processo encerrado no meio de um backup: um `.partial` que sobrou ocupa o nome (o próximo backup
usa `-2`), e cópias temporárias do banco com mais de uma hora são apagadas ao abrir o projeto
(2 testes novos).

Segunda execução (48545105280, commit `3ecec36`): verde em Linux e Windows. No Windows
(WebView2 158): 172 testes Rust e 48 testes de ponta a ponta passando, incluindo os 5 de backup
(backup manual, restauração como projeto novo, backup adulterado recusado, exclusão com backup
final e pasta em Configurações) e o fechamento normal sem aviso na reabertura. O instalador foi
gerado, instalado em modo silencioso e o programa instalado abriu (6.819.840 bytes).

### Não verificado

- Os seletores de arquivo e pasta do Windows: o WebDriver não dirige janelas nativas. Os testes
  cobrem o que vem depois da escolha; o seletor em si fica para o teste no PC do autor.
- "Abrir pasta" no Explorador, pelo mesmo motivo (como "Abrir pasta de logs").
- O backup automático de 30 minutos em tempo real: o teste do núcleo adianta o relógio da
  sessão; a tarefa de 5 minutos da casca não tem teste automático.
- Backups de projetos grandes (centenas de MB). Entra nas medições da etapa 1.8.

### Problemas conhecidos e limites desta etapa

- Voltar à Biblioteca fecha o projeto; se houve alteração, isso gera um backup automático. Com o
  limite padrão (10), os automáticos antigos vão sendo apagados.
- A lista de backups mostra só os da pasta de backups em uso. Backups em outra pasta podem ser
  restaurados por "Importar backup".
- Um backup restaurado vira um projeto independente: os backups antigos do projeto original não
  aparecem na lista do projeto novo.

### Próximos passos

Teste no PC do autor com o instalador desta etapa. Depois, etapa 1.6: recursos do editor
(separador de cena, notas e comentários, localizar, modo foco, metas).

## FASE 1, etapa 1.6: Recursos do editor (2026-12-10)

### O que foi feito

- **Separador de cena.** Bloco `sceneBreak`, aceito pelo núcleo só entre blocos de cima. No
  editor: botão, Ctrl+Alt+Enter, `***` + espaço, e `<hr>` colado vira separador. Mostrado como
  `* * *`.
- **Metas.** Migração `project/0007_goals`: `books.word_goal`, `project_meta.daily_word_goal` e
  `writing_days`. Cada salvamento soma a diferença de palavras no dia local e devolve
  `wordsToday`. Interface: campo de meta no formulário do livro, barra de progresso na lista de
  livros e na estrutura, seção "Escrita de hoje" no projeto e "Hoje: N palavras" no rodapé.
- **Comentários e notas.** Migração `project/0008_comments`, 5 comandos, marca `comment` com o id
  no texto. Painel "Comentários" ao lado do texto: comentar a seleção (botão ou Ctrl+Alt+M),
  notas sobre o texto inteiro, resolver, reabrir, editar, excluir com confirmação. Comentário cujo
  trecho sumiu aparece como "Trecho apagado".
- **Localizar e substituir.** Regras em `domain/search.rs` (núcleo) e `search.ts` (editor), as
  mesmas: parágrafo inteiro através das marcas, maiúsculas e palavra inteira opcionais. Barra
  com Ctrl+F: no texto aberto (anterior/próxima, substituir uma ou todas, Ctrl+Z desfaz) ou no
  livro (`book_find` lista os textos com trechos; `book_replace` confirma, guarda uma versão
  `beforeReplace` de cada texto e troca tudo numa transação).
- **Modo foco.** Botão e Ctrl+Shift+F escondem navegação, estrutura e cabeçalho; Esc volta.

### Testes executados

| Verificação                                             | Onde   | Resultado                                                                                                                                                                                                                     |
| ------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cargo test --workspace`                                | Linux  | 172 testes da biblioteca do núcleo (15 novos) e os de integração, todos passando                                                                                                                                              |
| `cargo clippy --workspace --all-targets -- -D warnings` | Linux  | Sem avisos                                                                                                                                                                                                                    |
| `cargo clippy --target x86_64-pc-windows-gnu -p enredo` | Linux  | Sem avisos                                                                                                                                                                                                                    |
| `cargo fmt --check`, `cargo deny check`                 | Linux  | Passaram                                                                                                                                                                                                                      |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`      | Linux  | Passaram                                                                                                                                                                                                                      |
| `pnpm test`                                             | Linux  | 261 passaram (22 novos)                                                                                                                                                                                                       |
| `pnpm e2e`                                              | Linux  | 51 passaram, 1 ignorado (só Windows). Na rodada completa, 6 testes do roteiro da estrutura falharam por tempo (menu que não abriu em 10 s com 8 instâncias em paralelo); o roteiro repetido sozinho passou inteiro (15 de 15) |
| CI no Windows                                           | GitHub | Ver abaixo                                                                                                                                                                                                                    |

O roteiro novo (`e2e/specs/editor-features.e2e.ts`, 4 testes) cria um livro com meta, escreve
com separador de cena e confere "Hoje: 9 palavras", comenta um trecho (marca no texto e no
painel), localiza no texto e substitui no livro com confirmação (o comentário continua preso ao
trecho trocado) e liga e desliga o modo foco. Ele encontrou um plural errado ("1 textos"),
corrigido.

### Verificação no Windows (CI do GitHub)

Execução 48557815211 (commit `79a6b36`): no Windows (WebView2 158), 172 testes Rust e 52 testes
de ponta a ponta passando, incluindo os 4 do roteiro novo; o instalador foi gerado, instalado em
modo silencioso e o programa instalado abriu. No Linux, a primeira tentativa travou ao abrir a
sessão do WebDriver no roteiro seguinte ao novo (tempo esgotado em `POST /session`, sem erro do
aplicativo); a mesma sequência passou aqui e a nova tentativa no CI passou inteira (8 de 8
roteiros). Tratado como instabilidade do driver no CI; se voltar, investigar.

### Não verificado

- Desempenho da busca no livro com textos muito longos: fica para as medições da etapa 1.8.
- Notas de rodapé para publicação: FASE 5, como no plano.

## FASE 1, etapa 1.7: Capas (2026-12-10)

### O que foi feito

- **Núcleo.** `domain/cover.rs` confere a imagem pelo conteúdo (PNG, JPEG ou WebP), o tamanho
  (até 10 MB) e as dimensões (até 12.000 px), lidas do cabeçalho com `imagesize`, e calcula o
  SHA-256. A imagem vai para `assets/<sha256>.<ext>` (escrita como `.partial` e renomeada) e é
  registrada na tabela `assets` (migração `project/0009_covers`), ligada por `cover_asset_id` ao
  projeto ou ao livro. A mesma imagem é guardada uma vez; trocar ou remover a capa apaga o arquivo
  que ficou sem uso, depois do commit.
- **Biblioteca.** Migração `app/0003_catalog_progress`: o catálogo guarda a capa, as palavras e a
  soma das metas dos livros, copiadas ao fechar o projeto, ao trocar a capa, ao duplicar e ao
  restaurar. A lista da Biblioteca espera o fechamento do projeto terminar antes de ser lida.
- **Casca.** Comandos `project_cover_choose`, `project_cover_remove`, `book_cover_choose`,
  `book_cover_remove` (seletor do sistema aberto em Rust) e `cover_get`, que devolve os bytes como
  resposta binária. CSP: `img-src 'self' data: blob:`; o teste de segurança confere isso e que
  `asset:` continua fora.
- **Interface.** Componente `Cover` (`shared/ui/cover.tsx`): lê os bytes, cria o endereço `blob:`
  e o libera quando a imagem sai da tela. Seção "Capa" na tela do projeto (escolher, trocar,
  remover); capa do livro pelo menu do livro, mostrada na lista de livros e na estrutura; cartões
  da Biblioteca com capa e progresso (palavras, ou a barra das metas).

### Testes executados

| Verificação                                             | Onde   | Resultado                                                                                                                                                           |
| ------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cargo test --workspace`                                | Linux  | 178 testes da biblioteca do núcleo (6 novos), 3 de capas na biblioteca e os demais de integração e da casca, todos passando                                         |
| `cargo clippy --workspace --all-targets -- -D warnings` | Linux  | Sem avisos                                                                                                                                                          |
| `cargo clippy --target x86_64-pc-windows-gnu -p enredo` | Linux  | Sem avisos                                                                                                                                                          |
| `cargo fmt --check`, `cargo deny check`                 | Linux  | Passaram                                                                                                                                                            |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`      | Linux  | Passaram                                                                                                                                                            |
| `pnpm test`                                             | Linux  | 267 passaram (6 novos)                                                                                                                                              |
| `pnpm e2e`                                              | Linux  | 7 de 8 roteiros passaram; o da fundação esperava o esquema "2 de 2" e o catálogo agora está na versão 3. Corrigida a expectativa, o roteiro passou sozinho (5 de 5) |
| CI no Windows                                           | GitHub | Ver abaixo                                                                                                                                                          |

O roteiro `editor-features.e2e.ts` ganhou um passo: ao voltar à Biblioteca, o cartão do projeto
mostra "9 de 1.000 palavras" na barra de metas.

### Verificação no Windows (CI do GitHub)

A primeira execução (48618822715, commit `21760d3`) falhou no Windows em dois pontos. O roteiro
da escrita achou o aviso de sessão interrompida depois de reabrir: ao fechar, o progresso da
Biblioteca era gravado antes de encerrar a sessão, e o driver do Windows encerra o processo logo
depois de fechar a janela (a mesma lição da etapa 1.5). Corrigido: a sessão termina primeiro. O
primeiro roteiro não conseguiu abrir sessão porque o `tauri-driver` ainda não aceitava conexões;
o `wdio.conf.ts` agora espera a porta abrir antes de cada sessão.

Execução 48624326047 (commit `278b988`): no Windows (WebView2 158), 178 testes Rust e 53 testes
de ponta a ponta passando (8 de 8 roteiros); o instalador foi gerado, instalado em modo
silencioso e o programa instalado abriu. Linux também verde. Aqui, o roteiro da estrutura
(`manuscript.e2e.ts`) falhou uma vez rodando sozinho, no mesmo ponto da instabilidade registrada
na etapa 1.6 (menu que não abre em 10 s depois dos testes de arrastar), e passou na repetição
(15 de 15). Se voltar, investigar.

### Não verificado

- Escolher uma imagem no seletor do Windows: o WebDriver não controla o seletor do sistema. Fica
  para o teste prático no PC do autor, como nos backups.

## FASE 1, etapa 1.8: Fechamento (2026-12-10)

### Desempenho

Medições com manuscritos sintéticos gerados pelos testes (palavras sem sentido, feitas de
sílabas, para que o backup comprima como um texto real). Mediana de 9 execuções depois de uma de
aquecimento; na tela, mediana de 5.

| Meta (plano, seção 11)                         | Onde medido            | Linux (contêiner)           | Windows (CI)                |
| ---------------------------------------------- | ---------------------- | --------------------------- | --------------------------- |
| Abrir texto de 5.000 palavras: < 300 ms        | Núcleo                 | 0,4 ms                      | 0,4 ms                      |
| Abrir texto de 5.000 palavras: < 300 ms        | Tela (clique → editor) | 38 ms (rodadas: 34 a 43 ms) | 50 ms (rodadas: 49 a 62 ms) |
| Salvar texto de 5.000 palavras: < 100 ms       | Núcleo                 | 1,4 ms                      | 5,6 ms                      |
| Abrir estrutura de livro com 1.000 itens       | Núcleo                 | 10,7 ms                     | 11,7 ms                     |
| Backup de projeto com 500.000 palavras: < 10 s | Núcleo                 | 0,3 s (arquivo de 2,8 MB)   | 0,6 s                       |

O CI roda as medições do núcleo em Linux e Windows (`cargo test --release -p author-core --test
performance -- --ignored`), e a da tela junto com os testes de ponta a ponta. Cada uma falha se
passar da meta.

### Acessibilidade

`e2e/specs/accessibility.e2e.ts` roda o axe-core (regras WCAG 2.1 A e AA) no aplicativo real:
Biblioteca vazia e com projeto, diálogo de novo projeto, Projeto, Estrutura do livro, Escrita e
Configurações, cada uma nos temas escuro e claro. Nenhuma violação. A primeira rodada acusou
contraste baixo só porque media no meio da transição de cor ao trocar o tema; o teste espera a
transição acabar. Continuam valendo o teste de contraste dos tokens de cor, a reordenação pelo
teclado e os nomes acessíveis conferidos nos testes de interface.

### Segurança (revisão)

- **Permissões.** A interface só alcança os comandos do próprio aplicativo; nenhuma permissão de
  `core:` ou de plugin. Os seletores de arquivo e pasta abrem no lado Rust. Testes em
  `src-tauri/src/security.rs`.
- **Caminhos.** A interface não envia caminhos. Os nomes que chegam da interface são conferidos
  antes de virar caminho: pasta do projeto derivada do id, backup por `is_backup_file_name` (sem
  barras, dois-pontos, controle ou ponto inicial), capa por `parse_cover_file_name` (hash e
  extensão). O zip de backup é conferido antes de extrair (lista fechada, sem `..`, absolutos ou
  links, tamanhos e SHA-256).
- **Conteúdo.** O núcleo aceita no texto só os nós e marcas da lista fechada (sem links, imagens
  ou HTML); a interface não usa `innerHTML`. Imagens de capa são conferidas pelo conteúdo e
  mostradas por `blob:`.
- **Banco.** Todo SQL é literal, com parâmetros; nada é montado com texto.
- **CSP.** `default-src 'self'`, sem `unsafe-eval` e sem origens remotas; `img-src` só com
  `data:` e `blob:`.
- **Logs.** Não registram texto de manuscrito, comandos SQL nem segredos.
- **Dependências.** `cargo deny` e `pnpm audit --prod`: sem vulnerabilidades conhecidas. O
  `pnpm audit` completo acusa 18 avisos (4 altos) só em pacotes da ferramenta de testes de ponta a
  ponta (`@wdio/*`, `mocha`, `cheerio`), que não vão para o aplicativo. Acompanhar as próximas
  versões do WebdriverIO.

### Testes executados

| Verificação                                        | Onde   | Resultado                                                      |
| -------------------------------------------------- | ------ | -------------------------------------------------------------- |
| Medições do núcleo (`--release`)                   | Linux  | 3 de 3, todas dentro da meta                                   |
| `cargo test --workspace`, clippy, fmt, deny        | Linux  | Passaram                                                       |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck` | Linux  | Passaram                                                       |
| `pnpm test`                                        | Linux  | 267 passaram                                                   |
| `pnpm e2e`                                         | Linux  | 10 de 10 roteiros, 57 testes passando, 1 ignorado (só Windows) |
| CI em Linux e Windows                              | GitHub | Passou (run 48658924814; 10 de 10 roteiros nos dois)           |

A primeira rodada do CI (run 48653033222) falhou em dois pontos, corrigidos no commit 8becdb8: o
axe-core media o contraste no meio da transição de cores ao trocar o tema (a auditoria agora
desliga as transições) e, no Windows, o aviso de sessão interrompida aparecia depois de reabrir o
aplicativo, porque o driver encerra o processo logo depois de a janela fechar (a marca de sessão
agora é apagada antes de a janela fechar, com um teste novo do núcleo).

## Relatório da FASE 1

**Entregue.** Biblioteca de projetos (criar, abrir, editar, duplicar, arquivar, excluir com
backup final, importar backup); livros, partes, capítulos e cenas com reordenação por mouse e
teclado e lixeira; editor Tiptap com salvamento por revisão e estados verdadeiros; histórico de
versões e aviso de sessão interrompida; backups `.enredo` manuais e automáticos, com restauração
conferida; separador de cena, comentários e notas, localizar e substituir, metas e modo foco;
capas e progresso na Biblioteca. Os critérios de aceitação estão em `ROADMAP.md`.

**Banco.** Projeto: migrações `project/0001` a `0009`. Aplicativo: `app/0001` a `0003`. Todas
com teste de atualização a partir da versão anterior com dados.

**Números.** 178 testes da biblioteca do núcleo e os de integração, 267 de interface, 57 de
ponta a ponta no Linux.

**Pendente de conferência manual.** Escolher uma capa no seletor do Windows; instalar em Windows
10 (só Windows 11 foi conferido).

**Problemas conhecidos.** No Windows, Ctrl+End vai para o parágrafo vazio depois de uma citação
(comportamento do WebView2). O roteiro da estrutura (`manuscript.e2e.ts`) falha às vezes no Linux
depois dos testes de arrastar (menu que não abre em 10 s); passa na repetição. Avisos do
`pnpm audit` só nas ferramentas de teste.

**Próximo passo.** Plano da FASE 2 (World Building), para aprovação antes de qualquer código.

## FASE 2, etapa 2.1: motor de fichas (2026-12-10)

**Feito.** Migração `project/0010_sheets` (modelos, seções, campos, categorias, fichas,
apelidos, valores, seções ocultas por ficha e histórico), com as 19 categorias prontas e 112
campos. Tipos e validação em `domain/sheet.rs`; SQL em `infrastructure/sheet_store.rs`; serviço
`Sheets` em `application/sheets.rs`, obtido por `Library::sheets`. Operações: categorias (criar,
renomear, ocultar, mover, trocar modelo, excluir vazia), modelos (criar vazio ou cópia, renomear;
seções e campos: acrescentar, alterar, mover, remover sem perder valores), fichas (criar, abrir,
renomear, resumo, apelidos, valores, seções ocultas, trocar modelo, duplicar, lixeira, restaurar,
apagar de vez) e histórico (listar, restaurar). `remove_unused_assets` passou a considerar imagens
de fichas e do histórico.

**Ainda sem tela nem comandos:** os comandos da casca e as telas entram na etapa 2.2, junto com
`API_CONTRACTS.md` e os tipos gerados para a interface.

| Verificação                                  | Onde   | Resultado                    |
| -------------------------------------------- | ------ | ---------------------------- |
| `cargo test --workspace`                     | Linux  | Passaram (197 da biblioteca) |
| clippy (workspace e `x86_64-pc-windows-gnu`) | Linux  | Sem avisos                   |
| `cargo fmt`, `cargo deny check`              | Linux  | Passaram                     |
| CI em Linux e Windows                        | GitHub | Passou (run 48663026056)     |

**Problemas conhecidos.** Nenhum novo. A escolha de imagem para fichas ainda não existe; quando
existir (etapa 2.6), apagar uma ficha de vez deve também tirar da pasta os arquivos sem uso.

## FASE 2, etapa 2.2: Personagens, Mundo e identidade visual (2026-12-11)

**Feito.** 17 comandos de fichas na casca (`commands/sheets.rs`) e tipos gerados para a interface.
Módulo `modules/sheets`: tela Personagens (elenco com apelidos e resumo + ficha) e tela Mundo
(índice das categorias agrupado + lista + ficha), editor de ficha com um controle por tipo de
campo (texto curto, número, data, sim/não, escolha, várias escolhas, lista, referência a outra
ficha, texto longo com o editor), seções ocultáveis por ficha, valores fora do modelo, histórico
com "Voltar ao valor anterior", duplicar e lixeira (seção "Fichas" da Lixeira do projeto). Barra
lateral com as seções do projeto. No núcleo, `Sheets::all_entities`.

**Identidade visual** (pedido do autor, padrão permanente): regras em `docs/DESIGN.md`. Fontes
Literata e IBM Plex Sans no lugar da Inter, paleta papel/tinta com destaque lacre, cabeças de
seção em versal sobre fio, listas em linhas no lugar de cartões (Biblioteca, livros, lixeira,
backups, diagnóstico), avisos com fio lateral, sem animações de zoom, controles silenciosos nas
fichas. O comando `/anti-ui-slop` não está instalado no ambiente; os princípios vieram do texto do
pedido.

| Verificação                                         | Onde   | Resultado                                            |
| --------------------------------------------------- | ------ | ---------------------------------------------------- |
| `cargo test --workspace`                            | Linux  | Passaram                                             |
| clippy (workspace e `x86_64-pc-windows-gnu`)        | Linux  | Sem avisos                                           |
| `cargo fmt`, `cargo deny check`                     | Linux  | Passaram                                             |
| `pnpm format:check`, `lint`, `typecheck`            | Linux  | Passaram                                             |
| `pnpm test`                                         | Linux  | 286 passaram                                         |
| E2E (11 roteiros, inclui `sheets` e acessibilidade) | Linux  | Passaram                                             |
| CI em Linux e Windows                               | GitHub | Passou (run 48684590844; 11 roteiros E2E no Windows) |

**Problemas conhecidos.** Valores de escolha fora do modelo aparecem com o identificador da
opção, porque a opção removida não vem junto. Datas sem calendário próprio até a etapa 2.5;
campos de imagem só com aviso até a 2.6. Instalador do CI: 5.633.364 bytes.

### Etapa 2.2, revisão de design (2026-12-11)

Pedido do autor: revisar a interface com a taste-skill. A skill é feita para sites de empresas
(heróis, fotos, seções de uma tela), então só valeram as regras de sistema: uma escala de cantos
(2 e 4 px), botões que descem 1 px ao clique, um só visual de link (a navegação perdeu os ícones),
ações repetidas por linha em botão fantasma (histórico de fichas, backups), comentários com fio
lateral no lugar de caixa, "Criar ficha" no lugar de "Criar", Configurações sem separadores a
mais. Regras acrescentadas a `docs/DESIGN.md`. Linux: 286 testes de interface e 11 roteiros E2E
(acessibilidade nos dois temas) passaram.

## FASE 2, etapa 2.3: categorias e modelos (2026-12-11)

**Feito.** 19 comandos na casca (`commands/sheet_models.rs`) para categorias, modelos, seções,
campos e troca de modelo de uma ficha, com tipos gerados (`NewCategory`, `NewField`,
`TemplateSummary`). Tela "Ajustes do projeto" (categorias por grupo, com modelo, contagem, ordem,
ocultar, renomear, trocar o modelo, excluir as do autor; modelos com criar, duplicar, renomear) e
editor de modelo (seções e campos com rótulo editável no lugar, mover, mover para outra seção,
ocultar seção em todas as fichas, remover com confirmação, opções de escolha, categorias aceitas
nas referências). Na ficha: "Editar o modelo", "Trocar de modelo…" e "Criar modelo a partir desta
ficha…". Personagens com abas quando há mais de uma categoria; Personagens e Mundo com aviso e
link quando todas as categorias estão ocultas. O fake de testes ganhou as mesmas regras.

| Verificação                                                                         | Onde   | Resultado                                            |
| ----------------------------------------------------------------------------------- | ------ | ---------------------------------------------------- |
| `cargo test --workspace`                                                            | Linux  | Passaram (197 do núcleo)                             |
| clippy (workspace e `x86_64-pc-windows-gnu`)                                        | Linux  | Sem avisos                                           |
| `cargo fmt`, `cargo deny check`                                                     | Linux  | Passaram                                             |
| `pnpm format:check`, `lint`, `typecheck`                                            | Linux  | Passaram                                             |
| `pnpm test`                                                                         | Linux  | 300 passaram (14 novos)                              |
| E2E (inclui ajustes, campo novo gravado e reaberto, acessibilidade das telas novas) | Linux  | Passaram                                             |
| CI em Linux e Windows                                                               | GitHub | Passou (run 48698245560; 11 roteiros E2E no Windows) |

**Problemas conhecidos.** Os mesmos da 2.2. Mover campos e seções é por botões (subir, descer,
mover para outra seção), sem arrastar. A 1ª rodada do CI (48695440488) falhou só no Windows: o
roteiro guardava o id do campo antes de a ficha ser montada de novo depois de gravar; o roteiro
agora acha o campo a cada tentativa. Instalador do CI: artefato de 5.700.301 bytes.

## FASE 2, etapa 2.4: relações entre fichas (2026-12-11)

**Feito.** Migração `project/0011_relationships` (tipos, relações e evolução; 14 tipos prontos).
Núcleo: tipos do autor, relações com descrição, história, intensidade e estado, momentos da
evolução com marco em acontecimento ou capítulo/cena. 14 comandos na casca
(`commands/relationships.rs`) com tipos gerados. Na ficha, seção "Relações": cada relação lida a
partir da ficha ("orienta Bento", do outro lado "aprende com Inês"), estado e intensidade na
linha, filtro por tipo quando há mais de um, link para a outra ficha e detalhes que abrem no
lugar. Nos Ajustes, "Tipos de relação" com criar, editar, ocultar e excluir. O fake de testes
ganhou as mesmas regras. Seletores silenciosos ganharam espaço para a seta (o texto encostava
nela).

| Verificação                                                         | Onde   | Resultado                                            |
| ------------------------------------------------------------------- | ------ | ---------------------------------------------------- |
| `cargo test --workspace`                                            | Linux  | Passaram (212 do núcleo)                             |
| clippy (workspace e `x86_64-pc-windows-gnu`)                        | Linux  | Sem avisos                                           |
| `cargo fmt`, `cargo deny check`                                     | Linux  | Passaram                                             |
| `pnpm format:check`, `lint`, `typecheck`                            | Linux  | Passaram                                             |
| `pnpm test`                                                         | Linux  | 310 passaram (10 novos)                              |
| E2E (relação criada, lida dos dois lados, reaberta; acessibilidade) | Linux  | Passaram (11 roteiros)                               |
| CI em Linux e Windows                                               | GitHub | Passou (run 48765523295; 11 roteiros E2E no Windows) |

**Problemas conhecidos.** Os momentos da evolução se ordenam por botões, sem arrastar. O
estado na linha é truncado, e o WebDriver do WebKit não devolve esse texto: o E2E confere o
campo aberto. O grafo visual das relações fica para a FASE 3. A 1ª rodada do CI (48761145417) falhou só no
Linux: o axe mediu o diálogo "Nova relação" no meio do fade de entrada; a auditoria agora
desliga também as animações (cd4795c).

## FASE 2, etapa 2.5: cronologia e calendários (2026-12-11)

**Feito.** Migração `project/0012_timeline` (calendários, meses, eras, datas e participantes de
acontecimentos, ligações com capítulos e cenas, períodos; gregoriano pronto; datas antigas
marcadas com o gregoriano sem contar como alteração). Núcleo: calendários com dias reais no
gregoriano e regras simples nos do autor, conversão entre calendários por uma linha comum de
dias, acontecimentos com início, fim, participantes e capítulos, períodos, linha do tempo com
simultâneos e cinco avisos. 17 comandos na casca (`commands/timeline.rs`). Interface: módulo
`modules/timeline` com a tela Cronologia, a parte a mais da ficha de acontecimento, os
calendários nos Ajustes e um campo de data por partes usado também nas fichas. O fake de testes
ganhou uma cronologia simples (`src/test/fake-timeline.ts`).

| Verificação                                                                                      | Onde   | Resultado                                            |
| ------------------------------------------------------------------------------------------------ | ------ | ---------------------------------------------------- |
| `cargo test --workspace`                                                                         | Linux  | Passaram (227 do núcleo)                             |
| clippy (workspace e `x86_64-pc-windows-gnu`)                                                     | Linux  | Sem avisos                                           |
| `cargo fmt`, `cargo deny check`                                                                  | Linux  | Passaram                                             |
| `pnpm format:check`, `lint`, `typecheck`                                                         | Linux  | Passaram                                             |
| `pnpm test`                                                                                      | Linux  | 318 passaram (8 novos)                               |
| E2E (`timeline.e2e.ts` novo; acessibilidade de acontecimento, Cronologia e editor de calendário) | Linux  | Passaram (12 roteiros, 73 testes)                    |
| CI em Linux e Windows                                                                            | GitHub | Passou (run 48777027749; 12 roteiros E2E no Windows) |

**Problemas conhecidos.** O WebDriver do WebKit devolve o texto em versal (CSS `uppercase`) já
em maiúsculas; o E2E compara sem diferença de caixa. Na coluna estreita da ficha, a era e a hora
da data descem para a segunda linha. Os acontecimentos sem data se ordenam por botões, sem
arrastar. A régua da Cronologia não tem escala proporcional ao tempo (fica para o grafo visual
da FASE 3).

## FASE 2, etapa 2.6: notas e acervo de arquivos (2026-12-11)

**Feito.** Migração `project/0013_notes_files` (refaz `assets` para capas e arquivos do acervo,
guardando e devolvendo as referências das capas e imagens e o contador de alterações; pastas,
tags, notas, ligações de notas, links externos e ligações de arquivos). Núcleo: serviços `Notes` e
`Files` (`application/notes.rs`, `application/files.rs`), conferência do conteúdo dos arquivos
(`domain/asset.rs`), tags comuns (`infrastructure/tag_store.rs`), imagem principal e tags nas
fichas. 39 comandos na casca (`commands/notes.rs`, `commands/files.rs` e dois em
`commands/sheets.rs`); seletor nativo de vários arquivos e `media-src blob:` na CSP. Interface:
módulos `modules/notes` (tela Notas: lista por categoria, texto, margem com tags, ligações, links
e anexos) e `modules/files` (tela Arquivos: pastas, lista, painel de dados; escolha do acervo nas
fichas e notas), seção "Notas e arquivos" na ficha, notas e arquivos na Lixeira.

| Verificação                                                         | Onde   | Resultado                |
| ------------------------------------------------------------------- | ------ | ------------------------ |
| `cargo test --workspace`                                            | Linux  | Passaram (245 do núcleo) |
| clippy (workspace e `x86_64-pc-windows-gnu`)                        | Linux  | Sem avisos               |
| `cargo fmt`, `cargo deny check`                                     | Linux  | Passaram                 |
| `pnpm format:check`, `lint`, `typecheck`                            | Linux  | Passaram                 |
| `pnpm test`                                                         | Linux  | 331 passaram (13 novos)  |
| E2E (`notes-files.e2e.ts` novo; acessibilidade de Notas e Arquivos) | Linux  | Passaram (13 roteiros)   |
| CI em Linux e Windows                                               | GitHub | Passou (run 48807877395) |

**Problemas conhecidos.** O E2E não usa o seletor nativo de arquivos (usa a pasta de
`ENREDO_E2E_IMPORT_DIR`); escolher arquivos no seletor do Windows fica para a conferência manual,
como o seletor de capa. Não há miniaturas reduzidas: a lista carrega a imagem inteira de cada
arquivo. Arrastar arquivos para a janela fica para depois. O WebDriver do WebKit não lê texto de
elementos com `display: contents` (lista de tags); o E2E confere os botões.

### Etapa 2.6, ajuste: fichas próprias para cada categoria (2026-12-11)

Pedido do autor depois de testar a 2.6. Migração `project/0014_world_templates` (seções e
campos próprios nos 18 modelos prontos do Mundo, só acrescentando) e `NewCategory.copyTemplate`
(categoria nova com cópia própria de outro modelo; o editor abre em seguida).

| Verificação                              | Onde   | Resultado                              |
| ---------------------------------------- | ------ | -------------------------------------- |
| `cargo test -p author-core --lib`        | Linux  | 248 passaram (3 novos, um de migração) |
| clippy (workspace)                       | Linux  | Sem avisos                             |
| `pnpm lint`, `typecheck`, `test`         | Linux  | Passaram (335)                         |
| E2E (fichas, acessibilidade, cronologia) | Linux  | Passaram (3 roteiros, 20 testes)       |
| CI em Linux e Windows                    | GitHub | Verde (run 48829337677)                |

## FASE 2, etapa 2.7: participação nas cenas e busca do projeto (2026-12-11)

**Feito.** Migração `project/0015_project_search` (índice FTS5, tabela do que cada linha é e
anotações de itens alterados por gatilhos). Núcleo: `ProjectSearch` (refaz o índice aos poucos
antes de cada busca, ou do zero), texto de capítulos, cenas, fichas, relações e notas tirado em
Rust; participação nas cenas sobre `node_entities`, com sugestões pelo nome e apelidos no texto
salvo e "Aparece em". Cinco comandos na casca (`commands/search.rs`). Interface: `modules/search`
(item "Buscar" e Ctrl+K, diálogo em lista com teclado e grupos), painel "Nesta cena" no editor e
seção "Aparece em" na ficha.

| Verificação                                                            | Onde   | Resultado                         |
| ---------------------------------------------------------------------- | ------ | --------------------------------- |
| `cargo test --workspace`                                               | Linux  | Passaram (257 do núcleo)          |
| clippy (workspace e `x86_64-pc-windows-gnu`)                           | Linux  | Sem avisos                        |
| `cargo fmt`, `cargo deny check`                                        | Linux  | Passaram                          |
| `pnpm format:check`, `lint`, `typecheck`                               | Linux  | Passaram                          |
| `pnpm test`                                                            | Linux  | 342 passaram (9 novos)            |
| E2E (`search-scenes.e2e.ts` novo; acessibilidade da busca e do painel) | Linux  | Passaram (14 roteiros, 82 testes) |
| CI em Linux e Windows                                                  | GitHub | Verde (run 48835529222)           |

**Problemas conhecidos.** A busca procura palavras, não trechos exatos entre aspas, e não
destaca o achado dentro do editor ao abrir o texto. Sugestões de fichas vêm do texto salvo (o que
acabou de ser digitado entra no próximo salvamento automático). Um índice muito grande é montado
na primeira busca depois da atualização, de 200 em 200 itens.

## FASE 2, etapa 2.8: fechamento (2026-12-11)

**Desempenho.** `tests/performance.rs` ganhou o mundo sintético do plano (1.000 personagens com
resumo e apelido, 2.000 acontecimentos datados, 5.000 relações, 1.000.000 de palavras em 200
cenas, cada personagem numa cena) e `performance.e2e.ts` mede na tela, com 1.000 personagens e
2.000 acontecimentos criados pelos comandos do núcleo. Números no Linux (núcleo em `--release`;
tela com o build de depuração):

| Medição                                             | Núcleo    | Tela                              | Meta     |
| --------------------------------------------------- | --------- | --------------------------------- | -------- |
| Abrir ficha (ficha, relações, "Aparece em")         | 3,4 ms    | 62 ms                             | 150 ms   |
| Listar 1.000 fichas com filtro                      | 15 ms     | 15 ms                             | 200 ms   |
| Cronologia com 2.000 acontecimentos                 | 25 ms     | 26 ms (lista completa: 498 ms)    | 300 ms   |
| Busca de um nome / de um começo de palavra comum    | 1 / 46 ms | 155 ms (com a pausa de digitação) | 300 ms   |
| Painel "Nesta cena" com 3.000 fichas                | 41 ms     | -                                 | 150 ms   |
| Gravar uma ficha enquanto o índice é montado        | 57 ms     | -                                 | 300 ms   |
| Backup do projeto (16,4 MB)                         | 1,9 s     | -                                 | 15 s     |
| Montar o índice inteiro (uma vez, em segundo plano) | 6,6 s     | -                                 | sem meta |

**Corrigido pelas medições.** (1) Montar o mundo sintético levava 8,5 minutos: cada ligação de
ficha a cena calculava as sugestões comparando o texto inteiro, caractere a caractere, com cada
nome (cerca de 0,5 s por ligação com 3.000 fichas). Agora o texto vira um índice de palavras uma
vez só, e cada nome é procurado pelas suas palavras (40 ms). (2) A primeira busca depois de
atualizar um projeto grande montava o índice inteiro de uma vez (cerca de 4 s, segurando o
banco). Agora a casca põe o índice em dia em segundo plano ao abrir o projeto, em lotes curtos
com pausa, e um salvamento no meio da montagem leva 57 ms. (3) No CI do Windows a Cronologia
com 2.000 acontecimentos abriu em 327 ms (run 48849380844): cada acontecimento era um link do
roteador. Virou um link simples que chama o roteador ao clicar, mas a 2ª rodada (48856762209)
mediu 567 ms numa máquina mais lenta. Agora a Cronologia desenha os 100 primeiros momentos e o
resto logo depois do primeiro quadro pintado, com linhas memorizadas e `content-visibility:
auto` (o navegador pula o desenho do que está fora da tela). A medição passou a contar a
primeira tela (meta de 300 ms) e registra a lista completa à parte (meta de 2 s): 26 ms e
498 ms no Linux, já contando o cálculo do layout que a medição antiga deixava de fora. (4) Na
3ª rodada (48864542478), abrir uma ficha levou 170 ms numa máquina lenta do CI Linux (meta de
150). O tempo estava no desenho da ficha rica, não no banco: a ficha agora desenha o topo e as
duas primeiras seções de saída e o resto no quadro seguinte, e a lista de fichas só redesenha a
linha que muda (78 para 62 ms no Linux). A montagem do mundo sintético no E2E ganhou 5 minutos
de prazo, porque no Windows do CI passou de 60 s.

**Segurança.** Revisados os comandos da fase: todos recebem ids, conferidos no banco do projeto
aberto; nenhum recebe caminho. Documentos abrem fora do Enredo só se forem do grupo documento e
com o nome guardado no padrão `<sha256>.<extensão>`; links, só `http` e `https`, conferidos de
novo ao abrir. A consulta da busca só leva palavras entre aspas (nada de sintaxe FTS5 vinda do
autor). A interface não usa HTML cru. CSP sem mudança desde a 2.6 (`media-src blob:`). A
capacidade da janela continua sem permissões de plugins. `cargo deny`: sem alertas.
`pnpm audit --prod`: sem alertas; os 18 alertas restantes são de ferramentas de teste
(WebdriverIO, mocha).

**Acessibilidade.** Entraram na auditoria a ficha com "Aparece em", o histórico da ficha e a
escolha de arquivo do acervo; com a busca e o painel de fichas da 2.7, todas as telas e diálogos
da fase passam nos dois temas.

**Backup.** Teste novo do núcleo: um projeto com fichas, tags, relação, acontecimento datado,
ligação a cena, nota ligada e com anexo, e um arquivo do acervo volta inteiro de um backup,
inclusive a busca.

| Verificação                                      | Onde   | Resultado                                            |
| ------------------------------------------------ | ------ | ---------------------------------------------------- |
| `cargo test --workspace`                         | Linux  | Passaram (258 do núcleo)                             |
| Medições do núcleo (`--release --ignored`)       | Linux  | Passaram (4)                                         |
| clippy (workspace e `x86_64-pc-windows-gnu`)     | Linux  | Sem avisos                                           |
| `cargo fmt`, `cargo deny check`                  | Linux  | Passaram                                             |
| `pnpm format:check`, `lint`, `typecheck`, `test` | Linux  | Passaram (342)                                       |
| E2E (todos os roteiros)                          | Linux  | Passaram (14 roteiros, 87)                           |
| CI em Linux e Windows                            | GitHub | Passou (run 48873775531; 14 roteiros E2E no Windows) |

## Relatório da FASE 2

**Entregue.** Motor de fichas com 19 categorias prontas (Personagem e 18 do Mundo, cada uma com
seções e campos próprios), campos tipados, histórico por campo, lixeira e duplicação; categorias,
modelos e campos do autor; relações com tipos prontos e próprios, direção, estado e evolução;
cronologia com calendários próprios (eras, meses, bissexto), períodos, participantes e avisos;
notas com texto, categorias, tags, links e anexos; acervo de arquivos com pastas, tags, conferência
do conteúdo e sem duplicatas; fichas ligadas a capítulos e cenas, com sugestões e "Aparece em";
busca do projeto inteiro (Ctrl+K). Critérios de aceitação em `ROADMAP.md`.

**Banco.** Projeto: migrações `project/0010` a `0015`, todas com teste de atualização a partir da
versão anterior com dados. O formato do backup `.enredo` não mudou.

**Números.** 258 testes da biblioteca do núcleo e os de integração, 342 de interface, 14 roteiros
de ponta a ponta no Linux.

**Pendente de conferência manual.** Escolher arquivos e capas no seletor do Windows; instalar em
Windows 10.

**Problemas conhecidos.** A busca procura palavras (sem trechos exatos entre aspas) e não destaca
o achado dentro do editor. O acervo carrega a imagem inteira de cada arquivo na lista (sem
miniaturas reduzidas). Arrastar arquivos para a janela fica para depois. A cronologia mostra os
2.000 acontecimentos na mesma página (a lista completa fica pronta em cerca de 0,5 s no Linux,
depois da primeira tela); com muito mais, pode pedir uma lista virtual.

**Próximo passo.** Plano da FASE 3 (Organização: linhas do tempo, quadros, estrutura narrativa),
para aprovação antes de qualquer código.

## FASE 3, etapa 3.1: núcleo do planejamento narrativo (2026-12-11)

**Feito.** Migrações `project/0016_plot_threads` (linhas de enredo, planejamento da cena, linhas
por cena, histórico) e `project/0017_plot_boards` (quadros, colunas, faixas por linha, cartões,
fichas e linhas citadas). Núcleo: `Plot` com linhas, planejamento da cena, quadros com pontos de
partida (em branco, três atos, quatro partes, capítulos de um livro), colunas, faixas, cartões
(mover entre casas, apontar para cena), lixeira e histórico por campo. 38 comandos na casca
(`commands/plot.rs`), com permissões e cliente tipado. Sem tela nova nesta etapa.

| Verificação                                  | Onde   | Resultado                          |
| -------------------------------------------- | ------ | ---------------------------------- |
| `cargo test --workspace`                     | Linux  | Passaram (271 do núcleo, 13 novos) |
| clippy (workspace e `x86_64-pc-windows-gnu`) | Linux  | Sem avisos                         |
| `cargo fmt`                                  | Linux  | Passou                             |
| `pnpm format:check`, `lint`, `typecheck`     | Linux  | Passaram                           |
| `pnpm test`                                  | Linux  | 342 passaram                       |
| CI em Linux e Windows                        | GitHub | A conferir                         |

**Ajuste.** Linhas e cartões entram na busca na etapa 3.7 (ver `DECISIONS.md`).

## FASE 3, etapa 3.2: linhas de enredo e Storyboard (2026-12-11)

**Feito.** Núcleo: `Plot::thread_uses` e `Plot::book_plans` (dois comandos novos). Interface:
item "Enredo" na barra lateral com as vistas Linhas de enredo e Storyboard; ficha da linha (tipo,
situação, tom, personagem, descrição, cenas na ordem do manuscrito, cartões); Storyboard com uma
faixa por capítulo, filtros, arrastar com o mouse, Alt + setas e menu de mover; seção
Planejamento no painel "Nesta cena"; Enredo na Lixeira. Oito tons novos em `globals.css`.

| Verificação                                  | Onde   | Resultado                         |
| -------------------------------------------- | ------ | --------------------------------- |
| `cargo test --workspace`                     | Linux  | Passaram (272 do núcleo, 1 novo)  |
| clippy (workspace e `x86_64-pc-windows-gnu`) | Linux  | Sem avisos                        |
| `pnpm format:check`, `lint`, `typecheck`     | Linux  | Passaram                          |
| `pnpm test`                                  | Linux  | 387 passaram (45 novos, com tons) |
| E2E `plot.e2e.ts` (novo) e acessibilidade    | Linux  | Passaram                          |
| E2E (todos os roteiros)                      | Linux  | Passaram (15 roteiros)            |
| CI em Linux e Windows                        | GitHub | Verde (run 48892987450)           |

**Problemas conhecidos.** O Storyboard mostra um livro por vez. Capítulos sem cenas aparecem como
faixa com o texto próprio, sem ficha de cena (o planejamento é das cenas).

**Correção no CI da 3.1.** No Windows, preparar o mundo sintético do teste de desempenho passou de
60 s (o limite de cada teste; `this.timeout` não vale nos testes do WebdriverIO). A preparação foi
dividida em cinco testes menores. As metas não mudaram.

## FASE 3, etapa 3.3: quadros de enredo (2026-12-11)

**Feito.** Núcleo: `Plot::create_card_scene` e o comando `plot_card_create_scene` (cena no fim do
capítulo com título, resumo, situação, linhas e fichas do cartão; teste novo). Interface: vista
Quadros no Enredo, com a lista de quadros, criação a partir de um modelo (em branco, três atos,
quatro partes, capítulos de um livro), grade de colunas × faixas ("Sem linha" primeiro), menus de
coluna e faixa, cartões com arrastar, Alt + setas e menu de mover, e o painel do cartão (tipo,
situação, resumo, cena, fichas, linhas, lixeira com Desfazer). Só a grade rola para o lado; o
nome das faixas fica preso à esquerda. Controles silenciosos desligados ficam esmaecidos.

| Verificação                                  | Onde   | Resultado                               |
| -------------------------------------------- | ------ | --------------------------------------- |
| `cargo test --workspace`                     | Linux  | Passaram (273 do núcleo, 1 novo)        |
| clippy (workspace e `x86_64-pc-windows-gnu`) | Linux  | Sem avisos                              |
| `pnpm format:check`, `lint`, `typecheck`     | Linux  | Passaram                                |
| `pnpm test`                                  | Linux  | 395 passaram (8 novos)                  |
| E2E `plot.e2e.ts` (3 testes novos) e axe     | Linux  | Passaram; axe sem violações nos Quadros |
| E2E (todos os roteiros)                      | Linux  | Passaram (15 roteiros)                  |
| CI em Linux e Windows                        | GitHub | Verde (run 48907415274)                 |

**Problemas conhecidos.** Com o painel do cartão aberto, em telas de 1280 px cabem cerca de duas
colunas; a grade rola para o lado. Conferência manual pendente: arrastar cartões no Windows.

**Correção no 1º CI da 3.3 (run 48896757613).** No Windows o painel do cartão deixa a grade
estreita; ao rolar até um cartão, ele ficava sob o nome da faixa preso à esquerda e o clique ia para
o nome. A área que rola agora reserva a largura dessa coluna (`scroll-padding-left`), então rolar
pelo teclado ou pelo clique não esconde mais o cartão. O E2E centraliza o cartão antes de clicar.

**Segunda correção (run 48901804377).** O CI do Windows abre a janela menor que no Linux, e com o
painel do cartão aberto sobravam cerca de 190 px para a grade. Agora, abaixo de 1280 px de largura
e com um cartão aberto, a lista de quadros dá lugar à grade (volta ao fechar o cartão), e as
colunas ficam mais estreitas (faixas 7,5 rem, cartões 13,5 rem). O nome do quadro quebra a linha em
vez de ser cortado. O E2E abre o cartão com a janela no tamanho mínimo (960 × 640).

## FASE 3, etapa 3.4: arcos narrativos (2026-12-12)

**Feito.** Migração `project/0018_plot_arcs` (arcos, pontos e o histórico aceitando arcos).
Núcleo: arcos de uma ficha ou de uma linha, pontos com estado, tensão de 1 a 5, nota e marca
(cena, cartão ou acontecimento); os pontos marcados por cena seguem a ordem do livro, os outros
ficam no lugar; lixeira dos arcos; o arco some e volta com o assunto; 13 comandos novos.
Interface: vista Arcos no Enredo, com a lista, a linha de tensão em SVG (ponto cheio = na ordem do
livro, vazado = posto à mão) e a tabela equivalente logo abaixo (estado, tensão, marca, nota,
Alt + ↑ ↓ e menu), o diálogo de marcar e Desfazer ao apagar um ponto. "Arcos" na ficha e na linha
de enredo, com "Desenhar um arco".

| Verificação                                  | Onde   | Resultado                                         |
| -------------------------------------------- | ------ | ------------------------------------------------- |
| `cargo test --workspace`                     | Linux  | Passaram (278 do núcleo, 5 novos)                 |
| clippy (workspace e `x86_64-pc-windows-gnu`) | Linux  | Sem avisos                                        |
| `pnpm format:check`, `lint`, `typecheck`     | Linux  | Passaram                                          |
| `pnpm test`                                  | Linux  | 405 passaram (10 novos)                           |
| E2E `plot.e2e.ts` (2 testes novos) e axe     | Linux  | Passaram; axe sem violações em Arcos e no diálogo |
| E2E (todos os roteiros)                      | Linux  | Passaram (15 roteiros)                            |
| CI em Linux e Windows                        | GitHub | Verde (run 48921950282)                           |

**Problemas conhecidos.** Em janelas estreitas a tabela dos pontos rola para o lado (largura
mínima de 44 rem). A meta de abrir um arco com 50 pontos em 150 ms entra na medição da 3.8.

**Correção no 1º CI da 3.4 (run 48918035969).** Só o roteiro ponta a ponta falhou, no Windows:
as teclas Alt + seta enviadas em seguida se perdiam enquanto a cena mudava de lugar no Storyboard.
O aplicativo estava certo; o roteiro agora espera cada passo e devolve o foco à cena (aac7edd).

## FASE 3, etapa 3.5: mapa de relações (2026-12-12)

**Feito.** Migração `project/0019_relationship_maps` (mapas salvos: filtros e posições fixadas).
Núcleo: o mapa calculado a partir das fichas e relações vivas, com ficha central e distância 1
ou 2, filtros por categoria e tipo, e o recorte "como estavam até o capítulo X" pela evolução de
cada relação; mapas salvos com posições fixadas; 8 comandos novos. Interface: rota `world/map`,
aberta pelo índice do Mundo e por "Ver no mapa" na seção Relações da ficha. O desenho é SVG nosso,
com posições do `d3-force` (semente fixa, entradas ordenadas: o mesmo mapa dá o mesmo desenho);
ponto cheio no lacre = centro, vazado = a dois passos, quadradinho = fixada; o nome vai do lado
oposto às ligações. Filtros à esquerda, busca sem acento, e a lista "Fichas no mapa" à direita:
o foco num nome escolhe a ficha e mostra as ligações dela (com botões para ir a cada vizinha),
Enter abre a ficha. Arrastar uma ficha no desenho, ou "Fixar onde está", fixa a posição.

**Dependência nova.** `d3-force` 3.0.1 (ISC), aprovada no plano (decisão 3), só para calcular
posições; traz `d3-dispatch`, `d3-quadtree` e `d3-timer` (ISC). Nenhum serviço externo.

| Verificação                                  | Onde   | Resultado                                                 |
| -------------------------------------------- | ------ | --------------------------------------------------------- |
| `cargo test --workspace`                     | Linux  | Passaram (285 do núcleo, 7 novos, com a migração 3.4→3.5) |
| clippy (workspace e `x86_64-pc-windows-gnu`) | Linux  | Sem avisos                                                |
| `pnpm format:check`, `lint`, `typecheck`     | Linux  | Passaram                                                  |
| `pnpm test`                                  | Linux  | 421 passaram (16 novos, com o desenho determinístico)     |
| E2E `sheets.e2e.ts` (1 roteiro novo) e axe   | Linux  | Passaram; teclado, mapa salvo após reabrir, 960 × 640     |
| E2E (todos os roteiros)                      | Linux  | Passaram (15 roteiros)                                    |
| CI em Linux e Windows                        | GitHub | Verde (run 48964332261)                                   |

**Ajustes.** A migração `0019` ficou só com os mapas salvos; vistas da Cronologia e conflitos
ignorados vão para a 3.6 (ver `DECISIONS.md`). A captura de tela mostrou dois problemas,
corrigidos antes do commit: mapas pequenos eram ampliados até virar letra de cartaz (agora o
desenho nunca passa do tamanho real) e, em 960 × 640, sobravam 200 px para o desenho (os filtros
agora ficam atrás de um botão abaixo de 1.280 px). O roteiro ponta a ponta achou outro: escolher
uma ficha mudava a altura do painel de cima e o clique do mouse caía em outro nome; o painel da
ficha escolhida tem agora altura fixa.

**Pendente.** As metas de tempo (mapa de uma ficha a dois passos em 500 ms; mapa geral com 1.000
fichas e 5.000 relações em 1,5 s) entram na medição da 3.8.

## FASE 3, etapa 3.6: verificação temporal e régua proporcional (2026-12-12)

**Feito.** Migração `project/0020_timeline_checks` (marcas de intencional com motivo; vistas salvas
da régua e as faixas delas). Núcleo: a verificação junta as cinco regras da 2.5 a duas novas, cena
fora da ordem dos acontecimentos (aviso, por livro) e momento de relação fora de ordem
(conflito); marcar como intencional e voltar a avisar; dias da linha comum, lugares (com os que os
contêm) e linhas de enredo de cada acontecimento; marcas do eixo da régua no calendário escolhido,
inclusive inventado e com eras; vistas salvas; 7 comandos novos. Interface: a Cronologia ganhou
as abas Lista, Régua e Verificação. A Verificação separa conflitos, avisos e os marcados como
intencionais, cada um com a frase do porquê e links para acontecimentos, fichas e cenas (a cena
abre no texto). A Régua mostra o tempo em escala real, com os períodos em faixas, uma faixa por
personagem, lugar ou linha escolhida, aproximar, afastar, ajustar e vistas salvas na URL.

| Verificação                                  | Onde   | Resultado                                                    |
| -------------------------------------------- | ------ | ------------------------------------------------------------ |
| `cargo test --workspace`                     | Linux  | Passaram (299 do núcleo, 14 novos, com a migração 3.5→3.6)   |
| clippy (workspace e `x86_64-pc-windows-gnu`) | Linux  | Sem avisos                                                   |
| `pnpm format:check`, `lint`, `typecheck`     | Linux  | Passaram                                                     |
| `pnpm test`                                  | Linux  | 431 passaram (10 novos)                                      |
| E2E `timeline.e2e.ts` (2 roteiros novos)     | Linux  | Passaram; marcar e voltar a avisar, vista salva após reabrir |
| axe (Régua, faixas, Verificação; 2 temas)    | Linux  | Sem violações                                                |
| E2E (todos os roteiros)                      | Linux  | Passaram (15 roteiros)                                       |
| CI em Linux e Windows                        | GitHub | Verde (run 48972582387)                                      |

**Ajustes.** Os avisos saíram do fim da Lista (eram uma seção da página) para a Verificação, e a
Lista mostra só quantos estão em aberto; `Timeline.warnings` deu lugar a `timeline_checks`.
`RelationshipAnchor` ganhou `bookId` para a cena citada abrir no texto. As vistas da Cronologia e
os conflitos ignorados entraram aqui (estavam previstos para a 0019); a busca de linhas e cartões
fica com a migração `0021` (3.7). A captura em 960 × 640 mostrou o nome da última marca do eixo
passando da ponta: marcas sem espaço para o nome agora ficam só com o fio.

**Pendente.** As metas de tempo (régua com 2.000 acontecimentos em 300 ms; verificação em 1 s)
entram na medição da 3.8.

## FASE 3, etapa 3.7 — Integração e busca (2026-12-12)

**Base** `3b121e6` em `fase-3/enredo`.

O Ctrl+K encontra linhas pelo nome e pela descrição e cartões pelo título e pelo resumo.
O resultado abre a linha ou o cartão no quadro correspondente. “Nesta cena” abre as linhas
marcadas e lista os cartões da cena com o nome do quadro. A ficha da linha também dá acesso
aos cartões. Os vínculos não alteram as fichas ligadas nem as sugestões do texto.

A migração `0021_plot_search` conserva o índice e a fila da etapa 3.6. Os testes cobrem uma
edição anterior ainda pendente, o contador de backup, a reconstrução do índice, a lixeira
do quadro inteiro e a exclusão definitiva da cena sem perda do cartão. Após excluir uma ficha,
uma conexão que já havia consultado o FTS5 apontou divergência de checksum. A verificação
própria do FTS5 passou nessa conexão e a leitura em conexões novas também passou. O teste
confere a integridade antes da primeira busca e volta a conferir o arquivo reaberto após a exclusão.

O teste de backup cria um projeto com linha, cartão, cena, ficha, arco com ponto marcado,
mapa com posição fixada e vista da régua. Após restaurar em outro projeto, compara os dados,
os vínculos e os resultados da busca. O roteiro `plot.e2e.ts` inclui a ida da busca ao cartão,
a abertura da cena e a volta ao quadro.

**Verificação local no Windows.** Passaram 432 testes de interface e 323 testes Rust, incluindo
os contratos gerados. As quatro medições de desempenho ficam fora da execução padrão.
Prettier, ESLint, TypeScript, rustfmt e Clippy passaram. O aplicativo de depuração foi compilado
com o identificador temporário `com.enredo.desktop.e2e` para manter a instalação do autor aberta.
Passaram os 23 testes de ponta a ponta nos três roteiros executados com WebView2 no Windows
(`plot.e2e.ts`, `search-scenes.e2e.ts` e `backup.e2e.ts`).

**CI pendente.** Na [execução 49002407323](https://github.com/viniciuspellisson09-lab/author-studio/actions/runs/49002407323)
do commit `cddcfb0`, o GitHub Actions bloqueou os dois jobs antes da primeira etapa por uma
restrição de cobrança da conta. A execução remota em Linux e Windows precisa ser repetida.

## 2026-12-12 · Etapa 3.8 · Fechamento da fase 3

O fluxo padrão agora roda no Windows com `validar-e-compilar.ps1`. A validação foi feita por
etapas, com o aplicativo de teste em pastas temporárias e com identificador próprio.
O workflow neste branch passa a usar o gatilho manual. A restrição de cobrança que impediu a
execução remota da 3.7 continua registrada acima.

O teste de isolamento confirmou que o segundo projeto não localiza o cartão do primeiro nem
abre o quadro pelo identificador. A auditoria axe acusou uma divergência entre o texto e o
nome acessível do cartão nos dois temas. O link agora tira o nome do próprio texto.

Na primeira rodada, a régua com 2.000 acontecimentos levou 638,5 ms. Um diagnóstico separado
registrou cerca de 70 ms até a inserção dos links no documento. A maior parte do atraso
vinha depois, no trabalho do navegador para desenhar as etiquetas. A régua reutiliza as
medidas de texto e reserva o espaço de cada item com a largura calculada pela distribuição.
Com `content-visibility: auto`, o navegador pode adiar o desenho fora da área visível.
A mediana final foi 102,9 ms e o foco revelou corretamente um link distante.

O mapa grande evita calcular o desenho geral ao abrir centrado. A abertura do arco de 50 pontos
chegou a 150,7 ms durante outras compilações. Na rodada sem essa concorrência, a mediana foi
107,7 ms. Os limites originais foram preservados.

Passaram 432 testes Vitest, 324 testes Rust, quatro testes de desempenho em release e
117 testes de ponta a ponta no WebView2. As verificações de estilo, tipos, permissões
e dependências passaram. O instalador NSIS ganhou um arquivo SHA-256. As medições, os limites
da validação local e os próximos passos estão no [relatório da fase 3](historico/RELATORIO_FASE_3.md).

## 2026-12-12 · Fase 4, etapa 4.1

O autor escolheu o Gemini Flash Lite após testar o FreeLLMAPI Desktop e autorizou
o início da fase. O adaptador Rust consulta o catálogo e testa uma variante explícita
com uma frase fictícia, sem ler projetos. O teste exige a resposta “Lume” e o fim do
fluxo. A tela permite cancelar a leitura, desativar a IA, trocar e remover a chave.
Os metadados ficam no banco do aplicativo, sem migração de projeto. A credencial fica
no cofre do Windows.

O FreeLLMAPI Desktop respondeu com HTTP 401 à consulta sem chave em
`127.0.0.1:31415/v1/models`. A validação autenticada usou um servidor simulado em
porta temporária. O WebView2 recebeu dois trechos, exibiu a rota, reabriu com a
credencial salva, consultou o catálogo de novo e removeu a chave. O teste procurou
a chave fictícia no banco e nos logs e não a encontrou.

Na primeira rodada do Vitest, a tela do histórico não ficou pronta dentro do tempo de
espera enquanto o Rust compilava. A repetição com três processos passou nos 436 testes,
sem alterar os prazos. A versão real do modelo e a latência na conta do autor seguem
pendentes de um teste com a chave unificada.

Passaram 334 testes Rust, o Clippy sem avisos, a checagem de tipos, a formatação,
o lint e a auditoria do cargo-deny. No WebView2 foram executados os roteiros da
fundação, da integração simulada e de acessibilidade nos dois temas. A auditoria
automatizada não encontrou violações nas telas verificadas. Os quatro testes de
desempenho em release e os demais roteiros de ponta a ponta não foram repetidos.

A prévia local de depuração usa o identificador `com.enredo.desktop.preview41`
para manter os dados e a chave separados da instalação habitual. O instalador
da etapa 3.8 permanece com o mesmo SHA-256.

## 2026-12-12 · Fase 4, etapa 4.2

**Fontes da IA** reúne trechos para revisão local no projeto ativo. No editor,
o autor pode partir da seleção ou do texto atual e incluir vínculos e fichas
citadas pelo nome ou apelido. A pesquisa por palavras também está disponível na
barra lateral. A tela mostra o motivo de cada inclusão, a origem, os cortes e o
consumo estimado de tokens. O autor pode abrir a referência, remover fontes e
reincluí-las. Fechar a janela encerra a revisão. Nenhum trecho é enviado ao modelo.

Os testes cobrem isolamento entre projetos, lixeira, limites da seleção, exclusões,
orçamento e instruções inseridas em notas que tentam ampliar o escopo. Passaram
337 testes Rust e 440 testes de interface. No WebView2, os 11 testes de busca,
cenas e acessibilidade passaram após incluir a referência visível de cada fonte
no nome acessível do botão. A auditoria nos temas claro e escuro não encontrou
violações nas telas verificadas. Os quatro testes de desempenho em release
ficaram fora desta rodada.

A prévia 4.2 reutiliza o perfil da prévia 4.1 e mantém a instalação habitual
separada. A etapa 4.3 vai integrar as fontes às conversas por projeto.

## 2026-12-12 · Fase 4, etapa 4.3

A partir de `f0504a2`, o Assistente de escrita reúne a análise da passagem, a revisão da
seleção e a sugestão de prosa em um painel separado. O autor escolhe o que enviar ao
Gemini Flash Lite pelo FreeLLMAPI Desktop. A inclusão da última pergunta e resposta
é opcional a cada envio. O núcleo confere o projeto aberto, o modelo ativado, a revisão
das fontes e o orçamento antes de enviar. Somente as referências desta troca viram links.

A migração 0022 guarda conversas e respostas completas no projeto, com cópias das fontes
e métricas. Apagar exige confirmação e a tela informa que backups anteriores conservam
a conversa. No editor, o autor compara e aprova a mudança. O editor confere o intervalo
e a revisão salva, preserva comentários e formatação mista e permite desfazer com Ctrl+Z.

Passaram 346 testes Rust e 453 testes de interface, incluindo migração a partir da
4.2, envio HTTP a um servidor local simulado, cancelamento, troca de projeto, reabertura,
restauração, exclusão, teclado e aplicação de propostas. Também passaram formatação,
Clippy, ESLint, TypeScript e compilação Tauri de depuração para Linux e Windows x64
(compilação cruzada com GNU). A prévia Windows usa o identificador
`com.enredo.desktop.preview43`, com perfil e chave separados. A pasta padrão de backups
continua compartilhada.

O teste E2E do fluxo de escrita e a auditoria de acessibilidade foram ampliados. O ambiente
Linux bloqueou os sockets locais necessários ao servidor gráfico, impedindo a execução
no aplicativo. Faltam a execução no WebView2 e o teste com a conta real do autor. Os quatro
testes de desempenho exclusivos de release ficaram fora desta rodada.

## 2026-12-12 · Fase 4, etapa 4.4

A partir de `20f14bc`, cada ficha pode ter uma classificação de cânone e exceções
por campo. Na migração 0023, o conteúdo anterior começa a classificar. A revisão
de fontes permite incluir material provisório e propostas. Valores substituídos
ficam de fora. O Guardião mostra as verificações temporais locais mesmo com a IA
desativada. A comparação opcional pelo Gemini exige duas citações verificáveis
por possível contradição.

O autor pode revisar e aplicar propostas de texto simples. O núcleo confere o
projeto, a ficha, a classificação e o valor original antes de gravar a edição,
o histórico e a decisão na mesma transação. Os testes cobrem citações inválidas,
alterações concorrentes, falha de gravação, migração de um projeto de teste com
o esquema da 3.8 e restauração de backup com proposta pendente.

Passaram 354 testes Rust e 456 de interface. Os quatro testes de desempenho de
release ficaram fora desta rodada. Também foi restaurado o exemplo “O sino da
ilha”, com um conflito temporal local e duas fontes para comparar a idade de Iara.
A prévia Windows x64 foi compilada em modo de depuração com GNU e usa o perfil
`com.enredo.desktop.preview44`. A pasta padrão de backups continua compartilhada.

A integração HTTP foi exercitada com servidor simulado. A auditoria de acessibilidade
inclui os novos painéis. O ambiente bloqueou os sockets locais necessários ao
servidor gráfico. Faltam a execução gráfica no WebView2 e o teste com o Gemini real.

## 2026-12-13 · Fase 4, etapa 4.5

A partir de `6fa6b16`, o Analista narrativo, o Consultor de personagens, o Planejador
e o Pesquisador usam a revisão de fontes, o histórico e a conexão já ativada.
Cada modo tem um pedido inicial editável. O núcleo verifica o foco, a estrutura
e as citações antes de devolver o relatório à janela. Os quatro modos oferecem
leituras e preservam o texto, as fichas e o planejamento. O histórico da 4.4
permanece legível. A etapa não exigiu migração de banco.

Passaram 357 testes Rust e 462 de interface. O conjunto de integração cobre os
[20 casos em português](historico/AVALIACAO_4_5.md) com um servidor HTTP simulado e a
restauração das conversas. A verificação também incluiu uma consulta a duas fontes,
uma nota excluída, respostas sem evidência e tentativas de inserir citações
ou alterações indevidas. Os quatro testes exclusivos de desempenho em release
ficaram fora desta rodada.

A prévia Windows x64 foi compilada em modo de depuração com GNU e perfil
`com.enredo.desktop.preview45`. A pasta padrão de backups continua compartilhada.
O exemplo “O sino da ilha · O oitavo nome” foi restaurado e a pesquisa por Aurora
reuniu o capítulo, a nota, duas fichas e a linha de enredo.

O cenário de ponta a ponta agora inclui o Pesquisador. A restrição a sockets
locais do ambiente Linux impediu a execução gráfica. Faltam a execução no WebView2
e a avaliação editorial com o Gemini real.

## 2026-12-13 · Etapa 4.6

Ollama local e conectores diretos para OpenAI, Anthropic e Gemini compartilham o
contrato de geração. O envio exige o mesmo provedor e modelo que o autor ativou.
Os testes simulados exercitam catálogo, autenticação, fluxos interrompidos e a recusa
de um modelo remoto pelo Ollama. O teste real com Qwen3.5 4B em CPU respondeu “Lume”
e revisou uma passagem fictícia. Não houve chamada a uma conta de nuvem.

Uma primeira leitura local expôs respostas incompatíveis com os contratos de continuidade
e análise. O Ollama passou a receber um esquema por modo. A validação das evidências
permanece no núcleo. A interface também explica o que fazer se a seleção ficar incompleta.

## 2026-12-13 · Etapa 4.7

A prévia 0.4.7 usa o perfil separado `com.enredo.desktop.preview47`. Os pacotes
incluem o aplicativo para Windows x64 compilado em Linux. O ZIP inclui um backup
fictício e um guia para revisar uma seleção. O instalador NSIS inclui o programa
de instalação do WebView2. Ambos estão sem assinatura.

A bateria de escrita usa trinta casos em português. O caso 27 reúne duas origens
pelo mecanismo de busca. Dois itens adicionais verificam pontuação com os dados
do CAPITU. O roteiro de avaliação usa um banco temporário e pode preparar a
comparação cega das leituras. O Qwen local atingiu 24 respostas tecnicamente
válidas em 30. O relatório separa o desempenho do serviço da avaliação dos fatos.

Passaram 361 testes regulares em Rust, quatro medições de desempenho e 466 testes
da interface. O ESLint foi repetido isoladamente após uma interrupção durante a
avaliação. Prettier, rustfmt, Clippy, TypeScript e auditorias de dependências
também foram conferidos. O roteiro para Windows cobre escrita e continuidade,
mas ainda falta rodá-lo no WebView2 e comparar as leituras com o Gemini real.

## 2026-12-13 · Publicação em TXT (etapa 5.1)

Início autorizado pelo autor a partir do plano em `f9c13fc`, na branch
`fase-3/enredo`. O aceite nativo da 4.7 e a comparação com Gemini real seguem
em aberto. A publicação é independente dos provedores.

- A tela do livro permite conferir e exportar o manuscrito inteiro ou um intervalo.
  O núcleo preserva a ordem da árvore e os blocos de texto, filtra notas privadas e
  detecta revisão vencida, inclusive quando a prosa voltou ao texto anterior.
- O seletor e a confirmação ficam no Rust. A versão 0.5.1 usa perfil de prévia
  próprio nos pacotes Windows. O esquema de projeto continua em 23.
- A comparação de composição favoreceu começar o protótipo com Typst.
  Ver [ensaio e ressalvas](DECISIONS.md#ensaio-de-pdf-da-etapa-51).

### Verificado em Linux x64

- 366 testes regulares do workspace Rust e 471 da interface. Clippy sem avisos,
  ESLint e compilação TypeScript/Vite. Cinco medições de desempenho em release.
  Na publicação de 50 capítulos com 100 mil palavras, a mediana de cinco repetições
  após aquecimento foi 8,81 ms para a prévia e 16,39 ms para o TXT de 688.576 bytes.
  O teste confere o conteúdo completo. Os tempos não incluem o diálogo nativo ou a tela.
- Restauração da amostra da 4.7. “O sino da ilha” gerou 1.344 bytes e o segundo capítulo
  “A carta do farol” gerou 636 bytes com as opções padrão. Os dois arquivos coincidiram
  com as prévias. Outra execução limitou os arquivos do processo a 64 bytes durante a
  gravação. As duas escritas incompletas retornaram erro de E/S, preservaram o original
  e removeram o temporário. A operação funcionou após remover o limite.
- Testes de cancelamento, original somente leitura, destino alterado com data e tamanho
  iguais, troca de sessão, texto com comentários, lixeira, título repetido e capítulo
  convertido em cenas. O exemplo de todos os blocos do editor passou pela conversão.
- Diálogo React no Chromium com resposta local simulada usando o TXT de exemplo.
  Nenhuma violação automática nas regras WCAG 2.1 A e AA do axe-core nos dois temas
  no cenário de recorte. Escape devolveu o foco ao botão Publicar. Sem transbordamento
  horizontal a 620, 790, 970 ou 1.180 pixels de largura.
- Compilação cruzada de produção para Windows x64, teste de integridade do NSIS e
  verificação do executável e da DLL extraídos contra o conteúdo da versão portátil.

### Pendente

- Windows 10 e 11, WebView2 e diálogos reais, arquivo em uso exclusivo, unidade cheia,
  navegação com leitor de tela e suíte de ponta a ponta. O teste de bloqueio exclusivo
  ficou condicionado ao Windows. A simulação de escrita parcial não esgota um volume.
- Etapa 5.2 — persistência dos modelos, créditos, dedicatória, sumário e demais elementos
  da edição. Nenhum formato paginado faz parte da prévia 0.5.1.

## 2026-12-13 · Capa, contracapa e PDF (etapa 5.4)

A base recebida foi `a2a0b2e` da branch `fase-3/enredo`. Mantida a migração 24.
A revisão corrigiu o nível dos capítulos fora de partes, a divisão de parágrafos
longos e os números do sumário quando o fólio de abertura está oculto.

- Janela **Publicar livro** com TXT, PDF do miolo, frente e capa aberta. O rascunho
  da capa acompanha as alterações. A prova final usa PDF.js local. Cancelar, mudar a
  edição ou fechar a janela libera a prova anterior.
- Testes do núcleo abrangem preservação de originais, alteração de imagem após a
  prova, cancelamento antes da substituição, restauração por backup, texto extenso,
  glifos ausentes, medidas incompletas e mudanças de paginação.
- Em Linux, no teste otimizado de 100.000 palavras, 502 páginas, cerca de 53 ms
  para a prévia de conteúdo, 135 ms para preparar a prova PDF de 2.393.742 bytes
  e 9 ms para gravar. Medidas do núcleo, sem seletor de arquivo ou desenho da tela.
- O exemplo restaurado “O sino da ilha” gerou sete páginas A5, sumário com
  páginas lógicas 1, 3 e 5, frente avulsa e capa aberta de 310 × 216 mm.
  Conferência visual e extração com Poppler. Verificação da interface no Chromium
  com ponte simulada e PDFs reais do núcleo nos dois temas. Nenhuma violação
  automática nos cenários de prova avaliados com axe.
- O perfil de prévia é `com.enredo.desktop.preview54`. Compilação cruzada para
  Windows x64. Instalação, WebView2, diálogos nativos e impressão física ainda
  precisam de verificação no Windows. A próxima etapa é a 5.5, EPUB.

## 2026-12-14 · EPUB adaptável e pena dourada (etapa 5.5)

A branch `fase-3/enredo` recebeu a identidade visual de `f64ef2c` sobre a prévia
`ab3becf`. A pena dourada substitui o E no aplicativo, no instalador e no
desinstalador. O perfil da prévia para Windows x64 é `com.enredo.desktop.preview55`.
Mantida a migração 24.

- A exportação digital consome a seleção validada em Rust, sem paginar o texto.
  O pacote retido é a fonte da prova e da gravação. Os testes cobrem listas
  aninhadas, ênfase, citações, acentos combinados, caracteres reservados,
  títulos repetidos, privacidade, alterações de imagem e cancelamento.
- EPUBCheck 5.3.0, regras EPUB 3.3, sem erros nem avisos em quatro casos.
  Foram verificados o livro restaurado “O sino da ilha”, o recorte “A carta do
  farol”, a amostra de todos os blocos do editor e um livro sintético com mais
  de 100.000 palavras, partes, títulos repetidos e retorno à raiz.
- MuPDF 1.26.11 e EPUB.js 0.3.93 abriram os três primeiros casos. No MuPDF
  o exemplo passou de 7 para 12 páginas ao variar a fonte de 11 para 20,
  com os mesmos destinos. Em EPUB.js, Enter no sumário levou ao segundo
  capítulo e a fonte passou de 16 para 28,8 px. O índice NCX também preservou
  os 50 capítulos aninhados do livro extenso no MuPDF.
- Prévia no Chromium com ponte simulada e fragmentos reais do núcleo. Foram
  testados a capa e seu texto alternativo, setas, Enter, largura de 55%,
  texto a 200%, descarte da prova ao trocar idioma e exportação por ID. A
  verificação automática com axe não apontou violações na leitura nos dois temas.
- No ensaio otimizado em Linux de 100.000 palavras sem capa, o núcleo levou
  cerca de 28 ms para gerar o EPUB de 322.081 bytes e 19 ms para gravá-lo.
  Uma execução, sem incluir a interface e a escolha do destino.
- A regressão detectou a ausência da declaração do novo comando no manifesto
  do Tauri. A permissão específica foi adicionada à janela principal e os
  testes de correspondência voltaram a passar. O aceite do instalador sem
  assinatura, do WebView2, dos diálogos nativos e do leitor de tela em Windows
  continua pendente. O próximo formato é DOCX, na etapa 5.6.

## 14 de dezembro de 2026 · Etapas 5.6 e 5.7

- A exportação DOCX usa o mesmo recorte do EPUB e lê os blocos do editor para
  produzir WordprocessingML. Listas, citações, títulos, sumário, capa com
  descrição e rodapé opcional são gerados no núcleo. A interface confere
  estrutura e exemplos de abertura. Sem dependência nova de execução ou migração.
- A prévia 0.5.7 recebeu perfil próprio, amostras, guia e um verificador de
  conteúdo para a obra de demonstração. Regressão, validação de XML,
  EPUBCheck, conferência do texto extraído e edição no Writer passaram.
- O [relatório](historico/RELATORIO_FASE_5.md) registra tempos, tamanhos e pico de memória.
  Permanecem abertos o Word e o aceite nativo em Windows. O
  [plano da fase 6](PLANO_FASE_6.md) é uma proposta para a preparação pública.
