# Roadmap

Estado das fases definidas na seção 26 da `MASTER_SPECIFICATION.md`, com os ajustes aprovados em
`DECISIONS.md`. Uma fase só começa depois que a anterior cumpre os critérios de aceitação e o plano
da nova fase é aprovado.

| Fase | Escopo                                                                                 | Estado                                       |
| ---- | -------------------------------------------------------------------------------------- | -------------------------------------------- |
| 0    | Fundação: repositório, núcleo, banco, casca Tauri, interface base, testes, CI          | Concluída e aceita em 2026-12-10             |
| 1    | Núcleo de escrita: biblioteca, livros, árvore do manuscrito, editor, versões, backup   | Concluída                                    |
| 2    | Mundo: entidades, fichas, relações, notas e pesquisa, acervo de arquivos               | Concluída e aceita em 2026-12-11             |
| 3    | Planejamento narrativo: linhas de enredo, Storyboard, quadros, arcos, mapa, cronologia | Concluída                                    |
| 4    | IA: adaptadores de provedores, contexto do projeto, cânone                             | Em andamento                                 |
| 5    | Publicação, revisão, diagramação e exportação                                          | Incluída na 1.0.0, veja pendências de aceite |
| 6    | Preparação da versão pública para Windows e prévia para Android                        | Windows 1.0.0 liberado, Android planejado    |

## FASE 0: Fundação

| Etapa | Entrega                                                                                         | Estado                                               |
| ----- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 0.1   | Workspace Rust e projeto de interface, com formatação, lint e verificação de tipos              | Concluída                                            |
| 0.2   | `author-core`: abertura do banco, migrações, backup antes de migrar, verificação de integridade | Concluída                                            |
| 0.3   | Casca Tauri: comandos tipados, permissões mínimas, CSP, instância única, logs em arquivo        | Concluída                                            |
| 0.4   | Tipos TypeScript gerados do Rust, com teste que falha quando ficam desatualizados               | Concluída                                            |
| 0.5   | Interface base: navegação por registro de módulos, Início e Configurações                       | Concluída                                            |
| 0.6   | Temas claro e escuro persistidos, com contraste verificado por teste                            | Concluída                                            |
| 0.7   | Testes unitários, de integração e de ponta a ponta sobre o binário real                         | Concluída (Linux e Windows)                          |
| 0.8   | CI e instalador para Windows                                                                    | Concluída: o CI gera o instalador NSIS como artefato |
| 0.9   | Documentação e relatório da fase                                                                | Concluída                                            |

### Encerramento da FASE 0

A compilação, os testes e a geração do instalador foram confirmados no Windows pelo CI. Em
2026-12-10 o autor do projeto abriu o aplicativo no próprio computador e confirmou a janela e o
Diagnóstico. A instalação em uma segunda máquina (Windows 10 e Windows 11) não foi conferida.

### Critérios de aceitação da FASE 0

| Critério                                               | Verificação                          | Resultado                                        |
| ------------------------------------------------------ | ------------------------------------ | ------------------------------------------------ |
| O aplicativo abre e mostra Início e Configurações      | Ponta a ponta                        | Passou (Linux e Windows)                         |
| Só há destinos de navegação que funcionam              | Teste de interface e ponta a ponta   | Passou                                           |
| A troca de tema persiste após reiniciar                | Integração do núcleo e ponta a ponta | Passou (Linux e Windows)                         |
| O diagnóstico mostra dados reais do banco e do sistema | Integração e ponta a ponta           | Passou (Linux e Windows)                         |
| Banco corrompido não é alterado e o erro é mostrado    | Teste do núcleo e ponta a ponta      | Passou (Linux e Windows)                         |
| Banco de versão mais nova é recusado sem alteração     | Teste do núcleo                      | Passou                                           |
| Backup automático antes de migrar banco com dados      | Teste do núcleo                      | Passou                                           |
| A interface só alcança os comandos declarados          | Testes de segurança da casca         | Passou                                           |
| Contraste AA nos dois temas                            | Teste de contraste                   | Passou                                           |
| Segunda instância apenas foca a janela existente       | Ponta a ponta no Windows             | Passou                                           |
| Instalador NSIS gerado e instalável                    | CI no Windows e instalação manual    | Gerado pelo CI; instalação manual não verificada |

## FASE 1: Núcleo de escrita

Plano aprovado em 2026-12-09 (decisões em `DECISIONS.md`). Cada etapa termina com testes passando,
documentação atualizada e CI verde no Windows.

| Etapa | Entrega                                                                                       | Estado    |
| ----- | --------------------------------------------------------------------------------------------- | --------- |
| 1.1   | Biblioteca e projetos: criar, abrir, editar, duplicar, arquivar; catálogo reconstruível       | Concluída |
| 1.2   | Livros e estrutura: partes, capítulos e cenas, reordenação, lixeira, verificador de estrutura | Concluída |
| 1.3   | Editor (Tiptap), protocolo de salvamento, contagens, teste do corretor. Instalador para teste | Concluída |
| 1.4   | Histórico de versões e aviso de sessão interrompida                                           | Concluída |
| 1.5   | Backup `.enredo`, restauração e exclusão de projeto. Instalador para teste                    | Concluída |
| 1.6   | Recursos do editor: separador de cena, notas e comentários, localizar, modo foco, metas       | Concluída |
| 1.7   | Capas                                                                                         | Concluída |
| 1.8   | Fechamento: desempenho, acessibilidade, segurança, documentação e relatório                   | Concluída |

