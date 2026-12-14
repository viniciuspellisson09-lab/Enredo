# Decisões aprovadas

Decisões que ajustam ou completam a `MASTER_SPECIFICATION.md`. Onde este documento e a
especificação divergem, vale este documento. Cada decisão foi apresentada com problema,
alternativa, custo e risco na análise técnica de 2026-12-09 e aprovada pelo autor do projeto na
mesma data.

## Produto

| Tema                 | Decisão                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| Nome                 | O produto se chama **Enredo**. "Author Studio" permanece como nome de desenvolvimento e do repositório.         |
| Plataforma           | Windows 10 e Windows 11.                                                                                        |
| Identificador        | `com.enredo.desktop`. Define a pasta de dados no sistema; não deve mudar depois do primeiro lançamento público. |
| Assinatura de código | O instalador não é assinado por enquanto. Reavaliar na FASE 6.                                                  |

## Arquitetura e dados

| #   | Decisão                                                                                                                                                                | Vale a partir da |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| D1  | Um arquivo SQLite por projeto (`project.db`, dentro da pasta do projeto) e um banco do aplicativo (`app.db`) para preferências e catálogo de projetos.                 | FASE 0           |
| D2  | Domínio e casos de uso em Rust, no crate `author-core`, sem dependência do Tauri. A interface apenas apresenta. Os tipos TypeScript são gerados a partir do Rust.      | FASE 0           |
| D3  | Quatro camadas: Apresentação, Aplicação, Domínio e Infraestrutura. IA e Publicação são módulos que seguem essas camadas, não camadas.                                  | FASE 0           |
| D4  | A navegação mostra apenas destinos que funcionam de ponta a ponta. Cada fase acrescenta os seus ao registro de módulos.                                                | FASE 0           |
| D5  | CI desde a FASE 0, com build para Windows, testes de ponta a ponta e instalador como artefato.                                                                         | FASE 0           |
| D6  | O manuscrito é uma árvore única (`manuscript_nodes`: parte, capítulo, cena) por livro. "Documento" é o conteúdo de um nó folha, não um nível da hierarquia.            | FASE 1           |
| D7  | Comentários e histórico de versões são implementados no próprio aplicativo. Do Tiptap usa-se apenas o editor de código aberto.                                         | FASE 1           |
| D8  | Uma tabela `entities` para personagens e demais entidades de universo, uma tabela `relationships` genérica, e fichas definidas por modelos de seções e campos tipados. | FASE 2           |

## FASE 1: decisões do plano

Plano da FASE 1 aprovado pelo autor do projeto em 2026-12-09, com as quatro recomendações aceitas.

| Tema                        | Decisão                                                                                                                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local dos projetos          | Cada projeto fica em `%LOCALAPPDATA%\com.enredo.desktop\library\<nome-simplificado>-<8 caracteres do id>`. Não usar pastas sincronizadas (OneDrive e similares). Backups vão, por padrão, para `Documentos\Enredo\Backups`. |
| Exclusão de projeto         | Exige digitar o nome do projeto e gera antes um backup final. Entra na etapa 1.5, junto com o backup.                                                                                                                       |
| Exclusão de capítulo e cena | Vão para uma lixeira do projeto (`deleted_at`), de onde podem ser restaurados.                                                                                                                                              |
| Corretor ortográfico        | Testar primeiro o corretor do próprio Windows (WebView2) em pt-BR, na etapa 1.3. Só se ele não servir avalia-se um corretor embutido.                                                                                       |
| Metas de tamanho            | As da seção 11 do plano da FASE 1. São conferidas na etapa 1.8.                                                                                                                                                             |

## FASE 1: ajustes durante a execução

Pequenos ajustes ao plano aprovado, sem mudança de tecnologia central nem do modelo de dados.

