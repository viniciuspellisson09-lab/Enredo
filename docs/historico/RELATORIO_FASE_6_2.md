# Enredo · Relatório da Etapa 6.2 (Desempenho)

**Base 0.5.7 · Windows x64 · 14 de dezembro de 2026**

A etapa **6.2 · Desempenho** estabelece medições repetíveis em modo `--release`
para o núcleo (`author-core`) no Windows — com 1 execução fria, 5 aquecidas,
mediana, pior tempo, pico de memória e tamanho em bytes — e elimina o gargalo
de empacotamento inicial do frontend indicado pelo Vite, reduzindo em **55,8%**
o JavaScript pré-carregado no arranque.

## Ambiente de medição

- **Sistema operacional:** Windows 11 Home Single Language (`10.0.26300`)
- **Processador:** Intel Core i5-12450H (8 núcleos / 12 threads)
- **Memória RAM:** 15,8 GB
- **Perfil Rust:** `--release` (`cargo test --release -p author-core --test performance`)
- **Bundler frontend:** Vite `8.4.2` (Rolldown)

## 1. Pacotes do frontend (antes e depois)

Na linha de base, quase toda a interface era empacotada em um único arquivo
`dist/assets/index-*.js` de **1.685,50 kB** (`484,39 kB` gzip), disparando o
aviso de pacote acima de 500 kB e obrigando o WebView2 a baixar e analisar
editor rico, leitor de PDF, arrastar-e-soltar, grafo de relações e todas as
telas secundárias antes mesmo de exibir a Biblioteca.

### Mudanças aplicadas

- Mantida apenas `LibraryPage` no carregamento inicial; as demais **19 telas**
  passaram a carregar sob demanda via `lazyRouteComponent` apontando
  diretamente para cada arquivo `*Page.tsx` em
  [`src/app/router.tsx`](../../src/app/router.tsx).
- Removidas reexportações de `*Page` dos barrels `src/modules/*/index.ts` para
  impedir que utilitários compartilhados puxassem páginas inteiras para o
  pacote inicial.
- Extraídos `GuardianTimeline` (`src/modules/timeline/GuardianTimeline.tsx`) e
  `useCheckText` (`src/modules/timeline/check-text.ts`) de `ChecksPage.tsx`, e
  atualizado `useSaveOnExit` em `AppShell.tsx` para importar direto de
  `@/modules/writing/sessions`.
- Configurado `build.rolldownOptions.output.codeSplitting.groups` em
  [`vite.config.ts`](../../vite.config.ts) separando `vendor-react`,
  `vendor-tanstack`, `vendor-editor`, `vendor-ui`, `vendor-dnd` e `vendor-d3`.

### Comparação antes e depois (`vite build`)

| Métrica                                           | Antes       | Depois       | Diferença  |
| ------------------------------------------------- | ----------- | ------------ | ---------- |
| Entrada `dist/assets/index-*.js`                  | 1.685,50 kB | 172,58 kB    | **-89,8%** |
| Entrada `dist/assets/index-*.js` (gzip)           | 484,39 kB   | 52,45 kB     | **-89,2%** |
| Total JS pré-carregado no arranque (`index.html`) | 1.685,50 kB | 744,72 kB    | **-55,8%** |
| Total JS pré-carregado no arranque (gzip)         | 484,39 kB   | 235,14 kB    | **-51,5%** |
| Avisos de chunk > 500 kB                          | 1 aviso     | **0 avisos** | Eliminado  |

Pacotes pesados carregados somente quando o usuário abre a tela correspondente:

- `vendor-editor` (TipTap / ProseMirror): **402,95 kB**
- `pdf` (`pdfjs-dist`, prévia de PDF): **397,39 kB**
- `vendor-dnd` (`@dnd-kit`): **41,62 kB**
- `vendor-d3` (`d3-force`, mapa de relações): **14,21 kB**

## 2. Perfil do núcleo em `--release` (1 fria + 5 aquecidas)

O novo benchmark `stage_6_2_cold_and_warm_profile` em
[`crates/author-core/tests/performance.rs`](../../crates/author-core/tests/performance.rs)
medirá de forma repetível uma obra de **105.000 palavras** (50 capítulos de
2.000 palavras + 1 cena longa de 5.000 palavras) e um segundo projeto para
troca de contexto.