### Etapa 1.1: verificação

| Critério                                                             | Verificação                             | Resultado               |
| -------------------------------------------------------------------- | --------------------------------------- | ----------------------- |
| Criar, editar, arquivar, duplicar e abrir projetos                   | Testes do núcleo e ponta a ponta        | Passou (Linux)          |
| Cada projeto tem pasta e banco próprios; a cópia é independente      | Testes do núcleo e ponta a ponta        | Passou (Linux)          |
| Os projetos persistem depois de reiniciar o aplicativo               | Ponta a ponta                           | Passou (Linux)          |
| Catálogo perdido ou divergente é reconstruído a partir das pastas    | Testes do núcleo                        | Passou                  |
| Pasta ausente: aviso, nenhum arquivo apagado, retorno automático     | Testes do núcleo e ponta a ponta        | Passou (Linux)          |
| Bancos da FASE 0 são atualizados sem perda, com backup               | Testes do núcleo                        | Passou                  |
| A interface não envia caminhos; catálogo adulterado não sai da pasta | Teste do núcleo                         | Passou                  |
| Tudo acima no Windows                                                | CI (compilação, testes e ponta a ponta) | Passou (CI, 2026-12-10) |

### Etapa 1.2: verificação

| Critério                                                              | Verificação                             | Resultado               |
| --------------------------------------------------------------------- | --------------------------------------- | ----------------------- |
| Criar, editar, ordenar, arquivar e excluir livros                     | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Criar partes, capítulos e cenas; editar título e resumo               | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| A hierarquia é garantida pelo núcleo e pelo banco                     | Testes do núcleo                        | Passou                  |
| Reordenar por menu e por teclado, sem perder o foco                   | Testes de interface e E2E               | Passou (Linux)          |
| Reordenar por arrastar e soltar; soltura inválida não muda nada       | E2E, com ações reais de ponteiro        | Passou (Linux)          |
| Excluir vai para a lixeira, com o que há dentro; desfazer e restaurar | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Apagar de vez e esvaziar a lixeira pedem confirmação                  | Testes de interface e E2E               | Passou (Linux)          |
| O verificador encontra cada tipo de problema e não altera nada        | Testes do núcleo                        | Passou                  |
| Projetos da etapa 1.1 ganham as tabelas novas sem perda, com backup   | Teste do núcleo                         | Passou                  |
| A estrutura persiste depois de reiniciar o aplicativo                 | E2E                                     | Passou (Linux)          |
| Tudo acima no Windows                                                 | CI (compilação, testes e ponta a ponta) | Passou (CI, 2026-12-10) |

### Etapa 1.3: verificação

| Critério                                                                   | Verificação                                     | Resultado                        |
| -------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------- |
| Clicar em capítulo ou cena abre o texto; parte e capítulo com cenas não    | Testes de interface e E2E                       | Passou (Linux)                   |
| Salva sozinho depois de uma pausa; "Salvo" só depois da confirmação        | Testes da máquina de salvamento, interface, E2E | Passou (Linux)                   |
| Quatro estados visíveis; erro mantém o texto, tenta de novo e deixa copiar | Testes de interface                             | Passou                           |
| Conflito de revisão não sobrescreve nada; a pessoa escolhe a versão        | Testes do núcleo e de interface                 | Passou                           |
| Salva antes de trocar de texto e antes de fechar a janela                  | Testes de interface e E2E                       | Passou (Linux)                   |
| Formatação (negrito, itálico, sublinhado, títulos, citação, listas)        | Teste de contrato e E2E                         | Passou (Linux)                   |
| O núcleo recusa conteúdo fora da lista e aceita tudo o que o editor gera   | Testes do núcleo e teste de contrato            | Passou                           |
| Contagens pela regra combinada; estrutura e livro mostram palavras         | Testes do núcleo, de interface e E2E            | Passou (Linux)                   |
| Primeira cena de um capítulo com texto fica com esse texto                 | Testes do núcleo e E2E                          | Passou (Linux)                   |
| Projetos da etapa 1.2 ganham a tabela de textos sem perda, com backup      | Teste do núcleo                                 | Passou                           |
| Texto e formatação persistem depois de reiniciar o aplicativo              | E2E                                             | Passou (Linux)                   |
| Tudo acima no Windows                                                      | CI (compilação, testes e ponta a ponta)         | Passou (CI, 2026-12-10)          |
| Corretor ortográfico do Windows em português sublinha erros                | Teste prático no PC do autor                    | Passou (PC do autor, 2026-12-10) |

O aviso de sessão anterior não encerrada normalmente foi movido para a etapa 1.4 (ver
`DECISIONS.md`, "FASE 1: ajustes durante a execução").

### Etapa 1.4: verificação

