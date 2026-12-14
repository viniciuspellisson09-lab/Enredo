# Arquitetura

Este documento descreve a arquitetura **efetivamente implementada**. O que ainda é plano está em
[ROADMAP.md](ROADMAP.md) e [DECISIONS.md](DECISIONS.md). Atualização da etapa 5.1.

## Publicação

`PublicationDialog` aguarda o salvamento dos editores e interrompe a operação se houver
texto pendente. As opções e o texto da prévia vivem no diálogo. O React exibe o TXT
literal em um elemento `pre`. O zoom não participa da edição.

`application/library/publication` lê o livro em uma transação e percorre os nós ativos
na mesma ordem da estrutura. Cada documento passa pela validação de esquema e de hash.
Só a prosa e os campos editoriais chegam a `domain/publication`. As marcas de comentário
são removidas antes da conversão. O renderizador recebe blocos do editor e rejeita
tipos desconhecidos. Não há IA, migração, registro de exportações ou cópia no projeto.

O identificador SHA-256 associa a edição à sessão aberta, às opções, aos títulos e à
ordem da árvore, com IDs, revisões e hashes dos documentos selecionados. Para salvar,
o núcleo reconstrói a edição. Grava em temporário exclusivo junto ao destino, sincroniza
e confere o tamanho. Antes da renomeação, confere de novo a edição com a sessão travada
e uma transação SQLite imediata. O destino precisa continuar fora da biblioteca e dos
backups, sem alteração da data ou do conteúdo previamente confirmado. Um caminho novo
é publicado sem substituir outro arquivo. A substituição depende de confirmação.
O cancelamento anterior à renomeação descarta o temporário.

## Conexões de IA

O contrato `AIProvider` fica em `author-core/domain/ai`. O adaptador Rust em
`infrastructure/freellmapi` usa apenas `http://127.0.0.1:31415/v1`, sem proxy nem
redirecionamentos. O gateway local pode encaminhar o teste e os pedidos de escrita a um provedor
externo. O Enredo pede um ID específico e mostra a rota informada pelo gateway.
Não há conexão automática ao abrir as configurações.

