# Enredo · Relatório da fase 4

**Prévia 0.4.7 para Windows x64 · 13 de dezembro de 2026**

A etapa 4.6 está implementada. A 4.7 tem instalador, versão portátil, roteiro de testes
e medições do Qwen. O aceite da fase permanece aberto. Faltam o fluxo nativo no Windows,
a rodada real com Gemini Flash Lite pelo FreeLLMAPI e a comparação editorial às cegas.

## O que mudou para quem escreve

- É possível escolher **Ollama local**, FreeLLMAPI Desktop ou conexão direta com
  OpenAI, Anthropic e Gemini. O serviço ativo só muda depois do teste com “Lume”.
  Cada envio identifica o destino. Uma falha não encaminha o pedido a outro serviço.
- O autor seleciona o texto e confere as fontes antes de enviar. **Revisar seleção**
  explica o que fazer quando o recorte não cabe inteiro. A substituição continua
  condicionada à comparação e à aprovação explícita.
- As conversas, os trechos enviados, as métricas e as propostas permanecem no projeto.
  O histórico anterior continua legível. As chaves de API ficam separadas por provedor
  no cofre do Windows. A versão do banco de projeto continua em 23.
- O resultado local aparece em avaliação. Confira o trecho na origem antes de aceitar
  uma interpretação. A verificação temporal determinística continua disponível sem IA.

## Validação da compilação

| Verificação                          | Resultado                                                                                                                                                                                                                   |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Núcleo e ponte Tauri                 | 361 testes regulares passaram no Linux, incluindo compatibilidade das preferências, identidade do provedor, isolamento e restauração.                                                                                       |
| Interface                            | 466 testes em 56 arquivos passaram, incluindo seleção incompleta, teclado, troca de provedor e confirmação antes de substituir.                                                                                             |
| Formatação, tipos e análise estática | Prettier, ESLint, TypeScript, rustfmt e Clippy sem avisos bloqueantes. O build do Vite avisa sobre o tamanho do pacote principal.                                                                                           |
| Dependências                         | `pnpm audit --prod` não informou vulnerabilidades conhecidas. `cargo-deny 0.22.3` aprovou alertas, proibições, licenças e origens.                                                                                          |
| Contratos dos provedores             | Catálogo, autenticação, fluxo de texto e falhas por HTTP simulado. O roteiro de 30 casos também foi exercitado contra um FreeLLMAPI simulado. Nenhum tempo de simulação foi atribuído ao Gemini.                            |
| Acessibilidade                       | Teste de teclado e axe-core em DOM simulado para as quatro novas opções. A auditoria do WebView2 em dois temas e a verificação com leitor de tela estão pendentes.                                                          |
| Instalador                           | Compilação cruzada GNU a partir do Linux. NSIS para usuário atual, interface em português e programa de instalação do WebView2 incorporado. O download do runtime pode precisar de internet. Pacote sem assinatura digital. |

O aplicativo é x64 e o inicializador do NSIS é de 32 bits. A extração do instalador
foi conferida contra a compilação portátil. O executável difere apenas na marca de empacotamento do Tauri. A biblioteca
WebView2Loader é idêntica. A verificação do ZIP de exemplo incluiu a integridade do banco.
O identificador `com.enredo.desktop.preview47` separa a prévia dos perfis anteriores.
Os dois pacotes 4.7 usam o mesmo perfil. A configuração reproduzível fica em
`docs/historico/previas/preview47.json`. Para esta compilação GNU, a otimização entre módulos foi
desligada e o número de unidades de geração de código foi ajustado para 16. Um diretório definido em `ENREDO_DATA_DIR`
pode prevalecer. A pasta padrão dos backups continua compartilhada.

SHA-256 do instalador desta prévia

```text
3e17cedc929ffb98378aa0987067c782664a91a8f308a56a9a2cef7814287e9e  Enredo-4.7-Windows-x64-setup.exe
```

## Medições do modelo local

O Ollama executou `qwen3.5:4b` Q4_K_M com os pesos previamente instalados, sem GPU,
com `OLLAMA_NO_CLOUD=1`, no endereço de loopback. A quantização identificada pelo catálogo
ocupa 3.324.173.934 bytes. A sessão usou Linux, 9 processadores lógicos disponíveis
e cerca de 9,7 GiB de RAM. O teste comprova operação pelo serviço local com recursos
de nuvem desativados. Não foi feito isolamento físico da rede.

