# Enredo · Plano da fase 6

**Proposta de 14 de dezembro de 2026 · Preparação da versão pública**

O objetivo é permitir que um escritor instale o Enredo, traga uma obra anterior,
trabalhe sem conexão, recupere uma cópia e publique o livro com confiança.
A etapa 6.7 registra a decisão sobre a versão 1.0 para Windows. A 6.8 propõe
a primeira prévia do Enredo para Android, com avaliação própria. Assim, o
lançamento no Windows pode seguir mesmo que os testes no celular ainda estejam
em andamento. Publicar ou enviar arquivos a terceiros exige uma decisão separada.

A [versão 1.0.0 para Windows](RELATORIO_FASE_6_7.md) foi liberada na etapa 6.7.
A [etapa 6.8](#68--enredo-para-android) permanece planejada.

## Condições iniciais da fase

A referência é a prévia 0.5.7 para Windows x64, na branch `fase-3/enredo`.
Os itens abaixo registram os critérios definidos no início da fase.

- Repetir a matriz do relatório da fase 5 em Windows, incluindo instalação limpa,
  restauração, diálogos de arquivo e o teste de revisão no Word e no Writer.
  Corrigir qualquer perda de conteúdo ou falha de abertura antes de avançar.
- Registrar a avaliação pendente da fase 4 com Gemini Flash Lite via FreeLLMAPI
  Desktop usando apenas o projeto fictício. Se o serviço estiver indisponível,
  deixar explícito o que permanece experimental e decidir o escopo da versão.
  Nenhum resultado simulado substitui a comparação.
- Guardar versões dos programas, resultados, tamanhos e hashes dos pacotes.
  Revisar o plano à luz dos resultados e obter o aceite da fase 5.

## Sequência proposta

| Etapa                                         | Trabalho                                                                                                                                                                                                                          | Evidência para avançar                                                                                                                                                                                             |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **6.1 · Integridade das obras**               | Criar um projeto e restaurar cópias de versões anteriores em perfis separados. Editar cenas, criar versões, recuperar da lixeira, criar novo backup e reabrir depois de fechar o processo.                                        | Comparação antes e depois de textos, ordem, relações, anexos e edição. Testes de recuperação repetíveis. Nenhuma alteração no backup original.                                                                     |
| **6.2 · Desempenho**                          | Medir inicialização, digitação, salvamento, busca, troca de projeto, prévia e exportação no aplicativo instalado. Separar o custo do núcleo, do WebView2 e do acesso ao disco. Investigar os pacotes grandes indicados pelo Vite. | Registrar uma execução fria e cinco aquecidas no mesmo equipamento, mediana, pior tempo, memória máxima e bytes. Comparar cada mudança com a medição anterior e validar novamente os arquivos.                     |
| **6.3 · Acessibilidade**                      | Percorrer Biblioteca, editor, fichas, cronologia, IA e Publicar com teclado e leitor de tela. Corrigir foco, nomes de controles, estados de espera e erros. Conferir ambos os temas e escala de até 200%.                         | Completar os percursos sem mouse, sem foco perdido ou preso e sem perda de conteúdo. Leitura manual com NVDA ou Narrador e registro dos resultados automáticos.                                                    |
| **6.4 · Segurança e privacidade**             | Revisar permissões do Tauri, abertura de arquivos, restauração, logs, dependências e licenças. Conferir o que cada provedor recebe ao selecionar e desmarcar fontes.                                                              | Testes com marcadores fictícios em dois projetos. Nenhuma chave nos logs e backups, nenhuma fonte desmarcada em uma nova solicitação e nenhum envio com IA desativada. Avaliar separadamente o histórico já salvo. |
| **6.5 · Instalação e atualização**            | Definir o perfil estável e a importação das prévias. Empacotar o instalador e o ZIP, verificar o WebView2, a assinatura e a origem dos arquivos. Documentar atualização manual e retorno seguro.                                  | Instalar, atualizar, interromper uma atualização de teste, reinstalar e desinstalar em ambiente descartável. Confirmar que os dados continuam recuperáveis. Validar a assinatura e os hashes antes de distribuir.  |
| **6.6 · Guia do escritor**                    | Preparar primeiro uso, migração, backups, escrita, pesquisa, IA opcional, publicação e solução de problemas. Incluir formatos, limites e exemplos com a obra fictícia.                                                            | Uma pessoa em perfil limpo consegue concluir os percursos abaixo seguindo o guia. Nenhum passo exige uma chave de IA para escrever ou publicar.                                                                    |
| **6.7 · Candidata à versão 1.0 para Windows** | Congelar um commit, gerar os pacotes, repetir regressão, instalação e percursos. Classificar falhas, revisar licenças e documentar o procedimento de recuperação.                                                                 | Relatório com versão, ambiente, resultados, pendências, hashes e decisão explícita de liberar ou adiar. Qualquer correção exige gerar uma nova candidata e repetir os testes afetados.                             |
| **6.8 · Enredo para Android**                 | Criar uma versão para celular e tablet que permita escrever sem internet, consultar referências e transferir uma obra entre Android e Windows.                                                                                    | APK de teste, guia de transferência e relatório de uso em aparelho físico. A obra editada no Android deve voltar ao Windows sem perda de dados.                                                                    |

A integridade dos dados vem primeiro. Com a 6.1 aprovada, os testes de
desempenho, acessibilidade e privacidade podem usar as mesmas obras fictícias.
A 6.5 depende da revisão de permissões e migração. O guia acompanha as mudanças
e a conferência da 6.7 usa os mesmos binários oferecidos ao escritor no Windows.

## Percursos de aceite no Windows

1. **Da página em branco ao backup.** Criar projeto, livro, parte, capítulo e
   cena. Escrever com acentos e formatação, fechar, reabrir, alterar e recuperar
   uma versão. Restaurar em outro perfil e comparar o texto e a ordem.
2. **Do planejamento à revisão.** Criar personagens, relacioná-los, cadastrar
   um local e um acontecimento. Abrir a cena pela cronologia, revisar uma seleção
   e confirmar que a alteração só é aplicada por decisão do autor.
3. **Com e sem IA.** Completar a escrita sem rede. Em uma cópia fictícia,
   configurar e testar um provedor, revisar fontes antes do envio, cancelar uma
   análise e trocar de projeto. Conferir o isolamento das conversas e o
   comportamento quando o provedor fica indisponível.
4. **Do manuscrito ao editor.** Exportar livro e intervalo. Comparar o TXT,
   abrir o PDF com a capa separada, navegar no EPUB e editar o DOCX em dois
   editores. Reabrir o documento e atualizar o sumário depois de mudar um título.
5. **Recuperação.** Simular falta de espaço em volume descartável, destino
   bloqueado e interrupção antes da substituição. Recuperar a obra em perfil
   separado, comparar as cópias e confirmar que o arquivo anterior está íntegro.

## Critérios para a decisão de lançamento no Windows

- **Bloqueiam a versão** a perda de texto, a corrupção de dados, o vazamento
  entre projetos, um envio sem consentimento, a instalação sem recuperação
  confiável ou um percurso essencial inacessível.
- O núcleo mantém as metas existentes, incluindo abrir 5 mil palavras em até
  300 ms, salvar em até 100 ms e concluir o backup de 500 mil palavras em até
  10 s. As metas da interface e da publicação serão definidas após a primeira
  medição nativa. Os tempos observados em Linux servem como referência.
- As limitações conhecidas devem estar descritas com impacto e alternativa
  testada. Falta de teste permanece identificada como pendência.
- A atualização automática, as lojas, a colaboração em nuvem e novas integrações
  editoriais ficam fora deste plano. A primeira distribuição pode adotar
  atualização manual, desde que a origem e a integridade sejam verificáveis.
- A volta à versão anterior usa a cópia feita antes da atualização em um perfil
  separado. Uma versão antiga não deve abrir diretamente um banco migrado.

## 6.8 · Enredo para Android

**Objetivo da primeira prévia** — começar uma cena no computador, continuar a
escrever no celular sem internet e levar a revisão de volta ao Windows. Também
será possível criar uma obra diretamente no Android.

### Entregas propostas

1. **Base do aplicativo.** Após a 6.7, testar a compilação para Android com
   Tauri e o núcleo Rust existente. Validar primeiro o editor, o banco local e
   a restauração de uma cópia. Identificar dependências exclusivas do Windows
   e separar os recursos de cada plataforma. Manter a pena dourada e os dois temas.
2. **Escrita por toque.** Organizar a navegação entre biblioteca, livros,
   capítulos e cenas. Oferecer editor em tela cheia, formatação, desfazer e
   refazer, contagem de palavras e salvamento automático com indicação de estado.
   Manter o cursor visível com o teclado aberto e retomar a última posição de leitura.
3. **Consulta durante a escrita.** Permitir abrir fichas de personagens, lugares
   e notas sem perder a posição na cena. No celular, voltar ao texto com um toque.
   No tablet, testar a consulta lado a lado com o manuscrito.
4. **Transferência manual da obra.** Usar o seletor de arquivos do Android para
   importar e exportar backups `.enredo`. Validar a integridade e a versão antes
   da restauração. Importar como cópia, mostrar o nome e a data do backup e
   preservar a obra existente. Se os dois dispositivos tiverem alterações,
   manter as duas versões para comparação pelo autor.
5. **Pacote de avaliação.** Gerar um APK assinado para testes. Registrar versões
   do Android e modelos avaliados, requisitos de instalação, limitações e passos
   para fazer backup antes de atualizar ou remover o aplicativo.

A prioridade inicial é escrever e consultar a obra offline. A sincronização
automática, a IA no celular, a diagramação avançada e a publicação na Google
Play ficam para avaliação posterior. Os dados dos módulos ainda indisponíveis no
Android devem permanecer intactos ao exportar a obra de volta.

### Como validar a prévia Android

| Teste                                  | Resultado esperado                                                                                                                                                                                                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ida e volta com a obra de demonstração | Restaurar no celular o backup de _O sino da ilha_, editar “A carta do farol” em modo avião e criar um novo backup. Restaurá-lo no Windows e comparar texto, formatação, ordem, fichas, relações, anexos, versões e configuração editorial. Apenas as alterações intencionais devem aparecer. |
| Escrita e recuperação                  | Criar uma cena com acentos, travessões e listas. Alternar de aplicativo, bloquear a tela, girar o aparelho e encerrar o processo após a confirmação de salvamento. Ao reabrir, recuperar o texto salvo e a posição.                                                                          |
| Proteção da obra                       | Testar arquivo corrompido, versão incompatível, falta de espaço, cancelamento e duas cópias editadas em paralelo. Explicar o problema e manter os originais recuperáveis.                                                                                                                    |
| Acessibilidade e telas                 | Em um celular físico e em um tablet ou emulador, testar teclado virtual, gesto de voltar, TalkBack, fonte ampliada, rotação e os dois temas. O autor deve conseguir escrever e salvar sem controles encobertos.                                                                              |
| Instalação e desempenho                | Instalar e atualizar o APK, reabrir uma obra e medir inicialização, abertura de capítulo, salvamento e memória com o livro de 100 mil palavras. Registrar o aparelho usado e repetir os testes depois das correções.                                                                         |

**Critério de conclusão da 6.8** — entregar o APK, o guia e os resultados dos
testes. Perda de texto salvo, sobrescrita silenciosa ou falha na transferência
de ida e volta impedem o aceite da prévia Android.

Referências no repositório — `docs/spec/MASTER_SPECIFICATION.md` (fase 6 e seções
23–25), `docs/ROADMAP.md`, `docs/historico/AVALIACAO_4_7.md` e `docs/historico/RELATORIO_FASE_5.md`.
