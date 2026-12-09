# Decisões aprovadas

Decisões que ajustam ou completam a `MASTER_SPECIFICATION.md`. Onde este documento e a
especificação divergem, vale este documento. Cada decisão foi apresentada com problema,
alternativa, custo e risco na análise técnica de 2026-12-09 e aprovada pelo autor do projeto na
mesma data.

## Produto

| Tema                 | Decisão                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| Nome                 | O produto se chama **Enredo**. "Author Studio" permanece como nome de desenvolvimento e do repositório.         |
| Plataforma           | Windows 10 e Windows 11.                                                                                        |
| Identificador        | `com.enredo.desktop`. Define a pasta de dados no sistema; não deve mudar depois do primeiro lançamento público. |
| Assinatura de código | O instalador não é assinado por enquanto. Reavaliar na FASE 6.                                                  |

## Arquitetura e dados

| #   | Decisão                                                                                                                                                                | Vale a partir da |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| D1  | Um arquivo SQLite por projeto (`project.db`, dentro da pasta do projeto) e um banco do aplicativo (`app.db`) para preferências e catálogo de projetos.                 | FASE 0           |
| D2  | Domínio e casos de uso em Rust, no crate `author-core`, sem dependência do Tauri. A interface apenas apresenta. Os tipos TypeScript são gerados a partir do Rust.      | FASE 0           |
| D3  | Quatro camadas: Apresentação, Aplicação, Domínio e Infraestrutura. IA e Publicação são módulos que seguem essas camadas, não camadas.                                  | FASE 0           |
| D4  | A navegação mostra apenas destinos que funcionam de ponta a ponta. Cada fase acrescenta os seus ao registro de módulos.                                                | FASE 0           |
| D5  | CI desde a FASE 0, com build para Windows, testes de ponta a ponta e instalador como artefato.                                                                         | FASE 0           |
| D6  | O manuscrito é uma árvore única (`manuscript_nodes`: parte, capítulo, cena) por livro. "Documento" é o conteúdo de um nó folha, não um nível da hierarquia.            | FASE 1           |
| D7  | Comentários e histórico de versões são implementados no próprio aplicativo. Do Tiptap usa-se apenas o editor de código aberto.                                         | FASE 1           |
| D8  | Uma tabela `entities` para personagens e demais entidades de universo, uma tabela `relationships` genérica, e fichas definidas por modelos de seções e campos tipados. | FASE 2           |

## Premissas adotadas (ambiguidades da especificação)

Valem até decisão em contrário.

- "Primeira versão" (seção 24) é a versão 1.0, ao fim das fases 5 e 6. As fases anteriores geram
  versões 0.x instaláveis.
- Notes & Research e Asset Manager entram na FASE 2. O armazenamento mínimo de imagens entra na
  FASE 1, por causa das capas. Importação e exportação de projetos entram com o backup, na FASE 1.
- Manuscritos têm versões completas; fichas e relações têm registro de alterações por campo.
- O estado de cânone vale por entidade e por campo. "Contradictory" é um registro que liga duas
  informações em conflito, não um estado. A detalhar antes da FASE 4.
- O modo "Pesquisador" da IA consulta apenas o material do projeto, sem busca na web.
- A recuperação de contexto da IA começa lexical (nomes, vínculos e busca textual).
- Interface em português do Brasil, com textos em arquivos de tradução. Código em inglês.
- O aplicativo não tem telemetria.

## Pendências de decisão

| Tema                                               | Quando decidir   |
| -------------------------------------------------- | ---------------- |
| Corretor ortográfico em pt-BR                      | FASE 1           |
| Metas de desempenho e tamanho de projeto           | FASE 1           |
| Modelo de tempo para calendários fictícios         | Antes da FASE 2  |
| Motor de PDF (embutido em Rust ou Pandoc auxiliar) | Início da FASE 5 |
| Atualização automática e assinatura de código      | FASE 6           |