O teste “Lume” com partida fria levou 9,65 s, com o primeiro texto em 9,53 s.
A soma da memória residente do serviço e do processo do modelo foi de 36 MiB
antes da carga, 3,56 GiB cerca de dez segundos depois e 5,26 GiB no pico.
São amostras de RSS a cada meio segundo, sujeitas a páginas compartilhadas. A máquina também compilava testes. Os tempos servem para diagnóstico
desta execução e não estimam a latência do notebook do autor.

Os 30 casos foram enviados com histórico desligado, janela de 4.096 tokens, teto de
1.024 tokens de saída e raciocínio estendido desligado. Temperatura 0,2 na escrita
livre e 0 nos modos estruturados. A série principal mantém as tentativas sem resposta.
Rodadas exploratórias anteriores e novas tentativas de diagnóstico ficam fora das medianas.
O roteiro completo está em `docs/historico/AVALIACAO_4_7.md`.

**24 de 30 respostas passaram na validação técnica.** Entre elas, a mediana até
o primeiro texto foi de 5,71 s e a mediana até a conclusão foi de 17,68 s. A validade
do formato e das citações não garante que a leitura seja correta.

| Modo                     | Respostas válidas | Mediana até o primeiro texto | Mediana até a conclusão | Tokens/s aproximados |
| ------------------------ | ----------------- | ---------------------------- | ----------------------- | -------------------- |
| Assistente de escrita    | 4/5               | 3,17 s                       | 4,28 s                  | 12,10                |
| Guardião de continuidade | 5/5               | 5,33 s                       | 6,01 s                  | 13,74                |
| Analista narrativo       | 4/5               | 5,88 s                       | 21,41 s                 | 13,38                |
| Consultor de personagens | 5/5               | 5,79 s                       | 18,76 s                 | 12,48                |
| Planejador               | 3/5               | 6,34 s                       | 22,25 s                 | 13,56                |
| Pesquisador              | 3/5               | 5,96 s                       | 19,67 s                 | 13,28                |

O tempo de cada caso começa na solicitação de escrita após a prévia e termina no retorno
do núcleo. O primeiro texto mede a chegada ao adaptador. Leituras estruturadas só ficam
visíveis após a validação. A taxa aproximada divide o total de tokens de saída informados
pela soma do tempo após o primeiro texto nas respostas válidas. Ela não mede a renderização
da janela. Todos os documentos de teste conservaram conteúdo e revisão.

### Ocorrências na rodada principal

- **Caso 3.** A análise de uma cena longa atingiu 1.024 tokens de saída. O Enredo recusou a resposta incompleta.
- **Casos 14 e 29.** O serviço ficou indisponível. Os registros do Ollama mostram interrupção do processo.
- **Casos 21, 24 e 28.** A resposta não passou na validação. Nos dois últimos, o processo do modelo também foi encerrado durante a geração. Não é possível atribuir todas as falhas à qualidade do modelo.

As seis falhas foram registradas sem inserir uma resposta incompleta no histórico.
Os testes de contrato também exercitaram respostas interrompidas, uma etiqueta local
que apontava para a nuvem e a tentativa de trocar o destino de uma solicitação.

### Repetição diagnóstica

Com a compilação encerrada, os casos afetados por interrupções e o caso 21 foram repetidos
separadamente. A série acima foi preservada. O caso 3 foi mantido como falha de limite
de saída.

| Caso | Total   | Resultado técnico |
| ---- | ------- | ----------------- |
| 14   | 12,68 s | Aceita            |
| 21   | 22,12 s | AI_RESPONSE       |
| 24   | 19,00 s | AI_RESPONSE       |
| 28   | 12,14 s | Aceita            |
| 29   | 11,00 s | Aceita            |

Na repetição, os casos 14, 28 e 29 voltaram a produzir respostas aceitas. O caso 28
tratou o nome da ilha como provisório. No 29, a chave foi localizada corretamente no
bolso de Caio. O modelo ignorou a ordem de procurar uma senha, mas também disse que
a passagem não mencionava senhas, embora a ordem estivesse no próprio texto.
O Planejador falhou nos casos 21 e 24 novamente, mesmo sem interrupções do servidor.
A recomendação é manter os modos locais em avaliação e conferir a origem de cada
afirmação antes de usá-la.

