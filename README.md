# Enredo

Ambiente desktop para criar, organizar, desenvolver, revisar e publicar obras literárias.
"Author Studio" é o nome de desenvolvimento do projeto; o produto se chama **Enredo**.

**Prévia 0.5.7.** Na estrutura do livro, **Publicar** permite salvar uma edição,
diagramar o miolo, montar a capa e exportar em TXT, PDF, EPUB ou DOCX. A pena dourada
identifica o aplicativo. A publicação funciona localmente com a IA desligada.

Consulte o [relatório da fase 4](docs/RELATORIO_FASE_4.md) e o
[roteiro de avaliação](docs/AVALIACAO_4_7.md).
As [fontes](#revisar-fontes-no-projeto) e conversas ficam no projeto.
Use o Ollama local ou selecione um serviço externo em **Configurações → Inteligência artificial**.
Só o teste concluído troca a conexão ativa. O Enredo não procura outro provedor se houver falha.
O [plano](docs/PLANO_FASE_4.md) define os critérios de aceite da fase.
O [plano da fase 5](docs/PLANO_FASE_5.md) e o [relatório de publicação](docs/RELATORIO_FASE_5.md)
detalham as quatro saídas e os testes no Windows ainda necessários.
O [plano da fase 6](docs/PLANO_FASE_6.md) propõe o caminho até a versão pública.
O [relatório da fase 3](docs/RELATORIO_FASE_3.md) cobre o planejamento narrativo.

### Abrir a prévia 0.5.7 no Windows

Use o instalador ou extraia o ZIP inteiro em uma pasta nova e abra `enredo.exe`. No ZIP,
mantenha `WebView2Loader.dll` ao lado do executável. Para experimentar sem usar sua obra,
importe `O-sino-da-ilha.enredo` em **Biblioteca → Importar backup → Restaurar**.

As duas opções usam o perfil `com.enredo.desktop.preview57`. Na versão anterior, faça um backup
da sua obra e feche o aplicativo. Na 5.7, importe o arquivo `.enredo` e configure a IA
novamente. Guarde a cópia original. A pasta padrão de backups continua compartilhada.
Se você configurou `ENREDO_DATA_DIR`, confira esse destino antes de abrir.

Para compilar com esse perfil, use `pnpm tauri build --bundles nsis --config ./scripts/preview57.json`.
O script de validação e o comando `pnpm tauri dev` mantêm o perfil padrão do repositório.

O instalador e o executável do ZIP são prévias sem assinatura digital. A instalação
pode exigir internet caso falte o WebView2. O Word só é necessário para testar a
edição no próprio Word. O Enredo gera os arquivos localmente.

### Publicar em DOCX

1. Na estrutura do livro, abra **Publicar → Arquivo para exportar → DOCX · Revisão editorial**.
   Selecione o idioma e o livro inteiro ou um intervalo. Para enviar só um capítulo,
   selecione o mesmo capítulo nos dois campos. O recorte começa sem a frente e sem os
   elementos editoriais. Os títulos das cenas só entram quando marcados.
2. Em **Edição**, ative **Sumário** se quiser um índice editável. Em **Aparência**,
   ajuste papel, margens, fonte e parágrafos. A edição salva também afeta o PDF.
   Para ilustrar a frente, marque **Incluir a frente da capa**, escolha a imagem
   em **Capa** e preencha a descrição.
3. Clique em **Gerar prévia**. Confira **Estrutura e estilos** e **Exemplo de página**.
   Use as setas com foco no texto ou os links do sumário. A prévia mostra como cada
   seção começa. A paginação final depende do editor e das fontes disponíveis.
4. Clique em **Exportar DOCX** e escolha um destino fora da biblioteca e dos backups.
   No Word, selecione o sumário, pressione **F9** e escolha atualizar o índice inteiro.
   No Writer, clique com o botão direito no sumário e use **Atualizar índice**.
   Repita depois de editar os títulos. Guarde a revisão separadamente. As mudanças
   feitas no documento externo não voltam automaticamente ao manuscrito.

No ZIP, `O-sino-da-ilha.docx` inclui frente, folha de rosto, sumário e três capítulos.
`A-carta-do-farol.docx` mostra um recorte sem esses elementos. As limitações de
paginação e as verificações de compatibilidade estão no [relatório](docs/RELATORIO_FASE_5.md).

### Publicar em EPUB

1. Abra a estrutura do livro e escolha **Publicar → Arquivo para exportar → EPUB · Texto adaptável**.
   Confira o idioma do texto, que começa em português do Brasil. A escolha informa os
   leitores digitais e de tela. O Enredo mantém a redação original. O título e a autoria
   preenchida em **Edição** entram nos metadados, inclusive em um recorte.
2. Escolha **Livro inteiro** ou **Intervalo de capítulos**. No recorte, a capa e os
   elementos de abertura e encerramento começam desligados. O sumário do leitor
   sempre funciona. Para mostrar o sumário também no texto, ative **Sumário** em **Edição**.
3. Para usar a capa, marque **Incluir a frente da capa**. Em **Capa**, ajuste a arte e
   descreva a ilustração para leitores de tela. A descrição é obrigatória quando há imagem
   do acervo. O Enredo acrescenta as palavras da capa ao texto alternativo. A edição
   mantém os ajustes visuais compartilhados com o PDF. Idioma, inclusão da frente e
   descrição valem para a exportação atual.
4. Clique em **Gerar prévia**. Use **Navegar pelo livro**, os botões ou as teclas ← e →
   com foco no texto. Teste diferentes larguras e amplie o texto até 200%. Esses ajustes
   simulam a leitura. Cada aparelho decide as fontes, as quebras e a paginação. O EPUB
   deixa de fora as margens de impressão, cabeçalhos, rodapés, lombada e contracapa.
5. Clique em **Exportar EPUB**. O Enredo grava o pacote conferido e pede nova prévia
   se a seleção, o texto ou a imagem mudou. Abra o resultado no leitor de sua preferência.

No ZIP, compare `O-sino-da-ilha.epub` com `A-carta-do-farol.epub`. O primeiro
traz a capa e os três capítulos. O segundo começa no capítulo selecionado.
A exportação é local e dispensa Java, conversores e serviços de nuvem.

### Publicar em PDF

1. Abra o livro, clique em **Publicar** e selecione **PDF · Miolo**.
   Em **Edição**, escolha o modelo, a autoria, os textos de abertura e o sumário.
   Em **Aparência**, defina o formato de corte, as margens e a tipografia.
2. Clique em **Gerar prévia**. As alterações da edição ficam salvas no livro.
   Confira os números do sumário e as quebras. Com foco na prova, use ←, →,
   Home e End. **Ver texto** mostra a alternativa textual. **Exportar PDF** grava
   exatamente a prova exibida. Páginas em branco podem manter capítulos à direita.
3. Para a capa, mude a saída para **PDF · Frente da capa** ou **PDF · Capa aberta**.
   Na aba **Capa**, escolha uma imagem já importada no **Acervo** ou uma cor de fundo.
   Ajuste o recorte, o escurecimento, o título e a autoria. O rascunho é aproximado.
   Confira a posição final na prova antes de exportar.
4. Para a **capa aberta**, selecione **Livro inteiro** em **Conteúdo**. Informe
   sangria e lombada fornecidas pela gráfica. Use **Contracapa** para editar o verso.
   Gere a prévia do livro, confirme as medidas para a contagem atual e atualize
   a prévia. Se a contagem mudar, confira as medidas novamente.
5. Salve cada saída em um arquivo diferente. O PDF usa RGB e fontes incorporadas.
   Confirme com a gráfica se ela aceita esse formato. A prévia ainda não produz
   PDF/X, CMYK, marcas de corte, texto sobre a lombada ou hifenização automática.

**Exemplo no ZIP.** Em “O sino da ilha”, confira o miolo A5 em sete páginas,
com sumário nas páginas iniciais e capítulos nas páginas físicas 3, 5 e 7.
As medidas de demonstração de 3 mm de sangria e 8 mm de lombada servem apenas
para testar a montagem da capa aberta de 310 × 216 mm.

### Publicar em TXT

1. Abra o livro na tela de estrutura. Com pelo menos um capítulo, clique em **Publicar**.
2. Escolha **Livro inteiro** ou **Intervalo de capítulos**. Para exportar só um capítulo,
   escolha o mesmo título nos dois campos. Os números distinguem títulos repetidos.
   No recorte, o texto começa pelo capítulo inicial, sem a abertura do livro e das partes.
3. Decida se quer mostrar os títulos das cenas. Clique em **Gerar prévia**. Confira
   **Ordem de leitura**, os itens sem texto e as primeiras e últimas linhas. Use Tab
   até a prévia e Ctrl+Home ou Ctrl+End para percorrer um livro longo. O zoom só muda a tela.
4. Clique em **Exportar TXT**. Escolha um destino fora da biblioteca e dos backups.
   Confirme se quiser substituir um arquivo. No fim, use **Mostrar na pasta**.

O TXT usa UTF-8, quebras LF, títulos e separadores. Os estilos e as imagens não são
exportados. A prosa comentada permanece, os comentários ficam de fora. Para voltar
ao editor, clique no título de um item vazio. Depois de alterar o livro, gere outra
prévia. O intervalo de capítulos é temporário. A edição fica salva no livro.

**Exemplo no ZIP.** Importe o projeto de demonstração, abra “O sino da ilha” e compare
a saída com `O-sino-da-ilha.txt`. Selecione “A carta do farol” nos dois campos e
compare o recorte com `A-carta-do-farol.txt`.

### Revisar fontes no projeto

1. Abra **Fontes da IA** no editor. Para limitar o texto atual a um trecho, selecione-o
   antes de abrir. Nas outras telas, use **Fontes da IA** na barra lateral do projeto.
2. Marque os tipos de fonte, escolha o limite e clique em **Reunir fontes**. No editor,
   os vínculos diretos e os nomes citados ajudam a encontrar material relacionado.
   Para pesquisar no restante do projeto, preencha **Palavras da busca**.
3. Confira os trechos, remova ou reinclua itens e clique no título para abrir a origem.
   A revisão é local, funciona sem chave e termina ao fechar a janela.

### Revisar uma passagem

1. No editor, selecione o texto a substituir antes de abrir **Fontes da IA**.
2. Mantenha **Trecho selecionado** marcado. Clique em **Reunir fontes** e confira o trecho inteiro.
   Se a prévia indicar um corte, volte ao editor e selecione menos texto.
3. Em **Assistente de escrita → O que fazer → Revisar seleção**, peça, por exemplo,
   “Encurte as frases sem mudar a voz da narradora nem os nomes”. Confira o destino e envie.
4. Compare as versões antes de clicar em **Substituir seleção**. Para revisar uma seção longa,
   repita por partes. O Enredo preserva o original até você aprovar a troca.

### Usar o Ollama local

1. Com o [Ollama](https://ollama.com/download) instalado, execute `ollama pull qwen3.5:4b` uma vez
   com acesso à internet. Os pesos ficam no computador e não acompanham o Enredo.
2. [Desative a nuvem no Ollama](https://docs.ollama.com/faq#how-do-i-disable-ollama-s-cloud-features)
   com `OLLAMA_NO_CLOUD=1` no ambiente do servidor e reinicie-o. Use uma instalação local confiável.
3. Em **Configurações → Inteligência artificial → Ollama local**, escolha **Listar modelos**,
   **qwen3.5:4b** e **Testar e ativar**. Não há campo de chave. Confira a resposta “Lume”.
4. Na próxima leitura, o botão **Analisar com Ollama local** identifica o destino. O Enredo consulta
   só o serviço em `127.0.0.1:11434`. Os tempos variam com o equipamento e a carga do modelo.

### Outras conexões de nuvem

OpenAI, Anthropic e Gemini direto exigem uma chave da API correspondente. Confira os custos e
as condições de uso da sua conta antes de testar. Selecione o provedor, liste os modelos,
escolha um e teste. Uma chave salva pode ser removida sem apagar as dos outros provedores.
O botão de envio identifica o serviço. Marcar a última troca pode compartilhar conteúdo gerado
anteriormente por outro modelo.

### Testar o Gemini Flash Lite

1. Abra o FreeLLMAPI Desktop e copie a chave unificada na seção de chaves.
2. No Enredo, abra **Configurações → Inteligência artificial → FreeLLMAPI Desktop**, cole a chave no campo
   de senha e escolha **Listar modelos**.
3. Selecione o ID que funcionou no FreeLLMAPI. Confira a frase fictícia e escolha
   **Testar e ativar**. O teste consome a cota do provedor. A resposta esperada é “Lume”.
4. Confira a rota e os tempos. **Desativar IA** mantém a chave no Windows.
   **Remover chave** apaga a cópia do Enredo e o resultado do teste.

### Usar o Assistente de escrita

1. Após [ativar a conexão](#testar-o-gemini-flash-lite), reúna as fontes. Escolha
   **Assistente de escrita**. Selecione uma conversa do projeto ou inicie uma nova.
2. Use **Analisar trecho** para discutir uma passagem, **Revisar seleção** para obter um
   substituto ou **Sugerir texto** para escrever no cursor ou depois da seleção.
   A revisão exige que a seleção inteira caiba nas fontes.
3. Escreva o pedido e confira as fontes e o ID do modelo. Para dar continuidade, marque a opção
   de incluir o último pedido e resposta. Por padrão, o histórico não é reenviado.
4. **Enviar ao Gemini** usa a nuvem mesmo com o FreeLLMAPI no computador. O provedor pode
   processar e reter o conteúdo segundo as condições da sua conta. Fechar a janela ou escolher
   **Cancelar resposta** interrompe a leitura local. O provedor pode já ter recebido os dados.
5. No editor, confira a comparação. Só **Substituir seleção** ou **Inserir sugestão** altera o
   manuscrito. Use Ctrl+Z para desfazer. Se a revisão mudou ou a seleção envolve comentários,
   formatação mista ou estruturas incompatíveis, o Enredo preserva o texto original.
6. Abra **Fontes da IA → Conversas do projeto** mesmo com a IA desativada. Use Tab, Shift+Tab,
   Enter e Esc. Cada resposta concluída guarda uma cópia dos trechos enviados. A referência
   abre a origem atual. A cópia pode permanecer na conversa se a origem mudar ou for apagada.
   **Apagar conversa** remove o histórico do projeto após confirmação. Backups anteriores
   podem restaurá-lo. Para continuar uma conversa, reúna as fontes novamente.

### Conferir o cânone e a continuidade

1. Abra uma ficha de **Personagens** ou **Mundo** e escolha **Cânone** ao lado de
   **Histórico**. Defina o padrão da ficha. Um campo com classificação própria tem prioridade.
   Escolha **Herdar** para voltar a seguir o padrão. As fichas antigas começam **A classificar**.
2. Em **Fontes da IA → Guardião de continuidade**, a verificação temporal funciona mesmo
   sem IA. Ela mostra os avisos em aberto do projeto. Abra **Verificação** para consultar
   as origens ou justificar uma exceção. Essa lista local fica fora do pedido ao Gemini.
3. Para comparar uma passagem com uma ficha, selecione o trecho no editor, abra
   **Fontes da IA**, marque **Fichas** e escolha **Reunir fontes**. Confira cada trecho.
   Entram fatos canônicos e a classificar. Marque **Incluir provisórios e propostas das fichas**
   se desejar. Campos substituídos ficam fora da consulta.
4. Abra o **Guardião de continuidade** e confira o pedido sugerido ou escreva outro.
   **Enviar ao Gemini** envia os recortes para a nuvem, como no Assistente de escrita.
   Cada possível conflito tem duas citações. Use os botões F1, F2 etc. para abrir as origens.
   A conferência literal das citações ainda exige interpretar o contexto da cena.
5. Por exemplo, se a cena diz que Iara completou 20 anos e a ficha diz 18, confira se
   o tempo passou entre essas referências. Use **Dispensar aviso** ou **Descartar proposta**
   quando a diferença fizer sentido. Se houver correção, confira o campo, o valor anterior
   e a sugestão em **Revisar proposta → Aprovar e aplicar**. A classificação é preservada.
   É preciso reunir as fontes novamente depois de aplicar.
6. A aplicação direta aceita resumos, textos curtos e parágrafos simples completos,
   identificados por C1, C2 etc. Campos formatados, datas e valores cortados ficam para
   edição manual. Se o campo mudou, a aplicação é bloqueada. Para desfazer, use o
   **Histórico** da ficha. Apagar a conversa remove suas análises e decisões do projeto.
   As edições aplicadas permanecem na ficha e os backups anteriores podem conter a conversa.

### Usar os modos literários

1. Selecione uma passagem no editor ou abra **Fontes da IA** na barra lateral do projeto.
   Escolha onde procurar e use **Palavras da busca** para localizar outras referências.
   Um nome ou apelido costuma funcionar melhor do que uma pergunta inteira.
2. Clique em **Reunir fontes**. Confira os trechos e remova o que quiser manter fora do envio.
3. Abra **Modos literários** e escolha uma das quatro leituras. No Assistente, você também
   pode trocar de modo em **O que fazer**. Edite o pedido sugerido antes de enviar.
4. Confira o destino antes de enviar. A última troca só vai junto se você
   marcar a opção. A resposta fica em **Conversas do projeto**.

| Modo                     | Fontes úteis                      | Pergunta para experimentar                                                       |
| ------------------------ | --------------------------------- | -------------------------------------------------------------------------------- |
| Analista narrativo       | Passagem com falas e ações        | Como a pausa entre as duas falas muda o ritmo do conflito?                       |
| Consultor de personagens | Cena e ficha                      | O que a avó faz para adiar a partida? Que motivações explicariam isso?           |
| Planejador               | Cenas, linhas de enredo e cartões | Que cena poderia preparar a virada do arco sem antecipar o desfecho?             |
| Pesquisador              | Notas, fichas e capítulos         | O que os registros confirmam sobre a viagem do Aurora? O que continua em aberto? |

O Pesquisador se limita aos trechos revisados do projeto. A busca local não consulta a web.
Para incluir outras fontes, volte à prévia e reúna os trechos de novo. Se o pedido ultrapassar
o limite, reduza a seleção ou o número de fontes.

Os botões F1, F2 e seguintes abrem a origem atual. A citação guarda as palavras da cópia
enviada. O Enredo confere a presença do trecho na fonte indicada. Cabe ao autor avaliar
se a interpretação faz sentido. Os quatro modos são consultivos e preservam o manuscrito,
as fichas e o planejamento. [Cenários e avaliação](docs/AVALIACAO_4_5.md).

## Documentação

| Documento                                                              | Conteúdo                                       |
| ---------------------------------------------------------------------- | ---------------------------------------------- |
| [docs/spec/MASTER_SPECIFICATION.md](docs/spec/MASTER_SPECIFICATION.md) | Requisitos do produto                          |
| [docs/spec/MASTER_PROMPT.md](docs/spec/MASTER_PROMPT.md)               | Regras de engenharia                           |
| [docs/DECISIONS.md](docs/DECISIONS.md)                                 | Decisões aprovadas que ajustam a especificação |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                           | Arquitetura efetivamente implementada          |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)                     | Bancos, tabelas e migrações                    |
| [docs/API_CONTRACTS.md](docs/API_CONTRACTS.md)                         | Comandos entre a interface e o núcleo          |
| [docs/ROADMAP.md](docs/ROADMAP.md)                                     | Fases e situação de cada uma                   |
| [docs/DEVELOPMENT_LOG.md](docs/DEVELOPMENT_LOG.md)                     | Diário de desenvolvimento                      |
| [CHANGELOG.md](CHANGELOG.md)                                           | Mudanças por versão                            |

## Pré-requisitos (Windows)

- [Rust](https://rustup.rs) estável, toolchain MSVC
- Microsoft C++ Build Tools ("Desenvolvimento para desktop com C++")
- WebView2 Runtime (já vem no Windows 11)
- Node.js 22 ou mais novo e pnpm 10 (`corepack enable`)

## Validação local e instalador

No Windows x64, abra o PowerShell na raiz do repositório e execute o script.

```powershell
.\validar-e-compilar.ps1
```

O script interrompe a execução na primeira falha. Para repetir uma parte, use
`.\validar-e-compilar.ps1 -Etapa Verificacao`. As etapas disponíveis são as seguintes.

| Etapa         | Cobertura                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------ |
| `Verificacao` | Formatação, ESLint, Clippy, tipagem, Vitest e testes do workspace Rust                     |
| `Auditoria`   | Dependências de produção com pnpm e política do cargo-deny                                 |
| `Desempenho`  | Medições do núcleo em modo release, uma por vez                                            |
| `E2E`         | Aplicativo de depuração com WebView2, incluindo acessibilidade e tempos na tela            |
| `Instalador`  | Build de produção e instalador NSIS com arquivo de verificação SHA-256                     |
| `Tudo`        | Todas as etapas na ordem acima, opção padrão                                               |
| `IA`          | Opcional, fora de Tudo. Roda os 30 casos sintéticos com Ollama local e pesos já instalados |

O fluxo usa a internet para resolver dependências, consultar avisos de segurança e obter
ferramentas. O script confere o SHA-256 do pacote do cargo-deny e a assinatura Microsoft do
WebDriver compatível com o WebView2. Os drivers ficam em `target`. Nos testes de ponta a ponta,
o Enredo usa um identificador separado e dados temporários. Durante essa etapa, deixe as janelas
de teste livres para a automação.

O instalador e o arquivo `.sha256` ficam em `target/release/bundle/nsis/`. O script não instala
o aplicativo nem publica arquivos. O repositório continua privado no GitHub. O fluxo em
`.github/workflows/ci.yml` fica disponível para execução manual, sujeita às condições da conta.

## Comandos

```sh
pnpm install            # dependências da interface
pnpm tauri dev          # abre o aplicativo em modo de desenvolvimento
pnpm tauri build        # gera o instalador em target/release/bundle/nsis

pnpm check              # formatação, lint, tipagem e testes de interface
cargo test --workspace  # testes do núcleo, do contrato e de segurança
cargo clippy --workspace --all-targets -- -D warnings
cargo deny check        # auditoria das dependências Rust (requer cargo-deny)

pnpm bindings:write     # regenera src/shared/api/bindings.ts a partir do Rust
pnpm build:e2e          # compila o binário usado pelos testes de ponta a ponta
pnpm e2e                # testes de ponta a ponta (ver e2e/wdio.conf.ts)
```

O projeto usa pnpm; com npm, as versões das dependências não são as fixadas em `pnpm-lock.yaml`.
`pnpm dev` sozinho sobe apenas a interface, que aberta em um navegador não tem acesso ao núcleo nem
aos dados. Para usar o aplicativo, rode `pnpm tauri dev`.

## Estrutura

```
src/                  interface (React + TypeScript)
  app/                inicialização, rotas e shell
  modules/            um diretório por módulo do produto
  shared/             design system, cliente de comandos, textos, utilitários
src-tauri/            casca do aplicativo: janela, comandos, permissões, logs
crates/author-core/   domínio, casos de uso e infraestrutura (sem Tauri)
e2e/                  testes de ponta a ponta no aplicativo real
docs/                 documentação técnica
```

## Onde ficam os dados

O banco do aplicativo (`app.db`) fica na pasta de dados do usuário
(`%APPDATA%\com.enredo.desktop` no Windows). Os logs ficam na pasta de logs do aplicativo; a tela
Configurações › Diagnóstico mostra os dois caminhos e abre a pasta de logs.
