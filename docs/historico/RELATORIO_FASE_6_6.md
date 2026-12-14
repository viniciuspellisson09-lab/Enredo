# Enredo · Relatório da Etapa 6.6 (Guia do escritor)

**Base 0.5.7 · Windows x64 · 14 de dezembro de 2026**

A etapa **6.6 · Guia do escritor** entregou a documentação voltada ao escritor
em [`docs/GUIA_DO_ESCRITOR.md`](../GUIA_DO_ESCRITOR.md), alinhada aos rótulos reais
da interface em português (`src/shared/i18n/locales/pt-BR.ts`) e aos limites
técnicos implementados em `crates/author-core`.

## 1. Cobertura dos tópicos exigidos

- **Primeiro uso:** instalação via NSIS ou pacote ZIP, WebView2, tema claro e
  escuro, zoom nativo (`Ctrl` + `+` / `-` / `0`, layout validado até 200%) e
  navegação por teclado.
- **Migração e dados:** pastas exatas do perfil estável (`com.enredo.desktop`),
  isolamento das prévias (`preview47`..`preview57`), importação via backup
  `.enredo` e referência cruzada para
  [`docs/ATUALIZACAO_E_RETORNO.md`](../ATUALIZACAO_E_RETORNO.md).
- **Escrita, versões e backups:** criação de projeto, livro, partes, capítulos
  e cenas com exemplos da obra fictícia (_O Farol do Sul_ / _A Carta do Farol_),
  salvamento automático com confirmação, histórico de versões automáticas e
  manuais, lixeira e restauração de `.enredo` como cópia ou em perfil separado
  (`ENREDO_DATA_DIR`).
- **Planejamento e pesquisa:** Personagens, Mundo, mapa de relações, Cânone,
  Cronologia com verificação local offline, Enredo, Notas, Arquivos e Busca.
- **IA opcional:** explícito desde a abertura que **nenhum passo exige chave de
  IA nem internet para escrever, planejar ou publicar**; explica os 5
  provedores, Cofre de Credenciais do Windows, revisão/desmarcação de fontes,
  modos, cancelamento, aprovação explícita de edições, histórico opt-in e
  isolamento entre projetos.
- **Publicação:** TXT, PDF (com capa separada), EPUB (idioma e texto
  alternativo da capa) e DOCX (edição no Word / LibreOffice Writer e atualização
  do sumário com `F9` ou _Atualizar índice_).
- **Formatos e limites:** todas as 12 extensões aceitas no acervo (`.png`,
  `.jpg`/`.jpeg`, `.webp`, `.pdf`, `.txt`, `.md`, `.docx`, `.odt`, `.mp3`,
  `.ogg`, `.wav`, `.m4a`), limites de importação (`50 MB`, `100` arquivos,
  `20.000 px`), limites de backup (`10.000` entradas, `4 GB` / `8 GB`),
  orçamento de contexto da IA (`256`–`3.072`) e metas de desempenho do núcleo.
- **Solução de problemas:** SmartScreen, fechamento inesperado, conflito de
  revisão, disco cheio / pasta somente leitura, atualização interrompida /
  rollback, indisponibilidade de IA e pasta de logs.

## 2. Aderência aos 5 percursos de aceite no Windows

| Percurso de aceite               | Coberto no guia (`docs/GUIA_DO_ESCRITOR.md`)   | Exige chave de IA? |
| -------------------------------- | ---------------------------------------------- | ------------------ |
| 1. Da página em branco ao backup | Seção 3                                        | Não                |
| 2. Do planejamento à revisão     | Seção 4 (+ Seção 5 para revisão assistida)     | Não                |
| 3. Com e sem IA                  | Seções 1, 3, 4 e 5                             | Não (opcional)     |
| 4. Do manuscrito ao editor       | Seção 6                                        | Não                |
| 5. Recuperação                   | Seções 2, 3 e 8 (+ `ATUALIZACAO_E_RETORNO.md`) | Não                |

## 3. Pendência manual recomendada

- Validar o guia na prática com uma leitura/execução ponta a ponta em perfil
  limpo no Windows (ou na candidata à versão 1.0 na Etapa 6.7).
