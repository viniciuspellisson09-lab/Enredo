# Roadmap

Estado das fases definidas na seção 26 da `MASTER_SPECIFICATION.md`, com os ajustes aprovados em
`DECISIONS.md`. Uma fase só começa depois que a anterior cumpre os critérios de aceitação e o plano
da nova fase é aprovado.

| Fase | Escopo                                                                               | Estado                                       |
| ---- | ------------------------------------------------------------------------------------ | -------------------------------------------- |
| 0    | Fundação: repositório, núcleo, banco, casca Tauri, interface base, testes, CI        | Implementada; falta instalar em máquina real |
| 1    | Núcleo de escrita: biblioteca, livros, árvore do manuscrito, editor, versões, backup | Não iniciada                                 |
| 2    | Mundo: entidades, fichas, relações, notas e pesquisa, acervo de arquivos             | Não iniciada                                 |
| 3    | Organização: linhas do tempo, quadros, estrutura narrativa                           | Não iniciada                                 |
| 4    | IA: adaptadores de provedores, contexto do projeto, cânone                           | Não iniciada                                 |
| 5    | Publicação: revisão, exportação e formatos de saída                                  | Não iniciada                                 |
| 6    | Acabamento: desempenho, acessibilidade, atualização e distribuição                   | Não iniciada                                 |

## FASE 0: Fundação

| Etapa | Entrega                                                                                         | Estado                                               |
| ----- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 0.1   | Workspace Rust e projeto de interface, com formatação, lint e verificação de tipos              | Concluída                                            |
| 0.2   | `author-core`: abertura do banco, migrações, backup antes de migrar, verificação de integridade | Concluída                                            |
| 0.3   | Casca Tauri: comandos tipados, permissões mínimas, CSP, instância única, logs em arquivo        | Concluída                                            |
| 0.4   | Tipos TypeScript gerados do Rust, com teste que falha quando ficam desatualizados               | Concluída                                            |
| 0.5   | Interface base: navegação por registro de módulos, Início e Configurações                       | Concluída                                            |
| 0.6   | Temas claro e escuro persistidos, com contraste verificado por teste                            | Concluída                                            |
| 0.7   | Testes unitários, de integração e de ponta a ponta sobre o binário real                         | Concluída (Linux e Windows)                          |
| 0.8   | CI e instalador para Windows                                                                    | Concluída: o CI gera o instalador NSIS como artefato |
| 0.9   | Documentação e relatório da fase                                                                | Concluída                                            |

### O que falta para encerrar a FASE 0

A compilação, os testes e a geração do instalador foram confirmados no Windows pelo CI. Falta o que
o CI não cobre:

1. Instalar o aplicativo em uma máquina com Windows 10 e em uma com Windows 11, usando o instalador
   gerado pelo CI, e conferir abertura, troca de tema e Diagnóstico.

### Critérios de aceitação da FASE 0

| Critério                                               | Verificação                          | Resultado                                        |
| ------------------------------------------------------ | ------------------------------------ | ------------------------------------------------ |
| O aplicativo abre e mostra Início e Configurações      | Ponta a ponta                        | Passou (Linux e Windows)                         |
| Só há destinos de navegação que funcionam              | Teste de interface e ponta a ponta   | Passou                                           |
| A troca de tema persiste após reiniciar                | Integração do núcleo e ponta a ponta | Passou (Linux e Windows)                         |
| O diagnóstico mostra dados reais do banco e do sistema | Integração e ponta a ponta           | Passou (Linux e Windows)                         |
| Banco corrompido não é alterado e o erro é mostrado    | Teste do núcleo e ponta a ponta      | Passou (Linux e Windows)                         |
| Banco de versão mais nova é recusado sem alteração     | Teste do núcleo                      | Passou                                           |
| Backup automático antes de migrar banco com dados      | Teste do núcleo                      | Passou                                           |
| A interface só alcança os comandos declarados          | Testes de segurança da casca         | Passou                                           |
| Contraste AA nos dois temas                            | Teste de contraste                   | Passou                                           |
| Segunda instância apenas foca a janela existente       | Ponta a ponta no Windows             | Passou                                           |
| Instalador NSIS gerado e instalável                    | CI no Windows e instalação manual    | Gerado pelo CI; instalação manual não verificada |

## FASE 1: próximos passos

A FASE 1 não tem plano aprovado. Antes de qualquer código:

1. Plano detalhado da fase, com o modelo de dados de biblioteca, livros, `manuscript_nodes` e
   `documents` (decisão D6), versões e comentários (decisão D7).
2. Decisões pendentes listadas em `DECISIONS.md` para a FASE 1: corretor ortográfico em pt-BR e
   metas de desempenho e tamanho de projeto.
3. Aprovação do autor do projeto.