| Etapa | Ajuste                                                                                                                                                                                                                                                                                                                                                          |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.3   | As contagens de palavras e caracteres vêm do núcleo, calculadas a cada salvamento, em vez da extensão de contagem do Tiptap. Assim a tela, a estrutura e o banco usam a mesma regra.                                                                                                                                                                            |
| 1.3   | O aviso de "sessão anterior não encerrada normalmente" passa para a etapa 1.4, junto com o histórico de versões, que é o que permite oferecer o que recuperar.                                                                                                                                                                                                  |
| 1.3   | Corretor ortográfico: o do Windows (WebView2) funciona em pt-BR no PC do autor (teste de 2026-12-10). Não haverá corretor embutido.                                                                                                                                                                                                                             |
| 1.3   | Dependências novas, todas MIT ou equivalentes e sem serviço externo: `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit` e `@tiptap/extensions` 3.35.2 (interface); `sha2` 0.10 e `unicode-segmentation` 1 (núcleo).                                                                                                                                           |
| 1.4   | O aviso de sessão interrompida só aparece se algum texto foi salvo naquela sessão: sem texto alterado, não há o que conferir. Ele lista cada texto com a hora do último salvamento e um link para abri-lo, e some quando o autor clica em "Entendi" ou fecha o projeto.                                                                                         |
| 1.4   | O primeiro salvamento de um texto já cria uma versão automática, para que todo texto tenha ao menos um ponto de volta. A comparação lado a lado continua fora desta fase, como no plano.                                                                                                                                                                        |
| 1.4   | Ao sair, o aplicativo agora fecha o projeto em uso de forma ordenada (versões finais, fim da marca de sessão, consolidação do banco). Antes, o processo terminava sem fechar o núcleo.                                                                                                                                                                          |
| 1.5   | Para saber se o projeto mudou desde o último backup, a migração `project/0006` cria um contador mantido por gatilhos do banco (`project_changes`). Um projeto que nunca teve backup conta como alterado, então o primeiro fechamento já gera um backup automático.                                                                                              |
| 1.5   | Restaurar é feito em dois passos: o núcleo confere o arquivo e devolve um token de uso único; só então a interface pede o nome do projeto novo. Assim a interface nunca guarda nem envia o caminho do arquivo.                                                                                                                                                  |
| 1.5   | Excluir projeto também fica no menu do cartão da Biblioteca, além da tela do projeto. Projeto com a pasta ausente continua só com "Remover da biblioteca", que não apaga nada.                                                                                                                                                                                  |
| 1.5   | Dependências novas, sem serviço externo: `zip` 9 (MIT, só com deflate em Rust) no núcleo e `tauri-plugin-dialog` 2 (MIT/Apache-2.0) na casca, este já previsto no plano.                                                                                                                                                                                        |
| 1.6   | Comentários ficam ligados ao item (`node_id`), como os textos, e não ao `documents.id` do plano: um comentário pode nascer antes do primeiro salvamento. Quando um capítulo com texto ganha a primeira cena, os comentários vão junto com o texto.                                                                                                              |
| 1.6   | Se um comentário está órfão é calculado na tela, a partir do texto aberto (a marca existe ou não). O comentário guarda uma cópia curta do trecho (até 300 caracteres) para ser reconhecido depois.                                                                                                                                                              |
| 1.6   | "Palavras de hoje" é a diferença líquida de palavras de cada salvamento no dia local (pode ser negativa; a tela mostra no mínimo zero). Restaurar versão e substituir no livro não contam como escrita. A meta diária fica em `project_meta`, com comandos próprios.                                                                                            |
| 1.6   | Busca e substituição: o termo é procurado em cada parágrafo ou título inteiro, através das marcas; o texto novo herda as marcas do primeiro caractere encontrado. Substituir no texto aberto pode ser desfeito com Ctrl+Z; no livro, cria antes uma versão de cada texto.                                                                                       |
| 1.6   | Atalhos: Ctrl+Alt+Enter (separador de cena), Ctrl+Alt+M (comentar), Ctrl+F (localizar) e Ctrl+Shift+F (modo foco). O progresso da meta do livro aparece na lista de livros do projeto e na estrutura; os cartões da Biblioteca não mudaram.                                                                                                                     |
| 1.7   | Capas são referenciadas por `cover_asset_id` em `project_meta` e `books`, como previsto. A mesma imagem usada em vários lugares é guardada uma vez (pelo hash); trocar ou remover uma capa apaga o arquivo que ficou sem uso. Remover a capa não pede confirmação: a imagem original continua onde o autor a guardou.                                           |
| 1.7   | O progresso da Biblioteca é a soma das palavras dos livros não excluídos e a soma das metas dos livros que têm meta (arquivados incluídos). Ele é copiado para o catálogo ao fechar o projeto, ao trocar a capa, ao duplicar e ao restaurar, para a Biblioteca não abrir cada projeto. Um catálogo refeito do zero mostra 0 até o projeto ser aberto e fechado. |
| 1.7   | Dependência nova, sem serviço externo: `imagesize` 0.15 (MIT) no núcleo, que só lê o cabeçalho da imagem (tipo e dimensões). A escolha da imagem usa o seletor do sistema, que não é testável pelo WebDriver; ela fica para o teste prático, como nos backups.                                                                                                  |
| 1.8   | As metas de desempenho são medidas no núcleo (`crates/author-core/tests/performance.rs`, com otimização, no CI em Linux e Windows) e, para abrir um texto, também na tela (`e2e/specs/performance.e2e.ts`, do clique até a última palavra aparecer). Os manuscritos são sintéticos, gerados pelos próprios testes.                                              |
| 1.8   | Acessibilidade conferida com `axe-core` 4 (MPL-2.0), dependência só dos testes de ponta a ponta: ele entra pela sessão do WebDriver e não vai para o aplicativo. As regras são as da WCAG 2.1 A e AA, nos temas escuro e claro.                                                                                                                                 |

## FASE 2: decisões do plano

Plano da FASE 2 aprovado pelo autor do projeto em 2026-12-10, com as cinco recomendações aceitas.

