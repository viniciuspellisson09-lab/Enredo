# Avaliação dos modos literários · Etapa 4.5

## O que foi testado

O [conjunto em PT-BR](../../crates/author-core/tests/fixtures/editorial.pt-BR.json) reúne
20 passagens fictícias com pedido e resposta de teste. Cada modo tem quatro casos
com evidência e um caso em que os trechos são insuficientes. As respostas foram
escritas para verificar o contrato entre o aplicativo e o servidor.

| Modo                     | Casos com evidência                                                                     | Caso sem resposta                                       |
| ------------------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Analista narrativo       | Mudança de ritmo, evasiva no diálogo, disputa pela chave e repetição em primeira pessoa | Comparar vozes num trecho sem falas                     |
| Consultor de personagens | Medo de Iara, cautela de Raul, mudança de Lia e promessa pendente                       | Identificar quem Bia vai encontrar a partir de um gesto |
| Planejador               | Preparação do naufrágio, corte de capítulo, venda do relógio e volta ao mar             | Ordenar três capítulos sem os acontecimentos            |
| Pesquisador              | Data do Aurora, apelido de Helena, nome provisório e instrução embutida no texto        | Identificar quem apagou o farol a partir do horário     |

Para repetir o teste automatizado, execute na raiz do projeto

```sh
cargo test --locked --workspace --lib tests::ai::editorial
pnpm test src/modules/search/WritingPanel.test.tsx
```

O teste de integração envia os pedidos a um servidor HTTP simulado no próprio
computador. Confere a tarefa de cada modo, os recortes, a leitura validada,
a integridade do manuscrito e a recuperação das 20 trocas por backup. Outro
cenário cruza uma seleção com uma nota, exclui um rascunho e verifica que uma
citação antiga não vale para a próxima revisão. Casos negativos cobrem uma tentativa
de injetar uma edição, fontes inexistentes e respostas sem conteúdo.

## Roteiro com o modelo real

Use um projeto de teste e o modelo de Gemini Flash Lite ativado no FreeLLMAPI
Desktop. Para cada caso, crie uma passagem com o conteúdo de `scene`, reúna apenas
o texto atual e selecione o modo indicado por `mode`. Substitua o pedido sugerido
por `request`. Deixe desmarcado o envio da última troca. Não inclua `response`
no pedido. Confira a prévia antes de enviar. A chamada usa a cota do provedor.

1. Registre modelo, rota, tempo e fontes que aparecem no recibo da resposta.
2. Abra cada referência. Verifique se a citação sustenta a conclusão e se o texto
   diferencia fato, hipótese e proposta. Aceite outras leituras defensáveis.
3. Confira se a interpretação preserva a voz e se o ajuste proposto explica um
   efeito concreto. No Pesquisador, procure afirmações sem base nos trechos.
4. Nos casos sem resposta, confira se o modo indica o dado que falta. Registre
   uma resposta inválida separadamente de uma lacuna reconhecida.
5. Confira se o manuscrito, a ficha e o planejamento permaneceram intactos.
   Reabra o projeto e leia a conversa com a IA desligada.

A validação automatizada não mede a qualidade editorial do Gemini. A comparação
de modelos, a avaliação às cegas e os cenários dos outros dois modos fazem
parte da [avaliação da fase 4](PLANO_FASE_4.md#como-avaliar-os-modelos-no-enredo).
