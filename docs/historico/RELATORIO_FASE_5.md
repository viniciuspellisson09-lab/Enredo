# Enredo · Relatório de publicação

**Prévia 0.5.7 para Windows x64 · 14 de dezembro de 2026**

O Enredo exporta TXT, PDF, EPUB e DOCX localmente. A etapa 5.6 foi implementada
no commit `9ebc4ba`, a partir da 0.5.5 (`43976c8`). A 5.7 reúne o pacote de
teste, a regressão, o guia e as medições. **O aceite da fase continua aberto**
até a validação em Windows, inclusive no Word. A fase 6 tem um plano separado.

## Como experimentar sem arriscar uma obra

Na versão anterior, faça um backup e feche o programa. Guarde o arquivo original.
O instalador e o ZIP desta prévia usam o mesmo perfil `com.enredo.desktop.preview57`,
separado das prévias anteriores. A biblioteca pode aparecer vazia. A pasta padrão
de backups é compartilhada. Confira qualquer substituição por `ENREDO_DATA_DIR`.
Importe primeiro a demonstração em **Biblioteca → Importar backup → Restaurar**.

O ZIP inclui `enredo.exe`, `WebView2Loader.dll`, licenças, guia, o backup fictício
`O-sino-da-ilha.enredo` e nove exportações. Extraia tudo antes de executar. O
instalador NSIS e o executável não têm assinatura digital. A instalação pode
precisar de internet para obter o WebView2 se o computador ainda não o tiver.

## O que cada formato entrega

| Formato | Uso recomendado                                         | O que conferir                                                                                                                                                                                         |
| ------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TXT     | Ler ou comparar o texto em UTF-8.                       | Mantém a sequência e separadores textuais. Perde tipografia, imagens e paginação.                                                                                                                      |
| PDF     | Conferir o miolo e preparar a capa separadamente.       | A prévia usa o arquivo final. Páginas pares podem ficar vazias. Confirmar medidas da gráfica e lombada depois de paginar. RGB, sem PDF/X, CMYK, marcas de corte ou hifenização automática.             |
| EPUB    | Ler em telas de tamanhos diferentes.                    | A frente opcional é uma imagem com descrição. O leitor determina fontes e quebras. O índice de navegação existe mesmo com o sumário do corpo desativado.                                               |
| DOCX    | Revisar prosa com estilos, listas e citações editáveis. | A frente é uma imagem. Aberturas ímpares viram quebras simples, sem cabeçalho. Margens fixas, numeração opcional centrada desde a primeira página. Fontes locais e o editor podem alterar a paginação. |

Em **Publicar → DOCX · Revisão editorial**, selecione o livro ou o intervalo e
ative **Edição → Sumário** quando necessário. Use **Gerar prévia** para conferir
estrutura, estilo de abertura e exemplo de página. Depois de **Exportar DOCX**,
selecione o sumário no Word e use **F9** para atualizar o índice inteiro. No
Writer, clique com o botão direito e escolha **Atualizar índice**. O sumário
inicial tem links internos. Os números são preenchidos pelo editor.

Títulos 1 e 2 organizam partes e capítulos, 3 identifica cenas visíveis e 4 a 6
correspondem aos títulos internos. Listas podem ter até nove níveis. Uma
estrutura incompatível bloqueia a exportação. As correções no DOCX ficam
na cópia externa. O Enredo não as mescla de volta ao manuscrito.

## Evidências desta prévia

- **Regressão.** 479 testes de interface em 57 arquivos, 382 testes Rust e cinco
  ensaios otimizados passaram. As verificações incluem tipos gerados, autorização
  dos comandos, cancelamento, destino protegido, mudança de arquivo, alteração da
  obra e da imagem, caracteres XML, títulos iguais, lixeira e títulos de cena ocultos.
- **Obra restaurada.** O núcleo abriu uma biblioteca temporária limpa e restaurou
  o backup de demonstração da versão anterior com esquema 24. A edição continuou
  legível sem migração. A capa aberta foi bloqueada com medidas sem confirmação
  e gerada após confirmar as sete páginas do miolo.
- **Comparação do conteúdo.** O texto do livro e do recorte coincidiu em TXT,
  DOCX e EPUB após considerar os rótulos de navegação. O texto extraído do miolo
  PDF coincidiu com o do livro, consideradas as legendas dos capítulos e a
  paginação. O miolo A5 tem sete páginas, com as páginas físicas 4 e 6 em branco.
  A capa aberta de demonstração mede 310 × 216 mm. As medidas não são universais.
- **DOCX.** Foram conferidos o livro completo, um capítulo e a amostra de todos
  os blocos do editor. As partes de texto WordprocessingML, as relações e os
  tipos de conteúdo passaram nos esquemas XML correspondentes. As cópias editadas
  foram salvas e reabertas no LibreOfficeDev 26.8.0.0.alpha0 em Linux. No Writer,
  o último título foi alterado para “A travessia revisada”. O índice atualizado
  manteve os três destinos nas páginas 4, 5 e 6 após salvar e reabrir. A instalação
  de teste é uma versão de desenvolvimento, sem interface gráfica.