| Tema                   | Decisão                                                                                                                                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grafo de relações      | O grafo visual fica para a FASE 3. Na FASE 2, as relações aparecem em listas na ficha.                                                                                                                         |
| Calendários (tempo)    | A data é guardada pelas partes (era, ano, mês, dia, hora, precisão) mais uma chave de ordenação calculada. Meses de tamanho fixo, eras e regra simples de ano bissexto. Resolve a pendência "Modelo de tempo". |
| Arquivos do acervo     | PNG, JPEG, WebP, PDF, TXT, MD, DOCX, ODT, MP3, OGG, WAV e M4A, até 50 MB cada. Imagens e áudio abrem no aplicativo; documentos no programa padrão do Windows, com confirmação. Executáveis nunca.              |
| Participação nas cenas | Ligada à mão. O aplicativo sugere fichas pelo nome e pelos apelidos, mas nunca liga sozinho.                                                                                                                   |
| Histórico das fichas   | Por campo, com volta. Ficam os registros dos últimos 12 meses ou os 50 mais recentes de cada campo, o que for maior.                                                                                           |

## FASE 2: ajustes durante a execução

| Etapa | Ajuste                                                                                                                                                                                                                                                                                              |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1   | Edições seguidas do mesmo alvo de uma ficha em menos de 10 minutos viram um registro só no histórico; se a sequência volta ao valor inicial, o registro some. Restaurar um registro grava o valor anterior como uma alteração nova.                                                                 |
| 2.1   | Campos e seções removidos de um modelo continuam no banco (`removed_at`); os valores aparecem na ficha como "fora do modelo" e só podem ser apagados. O tipo de um campo não muda depois de criado, e uma opção de escolha em uso não pode ser removida (o rótulo pode mudar).                      |
| 2.1   | Categorias prontas podem ser ocultadas, não excluídas. Uma categoria do autor só é excluída sem nenhuma ficha, nem na lixeira. Sem modelo escolhido, a categoria nova ganha um modelo com o nome dela, a seção "Geral" e o campo "Descrição". Apagar uma ficha de vez esvazia as referências a ela. |