O enum `ProviderKind` define URLs e filtros de modelo. `infrastructure/providers` implementa
[Ollama](https://docs.ollama.com/api/chat) por NDJSON local, além de
[Responses](https://platform.openai.com/docs/api-reference/responses-streaming),
[Messages](https://platform.claude.com/docs/en/build-with-claude/streaming) e
[streamGenerateContent](https://ai.google.dev/api/generate-content) por HTTPS e SSE.
O cliente recusa redirecionamentos e ignora proxies. Não há troca automática de provedor.
O serviço local precisa ser confiável. Antes de cada geração, o núcleo verifica o catálogo,
os metadados locais e a capacidade de gerar texto. O Enredo não controla a configuração
interna do servidor. A decodificação local usa [esquemas JSON](https://docs.ollama.com/capabilities/structured-outputs)
para continuidade e leituras. O núcleo confere o formato e as citações em todas as rotas.

O Tauri entrega os trechos à janela principal por um canal IPC. Uma operação por vez
evita que duas ativações concorrentes misturem a credencial e o estado da conexão.
Cancelar, sair da tela ou trocar de projeto encerra a leitura. O teste continua a usar uma frase
fixa. A interface continua sem acesso direto à rede.

O banco do aplicativo guarda o estado e os metadados do último teste em
`app_settings`, na chave `ai.freellmapi`. Cada provedor remoto tem uma entrada própria
no Gerenciador de Credenciais do Windows. A configuração informa apenas quais estão presentes.
O teste de ponta a ponta usa outra entrada no cofre e uma porta temporária
na compilação de depuração, exclusiva para a chave fictícia.

## Cânone e continuidade

`application/sheets/canon` aplica a classificação efetiva antes de recortar cada ficha.
O índice local continua pesquisável. Só entram na prévia os valores permitidos do modelo
ativo, com rótulo e estado. Datas de eventos e de campos usam o calendário correspondente.
Os controles da cronologia reutilizam `timeline_checks`, que continua local e independente
das classificações. A lista de avisos não vira contexto remoto.

O Guardião usa o adaptador de escrita. A interface aguarda a validação do JSON
antes de mostrar as evidências. `domain/canon` confere os trechos e resolve F e C
apenas na revisão enviada. Campos truncados e documentos que perderiam marcas
ao passar por texto simples não podem receber uma aplicação direta.

A decisão mantém a sessão ativa durante uma única transação `BEGIN IMMEDIATE`.
Ao aprovar, o núcleo relê o turno e compara a ficha, o tipo, o rótulo, o estado
efetivo e o valor original. A atualização, a entrada no histórico e a decisão
são confirmadas juntas. O modelo não escolhe chaves do banco nem executa comandos.

## Modos literários

A interface oferece uma leitura após a revisão local. Mudar de modo preserva o escopo.
O Pesquisador reutiliza a recuperação lexical e as fontes autorizadas. O modelo recebe
somente a tarefa, o formato da resposta, o pedido, os trechos e a última troca opcional.
O adaptador e o destino são os mesmos do Assistente de escrita.

`domain/editorial` define as tarefas e valida cada resposta. Analista e Consultor
distinguem observação e sugestão. O Planejador exige um ajuste por item. O Pesquisador
exige referências e recusa sugestões de alteração. A conferência de citações é
compartilhada com o Guardião. A interface só recebe o relatório depois da validação
e da gravação. Os quatro modos não oferecem ações de edição.

## Assistência à escrita

A prévia local e o envio usam a mesma leitura de `ProjectSearch`. O núcleo calcula
`reviewId` sobre a sessão aberta, o escopo e a lista ordenada de fontes. No envio, o
Rust refaz a consulta e compara o identificador. Uma mudança exige outra revisão.
O painel pode pedir o último turno pelo ID. O núcleo confirma que ainda é o mais recente
na conversa escolhida e inclui só o pedido e a resposta dessa troca.

`domain/ai_writing` separa as instruções de sistema do JSON com a tarefa, o pedido,
os trechos e o histórico autorizado. O adaptador faz o streaming sem manter uma
transação SQLite aberta. Só depois do fim válido o núcleo confere novamente a sessão
e grava a troca em uma transação no `project.db`. A leitura e a exclusão de conversas
são locais. Nenhum comando de IA tem permissão para editar o manuscrito.

A janela compara palavras, espaços e pontuação com `diffWordsWithSpace`. Em mudanças
extensas, mostra a substituição integral. A aprovação compara a revisão do banco,
o documento e o intervalo capturado. Entra texto literal em uma transação do ProseMirror,
com desfazer e salvamento normal. Uma resposta antiga não recebe acesso ao editor atual.

## Visão geral

```
┌───────────────────────────────────────────────────────────────┐
│ WebView · React + TypeScript (apresentação)          src/     │
│   módulos de interface · design system · cliente de comandos  │
└───────────────────────────────┬───────────────────────────────┘
                                │ comandos tipados (IPC do Tauri)
┌───────────────────────────────▼───────────────────────────────┐
│ Casca do aplicativo                               src-tauri/  │
│   comandos (adaptadores finos) · estado · janela · logs       │
│   permissões: capabilities mínimas e CSP restrita             │
└───────────────────────────────┬───────────────────────────────┘
                                │ chamadas Rust
┌───────────────────────────────▼───────────────────────────────┐
│ Núcleo, sem dependência do Tauri         crates/author-core/  │
│   application (casos de uso) → domain (regras e contratos)    │
│   infrastructure (SQLx/SQLite) ───────────┘                   │
└───────────────────────────────┬───────────────────────────────┘
                                │ SQL
            app.db e library/<projeto>/project.db (pasta de dados do usuário)
```

Regra central: **a interface nunca alcança o banco, o sistema de arquivos ou a rede por conta
própria.** Toda leitura e escrita passa por um comando declarado, que delega ao núcleo.

## Camadas

| Camada         | Onde                             | Responsabilidade                      | Não pode                                                          |
| -------------- | -------------------------------- | ------------------------------------- | ----------------------------------------------------------------- |
| Apresentação   | `src/`                           | Telas, estado de interface, textos    | Conter regra de negócio; chamar `invoke` fora de `shared/api`     |
| Aplicação      | `author-core/src/application`    | Casos de uso; orquestra o domínio     | Conhecer SQL ou Tauri                                             |
| Domínio        | `author-core/src/domain`         | Entidades, regras, contratos (traits) | Depender de qualquer outra camada                                 |
| Infraestrutura | `author-core/src/infrastructure` | SQLite, migrações, arquivos           | Ser usada diretamente pela casca, exceto na montagem em `core.rs` |

`src-tauri` é a casca: adapta comandos, guarda o estado e cria a janela. Não contém regras.

## Núcleo (`author-core`)

- `AppCore::open(data_dir)` abre o `app.db`, aplica migrações, monta os serviços e confere a
  biblioteca com as pastas em disco.
- `Library` (aplicação) cuida dos projetos: criar, editar, arquivar, duplicar, abrir e fechar. Cada
  projeto é uma pasta em `library/` com o seu `project.db`, que é a fonte da verdade; a tabela
  `projects` do `app.db` é um índice reconstruível (`Library::reconcile`). Só um projeto fica aberto
  por vez. Uma operação que falha depois de criar uma pasta desfaz apenas essa pasta. A única
  exclusão de pasta de projeto é `Library::delete_project`, que exige o nome digitado e só apaga
  depois de gravar o backup final.
- `Manuscript` (aplicação) cuida do conteúdo de um projeto: livros, a árvore de partes, capítulos
  e cenas, a lixeira e o verificador de estrutura. As regras de hierarquia ficam no domínio
  (`domain/manuscript.rs`); o SQL fica em `infrastructure/manuscript_store.rs`. Cada alteração é
  uma transação de escrita. `Library::manuscript(id)` entrega o serviço e abre o projeto se
  preciso, de modo que os comandos de conteúdo não dependem de o projeto já estar aberto.
- Histórico de versões (`application/manuscript/history.rs`, regras em `domain/version.rs`, SQL
  em `infrastructure/version_store.rs`): o salvamento cria uma versão automática quando a última
  tem 10 minutos ou mais; fechar um texto, o projeto ou o aplicativo cria a versão final dos
  textos alterados; cada versão criada dispara a poda daquele texto, e abrir o projeto poda
  todos. Restaurar guarda antes o texto atual.
- Sessão do projeto (`domain/session.rs`): `Library` marca a sessão ao abrir o projeto e a
  encerra ao fechá-lo (inclusive ao trocar de projeto). Marca encontrada na abertura significa
  que a anterior não terminou normalmente; o aviso fica guardado no projeto aberto até ser
  dispensado. A casca chama `AppCore::shutdown` no evento de saída do Tauri, então fechar o
  aplicativo também encerra a sessão.
- Backups (`application/library/backup.rs`, formato em `domain/backup.rs`, zip em
  `infrastructure/backup_archive.rs`): o backup é feito sobre uma cópia `VACUUM INTO` do banco
  aberto, escrito em `.partial` e renomeado; a leitura confere a lista de entradas, tamanhos e
  SHA-256 antes de extrair qualquer coisa útil, e a restauração reaproveita a troca de identidade
  de "duplicar". O trabalho com arquivos roda em `spawn_blocking`. A pasta de backups e a política
  automática ficam em `BackupPolicy`, montada por `AppCore` a partir das preferências
  (`CoreConfig.default_backup_dir` e o fuso local vêm da casca).
- Recursos do editor (etapa 1.6): comentários e notas em `application/manuscript/comments.rs`
  (regras em `domain/comment.rs`, SQL em `infrastructure/comment_store.rs`); a âncora é a marca
  `comment` no próprio texto, conferida por `domain/document.rs`. Localizar e substituir no livro
  em `application/manuscript/search.rs`, com as regras de busca em `domain/search.rs` (a
  interface repete as mesmas regras em `modules/writing/search.ts` para o texto aberto). Metas e
  palavras do dia em `Manuscript::writing_progress` e no salvamento, pelo dia local
  (`Manuscript::with_utc_offset`).
- Capas (etapa 1.7): `application/library/covers.rs`, com a validação em `domain/cover.rs` (tipo
  pelo conteúdo, tamanho e dimensões lidos do cabeçalho com `imagesize`, sem decodificar a
  imagem) e o SQL em `infrastructure/asset_store.rs`. O arquivo é gravado em `assets/` como
  `.partial` e renomeado antes da transação que o registra; arquivos que ficam sem uso são
  apagados só depois do commit. O catálogo guarda uma cópia da capa e do progresso para a
  Biblioteca (`CatalogProgress`), atualizada ao fechar o projeto.
- Fichas (etapa 2.1): `application/sheets.rs` (`Sheets`, obtido por `Library::sheets`), regras e
  validação dos valores em `domain/sheet.rs`, SQL em `infrastructure/sheet_store.rs`. Categorias,
  modelos (seções e campos tipados) e fichas usam o mesmo motor; o histórico por alvo é gravado
  na mesma transação da alteração, juntando edições de menos de 10 minutos e apagando o que
  passou do prazo.
- Relações (etapa 2.4): `application/sheets/relationships.rs` (mais métodos de `Sheets`),
  `domain/relationship.rs` e `infrastructure/relationship_store.rs`. Cada relação é gravada uma
  vez (origem → destino) e o núcleo a devolve lida a partir da ficha pedida (`outgoing` ou
  `incoming`), só quando os dois lados estão fora da lixeira.
- Cronologia (etapa 2.5): `domain/calendar.rs` (calendários, datas por partes, posição em
  minutos numa linha comum de dias, conversão entre calendários), `domain/timeline.rs` (tipos da
  linha do tempo e avisos), `application/sheets/timeline.rs` (mais métodos de `Sheets`) e
  `infrastructure/timeline_store.rs`. A posição de uma data é calculada ao ler, nunca gravada:
  cada calendário tem `epoch_day`, o dia da linha comum em que começa o ano base dele.
- Notas e acervo (etapa 2.6): `domain/asset.rs` (tipos de arquivo aceitos e conferência pela
  assinatura do conteúdo), `domain/note.rs`, `application/notes.rs` (`Notes`) e
  `application/files.rs` (`Files`, que lê, confere e grava um arquivo de cada vez numa tarefa
  bloqueante e apaga o que gravou se o banco falhar), `infrastructure/note_store.rs`,
  `file_store.rs` e `tag_store.rs` (tags comuns a fichas, notas e arquivos).
- Planejamento narrativo (etapa 3.1): `domain/plot.rs` (tipos, listas fechadas, validação e
  pontos de partida dos quadros), `infrastructure/plot_store.rs` (todo o SQL de linhas,
  planejamento de cena, quadros, colunas, faixas, cartões, lixeira e histórico) e
  `application/plot.rs` (`Plot`, aberto por `Library::plot`). Comandos em
  `src-tauri/src/commands/plot.rs`.
- Interface do Enredo (etapa 3.2): `src/modules/plot` (`ThreadsPage`, `StoryboardPage` com as
  regras puras de `storyboard.ts`, `PlanningSection` no painel da cena, `PlotTrashSection` na
  Lixeira, `PlotNav` com as vistas). Rotas `plot/threads` e `plot/storyboard`. Os oito tons são
  variáveis `--tone-0` a `--tone-7` em `globals.css`, conferidas no teste de contraste (3:1).
- Quadros (etapa 3.3): `BoardsPage` (lista de quadros, grade colunas × faixas com `role="grid"`,
  arrastar com dnd-kit, Alt + setas e menu), `CardPanel` (o cartão aberto ao lado, com "Criar
  cena a partir do cartão") e as regras puras de `boards.ts`. Rota `plot/boards` (`board` e `card`
  na busca da URL). O simulado dos testes fica em `src/test/fake-boards.ts`.
- Arcos (etapa 3.4): núcleo em `application/plot/arcs.rs` (`impl Plot`: arcos, pontos e a ordem
  mostrada) e `infrastructure/arc_store.rs` (SQL de arcos e pontos); `domain::plot::in_book_order`
  é a regra pura da ordem. Interface: `ArcsPage` (lista, linha de tensão `TensionChart` em SVG e a
  tabela equivalente dos pontos), `MarkDialog` (marcar por cena, cartão ou acontecimento),
  `EntityArcsSection` na ficha e a seção "Arcos" na linha; regras puras em `arcs.ts`. Rota
  `plot/arcs` (`arc` na busca da URL). Simulado em `src/test/fake-arcs.ts`.
- Mapa de relações (etapa 3.5): regras puras em `domain/relationship_map.rs` (validação, recorte
  "até o capítulo X" em `state_until`, vizinhança em `graph`), SQL em
  `infrastructure/map_store.rs` e o serviço em `application/sheets/relationship_map.rs`
  (`impl Sheets`). Comandos em `src-tauri/src/commands/relationships.rs`. Interface em
  `src/modules/relationship-map`: `layout.ts` (posições com `d3-force`, semente fixa e entradas
  ordenadas por id: o mesmo mapa dá sempre o mesmo desenho), `MapGraph` (o desenho em SVG,
  arrastar para fixar), `RelationshipMapPage` (filtros, busca, mapas salvos e a lista "Fichas no
  mapa", o mesmo mapa em texto para teclado e leitor de tela) e as regras puras de `map-view.ts`.
  Rota `world/map` (`map` e `center` na busca da URL). Simulado em
  `src/test/fake-relationship-map.ts`.
- Verificação temporal e régua (etapa 3.6): regras puras em `domain/timeline_check.rs` (cenas e
  relações fora de ordem, junção com as marcas de intencional, marcas do eixo da régua); as
  regras da 2.5 continuam em `application/sheets/timeline.rs` (`build_timeline`, que também dá
  os dias e as faixas de cada acontecimento). SQL em `infrastructure/timeline_check_store.rs` e o
  serviço em `application/sheets/timeline_checks.rs` (`impl Sheets`). Comandos em
  `src-tauri/src/commands/timeline.rs`. Interface em `src/modules/timeline`: `TimelineNav` (Lista,
  Régua, Verificação), `ChecksPage`, `RulerPage` (com `LanePicker`) e as contas puras de
  `ruler.ts` (escala, arrumação sem sobreposição, marcas que cabem). Rotas `timeline/ruler`
  (`view` na busca da URL) e `timeline/checks`. Simulado em `src/test/fake-timeline.ts`.
- Busca e participação (etapas 2.7 e 3.7): `domain/project_search.rs` (texto simples do JSON do editor,
  montagem da consulta FTS5, trechos, comparação sem acentos), `infrastructure/search_store.rs`
  (texto de cada item e manutenção do índice), `application/project_search.rs` (`ProjectSearch`:
  refaz o que os gatilhos anotaram antes de cada busca) e `application/sheets/scenes.rs` (fichas de
  um capítulo ou cena, sugestões, cartões vinculados e "Aparece em"). A busca de linhas e cartões
  usa o mesmo índice e abre a linha ou o cartão no quadro de origem.
  Ao abrir um projeto, a casca põe o índice em dia em segundo plano
  (`ProjectSearch::refresh_in_background`, em lotes curtos com pausa).
- A interface não informa caminhos. O núcleo deriva a pasta do projeto pelo `id` e recusa nomes de
  pasta fora do padrão, mesmo que venham de um catálogo adulterado.
- `SettingsService<R: SettingsRepository>` lê e grava preferências. Um valor salvo ilegível nunca
  impede o aplicativo de abrir: vale o padrão e o problema vai para o log.
- `Database` (infraestrutura) concentra as regras de segurança dos dados:
  1. um arquivo que não é SQLite válido nunca é alterado (`DatabaseCorrupted`);
  2. um banco de versão mais nova que o aplicativo é recusado (`DatabaseNewerThanApp`);
  3. antes de migrar um banco que já tem dados, é feita uma cópia íntegra com `VACUUM INTO` em
     `backups/`, ao lado do arquivo;
  4. cada migração roda em transação; se falhar, o banco fica na versão anterior.
- Toda conexão usa `foreign_keys=ON`, `journal_mode=WAL`, `synchronous=FULL` e
  `busy_timeout=5000`.
- `CoreError` carrega um `ErrorCode` estável. A mensagem (em inglês) serve para logs; a interface
  traduz pelo código.

O crate não depende do Tauri, então compila e é testado em qualquer sistema, sem janela.

## Casca (`src-tauri`)

- **Inicialização** (`lib.rs`): resolve as pastas, inicia os logs, abre o núcleo, lê o tema e cria
  a janela. Se o núcleo falha, o aplicativo abre mesmo assim: o estado guarda o erro, e a
  interface o explica em tela cheia.
- **Janela** (`window.rs`): criada em Rust com um script de inicialização que aplica o tema salvo
  antes do primeiro quadro, para não piscar com o tema errado.
- **Instância única**: uma segunda execução apenas traz a janela existente para a frente.
- **Logs** (`logging.rs`): arquivo diário rotativo (14 arquivos) na pasta de logs do aplicativo.
  Comandos SQL não são registrados. Nunca registrar texto de manuscrito nem segredos.
- **Pastas** (`paths.rs`): preferências e catálogo em `%APPDATA%\com.enredo.desktop` (`app.db`);
  projetos em `%LOCALAPPDATA%\com.enredo.desktop\library`, fora do perfil móvel e de pastas
  sincronizadas, porque são bancos em uso; logs em `%LOCALAPPDATA%\com.enredo.desktop\logs`. A
  variável `ENREDO_DATA_DIR` redireciona as três para uma pasta só; existe para isolar os testes
  de ponta a ponta. Backups em `Documentos\Enredo\Backups` (ou na pasta escolhida pelo autor;
  com `ENREDO_DATA_DIR`, em `Backups` dentro dela).
- **Backup automático** (`lib.rs`): uma tarefa a cada 5 minutos chama
  `Library::auto_backup_tick`; a decisão (ligado, houve mudança, 30 minutos) é do núcleo.
- **Seletores de arquivo e pasta**: `tauri-plugin-dialog`, chamado só pelos comandos de backup
  e de capas em Rust. Nenhuma permissão do plugin é concedida à interface.

### Segurança

- `build.rs` declara os comandos do aplicativo no manifesto de permissões; nenhum é acessível à
  interface sem ser concedido em `capabilities/main.json`.
- A capability concede apenas os comandos do próprio aplicativo, para a janela `main`. Não há
  permissões de `core:` nem de plugins.
- Não existem os plugins `sql`, `shell`, `fs`, `http` ou `process`. Os plugins presentes são
  `single-instance`, `opener` e `dialog`, usados só pelo lado Rust.
- CSP: `default-src 'self'`, sem `unsafe-eval` e sem origens remotas. `img-src` aceita `data:` e
  `blob:`: as capas chegam do núcleo como bytes (`cover_get`) e viram endereços `blob:`. O
  protocolo de arquivos do Tauri não é habilitado.
- Os comandos que abrem as pastas de logs e de backups não recebem caminho da interface, e os
  seletores de arquivo e pasta são abertos pelo lado Rust.
- Testes em `src-tauri/src/security.rs` falham se qualquer um desses pontos mudar.
- Em builds de depuração no Windows, quando o driver de testes está presente
  (`TAURI_WEBVIEW_AUTOMATION=true`), a janela repassa ao WebView2 a porta de depuração e a pasta de
  perfil pedidas pelo msedgedriver (`src-tauri/src/window.rs`). Esse código não é compilado no
  build de distribuição, em que variáveis de ambiente não ligam a depuração remota.

## Interface (`src/`)

- `shared/api`: único lugar que chama o Tauri. `bindings.ts` é gerado a partir do Rust
  (`ts-rs`) e conferido por teste; `client.ts` expõe os comandos tipados e converte falhas em
  `AppError`. Uma regra de lint proíbe `invoke` fora daqui.
- `shared/ui`: design system. Componentes no padrão do shadcn/ui (Radix + Tailwind), escritos no
  repositório. Tokens de cor em `styles/globals.css`, com contraste AA verificado por teste.
  Identidade visual e regras de interface em [`DESIGN.md`](DESIGN.md). Compartilhados entre
  módulos: `page.tsx` (página, cabeçalho e seção), `confirm-dialog.tsx` (confirmação de ação
  destrutiva) e `undo-notice.tsx` (aviso com "Desfazer").
- `shared/i18n`: textos em `locales/pt-BR.ts`, com chaves tipadas.
- `app/`: provedores, portão de inicialização, sincronização de tema, rotas e shell.
- `app/modules.ts`: registro de módulos. A barra lateral mostra só o que está registrado.
- `modules/<nome>/`: telas e hooks de cada módulo. Hoje: `library` (Biblioteca, tela inicial),
  `project` (tela de um projeto, dentro da Biblioteca na navegação), `manuscript` (livros do
  projeto, estrutura de um livro e lixeira), `writing` (tela de escrita), `sheets` (Personagens
  e Mundo) e `settings`.
- Navegação: com um projeto aberto, a barra lateral troca os módulos do aplicativo pelas seções
  do projeto (Manuscrito, Personagens, Mundo, Lixeira) e um link de volta à Biblioteca.
- Fichas (`modules/sheets`): `CharactersPage` (elenco + ficha) e `WorldPage` (índice de
  categorias + lista + ficha) usam os mesmos `EntityIndex` e `EntitySheetView`. A ficha
  escolhida fica no endereço (`?entity=`, e `?category=` no Mundo). Cada campo é um editor do seu
  tipo (`SheetField.tsx`) que grava ao sair do campo; a resposta do núcleo (a ficha inteira)
  substitui a do cache. Texto longo abre um Tiptap só enquanto é editado. As fichas na lixeira
  aparecem como uma seção da Lixeira do projeto (`EntityTrashSection`).
- Ajustes do projeto (etapa 2.3, `modules/sheets`): `ProjectSetupPage` (categorias por grupo e
  modelos) e `TemplateEditorPage` (seções e campos). As mudanças passam por `useSetupMutation`
  (`setup-queries.ts`): o modelo devolvido entra direto no cache e o resto das consultas de fichas
  do projeto é relido. Personagens mostra abas quando há mais de uma categoria visível
  (`?category=`); sem categorias visíveis, Personagens e Mundo levam aos ajustes.
- Relações (etapa 2.4, `modules/sheets`): `RelationshipsSection` na ficha (lista lida a partir da
  ficha, filtro por tipo, detalhes com evolução, diálogo de nova relação) e
  `RelationshipTypesSection` nos Ajustes. `useRelationshipMutation` (`relationship-queries.ts`)
  põe a resposta no cache da ficha aberta e relê as relações das outras fichas.
- Cronologia (etapa 2.5, `modules/timeline`): `TimelinePage` (rota `.../timeline`),
  `EventSection` (a parte a mais da ficha de um acontecimento), `CalendarsSection` (nos Ajustes)
  e `DateInput`, usado também pelos campos de data das fichas. `dates.ts` só monta e escreve as
  partes; conferir a data e ordenar é do núcleo. Os controles discretos das fichas passaram para
  `shared/ui/quiet-controls.ts`.
- Notas e acervo (etapa 2.6): `modules/notes` (`NotesPage`, `NoteEditor` com gravação adiada,
  `NoteMargin`) e `modules/files` (`FilesPage`, `AssetDetailsPane`, `AssetPickerDialog`, usado
  pelas fichas e notas, e `media.tsx`, que transforma os bytes em endereços `blob:`). Na ficha,
  `AttachmentsSection`, imagem principal e tags (`shared/ui/tag-input.tsx`).
- Busca e participação (etapa 2.7): `modules/search` (`ProjectSearch`: o item "Buscar" da barra
  lateral, o atalho Ctrl+K e o diálogo em lista com teclado), `modules/writing/ScenePanel.tsx`
  (painel "Nesta cena" do editor) e `modules/sheets/AppearancesSection.tsx` ("Aparece em").
- Rotas do projeto: `/projects/$projectId` (projeto), `.../books/$bookId` (estrutura do livro),
  `.../books/$bookId/write/$nodeId` (escrita), `.../characters`, `.../world`, `.../timeline`, `.../notes`, `.../files`, `.../trash`
  (lixeira), `.../setup` e `.../setup/templates/$templateId` (ajustes). Todas ficam sob uma
  rota-mãe; `project_close` só é chamado ao sair
  dela, não ao trocar de tela dentro do projeto.
- Estrutura do livro: as regras de movimento (para onde um item vai com cada comando ou ao ser
  solto) são funções puras em `modules/manuscript/structure.ts`, testadas sem interface. A tela
  oferece os mesmos movimentos por menu, por teclado (Alt + setas) e por arrastar e soltar
  (`@dnd-kit/core`, só o núcleo da biblioteca). Quem valida é sempre o núcleo em Rust.
- Excluir livro, parte, capítulo ou cena não pede confirmação, porque vai para a lixeira e a
  tela oferece "Desfazer". Apagar de vez e esvaziar a lixeira pedem confirmação, com o foco
  inicial em "Cancelar".
- Escrita (`modules/writing`): editor Tiptap com os recursos que o núcleo aceita
  (`extensions.ts`, preso ao núcleo pelo teste de contrato). O salvamento automático é uma
  máquina de estados sem interface (`save-controller.ts`): salva cerca de 1 segundo depois da
  última alteração e no máximo a cada 5 segundos de digitação contínua, um salvamento por vez,
  sempre com a revisão em que o texto foi aberto; só mostra "Salvo" depois da confirmação do
  núcleo; em erro, tenta de novo com intervalos crescentes (2, 5, 15 e 30 s); em `CONFLICT`,
  não tenta sozinho e mostra as duas versões para a pessoa escolher. Os textos abertos ficam num
  registro (`sessions.ts`) que é salvo ao trocar de texto (o bloqueio de navegação espera o
  salvamento e só pergunta se ele falhou), quando a janela perde o foco e antes de ela fechar.
  As contagens mostradas são as que o núcleo calculou no último salvamento.
- Comentários (`CommentsPanel.tsx`, `comment-mark.ts`): a marca guarda só o id; o destaque no
  texto vem de decorações do ProseMirror, só para os comentários abertos, então resolver ou
  excluir não altera o texto (excluir tira a marca). Órfão é o comentário cuja marca não está no
  texto aberto. Localizar (`FindBar.tsx`, `search.ts`, `find-store.ts`): o estado da barra fica
  fora do editor para continuar ao passar de um texto a outro; no texto aberto, substituir é uma
  transação do editor (Ctrl+Z desfaz); no livro, vai ao núcleo depois de salvar o que está
  pendente e de uma confirmação. Modo foco em `shared/focus-mode.ts`.
- Histórico (`HistoryPanel.tsx`): painel ao lado do texto com as versões; "Salvar versão" e
  "Restaurar" salvam antes o que estiver pendente e só seguem se deu certo. A versão é mostrada
  num Tiptap só de leitura. Depois de restaurar, o editor troca o conteúdo e o controle de
  salvamento passa a usar a revisão nova (`replaceSaved`). Ao desmontar, depois do último
  salvamento, o editor chama `document_close`. O aviso de sessão interrompida fica na tela do
  projeto (`modules/project/PreviousSessionNotice.tsx`).
- Os estilos básicos do ProseMirror estão em `globals.css`, e o editor é criado com
  `injectCSS: false`: a janela do Tauri bloqueia tags `<style>` criadas em tempo de execução.
- Depois de qualquer alteração, a Biblioteca relê a lista do núcleo em vez de presumir o
  resultado. Entrar na tela de um projeto chama `project_open`; sair dela chama `project_close`.

Estado: dados vindos do núcleo ficam no TanStack Query; rotas tipadas com TanStack Router
(histórico por hash). Ainda não há estado global de interface, então nenhuma biblioteca foi
adicionada para isso.

## Testes

- Núcleo: testes de unidade junto ao código e de integração em `crates/author-core/tests`, com
  SQLite e pastas reais. `tests/performance.rs` mede as metas de desempenho com manuscritos
  sintéticos; roda só com `--ignored` e `--release` (o CI roda em Linux e Windows).
- Casca: contrato dos tipos gerados e testes de segurança (`src-tauri/src/security.rs`).
- Interface: Vitest com um núcleo simulado (`src/test/app.tsx`).
- Ponta a ponta: WebdriverIO e `tauri-driver` sobre o binário real, em `e2e/specs`. Inclui a
  auditoria de acessibilidade (`accessibility.e2e.ts`, axe-core, WCAG 2.1 AA, dois temas) e a
  medição de abrir um texto longo na tela (`performance.e2e.ts`).

## Fluxo de exemplo: trocar o tema

1. `AppearanceSection` chama `useSetTheme().mutate('light')`.
2. O cache é atualizado de forma otimista; `ThemeSync` aplica a classe ao documento.
3. `commands.settingsSetTheme` invoca `settings_set_theme`.
4. O comando desserializa `Theme` (valores inválidos são recusados) e chama `SettingsService`.
5. O repositório grava em `app_settings` e o resultado volta para a interface.
6. Se falhar, o cache volta ao valor anterior e a tela mostra o erro com nova tentativa.

## Desvios em relação ao plano da FASE 0

| Plano                                        | Implementado                                                   | Motivo                                                                      |
| -------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `tauri-specta` para gerar tipos e chamadas   | `ts-rs` para os tipos e chamadas escritas à mão em `client.ts` | `tauri-specta` 2 ainda é release candidate (rc.30 em dez/2026)              |
| `zustand` e `zod`                            | Não instalados                                                 | Nenhum uso real na FASE 0                                                   |
| Componentes instalados pela CLI do shadcn/ui | Escritos à mão no mesmo padrão                                 | O registro do shadcn não era alcançável do ambiente de desenvolvimento      |
| Consultas SQLx verificadas em compilação     | Consultas em tempo de execução, cobertas por testes            | Evita exigir um banco de desenvolvimento para compilar; reavaliar na FASE 1 |