| Critério                                                                          | Verificação                             | Resultado               |
| --------------------------------------------------------------------------------- | --------------------------------------- | ----------------------- |
| Versão automática no primeiro salvamento e no máximo a cada 10 minutos            | Testes do núcleo e E2E                  | Passou (Linux)          |
| Versão automática ao fechar um texto, o projeto ou o aplicativo, se houve mudança | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Versão manual com nome; nome vazio ou longo demais recusado                       | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Poda: 24 h todas, 7 dias por hora, 90 dias por dia; manuais nunca                 | Testes do núcleo                        | Passou                  |
| Visualizar uma versão sem editar                                                  | Testes de interface e E2E               | Passou (Linux)          |
| Restaurar guarda antes o texto atual; dá para desfazer pelo histórico             | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Restauração recusada se o texto mudou ou se a versão foi adulterada               | Testes do núcleo e de interface         | Passou                  |
| As versões acompanham o texto que passa do capítulo para a cena                   | Teste do núcleo                         | Passou                  |
| Encerramento forçado: o projeto avisa e lista os textos com a hora salva          | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Fechamento normal não gera aviso; cópia de projeto começa sem aviso               | Testes do núcleo e E2E                  | Passou (Linux)          |
| Projetos da etapa 1.3 ganham as tabelas novas sem perda, com backup               | Teste do núcleo                         | Passou                  |
| Tudo acima no Windows                                                             | CI (compilação, testes e ponta a ponta) | Passou (CI, 2026-12-10) |

### Etapa 1.5: verificação

| Critério                                                                            | Verificação                             | Resultado                        |
| ----------------------------------------------------------------------------------- | --------------------------------------- | -------------------------------- |
| Backup manual gera um `.enredo` com manifesto, banco e SHA-256 de cada arquivo      | Testes do núcleo e E2E                  | Passou (Linux)                   |
| Nome do arquivo com o nome do projeto e a hora local; nunca sobrescreve outro       | Testes do núcleo e E2E                  | Passou (Linux)                   |
| Restaurar cria um projeto novo, com outro id e outra pasta, e o mesmo conteúdo      | Testes do núcleo, de interface e E2E    | Passou (Linux)                   |
| Backup danificado ou perigoso é recusado com o motivo; nada é criado                | Testes do núcleo (12 variações) e E2E   | Passou (Linux)                   |
| Entradas inesperadas, caminhos para fora e tamanhos absurdos são recusados          | Testes do núcleo                        | Passou                           |
| Backup automático a cada 30 min de edição e ao fechar projeto alterado; retenção    | Testes do núcleo e E2E                  | Passou (Linux)                   |
| Backups manuais e finais nunca são apagados pela retenção                           | Testes do núcleo                        | Passou                           |
| Excluir projeto exige o nome; faz backup final antes; se ele falha, nada é apagado  | Testes do núcleo, de interface e E2E    | Passou (Linux)                   |
| Pasta de backups trocada só pelo seletor do sistema; a interface não envia caminhos | Testes de interface e do núcleo         | Passou                           |
| Projetos da etapa 1.4 ganham o contador de alterações sem perda, com backup         | Teste do núcleo                         | Passou                           |
| Tudo acima no Windows                                                               | CI (compilação, testes e ponta a ponta) | Passou (CI, 2026-12-10)          |
| Instalar, fazer backup, restaurar e excluir no PC do autor                          | Teste prático no PC do autor            | Passou (PC do autor, 2026-12-10) |

### Etapa 1.6: verificação

| Critério                                                                              | Verificação                             | Resultado               |
| ------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------- |
| Separador de cena só entre blocos de cima, por botão, atalho, `***` ou `<hr>` colado  | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Comentário preso ao trecho por marca com o id; vários no mesmo trecho                 | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Trecho apagado: o comentário continua listado como órfão                              | Testes de interface                     | Passou                  |
| Resolver, reabrir, editar; excluir pede confirmação e tira a marca do texto           | Testes do núcleo e de interface         | Passou                  |
| Notas do autor sobre o texto inteiro, no mesmo painel                                 | Testes do núcleo e de interface         | Passou                  |
| Localizar no texto: através das marcas, maiúsculas e palavra inteira opcionais        | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Substituir no texto: uma ou todas, Ctrl+Z desfaz                                      | Testes de interface                     | Passou                  |
| Substituir no livro: confirmação, versão `beforeReplace` de cada texto, uma transação | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Meta de palavras do livro, meta diária do projeto e palavras de hoje                  | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Modo foco esconde navegação, estrutura e cabeçalho; Esc volta                         | Testes de interface e E2E               | Passou (Linux)          |
| Projetos da etapa 1.5 ganham metas e comentários sem perda                            | Teste do núcleo                         | Passou                  |
| Tudo acima no Windows                                                                 | CI (compilação, testes e ponta a ponta) | Passou (CI, 2026-12-10) |

### Etapa 1.7: verificação