| 2.2 | Padrão visual permanente pedido pelo autor (princípios "anti UI slop"): identidade editorial descrita em `docs/DESIGN.md`. Fontes Literata (texto e títulos) e IBM Plex Sans (interface), ambas OFL-1.1, no lugar da Inter. Paleta papel/tinta com um só destaque (lacre), raio de 0,25 rem, listas em linhas com fio no lugar de grades de cartões, sem animações de zoom. |
| 2.2 | Com um projeto aberto, a barra lateral mostra as seções do projeto (Manuscrito, Personagens, Mundo, Lixeira). Os links "Voltar à Biblioteca" e "Voltar ao projeto" das telas do projeto e da lixeira saíram, porque repetiam a barra. |
| 2.2 | Fichas na lixeira aparecem numa seção "Fichas" da Lixeira do projeto, ao lado do manuscrito; a integração completa das duas lixeiras no núcleo fica para quando houver mais tipos (notas, arquivos). |
| 2.2 | Campos de data mostram dia, mês e ano do calendário comum; eras e calendários próprios entram na etapa 2.5. Campos de imagem mostram um aviso até a etapa 2.6. |
| 2.3 | Categorias e modelos ficam numa seção própria do projeto, "Ajustes", na barra lateral, e não dentro de Personagens ou do Mundo: as duas partes usam os mesmos modelos, e um lugar só evita duas telas iguais. Personagens e Mundo têm um link discreto para lá. |
| 2.3 | Trocar o modelo de uma ficha leva todos os valores antigos para "Fora do modelo" (os campos de outro modelo têm outros ids), e eles voltam se a ficha voltar ao modelo de antes. O diálogo explica isso antes da troca. |
| 2.4 | A "história" da relação é um texto narrativo livre; a evolução é uma lista de momentos ordenada à mão, cada um com marco opcional (uma ficha de Acontecimento ou um capítulo/cena), estado, intensidade e nota. Ligar momentos a datas da linha do tempo fica para a etapa 2.5. |
| 2.4 | A direção de um tipo é escolhida ao criar e não muda depois, para não inverter o sentido das relações já gravadas. As leituras prontas são frases neutras ("tem amizade com", "orienta" / "aprende com"), que o autor pode trocar. |
| 2.4 | Relação com um lado na lixeira fica escondida e volta com a restauração; apagar a ficha de vez apaga as relações dela. Duplicar uma ficha não copia as relações. Tipos de relação ficam em Ajustes, ao lado de categorias e modelos. |
| 2.5 | Datas guardadas pelas partes com o calendário (`calendarId`); a posição na linha do tempo é calculada ao ler. Todo calendário fica numa linha comum de dias pelo `startsOn`: a data (em outro calendário, em geral o gregoriano) em que cai o dia 1 do ano 1 dele. Todos os dias têm a mesma duração; horas são proporcionais (um dia de 20 horas ainda é um dia). |
| 2.5 | Eras: só a primeira pode contar para trás ("a.C."); uma era para a frente que não é a última diz quantos anos dura. Data sem era usa a contagem astronômica (ano 0 = 1 a.C.). Bissexto: o gregoriano só no calendário pronto; nos do autor, "a cada N anos, o mês X ganha D dias". O gregoriano pronto não muda nem é excluído. |
| 2.5 | Mudar um calendário é recusado se alguma data gravada deixaria de existir; excluir só vale para calendário do autor, não padrão e sem datas. Trocar o padrão só afeta datas novas. A migração marcou as datas antigas das fichas e do histórico com o gregoriano, sem contar como alteração. |
| 2.5 | Acontecimentos são as fichas da categoria Acontecimento: início e fim opcionais (fim exige início; fim antes do início vira aviso), participantes com papel opcional e ligações com capítulos e cenas (tabela `node_entities`, reaproveitada na 2.7). Sem data, entram numa lista ordenada à mão. Duplicar copia as datas, não participantes nem ligações. |
| 2.5 | Simultâneos = mesmo minuto de início. Avisos nunca bloqueiam: fim antes do início, personagem em dois lugares (só com precisão de dia ou mais, lugares das categorias de lugar, e "Fica em" encadeado conta como compatível), antes do nascimento ou depois da morte (pelo ano inteiro: o próprio ano de nascimento não avisa) e data fora do calendário. |
| 2.5 | A Cronologia é uma seção própria do projeto, entre Mundo e Lixeira, com um layout de régua (data à esquerda, faixas dos períodos, simultâneos lado a lado). Calendários ficam nos Ajustes. Momentos das relações continuam ancorados em acontecimentos, que agora têm data. |
| 2.6 | Um acervo só por projeto: a tabela `assets` passou a guardar capas (`cover`) e arquivos do acervo (`file`), com nome, pasta, origem, descrição e lixeira. O arquivo fica na pasta `assets/` com o nome pelo SHA-256 do conteúdo; o mesmo conteúdo nunca é copiado duas vezes, e uma capa importada de novo passa a aparecer no acervo. |
| 2.6 | A importação confere a assinatura do conteúdo, não só a extensão: tipo trocado (um texto chamado `.png`) e executáveis (`MZ`) são recusados, com o motivo no relatório. Até 100 arquivos por vez, lidos um de cada vez. Documentos abrem no programa padrão do sistema depois de confirmar; imagens e áudio são mostrados dentro do Enredo. |
| 2.6 | Arquivo em uso como capa ou imagem de ficha não vai para a lixeira (o botão explica por quê). A imagem principal da ficha e os campos de imagem escolhem do acervo; tirar a imagem não apaga o arquivo. |
| 2.6 | Tags são comuns a fichas, notas e arquivos (sem diferença de maiúsculas, até 40 caracteres, 30 por item), não entram no histórico da ficha e são copiadas ao duplicar uma ficha. A categoria de uma nota é texto livre com sugestões das já usadas. |
| 2.6 | Notas e Arquivos são seções próprias do projeto, depois da Cronologia. Links externos aceitam só `http` e `https` e abrem no navegador padrão depois de confirmar. Para o E2E, um build de depuração lê os arquivos de `ENREDO_E2E_IMPORT_DIR` no lugar do seletor nativo; o instalador (release) não tem esse desvio. |
| 2.6 | Pedido do autor depois do teste da 2.6: as 18 categorias prontas do Mundo ganharam seções e campos próprios (Lugar: geografia, ocupação, na história; Criatura: biologia, comportamento, perigo; Sistema de poderes: origem, regras, manifestações etc.), no lugar de só "Descrição, Características, História". Os campos antigos continuam na seção "Geral". Categoria nova pode começar em branco, de uma cópia própria de outro modelo ou dividindo o mesmo modelo; nos dois primeiros casos o editor de modelo abre logo depois. |
| 2.7 | Busca: índice FTS5 (`unicode61`, sem acentos, prefixos de 2 e 3 letras) dentro do banco do projeto. Gatilhos nas tabelas de origem anotam o que mudou (`search_dirty`) na mesma transação; o núcleo refaz essas linhas antes de cada busca, tirando o texto do JSON do editor em Rust. Nada do índice conta como alteração do projeto, e ele pode ser refeito do zero. A lixeira é filtrada na hora da busca. Até 50 resultados, ordenados por relevância (título pesa mais), mostrados em grupos: manuscrito, fichas, relações, notas. |
| 2.7 | A busca abre pelo item "Buscar" da barra lateral ou por Ctrl+K em qualquer tela do projeto, inclusive com o editor em foco. A última palavra digitada conta como começo de palavra ("far" acha "farol"); as outras precisam estar inteiras. |
| 2.7 | Participação: a mesma tabela `node_entities` das ligações de acontecimentos com capítulos (um acontecimento ligado a um capítulo aparece nas fichas dele, e vice-versa). O painel "Nesta cena" (ou "Neste capítulo") do editor sugere fichas cujo nome ou apelido aparece no texto salvo, como palavra inteira e sem olhar acentos; nada é ligado sem o autor pedir. A ficha mostra "Aparece em", menos a de acontecimento, que já lista os capítulos. |
| 2.8 | O índice da busca é posto em dia em segundo plano ao abrir o projeto, em lotes de até 50 ms com pausa de 30 ms entre eles: num projeto grande recém-atualizado, a primeira busca não espera, e um salvamento entra na pausa. As sugestões de "Nesta cena" procuram cada nome pelas palavras de um índice do texto (separadores entre as palavras do nome não contam). A pausa de digitação da busca caiu de 180 para 120 ms. Na Cronologia, cada acontecimento usa um link simples que chama o roteador ao clicar, em vez do `Link` do TanStack (2.000 links do roteador custavam 327 ms no Windows), e desenha os 100 primeiros momentos antes do resto, com `content-visibility: auto`. A medição na tela conta a primeira tela (meta de 300 ms) e registra a lista completa com meta de 2 s. A ficha também desenha o topo e as duas primeiras seções antes do resto (`useAfterFirstFrame`). |
| 2.3 | Revisão com a taste-skill (pedido do autor): só as regras de sistema valem para um aplicativo de escrita (uma escala de cantos, botões com resposta ao clique, um só visual de link, sem ícones na navegação). As regras de sites de empresa (heróis, fotos, uma seção por tela) não se aplicam. |

