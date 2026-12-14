# Enredo · Relatório da fase 3

Validação local de 12 de dezembro de 2026 no Windows x64, com WebView2 158.0.4370.61.
O branch `fase-3/enredo` inclui a integração da 3.7 e o fechamento da 3.8. A última
migração é `0021_plot_search`. A 3.8 preserva os dados e os contratos existentes.

## O que o autor pode fazer

- Organizar linhas de enredo, planejar as cenas e alterar a ordem do livro pelo Storyboard.
- Montar quadros, mover cartões com mouse ou teclado e criar uma cena a partir de um cartão.
- Acompanhar um arco por ficha ou linha. Os pontos ligados a cenas acompanham a ordem do livro.
- Explorar o mapa de relações e salvar posições e filtros. Mapas grandes abrem em uma ficha.
- Usar uma régua proporcional, salvar vistas e verificar conflitos de datas. O autor pode
  registrar o motivo de uma exceção intencional.
- Encontrar linhas e cartões na busca, abrir a cena e voltar ao quadro pelo painel “Nesta cena”.
  Os testes de restauração cobrem os vínculos entre módulos.

## Verificação

As etapas podem ser repetidas pelo [script local](../../validar-e-compilar.ps1). Consulte os
[pré-requisitos e comandos](../../README.md#validação-local-e-instalador).

| Verificação                            | Resultado                                                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Formatação, análise estática e tipos   | Prettier, rustfmt, ESLint, Clippy e TypeScript aprovados                                                         |
| Vitest                                 | 432 testes aprovados em 52 arquivos                                                                              |
| Rust                                   | 324 testes aprovados no workspace                                                                                |
| Desempenho do núcleo em release        | 4 testes aprovados, executados à parte                                                                           |
| WebdriverIO no aplicativo de depuração | 117 testes aprovados em 15 roteiros                                                                              |
| Acessibilidade                         | O axe não apontou violações das regras WCAG 2.1 A e AA testadas nos dois temas                                   |
| Dependências                           | `pnpm audit --prod` sem vulnerabilidades conhecidas. `cargo-deny` aprovou avisos, restrições, licenças e origens |
| Instalador                             | NSIS x64 0.1.0 gerado. Conferência do SHA-256 aprovada                                                           |

O teste de isolamento cria um cartão no primeiro projeto, procura seu título no segundo e tenta
abrir o quadro original pelo identificador. O segundo projeto não retornou resultados e recusou
o identificador. A reabertura do primeiro preservou o cartão. Os testes de segurança do Tauri
conferem a política de conteúdo, a janela permitida e a correspondência entre comandos registrados
e permissões. A suíte também exercita banco corrompido e restauração de backup.

## Tempos de resposta

O núcleo usa a mediana de nove execuções após aquecimento. A interface usa a mediana de cinco
rodadas, desde a ação até os elementos esperados aparecerem na página. As duas colunas medem
operações separadas, com dados sintéticos e possibilidade de cache na interface. Os tempos não
devem ser somados. A rodada final da interface ocorreu sem compilações concorrentes. Os limites do
Storyboard e do quadro são referências internas da 3.8.

| Operação                                     |  Núcleo | Interface |   Limite |
| -------------------------------------------- | ------: | --------: | -------: |
| Storyboard com 200 cenas                     | 42,4 ms |         — |   300 ms |
| Quadro com 200 cartões ligados a cenas       |  6,5 ms |         — |   300 ms |
| Arco com 50 pontos                           |  2,8 ms |  107,7 ms |   150 ms |
| Mapa a dois passos                           | 54,6 ms |  166,4 ms |   500 ms |
| Mapa geral com 1.000 fichas e 5.000 relações | 43,4 ms |  750,1 ms | 1.500 ms |
| Régua com 2.000 acontecimentos               | 26,5 ms |  102,9 ms |   300 ms |
| Verificação temporal                         | 24,1 ms |   35,4 ms | 1.000 ms |

O teste da régua conta os 2.000 links. O teste também confirma que o foco traz uma etiqueta distante para dentro da janela. No mapa, o teste alterna entre o geral e cinco centros diferentes.
O núcleo verifica também avisos reais com cenas ligadas a eventos em ordem inversa.
A busca com 3.000 fichas levou 144,2 ms na interface, incluindo a pausa de digitação.
O backup de um milhão de palavras, antes da inclusão dos cartões, levou 2,75 s e ocupou 16,4 MB.

## Mudanças da 3.8

- `src/modules/plot/CardLinks.tsx` usa o texto visível como nome do link. A auditoria detectou
  que um separador presente só no rótulo acessível prejudicava a correspondência do nome.
- `src/modules/timeline/EventLink.tsx` e `RulerPage.tsx` reaproveitam links, faixas e medidas
  de texto. A régua reserva o espaço de cada etiqueta e deixa o navegador adiar o desenho das que estão longe da área visível. Todos os links permanecem no documento.
- `src/modules/relationship-map/RelationshipMapPage.tsx` evita calcular o desenho geral quando
  a abertura vai direto à ficha mais conectada.
- `crates/author-core/tests/performance.rs`, `crates/author-core/src/application/library/tests.rs`,
  `src/modules/search/ProjectSearch.test.tsx` e os roteiros de acessibilidade, desempenho e enredo
  em `e2e/specs` cobrem os cenários descritos acima.
- `validar-e-compilar.ps1` reúne a rotina local. O workflow em `.github/workflows/ci.yml`
  usa disparo manual neste branch. README, changelog, decisões, roteiro e diário registram a entrega.

## Limites e próximos passos

A validação foi local. O GitHub Actions bloqueou a execução da 3.7 por restrição de cobrança.
O WSL estava indisponível. Linux, instalação em Windows limpo e uso com leitor de tela real
continuam sem confirmação nesta rodada. A geração do pacote não altera a instalação em uso.
O Vite ainda sinaliza um pacote acima de 500 kB após minificação.

Antes de implementar a fase 4, definir com o autor as regras de cânone e os limites de envio de
contexto aos provedores de IA. O aplicativo deve manter a possibilidade de desativar a IA.