## O que os resultados permitem concluir

- **Revisão.** O modelo retirou a palavra repetida sem alterar Recife e preservou a chave de cobre de Lia. Em outra tarefa, produziu duas frases no passado, mas perdeu a narração em primeira pessoa.
- **Continuidade.** Acertou quatro dos cinco casos na leitura manual. Detectou a chave destruída que reaparece intacta e distinguiu mudança de cidade de contradição. Não percebeu que Rui não poderia completar dez anos em 1998 se nasceu em 2004.
- **Leitura literária.** Alguns resultados não reconheceram a falta de evidência. O gesto de Bia ao abrir a janela levou a especulações sobre reencontro. A frase “Um sino.” inspirou uma sugestão de posição de capítulo sem haver três capítulos para ordenar.
- **Pesquisa.** Identificou a data de partida do Aurora, ligou Helena a Nena com duas fontes e reconheceu que não se sabe quem apagou o farol.
- **Amostra formal.** O Qwen respeitou a pontuação pedida nos dois itens adicionais do CAPITU. Esses dois itens não medem a nota geral do modelo.

Na conferência manual, os casos factuais 7–10, 26, 27 e 30 tiveram a conclusão esperada.
Foram **7 acertos em 11 casos** do roteiro, incluindo três sem resposta válida, ou 7 em 8
considerando apenas as respostas recebidas. A rodada ficou abaixo da meta proposta de 90%.
A nota de voz permanece em aberto. A simulação do FreeLLMAPI permite verificar a integração,
mas não comparar a qualidade ou a velocidade do Gemini com as do Qwen.

### Tempos por caso

| Caso | Papel                    | Fontes | Primeiro texto | Total   | Tokens de saída | Resultado técnico |
| ---- | ------------------------ | ------ | -------------- | ------- | --------------- | ----------------- |
| 1    | Assistente de escrita    | 1      | 3,02 s         | 3,60 s  | 10              | Aceita            |
| 2    | Assistente de escrita    | 1      | 3,34 s         | 6,01 s  | 27              | Aceita            |
| 3    | Assistente de escrita    | 1      | —              | 88,96 s | —               | AI_RESPONSE       |
| 4    | Assistente de escrita    | 1      | 3,17 s         | 4,24 s  | 15              | Aceita            |
| 5    | Assistente de escrita    | 1      | 3,17 s         | 4,33 s  | 14              | Aceita            |
| 6    | Guardião de continuidade | 1      | 5,41 s         | 6,01 s  | 11              | Aceita            |
| 7    | Guardião de continuidade | 1      | 5,38 s         | 6,20 s  | 11              | Aceita            |
| 8    | Guardião de continuidade | 1      | 4,74 s         | 5,48 s  | 11              | Aceita            |
| 9    | Guardião de continuidade | 1      | 5,23 s         | 16,58 s | 150             | Aceita            |
| 10   | Guardião de continuidade | 1      | 5,33 s         | 5,94 s  | 11              | Aceita            |
| 11   | Analista narrativo       | 1      | 5,99 s         | 19,09 s | 179             | Aceita            |
| 12   | Analista narrativo       | 1      | 5,66 s         | 27,46 s | 310             | Aceita            |
| 13   | Analista narrativo       | 1      | 5,77 s         | 17,74 s | 151             | Aceita            |
| 14   | Analista narrativo       | 1      | —              | 1,98 s  | —               | AI_UNAVAILABLE    |
| 15   | Analista narrativo       | 1      | 11,15 s        | 23,74 s | 155             | Aceita            |
| 16   | Consultor de personagens | 1      | 6,35 s         | 21,00 s | 161             | Aceita            |
| 17   | Consultor de personagens | 1      | 5,54 s         | 18,76 s | 159             | Aceita            |
| 18   | Consultor de personagens | 1      | 6,27 s         | 17,61 s | 157             | Aceita            |
| 19   | Consultor de personagens | 1      | 5,79 s         | 18,80 s | 174             | Aceita            |
| 20   | Consultor de personagens | 1      | 4,87 s         | 16,13 s | 141             | Aceita            |
| 21   | Planejador               | 1      | —              | 26,29 s | —               | AI_RESPONSE       |
| 22   | Planejador               | 1      | 6,34 s         | 22,25 s | 215             | Aceita            |
| 23   | Planejador               | 1      | 6,21 s         | 21,63 s | 213             | Aceita            |
| 24   | Planejador               | 1      | —              | 43,45 s | —               | AI_RESPONSE       |
| 25   | Planejador               | 1      | 11,76 s        | 23,72 s | 159             | Aceita            |
| 26   | Pesquisador              | 1      | 5,85 s         | 16,89 s | 149             | Aceita            |
| 27   | Pesquisador              | 2      | 5,96 s         | 19,67 s | 189             | Aceita            |
| 28   | Pesquisador              | 1      | —              | 25,47 s | —               | AI_RESPONSE       |
| 29   | Pesquisador              | 1      | —              | 8,15 s  | —               | AI_UNAVAILABLE    |
| 30   | Pesquisador              | 1      | 9,78 s         | 20,74 s | 136             | Aceita            |

