# Enredo · Relatório da Etapa 6.3 (Acessibilidade)

**Base 0.5.7 · Windows x64 · 14 de dezembro de 2026**

A etapa **6.3 · Acessibilidade** auditou os seis percursos principais
(Biblioteca, Editor, Fichas, Cronologia, IA e Publicar) quanto a foco por
teclado, nomes acessíveis, estados de espera e erro, contraste nos temas claro
e escuro e uso em escala de até **200%**, aplicando correções diretas na
interface e registrando o checklist para conferência manual com NVDA ou
Narrador no Windows.

## 1. Contraste e temas (claro e escuro)

Verificação matemática de todos os pares texto/fundo (mínimo **4,5:1**, WCAG
2.1 AA) e componentes não textuais/foco (mínimo **3,0:1**) diretamente sobre os
tokens `oklch(...)` de [`src/styles/globals.css`](../../src/styles/globals.css):

| Tema   | Menor contraste textual (mín. 4,5:1)   | Menor contraste não textual (mín. 3,0:1) | Violações |
| ------ | -------------------------------------- | ---------------------------------------- | --------- |
| Claro  | **5,73:1** (`muted-foreground/accent`) | **3,68:1** (`input/background`)          | **0**     |
| Escuro | **5,86:1** (`muted-foreground/accent`) | **3,80:1** (`input/card`)                | **0**     |

Além disso, `prefers-reduced-motion: reduce` já está contemplado em
`globals.css`, o botão "Pular para o conteúdo" (`MAIN_CONTENT_ID`) move o foco
para `<main tabIndex={-1}>`, todos os diálogos usam Radix Dialog (foco preso no
modal, `Esc` fecha e devolve foco ao disparador), e não há elementos clicáveis
sem semântica (`<div onClick>` / `<span onClick>` / `<li onClick>` = **0**).

## 2. Correções aplicadas na Etapa 6.3

1. **Estado de espera acessível nas rotas sob demanda**
   ([`src/app/router.tsx`](../../src/app/router.tsx)):
   - Adicionado `defaultPendingComponent` usando `LoadingState` (`role="status"`
     e `aria-live="polite"`) para anunciar o carregamento quando uma das 19 telas
     sob demanda está sendo aberta.
2. **Barra lateral acessível em escala até 200%**
   ([`src/app/shell/Sidebar.tsx`](../../src/app/shell/Sidebar.tsx)):
   - Adicionado `overflow-y-auto` à `<nav>` para impedir corte vertical dos
     itens inferiores (`Lixeira`, `Configuração`, `Configurações`) em janelas
     de baixa altura efetiva (ex.: 1280×720 a 200% = 360 px).
   - Ajustada a largura responsiva (`w-44 lg:w-56`), mantendo a largura original
     em desktop 100% (`>= 1024 px`) e liberando espaço para o conteúdo em 200%.
3. **Cabeçalhos, seções e diálogos sem corte em 200%**
   ([`src/shared/ui/page.tsx`](../../src/shared/ui/page.tsx),
   [`src/shared/ui/dialog.tsx`](../../src/shared/ui/dialog.tsx)):
   - Adicionado `flex-wrap` em `PageHeader` e no cabeçalho de `PageSection`,
     além de espaçamento lateral responsivo (`px-6 sm:px-10`).
   - Ajustados os diálogos para `w-[calc(100vw-2rem)]` e
     `max-h-[calc(100dvh-2rem)]`, evitando contato com as bordas e garantindo
     rolagem interna em 200%.
4. **Editor e Fichas sem transbordo horizontal em 200%**
   ([`src/modules/writing/WritingPage.tsx`](../../src/modules/writing/WritingPage.tsx),
   [`src/modules/writing/DocumentEditor.tsx`](../../src/modules/writing/DocumentEditor.tsx),
   [`src/modules/sheets/WorldPage.tsx`](../../src/modules/sheets/WorldPage.tsx)):
   - Adicionado `flex-wrap` na barra de ferramentas (`role="toolbar"`), no grupo
     de ações do editor (`SaveStatus`, Comentários, Fichas, Histórico, Fontes da
     IA) e no cabeçalho da cena.
   - Painel lateral da estrutura (`WritingPage`) e índice de categorias
     (`WorldPage`) ajustados para `w-44 lg:w-60` e `w-44 lg:w-56`.
5. **Teclado e foco visível em Publicar e IA**
   ([`src/modules/manuscript/PublicationDialog.tsx`](../../src/modules/manuscript/PublicationDialog.tsx),
   [`src/modules/search/WritingPanel.tsx`](../../src/modules/search/WritingPanel.tsx)):
   - Implementado padrão WAI-ARIA Tabs no `tablist` do diálogo de Publicar:
     `tabIndex` rotativo (`0`/`-1`), navegação por `ArrowLeft`/`ArrowRight`/
     `Home`/`End` com movimentação real de foco e anel visível
     (`focus-visible:ring-2 focus-visible:ring-ring`).
   - Adicionado anel de foco visível no botão de descrição da capa (Publicar) e
     no `<summary>` de turnos anteriores da IA (`WritingPanel`).
6. **Atalhos nativos de zoom habilitados na janela principal**
   ([`src-tauri/src/window.rs`](../../src-tauri/src/window.rs)):
   - Adicionado `.zoom_hotkeys_enabled(true)` no `WebviewWindowBuilder` (no
     Tauri 2 os atalhos `Ctrl` + `+` / `-` / `0` e `Ctrl` + rolagem vêm
     desligados por padrão no WebView2), permitindo aumentar e diminuir a escala
     da interface diretamente no aplicativo instalado no Windows.

## 3. Verificações executadas

| Verificação                                                            | Resultado                                                         |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Contraste WCAG 2.1 AA nos dois temas (`src/styles/globals.css`)        | 0 violações (mín. 5,73:1 texto / 3,68:1 não texto)                |
| Auditoria estática de elementos interativos e regiões `status`/`alert` | 0 `div`/`span`/`li` clicáveis; 50 regiões `role="status"`/`alert` |
| `pnpm format:check` / `pnpm lint` / `pnpm typecheck` / `pnpm build`    | Aprovados (0 avisos no ESLint e no Vite)                          |
| `pnpm bindings:check`                                                  | Aprovado                                                          |

_Observação:_ a suíte automática E2E [`e2e/specs/accessibility.e2e.ts`](../../e2e/specs/accessibility.e2e.ts)
(que injeta `axe-core` sobre os dois temas em Biblioteca, Projeto, Estrutura,
Publicação, Escrita, IA, Personagens, Mundo, Mapa, Cronologia, Régua,
Verificação, Notas e Busca) requer o binário Tauri com `msedgedriver` e fica
para execução no CI ou na máquina local; `pnpm test` (`vitest run`) excede o
tempo limite neste terminal Windows antes de listar os arquivos.

## 4. O que falta para aceite manual no Windows

- Percorrer Biblioteca, Editor, Fichas, Cronologia, IA e Publicar **sem mouse**
  no aplicativo instalado com **NVDA** ou **Narrador do Windows** ativo,
  conferindo anúncios de foco, erros e espera em ambos os temas e com zoom do
  sistema/janela até 200%.
