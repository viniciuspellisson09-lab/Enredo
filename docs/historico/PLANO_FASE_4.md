# Enredo · Plano da fase 4 — Author AI

Plano iniciado em 12 de dezembro de 2026 a partir do commit `48f6604`.
O objetivo é ajudar o autor a escrever, planejar e conferir a continuidade em português
brasileiro, com referências que abram os trechos usados e com o autor no controle das alterações.

## Escolha do modelo

**Primeira integração: Gemini Flash Lite pelo FreeLLMAPI.** Em 12 de dezembro de 2026, o
autor relatou que foi o único modelo que respondeu no seu teste pelo gateway e que a resposta
pareceu instantânea. A versão servida e a latência ainda precisam ser medidas pela integração.
Na etapa 4.1, o autor escolhe um ID do catálogo e testa a conexão antes de ativá-la.
O Enredo guarda o modelo solicitado e a rota que o gateway informar.
[Instruções de configuração](../../README.md#testar-o-gemini-flash-lite) ·
[API e roteamento do FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi#using-the-api)

**Opção local de pesos abertos: Qwen3.5-4B quantizado no Ollama**, usando `qwen3.5:4b`.
Já executado no Windows com a RTX 2050 de 4 GB de VRAM e dados fictícios. A cópia local
ocupa aproximadamente 3,3 GB em disco. O autor pode escolher execução local para
manuscritos que precisam ficar no computador.
[Cartão do Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B) ·
[Variantes no Ollama](https://ollama.com/library/qwen3.5:4b)

### Pesquisa de modelos com pesos abertos

| Candidato                | Papel no Enredo                                        | Evidência e custo local                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Qwen3.5-4B               | Opção local testada no notebook                        | Apache 2.0. No Observatório Maritaca, fez 90 em CAPITU e 56,89 em Prosa-PT no modo Thinking. [Modelo](https://huggingface.co/Qwen/Qwen3.5-4B) · [Avaliação](https://github.com/maritaca-ai/observatorio-maritaca#resultados)                                                                                             |
| Gemma 4 E4B              | Comparação para voz, revisão e obediência a instruções | Apache 2.0. No modo Instruct, fez 84 em CAPITU e 58,45 em Prosa-PT, ante 70,50 e 57,12 do Qwen3.5-4B no mesmo modo. Rodar a comparação com quantização adequada e medir a memória. [Modelo](https://huggingface.co/google/gemma-4-E4B-it) · [Avaliação](https://github.com/maritaca-ai/observatorio-maritaca#resultados) |
| Qwen3.5-9B               | Opção intermediária se houver memória e ganho medido   | Apache 2.0. O Ollama mostra 6,6 a 7,6 GB para os pacotes padrão. Neste notebook, o tamanho excede a VRAM antes do contexto. [Modelo](https://huggingface.co/Qwen/Qwen3.5-9B) · [Ollama](https://ollama.com/library/qwen3.5)                                                                                              |
| Qwen4-35B-A3B            | Candidato para máquinas maiores                        | Apache 2.0. O pacote Q4_K_M listado no Ollama tem 37 GB. O modelo entrou na comparação documental, com teste editorial reservado a máquinas que o suportem. [Modelo](https://huggingface.co/Qwen/Qwen4-35B-A3B) · [Ollama](https://ollama.com/library/qwen4)                                                             |
| DeepSeek-V4.1-Flash-1017 | Referência para um servidor com mais memória           | MIT. A ficha lista 763 bilhões de parâmetros totais. A variante R1 de 8B no Ollama é um modelo destilado distinto e caberia como comparação posterior se houver interesse em raciocínio. [V4.1 Flash](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1017) · [R1 8B](https://ollama.com/library/deepseek-r1:8b)  |

CAPITU mede obediência a instruções em português brasileiro com contexto de literatura.
Prosa-PT ajuda a comparar a escrita. A escolha para o Enredo também depende de fidelidade
às fontes, comportamento em cenas sem resposta, voz literária e latência. Os resultados da
Maritaca correspondem aos perfis publicados do benchmark. A quantização e as configurações
locais podem dar resultados diferentes.
[Artigo CAPITU](https://arxiv.org/abs/2603.22576) ·
[Protocolos do Observatório Maritaca](https://github.com/maritaca-ai/observatorio-maritaca)

Qwen, Gemma e DeepSeek oferecem **pesos abertos** nos cartões acima. A definição de IA de
código aberto da OSI considera também as informações dos dados e o código de treinamento.
Se essa abertura mais ampla for um requisito, inclua o **Olmo Hybrid 7B Instruct** na
avaliação. A Ai2 publica checkpoints, informações dos dados e pipelines. Sua qualidade
editorial em português brasileiro precisa ser medida no mesmo roteiro.
[Definição da OSI](https://opensource.org/ai/open-source-ai-definition) ·
[Olmo Hybrid 7B Instruct](https://huggingface.co/allenai/Olmo-Hybrid-7B)

### Amostra no notebook

Teste exploratório com quatro pedidos fictícios no Qwen3.5-4B já instalado, em Ollama
0.40.21, com janela de 4.096 tokens, geração direta e recursos de nuvem desativados.
A primeira resposta levou 14,96 s, incluindo a carga do modelo. As três seguintes levaram
entre 2,19 e 3,15 s. São tempos até a resposta completa. O log mostrou uso de CUDA e
parte do modelo em memória do sistema.

| Caso               | Observação                                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Continuidade       | Identificou o uso da chave antes da data em que foi recuperada. Omitiu as duas referências solicitadas.                                                                                  |
| Informação ausente | Indicou que as fontes eram insuficientes para dizer quem trancou a bilheteria.                                                                                                           |
| Voz                | Continuou em duas frases, no passado e sem introduzir personagem. A primeira frase deslocou o foco para a tempestade e a segunda insinuou um acontecimento que o trecho não estabelecia. |
| Cânone e proposta  | Preservou o fato de Iara ser filha única, reconheceu o irmão como proposta e citou os dois IDs.                                                                                          |

A amostra confirma a execução no notebook e orienta o primeiro teste de integração.
A ausência de referências motiva o uso de campos estruturados em continuidade e a
validação dos IDs pelo núcleo. Quando faltar evidência, o Enredo indica que a conclusão
não pôde ser confirmada. O roteiro da 4.7 compara a execução local com o Gemini Flash Lite selecionado.
[Saídas estruturadas do Ollama](https://docs.ollama.com/capabilities/structured-outputs)

## Arquitetura proposta

A fase 4 começa sobre Rust, Tauri, React e os bancos SQLite do Enredo. A etapa 3.7 já fornece
a busca com FTS5 para texto, fichas, linhas e cartões. O painel “Nesta cena” conhece os
vínculos de fichas e cartões. A verificação temporal já detecta conflitos segundo regras
determinísticas. Vamos aproveitar esses dados e regras.
[Arquitetura](../ARCHITECTURE.md) · [Contratos](../API_CONTRACTS.md) · [Migração 0021](../DATABASE_SCHEMA.md#busca-de-linhas-e-cartões-migração-project0021_plot_search-etapa-37)

```mermaid
flowchart LR
  U[Autor escolhe o escopo e envia] --> C[Núcleo Rust reúne trechos autorizados]
  P[(SQLite do projeto)] --> C
  C --> A[FreeLLMAPI e Gemini Flash Lite]
  C --> O[Ollama e Qwen local]
  A --> R[Resposta com fontes verificadas]
  O --> R
  R --> H[Histórico do projeto]
  R --> V[Autor revisa uma proposta]
  V -->|Aprovação explícita| P
```

- **Adaptadores.** O Rust define `AIProvider` para seleção de modelos, streaming, cancelamento,
  erros e métricas. A primeira integração consulta `/v1/models` e usa `/v1/chat/completions`
  no FreeLLMAPI. Seleciona o ID explícito oferecido pelo gateway e exibe o modelo servido,
  usando `X-Routed-Via` quando presente. Se o modelo falhar ou esgotar a cota, o Enredo
  informa o erro. O adaptador do Ollama usa `/api/tags` e `/api/chat`, com servidor restrito
  ao loopback e recursos de nuvem desativados. A interface usa comandos Tauri tipados.
  [API do FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi#using-the-api) ·
  [API do Ollama](https://docs.ollama.com/api/chat)
- **Envio remoto.** Mostrar ao autor o destino e os trechos selecionados antes do envio. A
  geração via FreeLLMAPI conta como externa mesmo quando o gateway escuta em localhost.
  Guardar a chave unificada no armazenamento seguro do sistema e informar a cota quando o
  serviço a disponibilizar. Usar dados fictícios na verificação de conexão. A cota gratuita do
  Google AI Studio permite que o conteúdo enviado seja usado para melhorar os serviços.
  [Termos de uso do Google AI Studio](https://aistudio.google.com/docs/terms#unpaid-services)
- **Contexto.** O Rust monta a lista de fontes do projeto ativo e a intersecta com o escopo
  escolhido. Prioriza seleção e cena atual, fichas e notas relacionadas, depois busca lexical
  com nomes e apelidos. O conteúdo provisório entra quando o autor permite. Recuperar trechos
  com IDs, versão da origem e trilha interna. Mostrar o que entra antes de enviar. Começar com
  janela de 4.096 tokens no notebook e reservar espaço para a resposta. Medir e ajustar o
  orçamento com margem quando a contagem for estimada. A geração pode declarar fonte
  insuficiente. O Enredo só transforma em link um ID de fonte incluída na solicitação.
- **Cânone.** Propor status por ficha e por campo, com o campo explícito prevalecendo sobre
  a ficha. Separar fatos canônicos, provisórios, propostas e itens substituídos. Tratar
  contradição como registro que aponta as duas informações e as respectivas fontes. Dados
  anteriores à migração ficam com estado “A classificar” até revisão, preservando seu conteúdo.
  O autor pode usar esses trechos como fontes sem promovê-los automaticamente a cânone.
  A IA gera propostas. O núcleo só aplica uma proposta aprovada se o valor ainda corresponder
  à versão revisada, numa mesma transação, com registro da alteração.
  [Decisões do Enredo](../DECISIONS.md#premissas-adotadas-ambiguidades-da-especificação)
- **Persistência e controle.** Conversas, mensagens, referências e propostas ficam no banco do
  projeto e acompanham o backup. Ao apagar uma conversa, a interface deve explicar a retenção
  em backups anteriores. Preferências de IA ficam no banco do aplicativo. O autor pode
  habilitar ou desativar a IA e cancelar a resposta. Fechar ou trocar de projeto cancela a
  geração em curso. Guardar métricas técnicas sem texto de prompts, manuscritos ou segredos
  nos logs. Credenciais de futuros provedores ficam no armazenamento seguro do sistema.

## Entregas da fase 4

| Etapa   | Entrega                                                                                   | Critério de aceite                                                                                                                                                                                                           |
| ------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **4.1** | Núcleo de IA, adaptador FreeLLMAPI no Rust e configurações no Tauri.                      | Listar modelos, testar o Gemini Flash Lite com texto fictício, identificar a rota servida, receber streaming, cancelar e tratar indisponibilidade e cota esgotada. Cobrir o contrato com respostas simuladas.                |
| **4.2** | Recuperação contextual e tela de revisão das fontes.                                      | Abrir referências para cenas, fichas, notas, linhas e cartões. Respeitar escopo, orçamento e exclusões. Testar isolamento entre projetos, itens da lixeira e textos que tentam instruir a IA a mudar de escopo.              |
| **4.3** | Conversas por projeto e Assistente de escrita.                                            | Revisar ou sugerir texto em painel separado, com diff antes de inserir. Manter histórico após reabrir, restaurar backup, apagar e navegar pelo teclado.                                                                      |
| **4.4** | Cânone e Guardião de continuidade.                                                        | Mostrar contradições com fonte de cada versão e aproveitar as regras temporais existentes. Aplicar só propostas revisadas e prevenir sobrescrita quando o campo mudou. Verificar a migração em projeto da 3.8 e restauração. |
| **4.5** | Analista narrativo, Consultor de personagens, Planejador e Pesquisador.                   | Analisar ritmo e diálogos, explorar motivações, sugerir ajustes de arco e recuperar referências internas autorizadas. Avaliar cada modo com cenários representativos em PT-BR.                                               |
| **4.6** | Ollama para execução local e adaptadores diretos opcionais de Anthropic, OpenAI e Gemini. | Validar Qwen local sem internet com os pesos disponíveis. Conferir os contratos dos provedores externos com respostas simuladas e preservar o controle de escopo e consentimento.                                            |
| **4.7** | Avaliação comparativa, acessibilidade, segurança, documentação e instalador Windows.      | Repetir validação local com `validar-e-compilar.ps1`. Entregar instalador, registrar tempos e resultados por modelo, e conferir um fluxo real de escrita e continuidade no Windows.                                          |

As migrações de histórico e cânone serão incrementais, a partir de `project/0022`, conforme
cada etapa precisar de armazenamento. A 4.1 entrega primeiro o Gemini Flash Lite pelo
FreeLLMAPI. O acesso direto ao Gemini e os demais adaptadores entram na 4.6.
[Especificação de Author AI](../spec/MASTER_SPECIFICATION.md#14-módulo-author-ai) ·
[Decisões da fase 3](RELATORIO_FASE_3.md#limites-e-próximos-passos)

## Como avaliar os modelos no Enredo

1. Montar 30 casos sintéticos ou anonimizados, cinco por modo. Incluir voz em primeira pessoa,
   preservação de fatos e nomes, conflito temporal, proposta ainda pendente, ausência de
   evidência, cena longa e perguntas com duas fontes relevantes. Acrescentar amostra do CAPITU
   para medir cumprimento de restrições formais.
2. Rodar Gemini Flash Lite e Qwen3.5-4B com as mesmas fontes e os mesmos limites efetivos de
   contexto e saída. Registrar provedor, ID servido e parâmetros. Medir até o primeiro trecho
   visível e a taxa de geração. Na máquina local, medir também a memória com partida fria e
   modelo carregado.
3. Avaliar às cegas naturalidade em PT-BR, preservação da voz e utilidade editorial. Conferir
   acerto nas datas e relações, evidência das afirmações e capacidade de declarar lacunas.
   Tratar a existência de uma fonte e o apoio dela à afirmação como verificações distintas.
4. Publicar os resultados. Critérios propostos: zero acesso a fontes fora do escopo e zero
   aplicação automática de alterações, garantidos pelo núcleo. Como metas iniciais do modelo,
   pelo menos 90% de acertos no conjunto factual e 4/5 na mediana de voz. Calibrar a meta de
   latência com as primeiras medições da 4.1. Se um candidato não atingir a qualidade exigida
   para um modo, manter esse modo em avaliação até que os testes sustentem a liberação.
