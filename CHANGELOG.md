# Changelog

Mudanças visíveis de cada versão. O formato segue o
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o
[Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [1.0.0] — 2026-12-14

Primeira versão estável para Windows x64. Inclui escrita, planejamento, revisão,
backups e publicação em quatro formatos. Consulte o [relatório da versão](docs/RELATORIO_FASE_6_7.md)
para conferir os pacotes, as verificações e as limitações conhecidas.

## Histórico das prévias

### Adicionado

- Prévia 0.5.7 para Windows x64 com guia por formato, dois exemplos de DOCX no
  pacote portátil e verificação reproduzível das exportações de demonstração.
  O perfil é separado das versões anteriores. Importe uma cópia de backup.
- Etapa 5.6 em **Publicar → DOCX · Revisão editorial**. O livro ou intervalo de
  capítulos pode ser editado com estilos, listas, citações e um sumário atualizável.
  A prévia permite conferir a estrutura e um exemplo de abertura de página.
  A frente opcional leva texto alternativo e a revisão preserva o manuscrito original.

- Prévia 0.5.5 para Windows x64. A pena dourada passa a identificar o Enredo.
  Em **Publicar**, o EPUB traz texto adaptável, sumário navegável, idioma e
  frente da capa com texto alternativo. A prévia permite testar largura e
  tamanho do texto, percorrer seções pelo teclado e exportar o livro ou um trecho.

- Prévia 0.5.4 para Windows x64. **Publicar** ganhou PDFs de miolo, frente e capa
  aberta. A edição guarda recortes de imagens do acervo sem modificar os originais.
  A prova usa o arquivo gerado no computador e verifica alterações antes de salvar.
  A capa aberta exige medidas da gráfica e confirmação da paginação. O sumário
  conserva o número lógico de capítulos mesmo quando a abertura omite o fólio.
- Etapas 5.2 e 5.3. Modelos editoriais e textos por livro, sumário, diagramação
  e conferência de páginas pares e ímpares.

- Prévia 0.5.1 para Windows x64. **Publicar** permite conferir um livro inteiro
  ou capítulos consecutivos e exportar em TXT. A prévia avisa sobre itens vazios.
  Mudanças no livro, nas opções ou no destino exigem nova conferência.

- Prévia 0.4.7 para Windows x64. Roteiro de 30 casos em português, preparação de
  leituras para comparação cega e verificações de teclado na escolha da IA.
  O script do Windows ganhou a etapa opcional `IA` com o Ollama local.

- Ollama local sem chave e acesso opcional às APIs da OpenAI, Anthropic e Gemini.
  O destino aparece antes do envio e no histórico. A revisão avisa quando a seleção
  ficou incompleta e explica como reunir o trecho novamente (etapa 4.6).

- Quatro leituras em **Fontes da IA → Modos literários**. O Analista narrativo,
  o Consultor de personagens, o Planejador e o Pesquisador usam os trechos
  revisados e mostram as citações junto de cada observação. O autor pode abrir
  as origens, conferir hipóteses e identificar informações que faltam (etapa 4.5).

- Cânone por ficha e campo, com controle de material provisório. O Guardião de
  continuidade reúne a verificação temporal local e a comparação opcional de trechos
  com duas citações por conflito. Propostas aprovadas entram no histórico da ficha (etapa 4.4).

- Assistente de escrita com Gemini Flash Lite pelo FreeLLMAPI Desktop. A revisão local
  das fontes antecede o envio. As propostas mostram as alterações antes da inserção.
  As conversas acompanham o projeto e os backups (migração 0022).

- Aplicativo de desktop Enredo, com janela principal, navegação lateral e as telas Início e
  Configurações.
- Tema escuro (padrão) e tema claro. A escolha fica salva e é aplicada antes de a janela aparecer.
- Tela de Diagnóstico, com versões do aplicativo e do sistema, pasta de dados, estado e integridade
  do banco, e botão para abrir a pasta de logs.
- Banco de dados local do aplicativo (`app.db`), criado na primeira execução.
- Proteção dos dados: backup automático antes de atualizar a estrutura de um banco que já tem
  dados; bancos corrompidos ou criados por uma versão mais nova não são alterados e o problema é
  mostrado na tela.
- Logs diários em arquivo, guardados por 14 dias.
- Instância única: abrir o aplicativo de novo traz a janela existente para a frente.
- Configuração do instalador para Windows (NSIS, instalação por usuário, em português).

- Aviso claro quando a interface é aberta em um navegador comum, fora do aplicativo, explicando como
  abrir o Enredo.
- Biblioteca de projetos, agora a tela inicial: criar, abrir, editar informações, duplicar, arquivar
  e desarquivar. Cada projeto fica em uma pasta própria, com o seu banco de dados. O Diagnóstico
  mostra onde os projetos estão guardados.
- Tela do projeto, com nome, descrição, gênero e datas.
- Aviso quando a pasta de um projeto saiu do lugar. Nada é apagado, e o projeto reaparece quando a
  pasta volta.

- Livros dentro de cada projeto: criar, editar, mudar a ordem, arquivar e excluir.
- Estrutura de cada livro em partes, capítulos e cenas, com título e resumo. A ordem muda pelo
  menu de cada item, pelo teclado (Alt + setas) ou arrastando pela alça.
- Lixeira do projeto: o que é excluído vai para lá com tudo o que há dentro, pode ser desfeito na
  hora ou restaurado depois, e só é apagado de vez com confirmação.
- Verificação de estrutura na tela do projeto, que confere se capítulos e cenas estão no lugar
  certo sem alterar nada.

- Tela de escrita: clicar em um capítulo ou cena abre o texto, com a estrutura do livro ao lado
  para ir de um texto a outro. Negrito, itálico, sublinhado, três níveis de título, citação e
  listas, pela barra de ferramentas ou pelos atalhos de sempre. Corretor ortográfico do sistema
  ligado, em português.
- Salvamento automático: o texto é salvo sozinho logo depois de uma pausa, ao trocar de texto,
  quando a janela perde o foco e antes de ela fechar. A tela mostra "Alterações não salvas",
  "Salvando…", "Salvo às hh:mm" ou "Erro ao salvar" (com nova tentativa e opção de copiar o
  texto). Se o texto tiver sido gravado por outro caminho, nada é sobrescrito: as duas versões
  aparecem para escolha.
- Contagem de palavras e caracteres no texto, e de palavras na estrutura e na lista de livros.

- Histórico de versões de cada texto, no botão "Histórico" da tela de escrita. O Enredo guarda
  versões sozinho enquanto você escreve (no máximo uma a cada 10 minutos), ao fechar o texto e
  ao fechar o projeto; você pode salvar versões com nome a qualquer momento. Dá para abrir
  qualquer versão para ler e restaurá-la; o texto atual é guardado antes, então restaurar sempre
  tem volta. Versões automáticas antigas vão sendo espaçadas (todas por um dia, uma por hora até
  uma semana, uma por dia até 90 dias); as com nome nunca são apagadas sozinhas.
- Aviso na tela do projeto quando o Enredo não foi fechado normalmente da última vez (queda de
  energia, processo encerrado à força), com cada texto alterado naquela sessão e a hora do
  último salvamento.
- Backups do projeto em arquivo `.enredo` (um zip com o banco, os arquivos do projeto e uma
  descrição com a verificação de cada arquivo): "Fazer backup agora" na tela do projeto, lista
  dos backups com tipo, data e tamanho, e restauração sempre como projeto novo.
- Backup automático, ligado por padrão: a cada 30 minutos de edição e ao fechar um projeto
  alterado, guardando os 10 mais recentes de cada projeto. Backups manuais nunca são apagados.
- "Importar backup" na Biblioteca. Um backup danificado, adulterado ou de versão mais nova é
  recusado com o motivo em português, e nada é criado.
- Excluir projeto, na tela do projeto e no menu do cartão: pede o nome digitado e faz um backup
  final antes de apagar.
- Seção Backups em Configurações: pasta dos backups (padrão `Documentos\Enredo\Backups`),
  backup automático e quantos guardar.

- Separador de cena (`* * *`) pelo botão da barra, por Ctrl+Alt+Enter ou digitando `***` e
  espaço no começo de uma linha.
- Comentários presos a um trecho do texto (selecione e use o botão ou Ctrl+Alt+M) e notas sobre
  o texto inteiro, no painel "Comentários". Dá para resolver, reabrir, editar e excluir (com
  confirmação). Se o trecho comentado for apagado, o comentário continua no painel, marcado como
  "Trecho apagado".
- Localizar e substituir (Ctrl+F), no texto aberto ou no livro inteiro, com opção de diferenciar
  maiúsculas e de procurar só palavras inteiras. Substituir no livro pede confirmação e guarda
  antes uma versão de cada texto alterado no histórico.
- Metas: meta de palavras de cada livro, com barra de progresso na lista de livros e na
  estrutura, e meta diária do projeto, com as palavras escritas hoje no rodapé do editor.
- Modo foco (Ctrl+Shift+F ou o botão "Modo foco"): esconde a navegação, a estrutura e o
  cabeçalho e deixa só o texto. Esc volta.
- Capas: uma imagem (PNG, JPEG ou WebP, até 10 MB) para o projeto, na seção "Capa", e para cada
  livro, pelo menu do livro. A imagem fica guardada dentro do projeto e vai junto nos backups.
- Os cartões da Biblioteca mostram a capa e o progresso: palavras escritas e, se os livros têm
  metas, a barra da soma delas.

- Personagens e Mundo: fichas para personagens e para 18 categorias do mundo (lugares,
  sociedades, seres, coisas, ideias e acontecimentos), cada uma com o seu modelo de campos.
  Apelidos, resumo, seções que podem ser ocultadas em cada ficha, ligação entre fichas (por
  exemplo, o local de nascimento de uma personagem), histórico de cada campo com volta ao valor
  anterior, duplicar e lixeira.
- Com um projeto aberto, a barra lateral mostra as seções dele: Manuscrito, Personagens, Mundo,
  Lixeira e Ajustes.
- Ajustes do projeto: criar, renomear, ocultar, ordenar e excluir categorias de fichas; criar,
  duplicar e renomear modelos. Editor de modelo com seções e campos (acrescentar, renomear, mover,
  ocultar, remover) e opções dos campos de escolha. Nada que já foi escrito se perde: o que sai
  do modelo fica em "Fora do modelo" na ficha.
- Na ficha: editar o modelo, trocar de modelo e criar um modelo a partir dela.
- Personagens aceita mais de uma categoria (por exemplo, "Deuses" ao lado de "Personagem").
- Relações entre fichas: família, amizade, romance, mentoria, onde nasceu, a que pertence e
  outros tipos, ou tipos criados pelo autor. Cada relação se lê de cada lado ("orienta" /
  "aprende com"), com estado atual, intensidade de 1 a 5, descrição, história e uma evolução em
  momentos ligados a acontecimentos ou a capítulos e cenas. Filtro por tipo na ficha.
- Cronologia: acontecimentos em ordem, numa régua com a data à esquerda, os simultâneos lado a
  lado e faixas dos períodos (eras, reinados, guerras). Filtro por ficha e por período, lista dos
  acontecimentos sem data em ordem escolhida e avisos de coisas que parecem não fechar (fim antes
  do começo, personagem em dois lugares ao mesmo tempo, antes de nascer ou depois de morrer).
- Na ficha de um acontecimento: início e fim, participantes com papel e capítulos e cenas ligados.
- Calendários do mundo nos Ajustes: meses, eras, semana, horas do dia, ano bissexto e onde o
  calendário começa em relação ao gregoriano. A Cronologia mostra as datas em qualquer um deles.
- Datas nas fichas com nome do mês, era e hora opcional, no calendário escolhido.
- Notas do projeto: pesquisa, ideias e referências, com categoria, texto formatado, tags, ligações
  com fichas, capítulos e cenas, links externos (abertos no navegador depois de confirmar) e
  arquivos anexados.
- Acervo de arquivos: imagens (PNG, JPEG, WebP), documentos (PDF, TXT, MD, DOCX, ODT) e áudio (MP3,
  OGG, WAV, M4A), até 50 MB cada, em pastas, com nome, origem, descrição e tags. O conteúdo é
  conferido na importação; o mesmo arquivo não é copiado duas vezes. Imagens e áudio aparecem no
  Enredo; documentos abrem no programa padrão.
- Na ficha: imagem principal escolhida do acervo, tags e uma seção com as notas e os arquivos
  ligados. Campos de imagem dos modelos passaram a funcionar.
- Notas e arquivos excluídos vão para a Lixeira do projeto.
- Fichas do Mundo mais completas: cada categoria pronta (Lugar, Cidade, País, Continente, Planeta,
  Organização, Facção, Cultura, Civilização, Religião, Espécie, Criatura, Objeto, Artefato,
  Tecnologia, Sistema de poderes, Conceito e Acontecimento) tem seções e campos próprios. Projetos
  existentes recebem os campos novos sem perder nada.
- Categoria nova pode começar de uma cópia própria de outro modelo, e o editor do modelo abre logo
  em seguida para acrescentar seções e campos.
- Busca no projeto inteiro (item "Buscar" na barra lateral ou Ctrl+K): texto dos capítulos e
  cenas, fichas de todas as categorias, relações e notas, sem diferença de acentos nem de
  maiúsculas, com o trecho encontrado em destaque.
- Projetos grandes: a busca fica pronta em segundo plano ao abrir o projeto, e ligar fichas às
  cenas ficou mais de dez vezes mais rápido com milhares de fichas.
- Painel "Nesta cena" no editor: liga personagens, lugares e outras fichas ao capítulo ou cena, e
  sugere as fichas citadas no texto. A ficha mostra "Aparece em", com link para cada texto.

- Módulo Enredo no projeto. Linhas de enredo (trama principal, subtramas e arcos de personagem),
  com tipo, situação, tom e personagem, e a lista das cenas por onde cada linha passa.
- Storyboard: o livro em faixas de capítulos, com as cenas lado a lado (situação, ponto de vista,
  linhas e palavras) e filtros por linha, situação e ponto de vista. Arrastar uma cena, ou usar
  Alt + setas, muda a ordem do manuscrito.
- Planejamento da cena no painel do editor: situação, ponto de vista, linhas de enredo, objetivo,
  conflito e desfecho.
- Linhas de enredo excluídas vão para a Lixeira do projeto.
- Quadros de enredo: colunas que o autor nomeia e uma faixa por linha de enredo, começando em
  branco, em três atos, em quatro partes ou com os capítulos de um livro. Cartões com tipo,
  situação, resumo, fichas citadas e linhas; arrastar, Alt + setas ou menu para mover.
- "Criar cena a partir do cartão": a cena entra no fim do capítulo escolhido, com o título, o
  resumo, a situação, as linhas e as fichas do cartão.
- Quadros e cartões excluídos vão para a Lixeira, com Desfazer na hora.
- Arcos: a trajetória de uma personagem (ou de qualquer ficha) ou de uma linha de enredo, ponto a
  ponto, com estado, tensão de 1 a 5 e nota. A linha de tensão mostra o arco ao longo do livro e a
  tabela logo abaixo diz o mesmo em texto. Cada ponto pode ser marcado por uma cena, um cartão ou
  um acontecimento; os marcados por cena seguem a ordem do livro sozinhos.
- "Arcos" na ficha e na linha de enredo, com "Desenhar um arco" a partir delas.
- Mapa de relações, no Mundo e em "Ver no mapa" na ficha: as fichas como pontos e as relações
  como fios, com filtros por ficha central e distância (um ou dois passos), categorias e tipos,
  busca pelo nome e "como estavam até o capítulo X". Ao lado, a lista "Fichas no mapa" diz o
  mesmo em texto, pelo teclado (Enter abre a ficha). Arrastar uma ficha a fixa no lugar.
- Mapas salvos: guardam os filtros e as fichas fixadas, com nome; renomear e apagar.
- Verificação da Cronologia: conflitos (personagem em dois lugares ao mesmo tempo, antes de nascer
  ou depois de morrer, datas que não fecham, momento de relação fora de ordem) e avisos (cena que
  vem depois no livro mas conta algo anterior), cada um com o porquê e links para os
  acontecimentos, fichas e cenas. "Marcar como intencional", com o motivo, e "Voltar a avisar".
- Régua da Cronologia: o tempo em escala real, com os períodos e faixas por personagem, lugar ou
  linha de enredo; aproximar, afastar e ajustar; vistas salvas com nome.

- A busca do projeto (Ctrl+K) encontra linhas de enredo e cartões e abre o resultado no lugar
  certo. Em “Nesta cena”, clique em uma linha ou em um cartão ligado à cena para abri-lo.
  Os cartões na ficha de uma linha também abrem o quadro de origem.

### Alterado

- A Cronologia ganhou três vistas (Lista, Régua e Verificação). Os avisos saíram do fim da Lista
  para a Verificação; a Lista mostra quantos estão em aberto.

- Visual novo, mais editorial e calmo para longas sessões: fontes Literata (texto e títulos) e
  IBM Plex Sans (interface), cores de papel e tinta com um só destaque, listas em linhas no lugar
  de cartões e sem animações de zoom.

- A tela "Início" deu lugar à Biblioteca. A versão do aplicativo continua em Configurações,
  Diagnóstico.
- Na estrutura do livro, clicar em capítulo ou cena abre o texto. Título e resumo continuam no
  menu do item (e no botão "Editar título e resumo" da tela de escrita); clicar em uma parte
  ainda abre a edição.

- Ao fechar, o aplicativo agora encerra o projeto aberto de forma ordenada antes de sair.

### Corrigido

- Os links de cartões no planejamento usam o título e o nome do quadro visíveis como nome
  acessível, inclusive no painel "Nesta cena".
- A régua reaproveita as larguras dos nomes ao ajustar a escala. O mapa grande evita desenhar
  todas as relações antes de abrir na ficha mais conectada.

### Observações

- O instalador de teste para Windows x64 é gerado localmente, com SHA-256. A versão 0.1.0
  continua em desenvolvimento.