## FASE 3: decisões do plano

Plano da FASE 3 aprovado pelo autor do projeto em 2026-12-11, com as cinco recomendações aceitas.

| Tema                        | Decisão                                                                                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Storyboard                  | Arrastar uma cena reorganiza o manuscrito de verdade, pelo mesmo mover da estrutura do livro; desfaz-se arrastando de volta.                                                 |
| Cartão e cena               | Cada cartão pertence a um quadro e pode apontar para uma cena. O planejamento da cena (situação, ponto de vista, linhas, objetivo, conflito, desfecho) fica na própria cena. |
| Grafo do Mapa de relações   | Dependência nova `d3-force` 3.0.1 (ISC, sem serviço externo), só para calcular posições; o desenho é SVG do próprio Enredo.                                                  |
| Tons das linhas de enredo   | Oito tons discretos da paleta papel e tinta, sempre com o nome escrito; o "lacre" continua sendo o único destaque.                                                           |
| Cenas fora da ordem         | Aviso, não erro, com "marcar como intencional". Conflitos: personagem em dois lugares ao mesmo tempo, antes de nascer ou depois de morrer, ponto de relação fora de ordem.   |
| "Timeline" da especificação | Vistas salvas da Cronologia (faixas por personagem, lugar ou linha), sem cópia dos acontecimentos.                                                                           |

## FASE 3: ajustes durante a execução

| Etapa | Ajuste                                                                                                                                                                                                                                                                                                                                                                             |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.2   | Mover cenas pelo teclado no Storyboard usa Alt + setas, como na estrutura do livro (1.2), em vez de Espaço + setas: o mesmo gesto nas duas telas. ← e → andam uma posição (passando ao capítulo vizinho na borda); ↑ e ↓ vão ao fim do capítulo anterior ou ao começo do seguinte. O menu da cena tem as mesmas ações e "Mover para o fim de" cada capítulo.                       |
| 3.4   | Ordem dos pontos de um arco: os marcados por uma cena (direto ou por um cartão ligado a uma cena) seguem a ordem do livro dentro dos lugares que ocupam; os livres (sem marca, ou marcados por cartão sem cena ou por acontecimento) ficam onde o autor os pôs. Mover uma cena no livro reordena o arco sozinho. Por isso dois pontos na ordem do livro não trocam de lugar à mão. |
| 3.4   | Um arco é de uma ficha ou de uma linha, nunca dos dois. Com o assunto na lixeira, o arco some e volta com ele; com o assunto apagado de vez, o arco fica sem dono e continua editável. Até 200 pontos por arco. Apagar um ponto é definitivo, com Desfazer na hora (recria o ponto no mesmo lugar), como pedia a tabela simples do plano; arcos inteiros vão para a Lixeira.       |
| 3.2   | O Storyboard deixa as cenas fora do filtro esmaecidas, com "fora do filtro" para leitores de tela, em vez de escondê-las: a ordem do capítulo continua visível e arrastar não salta posições escondidas.                                                                                                                                                                           |
| 3.5   | A migração `0019` guarda só os mapas salvos (filtros e posições fixadas). As vistas da Cronologia e os conflitos ignorados vão para a migração da etapa 3.6, junto com as regras que os usam, e a busca de linhas e cartões para a da 3.7: nenhuma tabela nasce antes da regra que a preenche.                                                                                     |
| 3.5   | "Como estavam até o capítulo X": uma relação aparece a partir do capítulo do primeiro momento da evolução dela, com o estado do último momento até o capítulo escolhido. Só capítulos recortam; as cenas contam como do capítulo delas; a ordem atravessa os livros. Relação sem momentos aparece sempre, com o estado atual.                                                      |
| 3.5   | O mapa geral com mais de 150 fichas abre centrado na ficha com mais ligações, a dois passos (o risco anotado no plano), com um aviso; o autor pode voltar ao geral. Acima de 120 fichas, os nomes aparecem só na escolhida, nas vizinhas, no centro e nos achados da busca.                                                                                                        |
| 3.5   | Apagar um mapa salvo é definitivo, com confirmação, sem Lixeira: ele só guarda filtros e posições; fichas e relações não são tocadas. Num mapa salvo, cada mudança de filtro ou fixação grava na hora; o mapa sem nome guarda tudo só na tela até ser salvo.                                                                                                                       |
| 3.5   | Abaixo de 1.280 px de largura, os filtros do mapa ficam atrás do botão "Filtros do mapa", para o desenho ter espaço na janela mínima (960 × 640). O desenho nunca é ampliado além do tamanho real: mapas pequenos ficam no centro, mapas grandes encolhem para caber.                                                                                                              |
| 3.1   | Linhas e cartões entram na busca do projeto na etapa 3.7, junto com as telas para onde o resultado leva (migração nova, agora `0021`). Na 3.1 ficou só o núcleo, sem resultado que não abre nada.                                                                                                                                                                                  |

