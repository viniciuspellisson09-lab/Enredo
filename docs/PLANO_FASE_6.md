# Enredo · Plano da fase 6

**Proposta de 14 de dezembro de 2026 · Preparação da versão pública**

O objetivo é permitir que um escritor instale o Enredo, traga uma obra anterior,
trabalhe sem conexão, recupere uma cópia e publique o livro com confiança.
A fase termina com uma decisão documentada sobre a versão 1.0. Publicar ou enviar
arquivos a terceiros exige uma decisão separada.

## Antes de abrir a fase

A referência é a prévia 0.5.7 para Windows x64, na branch `fase-3/enredo`.
A fase 6 ainda não começou. O primeiro trabalho é fechar o aceite da 5.7.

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

| Etapa                              | Trabalho                                                                                                                                                                                                                          | Evidência para avançar                                                                                                                                                                                             |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **6.1 · Integridade das obras**    | Criar um projeto e restaurar cópias de versões anteriores em perfis separados. Editar cenas, criar versões, recuperar da lixeira, criar novo backup e reabrir depois de fechar o processo.                                        | Comparação antes e depois de textos, ordem, relações, anexos e edição. Testes de recuperação repetíveis. Nenhuma alteração no backup original.                                                                     |
| **6.2 · Desempenho**               | Medir inicialização, digitação, salvamento, busca, troca de projeto, prévia e exportação no aplicativo instalado. Separar o custo do núcleo, do WebView2 e do acesso ao disco. Investigar os pacotes grandes indicados pelo Vite. | Registrar uma execução fria e cinco aquecidas no mesmo equipamento, mediana, pior tempo, memória máxima e bytes. Comparar cada mudança com a medição anterior e validar novamente os arquivos.                     |
| **6.3 · Acessibilidade**           | Percorrer Biblioteca, editor, fichas, cronologia, IA e Publicar com teclado e leitor de tela. Corrigir foco, nomes de controles, estados de espera e erros. Conferir ambos os temas e escala de até 200%.                         | Completar os percursos sem mouse, sem foco perdido ou preso e sem perda de conteúdo. Leitura manual com NVDA ou Narrador e registro dos resultados automáticos.                                                    |
| **6.4 · Segurança e privacidade**  | Revisar permissões do Tauri, abertura de arquivos, restauração, logs, dependências e licenças. Conferir o que cada provedor recebe ao selecionar e desmarcar fontes.                                                              | Testes com marcadores fictícios em dois projetos. Nenhuma chave nos logs e backups, nenhuma fonte desmarcada em uma nova solicitação e nenhum envio com IA desativada. Avaliar separadamente o histórico já salvo. |
| **6.5 · Instalação e atualização** | Definir o perfil estável e a importação das prévias. Empacotar o instalador e o ZIP, verificar o WebView2, a assinatura e a origem dos arquivos. Documentar atualização manual e retorno seguro.                                  | Instalar, atualizar, interromper uma atualização de teste, reinstalar e desinstalar em ambiente descartável. Confirmar que os dados continuam recuperáveis. Validar a assinatura e os hashes antes de distribuir.  |
| **6.6 · Guia do escritor**         | Preparar primeiro uso, migração, backups, escrita, pesquisa, IA opcional, publicação e solução de problemas. Incluir formatos, limites e exemplos com a obra fictícia.                                                            | Uma pessoa em perfil limpo consegue concluir os percursos abaixo seguindo o guia. Nenhum passo exige uma chave de IA para escrever ou publicar.                                                                    |
| **6.7 · Candidata à versão 1.0**   | Congelar um commit, gerar os pacotes, repetir regressão, instalação e percursos. Classificar falhas, revisar licenças e documentar o procedimento de recuperação.                                                                 | Relatório com versão, ambiente, resultados, pendências, hashes e decisão explícita de liberar ou adiar. Qualquer correção exige gerar uma nova candidata e repetir os testes afetados.                             |

A integridade dos dados vem primeiro. Com a 6.1 aprovada, os testes de
desempenho, acessibilidade e privacidade podem usar as mesmas obras fictícias.
A 6.5 depende da revisão de permissões e migração. O guia acompanha as mudanças
e a conferência final ocorre com os mesmos binários oferecidos ao escritor.

## Percursos de aceite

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

## Critérios para a decisão de lançamento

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

Referências no repositório — `docs/spec/MASTER_SPECIFICATION.md` (fase 6 e seções
23–25), `docs/ROADMAP.md`, `docs/AVALIACAO_4_7.md` e `docs/RELATORIO_FASE_5.md`.