| Critério                                                                               | Verificação                             | Resultado               |
| -------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------- |
| Capa do projeto e de cada livro: PNG, JPEG ou WebP, até 10 MB, conferida pelo conteúdo | Testes do núcleo                        | Passou                  |
| Imagem guardada em `assets/` pelo hash; a mesma imagem é guardada uma vez              | Testes do núcleo                        | Passou                  |
| Trocar ou remover a capa apaga o arquivo que ficou sem uso                             | Testes do núcleo                        | Passou                  |
| Escolha só pelo seletor do sistema; a interface não envia caminhos                     | Testes de interface e de segurança      | Passou                  |
| Capa exibida por endereço `blob:`; a CSP só ganha `blob:` em `img-src`                 | Testes de interface e de segurança      | Passou                  |
| Biblioteca mostra capa e progresso (palavras e soma das metas dos livros)              | Testes do núcleo, de interface e E2E    | Passou (Linux)          |
| Duplicar e restaurar levam a capa e o progresso                                        | Testes do núcleo                        | Passou                  |
| Projetos da etapa 1.6 ganham capas sem perda                                           | Teste do núcleo                         | Passou                  |
| Tudo acima no Windows                                                                  | CI (compilação, testes e ponta a ponta) | Passou (CI, 2026-12-10) |
| Escolher uma capa no seletor do Windows                                                | Teste prático no PC do autor            | Pendente                |

### Etapa 1.8: verificação

| Critério                                                              | Verificação                                                                 | Resultado                                               |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------- |
| Abrir texto de 5.000 palavras em menos de 300 ms                      | Medição do núcleo (`tests/performance.rs`) e na tela (`performance.e2e.ts`) | Passou (Windows no CI: 0,4 ms no núcleo, 50 ms na tela) |
| Salvar texto de 5.000 palavras em menos de 100 ms                     | Medição do núcleo                                                           | Passou (Windows no CI: 5,6 ms)                          |
| Abrir estrutura de livro com 1.000 itens em menos de 200 ms           | Medição do núcleo                                                           | Passou (Windows no CI: 11,7 ms)                         |
| Backup de projeto com 500.000 palavras em menos de 10 s               | Medição do núcleo                                                           | Passou (Windows no CI: 0,6 s)                           |
| Telas sem violações das regras WCAG 2.1 A e AA, nos dois temas        | Auditoria axe-core no aplicativo real (`accessibility.e2e.ts`)              | Passou (Linux e Windows)                                |
| Revisão de segurança: comandos, caminhos, conteúdo, CSP, dependências | Revisão e testes de segurança                                               | Passou; ver `DEVELOPMENT_LOG.md`                        |
| Medições e auditoria no Windows                                       | CI (run 48658924814)                                                        | Passou                                                  |

### Critérios de aceitação da FASE 1

| Critério                                                                                              | Verificação                                    | Resultado                              |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------- |
| Criar, abrir, renomear, arquivar, duplicar e excluir projetos sem perda de dados                      | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)               |
| Livros, partes, capítulos e cenas: criar, mover e reordenar por mouse e teclado; restaurar da lixeira | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)               |
| Escrever, fechar e reabrir o aplicativo e encontrar o mesmo texto                                     | Ponta a ponta                                  | Passou (Linux e Windows)               |
| O estado de salvamento nunca mostra "Salvo" para o que não está no banco                              | Testes com relógio simulado e ponta a ponta    | Passou                                 |
| Revisão antiga nunca sobrescreve a mais nova sem aviso                                                | Testes do núcleo e de interface                | Passou                                 |
| Restaurar uma versão funciona e é reversível                                                          | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)               |
| Backup restaurado idêntico ao original; backup adulterado recusado com explicação                     | Testes do núcleo e ponta a ponta               | Passou (Linux e Windows)               |
| Excluir um projeto sempre deixa um backup restaurável                                                 | Testes do núcleo e ponta a ponta               | Passou (Linux e Windows)               |
| Comentários, notas, localizar e substituir, metas, modo foco e contagens                              | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)               |
| Metas de desempenho da seção 11 do plano                                                              | Medições (etapa 1.8)                           | Passou (Linux e Windows)               |
| Testes, CI e instalador do Windows; instalação conferida pelo autor                                   | CI e teste prático no PC do autor              | Passou (CI; PC do autor em 2026-12-10) |
| Documentação atualizada                                                                               | Revisão                                        | Passou                                 |

Ficam para conferência manual: escolher uma capa no seletor do Windows e instalar em Windows 10
(só Windows 11 foi conferido).

## FASE 2: World Building

Plano aprovado em 2026-12-10 (decisões em `DECISIONS.md`, "FASE 2: decisões do plano"). Trabalho
no branch `fase-2/mundo`.

| Etapa | Escopo                                                                              | Estado    |
| ----- | ----------------------------------------------------------------------------------- | --------- |
| 2.1   | Motor de fichas no núcleo: categorias, modelos, fichas, valores, histórico, lixeira | Concluída |
| 2.2   | Telas de Personagens e Mundo, navegação do projeto                                  | Concluída |
| 2.3   | Personalização de categorias e modelos. Instalador para teste                       | Concluída |
| 2.4   | Relações entre fichas, com tipos do autor e pontos de evolução                      | Concluída |
| 2.5   | Linha do tempo e calendários                                                        | Concluída |
| 2.6   | Notas e acervo de arquivos. Instalador para teste                                   | Concluída |
| 2.7   | Participação nas cenas e busca do projeto (Ctrl+K)                                  | Concluída |
| 2.8   | Fechamento: desempenho, acessibilidade, segurança, documentação e relatório         | Concluída |