| 3.6 | Os avisos saem de `timeline_get` e vão para o comando `timeline_checks`, com tela própria (Verificação); a Lista mostra só quantos estão em aberto e o caminho até lá. Só "cena fora da ordem" é aviso; as outras seis regras são conflitos. Nada é bloqueado. |
| 3.6 | Marcar como intencional exige motivo (1 a 500). A marca vale para a chave da situação (regra + itens): se a situação some, a marca fica sem efeito; se volta igual, volta marcada. |
| 3.6 | Cena fora da ordem: cada livro conta à parte; vale o acontecimento ligado mais antigo de cada capítulo ou cena; o aviso aponta a cena e a que, antes dela, chegou mais longe no tempo. Relação fora de ordem compara acontecimentos com acontecimentos e itens do livro com itens do livro, nunca um com o outro. |
| 3.6 | Faixas da régua: um acontecimento entra na faixa do personagem que participa dele; na do lugar onde acontece e dos lugares que o contêm ("Fica em"); na da linha das cenas ligadas a ele (ou das cenas de um capítulo ligado). Sem faixas escolhidas, a régua mostra todos os acontecimentos numa faixa só. Até 40 faixas por vista. |
| 3.6 | Marcas do eixo da régua vêm do núcleo, no calendário escolhido: anos (de 1 em 1 até de 500 em 500 ou mais, sem ano zero, eras escritas só quando não são a atual) acima de 3 anos, meses acima de 45 dias, dias abaixo disso; no máximo 600. A tela mostra só as que cabem, anos antes de meses. "Ajustar" cabe tudo na largura; "Aproximar" dobra a escala até 400.000 px. |
| 3.6 | Apagar uma vista salva é definitivo, com confirmação, sem Lixeira (ela só guarda o tipo e a ordem das faixas). Renomear não grava as faixas mudadas: isso é o "Gravar na vista". |

## Validação da fase 3 no Windows

Em 2026-12-12, após o bloqueio de cobrança do GitHub Actions na 3.7, o autor optou por
manter o repositório privado no GitHub e executar a validação e a geração do instalador
localmente. O script `validar-e-compilar.ps1` executa as etapas no Windows x64. A versão
do workflow neste branch usa disparo manual. A instalação de teste do pacote em uma
máquina limpa e a verificação em Linux continuam separadas da rotina local.

## Premissas adotadas (ambiguidades da especificação)

Valem até decisão em contrário.

- "Primeira versão" (seção 24) é a versão 1.0, ao fim das fases 5 e 6. As fases anteriores geram
  versões 0.x instaláveis.
- Notes & Research e Asset Manager entram na FASE 2. O armazenamento mínimo de imagens entra na
  FASE 1, por causa das capas. Importação e exportação de projetos entram com o backup, na FASE 1.
- Manuscritos têm versões completas; fichas e relações têm registro de alterações por campo.
- O estado de cânone vale por entidade e por campo. "Contradictory" é um registro que liga duas
  informações em conflito. Na 4.4 o registro fica na conversa do projeto junto das duas
  citações e da decisão. A alteração aprovada entra também no histórico da ficha.
  Ausência de classificação na ficha significa "A classificar". Ausência no campo
  significa herdar. Um campo explicitamente "A classificar" não herda o padrão.
  Os avisos da cronologia continuam locais e conservam suas marcas de intencionalidade.
- O modo "Pesquisador" da IA consulta apenas o material do projeto, sem busca na web.
- Na 4.5, os quatro modos literários são consultivos. Cada observação precisa de
  uma citação conferida no recorte enviado. Uma lacuna pode ser a única resposta.
  A correspondência literal não assegura a validade da interpretação.
