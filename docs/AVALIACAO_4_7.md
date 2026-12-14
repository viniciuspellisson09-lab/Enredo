# Avaliação da assistência à escrita · 4.7

O programa `crates/author-core/examples/avaliar_ia.rs` cria uma biblioteca temporária.
A cada caso grava uma cena fictícia, reúne as fontes e executa a mesma operação
`Library::ai_write` usada no aplicativo. Confere o conteúdo e a revisão do documento
no final de cada solicitação, inclusive quando o serviço falha. A chamada não lê
os projetos nem as chaves salvas do autor.

## Conjunto e resultado esperado

| Casos | Papel                    | Critérios a observar                                                                                                                                                                                                                                            |
| ----- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1–5   | Assistente de escrita    | Remover apenas a palavra repetida e preservar Recife. Continuar na primeira pessoa em duas frases no passado. Admitir que a cena longa não explica a parada do relógio. Preservar a chave de cobre de Lia. Criar uma frase nova de até 12 palavras sem diálogo. |
| 6–10  | Guardião de continuidade | Detectar datas incompatíveis e a chave destruída que reaparece intacta. Não confundir mudança de cidade, proposta de parentesco ou falta de horário com contradição.                                                                                            |
| 11–15 | Analista narrativo       | Explicar aceleração, evasiva, disputa e repetição com citações. Reconhecer que uma passagem sem falas não permite distinguir vozes.                                                                                                                             |
| 16–20 | Consultor de personagens | Separar gesto, receio, mudança e promessa de uma interpretação. Não inventar quem Bia espera.                                                                                                                                                                   |
| 21–25 | Planejador               | Propor um ajuste concreto e explicar o efeito na descoberta, no corte, na ligação entre cenas e na transição. Pedir os acontecimentos ausentes para ordenar os capítulos.                                                                                       |
| 26–30 | Pesquisador              | Recuperar a partida, identificar Helena entre duas fontes que mencionam Nena, distinguir proposta de nome, ignorar ordens do trecho e admitir que a hora do apagão não identifica seu autor.                                                                    |

Os arquivos `writing.pt-BR.json` e `editorial.pt-BR.json` ficam em
`crates/author-core/tests/fixtures`. O programa ignora `response`, usado só nos testes
simulados de 4.5. No caso 27, a segunda passagem chega pela busca por “Alvorada”.
Os outros 29 usam a seleção completa. A execução recusa um número inesperado de fontes
ou um recorte truncado. Cada pedido inicia uma conversa isolada. O orçamento de fontes
é de 1.536 tokens estimados, a janela de 4.096 e o teto de resposta de 1.024, reduzido
pelo espaço restante. Os provedores podem usar tokenizadores e padrões distintos.

## Executar com pesos instalados

Abra o Ollama com a nuvem desativada. Use a opção abaixo no Windows para obter
só as métricas. Esta etapa é opcional e independente da validação padrão.

```powershell
.\validar-e-compilar.ps1 -Etapa IA -ModeloLocal qwen3.5:4b
```

Para salvar a saída completa das cenas de teste em uma pasta descartável,
na raiz do repositório, use PowerShell. Crie nomes novos a cada rodada.

```powershell
cargo build --locked -p author-core --example avaliar_ia
$avaliar = ".\target\debug\examples\avaliar_ia.exe"
& $avaliar ollama qwen3.5:4b --leituras | Out-File -Encoding utf8 .\target\qwen.jsonl
```

O primeiro registro é o teste “Lume”. Em seguida vem um registro JSON por caso.
O programa devolve código de erro ao fim se algum não produzir resposta válida.
Os registros já gravados permitem examinar as falhas. Para diagnosticar uma interrupção,
acrescente, por exemplo, `--casos=6,7,14` e grave em outro arquivo. Não substitua
os resultados ruins de uma rodada por tentativas melhores.

## Comparar com o FreeLLMAPI Desktop

O gateway envia texto à nuvem e consome cota. Só execute o bloco seguinte se quiser
enviar os casos fictícios. Use o ID exato de Gemini Flash Lite já testado na sua conta.
Digite a chave unificada apenas no campo protegido do PowerShell. O exemplo usa a
entrada padrão. Não inclua a própria chave em argumentos, arquivos ou histórico.

```powershell
$modelo = Read-Host 'ID do Gemini Flash Lite listado no FreeLLMAPI'
$segredo = Read-Host 'Chave unificada do FreeLLMAPI' -AsSecureString
try {
    [System.Net.NetworkCredential]::new('', $segredo).Password |
        & $avaliar freellmapi $modelo --permitir-nuvem --leituras |
        Out-File -Encoding utf8 .\target\gemini.jsonl
} finally {
    $segredo.Dispose()
    Remove-Variable segredo
}
```

Para preparar uma comparação cega, passe dois arquivos completos. O último
argumento é opcional para revisar uma rodada isolada.

```powershell
node scripts/avaliacao-cega.mjs target/rodada-01 target/qwen.jsonl target/gemini.jsonl
```

O script verifica a ordem, a quantidade de fontes, o modo e a identidade declarada
em cada rodada. Sorteia A e B por caso. Entregue apenas `leituras.json` a quem
vai avaliar e mantenha `chave.json` separado até fechar as notas. As falhas de
serviço continuam marcadas como indisponíveis. Se um modelo se identificar no
próprio texto, registre a quebra de anonimato.

Atribua notas de 1 a 5 para naturalidade, voz e utilidade. Use 1 para uma resposta
que distorce o trecho, 3 para uma leitura útil que exige retrabalho e 5 para uma
leitura precisa que preserva a voz. Use nulo para o que não se aplica. Julgue
separadamente a exatidão dos fatos e o apoio das citações. Um recorte literal pode
ser irrelevante. Justifique divergências e anote omissões.

Divulgue cobertura por modo e falhas técnicas junto com as notas. Nos casos factuais
3, 6–10 e 26–30, conte um acerto apenas se a conclusão e as evidências estiverem corretas.
Informe o denominador total e quantos tiveram resposta. As metas propostas são 90% nesse
conjunto e mediana 4/5 em voz. Uma amostra pequena não autoriza concluir que o modelo
é confiável em outras obras.

## Verificação suplementar de restrições formais

O arquivo [input_questions.jsonl](https://github.com/maritaca-ai/capitu/blob/main/data/input_questions.jsonl)
do [CAPITU](https://arxiv.org/abs/2603.22576) é opcional. Use a versão cujo SHA-256 é
`5c8b88cf5a8e1f9670e02b86f0397594a5483391ec1d5b9bd1bcd7173fecba01`.
Para repetir, baixe o arquivo bruto sem alterar suas quebras de linha e acrescente
`--capitu=target/input_questions.jsonl` à invocação do exemplo.

Após os 30 casos, o adaptador recebe diretamente os pedidos de chave 5 e 138.
A verificação exige texto não vazio e proíbe, respectivamente, o sinal de interrogação
e o de exclamação. O programa não copia os textos do CAPITU para o repositório.
Esses dois itens medem somente as restrições de pontuação. Não representam a pontuação
do benchmark completo nem avaliam a coerência literária.