### Etapa 2.1: verificação

| Item                                                                          | Verificação                     | Resultado                |
| ----------------------------------------------------------------------------- | ------------------------------- | ------------------------ |
| Projeto novo tem as 19 categorias prontas e os modelos                        | Testes do núcleo                | Passou                   |
| Valores conferidos por tipo; referências respeitam categoria e não a si mesma | Testes do núcleo                | Passou                   |
| Remover campo, seção ou trocar de modelo não perde valores                    | Testes do núcleo                | Passou                   |
| Histórico junta edições rápidas, restaura e guarda 12 meses ou 50 por campo   | Testes do núcleo (relógio fixo) | Passou                   |
| Lixeira, restauração e exclusão definitiva (referências esvaziadas)           | Testes do núcleo                | Passou                   |
| Imagens de fichas não são apagadas enquanto em uso ou no histórico            | Testes do núcleo                | Passou                   |
| Projeto da etapa 1.7 atualizado sem perda e sem contar como alteração         | Teste de migração               | Passou                   |
| CI em Linux e Windows                                                         | GitHub Actions                  | Passou (run 48663026056) |

### Etapa 2.2: verificação

| Item                                                                      | Verificação                                 | Resultado                |
| ------------------------------------------------------------------------- | ------------------------------------------- | ------------------------ |
| Criar ficha, preencher campos de cada tipo, gravar ao sair do campo       | Testes de interface; E2E `sheets.e2e.ts`    | Passou (Linux)           |
| Referência a outra ficha só aceita as categorias do campo e leva à ficha  | Testes de interface; E2E                    | Passou (Linux)           |
| O que foi gravado volta depois de reabrir o aplicativo                    | E2E                                         | Passou (Linux)           |
| Histórico da ficha mostra a mudança e volta ao valor anterior             | Testes de interface; E2E                    | Passou (Linux)           |
| Lixeira de fichas: mover, restaurar, apagar de vez com confirmação        | Testes de interface; E2E                    | Passou (Linux)           |
| Navegação do projeto marca só a seção aberta                              | Teste de interface (regressão); E2E         | Passou (Linux)           |
| Personagens, Mundo e Lixeira sem violações WCAG 2.1 A e AA nos dois temas | Auditoria axe-core (`accessibility.e2e.ts`) | Passou (Linux)           |
| Identidade visual aplicada às telas existentes, sem perder função         | Toda a suíte de interface e E2E; capturas   | Passou (Linux)           |
| CI em Linux e Windows                                                     | GitHub Actions                              | Passou (run 48684590844) |

### Etapa 2.3: verificação

| Item                                                                               | Verificação                                 | Resultado                |
| ---------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------ |
| Criar, renomear, ocultar, ordenar e excluir categorias (só as do autor, vazias)    | Testes de interface; E2E                    | Passou (Linux)           |
| Criar, duplicar e renomear modelos; trocar o modelo de uma categoria               | Testes de interface                         | Passou (Linux)           |
| Acrescentar, renomear, mover, ocultar e remover seções e campos; opções de escolha | Testes de interface; E2E                    | Passou (Linux)           |
| Campo novo aparece na ficha e o valor volta depois de reabrir                      | E2E `sheets.e2e.ts`                         | Passou (Linux)           |
| Remover campo ou trocar o modelo da ficha guarda os valores em "Fora do modelo"    | Testes de interface; testes do núcleo (2.1) | Passou (Linux)           |
| Mais de uma categoria de personagens; aviso quando todas estão ocultas             | Testes de interface                         | Passou (Linux)           |
| Ajustes e editor de modelo sem violações WCAG 2.1 A e AA nos dois temas            | Auditoria axe-core                          | Passou (Linux)           |
| CI em Linux e Windows; instalador                                                  | GitHub Actions                              | Passou (run 48698245560) |

### Etapa 2.4: verificação

| Item                                                                           | Verificação                          | Resultado                |
| ------------------------------------------------------------------------------ | ------------------------------------ | ------------------------ |
| 14 tipos prontos; projeto da etapa 2.3 atualizado sem contar como alteração    | Testes do núcleo; teste de migração  | Passou                   |
| Relação lida de cada lado conforme a direção do tipo                           | Testes do núcleo e de interface; E2E | Passou (Linux)           |
| Estado, intensidade, descrição e história gravados; voltam depois de reabrir   | Testes de interface; E2E             | Passou (Linux)           |
| Evolução: acrescentar, ancorar em acontecimento, reordenar e tirar momentos    | Testes do núcleo e de interface; E2E | Passou (Linux)           |
| Filtro por tipo e link para a outra ficha                                      | Testes de interface; E2E             | Passou (Linux)           |
| Lixeira esconde e devolve; apagar de vez apaga as relações; duplicar não copia | Testes do núcleo                     | Passou                   |
| Tipos do autor: criar, editar, ocultar e excluir (só sem relações)             | Testes do núcleo e de interface      | Passou                   |
| Ficha com relações e diálogo de nova relação sem violações WCAG 2.1 A e AA     | Auditoria axe-core                   | Passou (Linux)           |
| CI em Linux e Windows                                                          | GitHub Actions                       | Passou (run 48765523295) |