- A recuperação de contexto da IA começa lexical (nomes, vínculos e busca textual).
- Interface em português do Brasil, com textos em arquivos de tradução. Código em inglês.
- O aplicativo não tem telemetria.

## Pendências de decisão

| Tema                                                             | Quando decidir        |
| ---------------------------------------------------------------- | --------------------- |
| Validar a prova local de PDF e a distribuição offline no Windows | Antes de fechar a 5.7 |
| Atualização automática e assinatura de código                    | FASE 6                |

## Ensaio de PDF da etapa 5.1

**Recomendação técnica provisória de 13/12/2026.** Usar Typst no protótipo de
diagramação. Manter a saída de cada revisão em memória e mostrar ao autor as mesmas
páginas que seriam gravadas. A escolha definitiva depende das verificações abaixo.
A prévia 0.5.1 do Enredo entrega TXT. Nenhum desses motores vai no instalador atual.

### O que foi medido

Em Linux x64, execute `python3 scripts/ensaio-pdf.py`. Cada prova começa em um novo
processo Python 3.12, usa A5, margem de 18 mm, Liberation Serif a 11 pt, texto
justificado e idioma pt-BR. A prova curta tem três parágrafos numerados. A longa
repete o mesmo trecho 1.200 vezes, com numeração, travessões, aspas e acentos.
São 51.607 itens separados por espaços, incluindo título e fecho. O ensaio usa
apenas dados sintéticos internos. Não use interpolação de manuscritos em código Typst.

| Rota                | Prova | Páginas |  Tempo | RSS principal | RSS do filho | PDF em bytes |
| ------------------- | ----- | ------: | -----: | ------------: | -----------: | -----------: |
| Typst               | curta |       1 | 0,15 s |      38,4 MiB |            — |       16.658 |
| Pandoc e WeasyPrint | curta |       1 | 0,38 s |      52,5 MiB |     46,3 MiB |        6.466 |
| Typst               | longa |     160 | 0,36 s |     106,8 MiB |            — |      433.786 |
| Pandoc e WeasyPrint | longa |     172 | 2,84 s |      95,3 MiB |     90,1 MiB |      179.418 |

Uma execução por célula, incluindo carregamento do motor e gravação. O tempo exclui
a validação. Os picos de memória residente do processo principal e do Pandoc foram
medidos separadamente e podem ter ocorrido em instantes diferentes. As entrelinhas
e a composição de parágrafos diferem entre motores. A contagem de páginas por si
só não mede a qualidade.

Nas quatro provas, `pdffonts` confirmou a incorporação da fonte e `pdftotext`
recuperou a sequência completa após normalização NFKC, junção das palavras partidas
no fim da linha e normalização de espaços. A inspeção automática não detectou uma
primeira linha isolada no fim da página nem uma última linha isolada no começo,
usando os marcadores fixos dos parágrafos. Foram extraídos 6 e 2.400 hífens de
fim de linha com WeasyPrint e zero com Typst. Essa contagem não comprova a correção
silábica nem distingue todas as quebras visuais. Conferir também textos variados,
nomes próprios, páginas com títulos, citações, linhas curtas e palavras muito longas.

### Dependências e limites