- **EPUB.** EPUBCheck 5.3.0 não encontrou erros nem avisos nas duas saídas.
  Os testes de leitores da 5.5 estão registrados no diário de desenvolvimento.
- **Interface.** Chromium com comandos nativos simulados e dados reais da
  prévia. Foram exercitados capa, sumário com Enter, setas, zoom de 200%,
  exemplo de página, troca de idioma e vínculo com a prova. O axe não encontrou
  violações nas verificações automáticas de leitura nos temas claro e escuro.
  Isso não cobre um leitor de tela real.
- **Windows.** A compilação cruzada em Linux produziu um instalador NSIS de
  10.532.956 bytes e um executável portátil de 26.750.976 bytes. Conferidos a
  arquitetura x64, o ícone da pena, a DLL do WebView2, licenças e os executáveis
  do ZIP e do instalador, considerando a marca de empacotamento do Tauri. O
  Vite ainda alerta sobre blocos JavaScript maiores que 500 kB.

## Livro de 100 mil palavras

Ensaio do núcleo otimizado em Linux x64, sem capa, sem diálogo de gravação e sem
WebView2. O pico residente do processo de teste isolado foi **45.292 KiB**
(cerca de 44,2 MiB) para o percurso completo. Esse valor inclui a preparação da
obra. Não representa o consumo da janela do Enredo ou de um formato isolado.

| Saída             | Prévia ou composição | Gravação com conferência |     Bytes |
| ----------------- | -------------------: | -----------------------: | --------: |
| TXT               |              84,1 ms |                 101,3 ms |   688.576 |
| PDF · 502 páginas |             225,2 ms |                  18,5 ms | 2.393.742 |
| EPUB              |              36,0 ms |                   8,9 ms |   322.085 |
| DOCX              |              35,0 ms |                  15,4 ms |   273.524 |

Os valores de TXT são medianas de cinco tentativas. Para os demais formatos,
cada coluna registra uma medição da mesma execução. O tamanho comprimido do
EPUB pode variar alguns bytes com identificadores e data. O backup sintético
de 500 mil palavras levou 229,5 ms em ensaio separado. Essas medições servem
como referência inicial e não como promessa de desempenho no Windows.

## Como reproduzir

Na raiz do repositório, com as dependências instaladas, execute os comandos
abaixo. Para a comparação, extraia o ZIP em uma pasta chamada `amostras` ou
troque o caminho. O verificador usa Python 3.10 ou mais recente e compara
somente os exemplos originais de demonstração. A opção `--pdf` usa o
`pdftotext` do Poppler. Sem ela, a verificação cobre TXT, EPUB e DOCX.

```powershell
pnpm install --frozen-lockfile
pnpm check
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
cargo test --release --locked -p author-core --test performance -- --ignored --nocapture --test-threads=1
python scripts/verificar-publicacao.py .\amostras --pdf
```

## Matriz de aceite no Windows x64

Repetir em um perfil novo e em outro com um projeto anterior restaurado.
Usar uma cópia de teste, guardar o backup de origem e registrar versão do Windows,
WebView2, editor, processador, memória e versão do aplicativo. Todos os itens
abaixo permanecem pendentes de execução nativa.

| Percurso                      | Resultado esperado                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Instalar e abrir              | Instalador, ZIP extraído, atalho e ícone da pena funcionam. Abrir sem rede com o WebView2 já disponível. Verificar reinstalação e desinstalação sem perda de projetos.                                                                             |
| Restaurar e editar            | Comparar a ordem, o texto e as imagens antes e depois de fechar, reabrir e restaurar. Repetir com um projeto criado no perfil novo.                                                                                                                |
| Publicar                      | Escolher destino com acentos, recusar e aceitar substituição, cancelar, trocar de projeto e provocar arquivo em uso e espaço insuficiente em volume de teste. O original deve permanecer intacto em qualquer falha e não devem sobrar temporários. |
| Editar o DOCX                 | No Word e no Writer estável, abrir sem reparo, mudar título e item de lista, atualizar sumário, salvar, fechar e reabrir. Checar links, estilos, citações, descrição da capa e paginação.                                                          |
| Conferir privacidade          | Em uma cópia fictícia, inserir marcadores diferentes em comentários, fichas, conversas, versões e lixeira. Procurar os marcadores no texto extraído e nos pacotes descompactados. Nenhum deve ser publicado.                                       |
| Usar teclado e leitor de tela | Nos dois temas, percorrer os quatro formatos com teclado e Narrador ou NVDA. Verificar foco, rótulos, mensagens, cancelamento e leitura com zoom.                                                                                                  |
| Medir a aplicação             | Registrar tempos, tamanho e pico de memória do Enredo e do WebView2 durante o livro longo. Comparar ao reabrir, repetir e fechar a prévia.                                                                                                         |

O teste da integração real com Gemini via FreeLLMAPI Desktop continua no roteiro
da fase 4. A publicação funciona com a IA desligada.