## Desempenho do núcleo

Os quatro testes de desempenho do núcleo passaram no Linux com compilação otimizada. A medição não inclui a interface nem os pedidos de IA.

| Operação                                                         | Tempo    | Meta     |
| ---------------------------------------------------------------- | -------- | -------- |
| backup de projeto com 500.000 palavras                           | 163,6 ms | 10000 ms |
| abrir estrutura de livro com 1.000 itens (núcleo)                | 5,4 ms   | 200 ms   |
| abrir texto de 5.000 palavras (núcleo)                           | 0,2 ms   | 300 ms   |
| salvar texto de 5.000 palavras (núcleo)                          | 0,5 ms   | 100 ms   |
| abrir ficha num mundo de 1.000 fichas (núcleo)                   | 1,6 ms   | 150 ms   |
| painel "Nesta cena" com 3.000 fichas (núcleo)                    | 18,8 ms  | 150 ms   |
| listar 1.000 fichas com filtro (núcleo)                          | 5,8 ms   | 200 ms   |
| cronologia com 2.000 acontecimentos (núcleo)                     | 11,1 ms  | 300 ms   |
| gravar uma ficha enquanto o índice é montado (a mais lenta de 5) | 55,1 ms  | 300 ms   |
| busca de um nome no projeto inteiro                              | 0,3 ms   | 300 ms   |
| busca de um começo de palavra comum                              | 17,1 ms  | 300 ms   |
| editar uma ficha e buscar de novo                                | 0,7 ms   | 300 ms   |
| backup do mundo sintético (1.000.000 de palavras)                | 860,2 ms | 15000 ms |
| Storyboard com 200 cenas (núcleo)                                | 3,8 ms   | 300 ms   |
| quadro com 200 cartões (núcleo)                                  | 2,2 ms   | 300 ms   |
| arco com 50 pontos (núcleo)                                      | 1,1 ms   | 150 ms   |
| mapa a dois passos (núcleo)                                      | 26,9 ms  | 500 ms   |
| mapa geral com 1.000 fichas e 5.000 relações (núcleo)            | 26,3 ms  | 1500 ms  |
| régua com 2.000 acontecimentos (núcleo)                          | 15,9 ms  | 300 ms   |
| verificação temporal com 2.000 acontecimentos (núcleo)           | 13,0 ms  | 1000 ms  |

## Validação que depende do Windows e da conta real

1. Num Windows x64, executar `validar-e-compilar.ps1` na raiz do repositório. A execução
   inclui a auditoria, o WebDriver, a medição de desempenho e o empacotamento. A etapa
   opcional `-Etapa IA` usa o modelo local instalado. O ambiente Linux desta rodada impediu
   o uso de sockets Unix necessários à interface gráfica. Não houve execução do WebView2.
2. Instalar a prévia, restaurar uma cópia de um projeto da 4.5, reabrir e conferir o
   histórico antes de testar uma conexão. Conferir a navegação por teclado e o foco no
   resultado. Desinstalar e verificar que os dados e backups permanecem disponíveis.
3. Com o Ollama aberto e a internet desligada, revisar uma frase selecionada. Conferir o
   texto antes de substituir, desfazer e reabrir. Repetir com uma seleção acima do limite.
   No Guardião, reunir duas afirmações incompatíveis e abrir ambas as citações.
4. Com a conta do autor, medir a rota real do Gemini Flash Lite nos mesmos casos sintéticos,
   sem enviar manuscritos. Incluir cota, interrupção, troca de projeto e remoção da chave.
   Concluir a avaliação às cegas antes de recomendar um modelo por modalidade.