### Etapa 2.5: verificação

| Item                                                                                 | Verificação                             | Resultado                |
| ------------------------------------------------------------------------------------ | --------------------------------------- | ------------------------ |
| Gregoriano com dias reais (bissextos, a.C., dia da semana); calendários inventados   | Testes do núcleo                        | Passou                   |
| Conversão entre calendários, eras e horas proporcionais                              | Testes do núcleo                        | Passou                   |
| Projeto da etapa 2.4 atualizado: datas ganham o gregoriano sem contar como alteração | Teste de migração                       | Passou                   |
| Acontecimento com data, participante com papel e capítulo ligado; volta ao reabrir   | Testes do núcleo e de interface; E2E    | Passou (Linux)           |
| Cronologia em ordem, simultâneos juntos, sem data reordenáveis, filtros              | Testes do núcleo e de interface; E2E    | Passou (Linux)           |
| Períodos: criar, editar, excluir; marcam os acontecimentos que cobrem                | Testes do núcleo e de interface; E2E    | Passou (Linux)           |
| Avisos: fim antes do início, dois lugares, antes de nascer, depois de morrer, fora   | Testes do núcleo; E2E (antes de nascer) | Passou                   |
| Calendário do autor em Ajustes; mudar e excluir com as regras; conversão na tela     | Testes do núcleo e de interface; E2E    | Passou (Linux)           |
| Acontecimento, Cronologia e editor de calendário sem violações WCAG 2.1 A e AA       | Auditoria axe-core                      | Passou (Linux)           |
| CI em Linux e Windows                                                                | GitHub Actions                          | Passou (run 48777027749) |

### Etapa 2.6: verificação

| Item                                                                                       | Verificação                          | Resultado                |
| ------------------------------------------------------------------------------------------ | ------------------------------------ | ------------------------ |
| Importação confere o conteúdo (assinatura), recusa executáveis e tipos trocados, até 50 MB | Testes do núcleo; E2E                | Passou (Linux)           |
| O mesmo conteúdo não é copiado duas vezes; lote com falha não deixa arquivos soltos        | Testes do núcleo; E2E                | Passou (Linux)           |
| Projeto da etapa 2.5 atualizado: capas e imagens continuam, sem contar como alteração      | Teste de migração                    | Passou                   |
| Pastas, dados, tags, filtro por tipo e busca no acervo                                     | Testes do núcleo e de interface; E2E | Passou (Linux)           |
| Arquivo em uso (capa ou imagem de ficha) não vai para a lixeira; lixeira e restauração     | Testes do núcleo e de interface; E2E | Passou (Linux)           |
| Notas: criar, categoria, texto, tags, ligar a fichas e capítulos, anexos, lixeira          | Testes do núcleo e de interface; E2E | Passou (Linux)           |
| Links externos só http/https e abertos no navegador depois de confirmar                    | Testes do núcleo e de interface      | Passou                   |
| Imagem principal e tags na ficha; notas e arquivos ligados a partir da ficha               | Testes de interface; E2E             | Passou (Linux)           |
| Notas e Arquivos sem violações WCAG 2.1 A e AA                                             | Auditoria axe-core                   | Passou (Linux)           |
| CI em Linux e Windows                                                                      | GitHub Actions                       | Passou (run 48807877395) |

### Etapa 2.7: verificação

| Item                                                                                    | Verificação                          | Resultado                |
| --------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------ |
| Busca acha texto, títulos, sinopses, fichas (campos, apelidos, tags), relações e notas  | Testes do núcleo e de interface; E2E | Passou (Linux)           |
| Sem diferença de acentos nem de maiúsculas; nada da lixeira aparece                     | Testes do núcleo; E2E                | Passou (Linux)           |
| O índice acompanha edições, lixeira e restauração, e pode ser refeito do zero           | Testes do núcleo                     | Passou                   |
| Projeto da etapa 2.6 atualizado: tudo entra no índice na 1ª busca, sem contar alteração | Teste de migração                    | Passou                   |
| Ctrl+K de qualquer tela do projeto; teclado (setas, Enter, Esc) e leva ao item          | Testes de interface; E2E             | Passou (Linux)           |
| Fichas ligadas a capítulos e cenas; sugestões pelo nome e apelidos, nunca automáticas   | Testes do núcleo e de interface; E2E | Passou (Linux)           |
| "Aparece em" na ficha, na ordem do manuscrito, com link para o texto                    | Testes do núcleo e de interface; E2E | Passou (Linux)           |
| Busca e painel de fichas sem violações WCAG 2.1 A e AA                                  | Auditoria axe-core                   | Passou (Linux)           |
| CI em Linux e Windows                                                                   | GitHub Actions                       | Passou (run 48835529222) |

### Etapa 2.8: verificação

Projeto sintético do plano (seção 14): 1.000 personagens, 2.000 acontecimentos datados, 5.000
relações e 1.000.000 de palavras (núcleo); 1.000 personagens e 2.000 acontecimentos (tela).