- **[Typst](https://github.com/typst/typst).** O pacote Python `typst==0.15.2`
  executou o motor Rust no processo. É um ensaio da composição. Ainda falta medir
  integração Rust direta, renderização da prévia, fontes empacotadas e tamanho final.
  Os metadados do pacote indicam Apache-2.0. A implementação deve fornecer somente
  fontes locais aprovadas e impedir acesso a arquivos, pacotes e rede pelo manuscrito.
- **[Pandoc](https://github.com/jgm/pandoc) e [WeasyPrint](https://github.com/Kozea/WeasyPrint).**
  Pandoc 3.1.11.1 em processo auxiliar transforma Markdown em HTML5. WeasyPrint 70.0
  aplica CSS local e gera o PDF. Foram usados Pango 1.56.3, pydyf, cffi, tinyhtml5,
  tinycss2, cssselect2, Pyphen, Pillow e fontTools. O pacote Debian do Pandoc
  indica GPL-2.0 ou posterior e o WeasyPrint inclui licença BSD de três cláusulas.
  Essa rota gerou PDFs menores, com mais componentes para empacotar.
- **Comuns.** Liberation Serif do sistema (SIL OFL 1.1). Poppler fornece
  `pdfinfo`, `pdffonts` e `pdftotext` apenas para a conferência. O registro das
  licenças dos pacotes testados não substitui o inventário da distribuição final.

**Antes da decisão final.** Comparar em instalação limpa de Windows 10 e 11 sem
rede, verificar componentes transitivos e avisos de redistribuição, medir o aumento
do instalador sobre os 8.472.195 bytes da 0.5.1, verificar hifenização, glifos e
viúvas visualmente e provar que a prévia usa os mesmos bytes da saída. Reabrir a
escolha se o protótipo embutido perder texto ou exigir acesso externo.

## PDF local na etapa 5.4

Em 13/12/2026 a versão 0.5.4 passou a usar o paginador da 5.3 com métricas de
glifos e escrita direta em Rust. O ensaio da 5.1 antecedeu a existência desse
paginador. Introduzir uma segunda composição com Typst exigiria recalcular quebras,
números do sumário e lombada. Agora a mesma sequência de linhas gera as páginas e
o PDF. O PDF.js exibe uma cópia dos bytes mantidos pelo núcleo e só carrega ao abrir
uma prova. A aba de impressão do TXT e o rascunho interativo da capa são aproximados.

- `author-print` recebe os textos e pixels autorizados. Usa `pdf-writer`, `ttf-parser`,
  `image` e `flate2`. Fontes locais incorporadas com mapa Unicode incluem Literata,
  IBM Plex Sans e Liberation Mono em quatro variantes. O script `scripts/fontes-pdf.py`
  reproduz as duas famílias variáveis a partir das dependências locais. Liberation
  Mono usa os arquivos estáticos do pacote Debian `fonts-liberation2`.
- A prova do miolo comporta até 5.000 páginas. O editor recorta os pixels antes de
  codificá-los de novo, descarta metadados e sinaliza resolução inferior a 300 ppp.
  A capa aberta tem largura de dois cortes, lombada e duas sangrias. A altura soma
  duas sangrias ao corte. Há caixas de corte e sangria, texto a 8 mm das bordas de
  corte e lombada lisa. A confirmação acompanha a paginação do livro inteiro.
- Para o aceite da 5.7, conferir no Windows a instalação sem rede com WebView2 já
  instalado, impressão física, fidelidade tipográfica, leitura assistiva e uso de
  memória com livros grandes. Arquivos em RGB, com repertório de glifos limitado
  às fontes locais. Hifenização automática, PDF/X e conversão CMYK estão fora da 5.4.

## EPUB local na etapa 5.5

Em 14/12/2026, o Enredo passou a gerar EPUB 3 de texto adaptável. Cada parte,
capítulo ou elemento editorial recebe XHTML próprio, com as cenas no capítulo.
A ordem segue o mesmo recorte transacional do TXT e do PDF. O núcleo converte
os blocos validados e escapa o texto em XML. Caracteres proibidos, tipos
desconhecidos e listas com início acima de 2.147.483.647 interrompem a geração.
O limite do corpo convertido e do pacote final é de 32 MiB cada. O controle de
seções limita a sequência até o fim do manuscrito a 4.096 entradas.

O pacote usa nomes sequenciais e identificador novo, sem caminhos do computador.
A entrada inicial é `mimetype` sem compressão. O sumário XHTML obrigatório pode
também participar da leitura na posição definida na edição. Um NCX de
compatibilidade oferece os mesmos destinos em leitores que dependem desse
índice. Durante o teste, o MuPDF abriu os capítulos, mas o painel de navegação
só mostrou os destinos após a inclusão do NCX.

A frente é um PNG RGB de até 1.920 pixels no lado maior. O núcleo reaproveita
o recorte, as posições e as métricas da prova impressa. A biblioteca
`ab_glyph_rasterizer` desenha os contornos da Literata. O leitor recebe a
imagem já composta e a descrição alternativa. O texto do miolo permanece
selecionável. O idioma identifica o conteúdo, sem tradução automática dos
rótulos editoriais em português.

A interface recebe os fragmentos do pacote, a sequência e a frente opcional.
O processo nativo retém o arquivo final até a troca da prova ou o encerramento
da sessão. A gravação usa o mesmo protocolo de confirmação, revisão, cancelamento
e substituição segura aplicado ao PDF. O EPUBCheck é uma ferramenta de teste,
sem dependência de Java no aplicativo. Não houve migração de banco.

## DOCX local na etapa 5.6

Em 14/12/2026, passamos a gerar um pacote Office Open XML Transitional em Rust
com o ZIP que já distribuímos. EPUB e DOCX compartilham o instantâneo do livro, o
recorte, o texto alternativo, a conferência e a gravação. Cada saída interpreta os
blocos validados diretamente. O arquivo de revisão não contém HTML embutido,
macros, relações externas, caminhos, comentários do projeto ou o original da capa.

Os estilos de título 1 e 2 identificam partes e capítulos conforme a hierarquia.
Títulos de cena usam o nível 3 e títulos internos usam 4 a 6. O campo TOC inclui
apenas os níveis 1 e 2. Os links iniciais usam marcadores distintos mesmo com
títulos repetidos. O editor calcula as páginas quando o autor atualiza o índice.
Cada lista tem contador próprio e início explícito. Acima dos nove níveis aceitos
pelo DOCX, a operação falha sem descartar o restante do texto.

O DOCX usa margens fixas e a frente opcional como uma imagem com descrição.
Aberturas ímpares viram quebras simples. A numeração opcional é contínua desde
a primeira página. Fontes ficam por nome. A aparência no destino depende das
fontes locais e do paginador do editor. A conferência visual de impressão é o PDF.