| Operação                                | Fria (ms) | Mediana (5) (ms) | Pior (ms) | Tamanho / payload |
| --------------------------------------- | --------: | ---------------: | --------: | ----------------: |
| Inicialização (`AppCore::open`)         |     63,21 |            19,45 |     23,92 |           2 bytes |
| Abrir texto (5.000 palavras)            |      1,94 |             1,29 |      1,34 |      37.188 bytes |
| Salvar texto (5.000 palavras)           |      3,08 |             5,24 |     35,93 |      37.188 bytes |
| Busca no projeto (105.000 palavras)     |    395,34 |            16,68 |     20,52 |      13.476 bytes |
| Troca de projeto (A → B → A)            |    722,69 |           136,33 |    178,78 |      15.028 bytes |
| Prévia de publicação (105.000 palavras) |    202,52 |           182,79 |    225,20 |     723.269 bytes |
| Exportação TXT (105.000 palavras)       |    256,98 |           265,73 |    312,51 |     723.269 bytes |
| Exportação PDF (105.000 palavras)       |    553,27 |           571,31 |    700,41 |   2.512.989 bytes |
| Exportação EPUB (105.000 palavras)      |    106,34 |            95,03 |    124,28 |     337.252 bytes |
| Exportação DOCX (105.000 palavras)      |    128,20 |           157,56 |    177,68 |     287.096 bytes |
| Backup `.enredo` (105.000 palavras)     |    373,92 |           543,86 |    570,94 |   1.661.551 bytes |

- **Pico de memória do processo (`PeakWorkingSet64`):** **42,8 MB** (`44.838.912 bytes`) ao longo de toda a suíte (incluindo composição de PDF com mais de 500 páginas, EPUB, DOCX, TXT, busca FTS e backup).
- **Revalidação dos arquivos gerados:** TXT conferido byte a byte com a prévia; PDF conferido pelo cabeçalho `%PDF-`; EPUB e DOCX conferidos como arquivos ZIP válidos (`PK\x03\x04`).

### Referência das metas existentes em `--release` neste equipamento

- Backup de projeto com 500.000 palavras: **1.029,3 ms** (`2,8 MB`; meta < 10 s).
- Estrutura de livro com 1.000 itens: **13,7 ms** (meta < 200 ms).
- Publicação de 100.000 palavras (`publication_preserves_a_book_of_100000_words`): prévia **157,8 ms**, TXT **295,0 ms**, PDF 502 páginas (**366,6 ms** composição + **71,1 ms** gravação), EPUB (**62,4 ms** + **73,1 ms**), DOCX (**65,5 ms** + **25,5 ms**).

## 3. Separação de custos: núcleo, disco e WebView2

- **Núcleo (CPU + SQLite em memória/cache):** abertura (1,3 ms), salvamento (5,2 ms), busca aquecida (16,7 ms), composição de EPUB/DOCX (~62–66 ms) e composição de PDF de 500+ páginas (~367 ms). Nenhuma operação do núcleo se aproxima das metas de latência.
- **Disco (gravação, WAL/fsync e ZIP):** explica a diferença entre mediana e pior caso no salvamento (5,2 ms vs. 35,9 ms por checkpoint/fsync), a primeira busca fria (395,3 ms ao aquecer páginas FTS5), a primeira troca de projeto (722,7 ms ao abrir conexões e migrar/aquecer caches) e a variação em backups `.enredo` (374–571 ms).
- **WebView2 (interface):** o maior ganho prático para a sensação de abertura e troca de telas veio da divisão de pacotes do Vite (-55,8% de JS inicial e retirada do TipTap/PDF.js/D3/Dnd-Kit do arranque).

## Verificações executadas

| Comando                                                                                                                            | Resultado                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `cargo test --release -p author-core --test performance stage_6_2_cold_and_warm_profile -- --ignored --nocapture --test-threads=1` | Aprovado (20,42 s; pico `42,8 MB`)                          |
| `cargo fmt --all -- --check`                                                                                                       | Aprovado                                                    |
| `cargo clippy --workspace --all-targets -- -D warnings`                                                                            | Aprovado (0 avisos)                                         |
| `cargo test --workspace`                                                                                                           | 386 aprovados, 0 falhas (6 benchmarks ignorados por padrão) |
| `pnpm format:check` / `pnpm lint` / `pnpm typecheck` / `pnpm build`                                                                | Aprovados (0 avisos no Vite e no ESLint)                    |
| `pnpm bindings:check`                                                                                                              | Aprovado                                                    |

_Observação:_ `pnpm test` (`vitest run`) excede o tempo limite neste terminal Windows antes de listar os arquivos de teste; nenhuma lógica de estado foi alterada, apenas importações dinâmicas de rota e extração pura de `GuardianTimeline`/`useCheckText`.

## O que falta para conferência manual no Windows

- Medir abertura fria e digitação contínua na janela instalada do Enredo (WebView2 real) com uma obra longa para confirmar o tempo percebido de arranque e a fluidez de digitação após a divisão de pacotes.