| Critério                                                                         | Verificação                                                   | Resultado (Linux)                                                           |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Abrir uma ficha em menos de 150 ms                                               | Núcleo (`tests/performance.rs`) e tela (`performance.e2e.ts`) | Passou: 3,4 ms; 105 ms na tela                                              |
| Listar 1.000 fichas com filtro em menos de 200 ms                                | Núcleo e tela                                                 | Passou: 15 ms; 15 ms na tela                                                |
| Cronologia com 2.000 acontecimentos em menos de 300 ms                           | Núcleo e tela                                                 | Passou: 25 ms; 1ª tela em 26 ms                                             |
| Pesquisa interna no projeto inteiro em menos de 300 ms                           | Núcleo e tela (com a pausa de digitação)                      | Passou: até 46 ms; 234 ms na tela                                           |
| Backup desse projeto em menos de 15 s                                            | Núcleo                                                        | Passou: 1,9 s (16,4 MB)                                                     |
| Painel "Nesta cena" e gravação durante a montagem do índice                      | Núcleo (metas próprias: 150 e 300 ms)                         | Passou: 41 ms e 57 ms                                                       |
| Backup e restauração levam fichas, relações, cronologia, notas, arquivos e busca | Teste do núcleo                                               | Passou                                                                      |
| Telas da fase sem violações WCAG 2.1 A e AA, nos dois temas                      | Auditoria axe-core (`accessibility.e2e.ts`)                   | Passou                                                                      |
| Revisão de segurança dos comandos da fase                                        | Revisão e testes; `cargo deny`, `pnpm audit`                  | Passou; ver `DEVELOPMENT_LOG.md`                                            |
| Medições e auditoria no Windows                                                  | CI (run 48873775531)                                          | Passou: ficha 53 ms, Cronologia 35 ms (1ª tela), busca 140 ms, backup 1,8 s |

### Critérios de aceitação da FASE 2

| Critério                                                                                    | Verificação                                    | Resultado                                                     |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------- |
| Criar, editar, duplicar, excluir e restaurar fichas de personagens e de todas as categorias | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)                                      |
| Campos, seções, categorias e modelos próprios; mudar o modelo não apaga valores             | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)                                      |
| Relações com tipos prontos e próprios, direção, estado e evolução                           | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)                                      |
| Acontecimentos em calendário próprio e no gregoriano, linha do tempo e avisos de conflito   | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)                                      |
| Notas, arquivos e tags funcionam e vão juntos no backup                                     | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)                                      |
| Ligar fichas a cenas e ver onde cada personagem aparece                                     | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)                                      |
| A pesquisa interna encontra texto, fichas, relações, acontecimentos e notas                 | Testes do núcleo, de interface e ponta a ponta | Passou (Linux e Windows)                                      |
| Metas de desempenho da seção 14 do plano                                                    | Medições (etapa 2.8)                           | Passou (Linux e Windows)                                      |
| Testes, CI e instalador; instalação conferida pelo autor no Windows                         | CI e teste prático no PC do autor              | CI verde (run 48873775531); PC do autor: 2.3 e 2.6 conferidas |
| Documentação atualizada                                                                     | Revisão                                        | Passou                                                        |

Ficam para conferência manual: escolher arquivos e capas no seletor do Windows, e instalar em
Windows 10 (só Windows 11 foi conferido).

## FASE 3: Planejamento narrativo

Plano aprovado em 2026-12-11 (decisões em `DECISIONS.md`, "FASE 3: decisões do plano"). Trabalho
no branch `fase-3/enredo`.

| Etapa | Escopo                                                                                  | Estado    |
| ----- | --------------------------------------------------------------------------------------- | --------- |
| 3.1   | Núcleo do planejamento: linhas de enredo, planejamento da cena, quadros, cartões, busca | Concluída |
| 3.2   | Linhas de enredo e Storyboard                                                           | Concluída |
| 3.3   | Quadros de enredo. Instalador para teste                                                | Concluída |
| 3.4   | Arcos narrativos                                                                        | Concluída |
| 3.5   | Mapa de relações                                                                        | Concluída |
| 3.6   | Verificação temporal e régua proporcional. Instalador para teste                        | Concluída |
| 3.7   | Integração: busca, "Nesta cena", backup e exclusões entre módulos                       | Concluída |
| 3.8   | Fechamento: desempenho, acessibilidade, segurança, documentação e relatório             | Concluída |

### Critérios de aceitação da fase 3

| Critério                                                                        | Evidência no Windows                                 |
| ------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Linhas, Storyboard, cartões e arcos mantêm os vínculos ao mover e reabrir cenas | Testes de planejamento com mouse e teclado           |
| Mapa navegável por teclado e filtros e posições persistentes                    | Roteiro de personagens e mundo                       |
| Verificação de conflitos, exceções e vistas da régua                            | Roteiro de cronologia                                |
| Busca, cartões, painel da cena e restauração preservam as referências           | Testes de integração e isolamento entre projetos     |
| Tempos de resposta e acessibilidade                                             | [Relatório da fase 3](historico/RELATORIO_FASE_3.md) |
| Testes, auditoria e instalador                                                  | Validação local e pacote NSIS com SHA-256            |

## FASE 4 · Inteligência artificial

O autor autorizou o início em 12 de dezembro de 2026 e escolheu o Gemini Flash Lite
pelo FreeLLMAPI. O [plano da fase 4](historico/PLANO_FASE_4.md) detalha as etapas e os critérios.

| Etapa | Entrega                                               | Estado                                                                            |
| ----- | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| 4.1   | Configuração e teste do FreeLLMAPI Desktop            | Implementada, falta validar a resposta na conta do autor                          |
| 4.2   | Seleção e revisão das fontes do projeto               | Implementada                                                                      |
| 4.3   | Conversas por projeto e assistência à escrita         | Implementada, falta validar no Windows                                            |
| 4.4   | Cânone e continuidade                                 | Implementada, falta validar no Windows                                            |
| 4.5   | Análise, personagens, planejamento e pesquisa interna | Implementada, falta avaliar no Windows com o Gemini                               |
| 4.6   | Ollama e adaptadores opcionais                        | Implementada, Qwen local exercitado e contratos externos simulados                |
| 4.7   | Avaliação, acessibilidade e instalador                | Prévia gerada. Pendentes validação nativa no Windows e comparação com Gemini real |

[Relatório da fase 4](historico/RELATORIO_FASE_4.md) · [Protocolo de avaliação](historico/AVALIACAO_4_7.md)

## FASE 5 · Publicação

Início autorizado em 13 de dezembro de 2026. As verificações pendentes da 4.7
permanecem registradas. O [plano de publicação](historico/PLANO_FASE_5.md) tem sete etapas.

| Etapa | Entrega                                             | Estado                                                                      |
| ----- | --------------------------------------------------- | --------------------------------------------------------------------------- |
| 5.1   | Conferência, prévia e TXT                           | Implementados. Ensaio de PDF realizado em Linux. Aceite no Windows pendente |
| 5.2   | Modelos por livro, sumário, abertura e encerramento | Implementada (migração 24, modelos Romance e Leitura crítica, sumário)      |
| 5.3   | Diagramação e prévia de impressão                   | Concluída                                                                   |
| 5.4   | Capa, contracapa e PDF                              | Implementada em prévia. Aceite no Windows pendente                          |
| 5.5   | EPUB adaptável                                      | Implementada em prévia. EPUBCheck, MuPDF e EPUB.js verificados              |
| 5.6   | DOCX para revisão                                   | Implementada em prévia. Writer verificado, Word pendente                    |
| 5.7   | Validação, guia e instalador                        | Pacote e relatório disponíveis. Validação nativa no Windows pendente        |

[Resultados e limitações da fase 5](historico/RELATORIO_FASE_5.md)

## FASE 6 · Preparação da versão pública

O [plano da fase 6](PLANO_FASE_6.md) descreve a validação em Windows, desempenho,
acessibilidade, segurança, distribuição, documentação e a decisão de lançamento
da versão 1.0 para Windows na etapa 6.7. A etapa 6.8 prevê a primeira prévia do
Enredo para Android, com escrita offline, consulta de fichas e transferência
manual de obras por backup `.enredo`. O aceite de cada plataforma é independente.
As pendências anteriores continuam registradas no [histórico](historico/).

| Etapa | Foco                                | Estado                                                                                                                                                                                                                           |
| ----- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6.1   | Integridade das obras               | Suíte repetível implementada e aprovada. Teste interativo com obra real pendente                                                                                                                                                 |
| 6.2   | Desempenho                          | Perfil frio/aquecido em `--release` e divisão de pacotes Vite aprovados (-55,8% JS inicial). Conferência interativa no WebView2 instalada pendente                                                                               |
| 6.3   | Acessibilidade                      | Contraste AA verificado nos dois temas, foco/teclado (WAI-ARIA Tabs), estados de espera, zoom nativo e layout em 200% corrigidos. Leitura manual com NVDA/Narrador pendente                                                      |
| 6.4   | Segurança e privacidade             | Permissões Tauri/CSP, arquivos, backups, logs (`reqwest`/`hyper` em `WARN`), dependências/licenças e suíte de privacidade com marcadores em dois projetos aprovados (389 testes)                                                 |
| 6.5   | Instalação e atualização            | Empacotamento Windows x64 (NSIS + ZIP + `SHA256SUMS.txt`), guia de atualização/retorno seguro e validação descartável (6/6 passos: hashes, ZIP, NSIS, reinstalação, interrupção/recuperação e desinstalação limpa)               |
| 6.6   | Guia do escritor                    | [Guia do escritor](GUIA_DO_ESCRITOR.md) completo (primeiro uso, migração, backups, escrita, pesquisa/planejamento, IA opcional sem obrigatoriedade de chave, publicação, formatos/limites, obra fictícia e solução de problemas) |
| 6.7   | Candidata à versão 1.0 para Windows | **Liberada (`1.0.0`, commit congelado `0996295`)**: regressão completa (389 testes, 0 avisos, 0 vulns prod), NSIS + ZIP + `SHA256SUMS.txt` e validação descartável 6/6 aprovados; 0 bloqueadores                                 |
| 6.8   | Aplicativo Android                  | Planejado para celular e tablet, com escrita offline e transferência manual de obras.                                                                                                                                            |

[Relatório da versão 1.0.0](RELATORIO_FASE_6_7.md) · [Relatórios anteriores](historico/)
