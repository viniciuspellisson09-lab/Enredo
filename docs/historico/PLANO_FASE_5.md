# Enredo · Plano da fase 5

**Publicação de livros · Início em 13 de dezembro de 2026**

A meta é sair de um livro escrito no Enredo com um arquivo que o autor possa ler,
enviar a um editor ou preparar para impressão. O primeiro percurso completo será
**Livro → Publicar → Conferir conteúdo → Prévia → Exportar TXT**. Ele testa a ordem
de leitura, os limites de privacidade e a gravação segura antes de acrescentar diagramação.

**Situação em 14 de dezembro de 2026.** A prévia 0.5.7 inclui os quatro formatos.
A etapa 5.6 tem [guia de DOCX](../../README.md#publicar-em-docx) e passou pela edição
e atualização de índice no Writer. O aceite no Word e a execução da 5.7 em Windows
seguem abertos no [relatório de validação](RELATORIO_FASE_5.md). A comparação com
Gemini real continua registrada no [relatório da fase 4](RELATORIO_FASE_4.md).
O [plano da fase 6](../PLANO_FASE_6.md) está proposto para a próxima etapa.

## O que o autor verá

1. **Conteúdo.** Escolher um livro inteiro ou um intervalo contínuo de capítulos. Ver
   as partes, capítulos e cenas incluídos, na ordem da árvore. Conferir a primeira
   e a última passagem e decidir se títulos de cena devem aparecer.
2. **Edição.** Escolher um modelo editorial e preencher os dados desta edição.
   Ativar ou ocultar os elementos de abertura e de encerramento. A prévia avisa
   quando um item ativado está vazio.
3. **Formato e aparência.** Escolher a saída. Mostrar os ajustes compatíveis, uma
   amostra de capítulo, a navegação pelo sumário e a capa, quando houver.
4. **Conferência.** Cada problema leva à origem. Depois de corrigir o texto, a prévia
   precisa ser atualizada. A tela informa que conteúdo ou opção mudou.
5. **Exportação.** Confirmar o nome e o destino em uma janela do sistema, acompanhar o
   progresso e cancelar se necessário. Abrir a pasta por ação explícita após concluir.

**Exemplo de aceite.** No livro fictício “O sino da ilha”, exportar os três capítulos,
depois só “A carta do farol”. A pesquisa por Aurora pode ter localizado notas e fichas.
A publicação deve conter apenas as ocorrências no texto escolhido e nos elementos
editoriais ativados. A conversa sobre a cena, as notas de pesquisa e o cânone ficam de fora.

## Sequência de entregas

| Etapa | Entrega                                                                              | Como comprovar                                                                                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5.1   | Núcleo de publicação, conferência de escopo, prévia simples e TXT. Ensaio de PDF.    | Abrir o TXT em UTF-8, comparar início, fim e ordem. Provar que uma seleção antiga, um arquivo bloqueado e um cancelamento preservam o original. Registrar a decisão do motor.                                               |
| 5.2   | Modelos por livro e elementos editoriais. Começar com “Romance” e “Leitura crítica”. | Salvar, reabrir e restaurar por backup. Trocar modelo sem perder dedicatória e créditos. Gerar sumário uma única vez e testar títulos repetidos.                                                                            |
| 5.3   | Diagramação e prévia de impressão.                                                   | Ajustar página, margens internas e externas, fonte, tamanho, entrelinha, recuos, alinhamento, estilo de capítulos, quebras, cabeçalhos, rodapés e numeração. Conferir páginas pares, ímpares e a primeira de cada capítulo. |
| 5.4   | Capa, contracapa e PDF.                                                              | Importar imagem do acervo, recortar sem mudar a original, escolher dimensões e posicionar título e autoria. Comparar a prova à saída final, inclusive sumário e números. Impedir lombada com medidas incompletas.           |
| 5.5   | EPUB de texto adaptável.                                                             | Validar o pacote com EPUBCheck e abrir em dois leitores. Aumentar fonte, testar navegação por teclado e sumário, conferir idioma, capa, acentos e texto alternativo.                                                        |
| 5.6   | DOCX para revisão editorial.                                                         | Abrir e editar no Word e no LibreOffice sem pedido de reparo. Conferir hierarquia de estilos, listas, citações, quebras, capa e sumário atualizável.                                                                        |
| 5.7   | Qualidade, documentação e instalador.                                                | Repetir a matriz de aceite no Windows x64 em perfil limpo e com um projeto anterior restaurado. Registrar tempos, memória de pico e tamanho dos arquivos. Publicar guia de limitações de cada saída.                        |

As etapas 5.5 e 5.6 dependem do conteúdo da 5.2 e do tratamento de capas da 5.4.
Ambas usam o mesmo texto estruturado. Nenhuma precisa converter o PDF.

## Qual conteúdo pertence à edição

- **Manuscrito.** Incluir o texto próprio de partes, capítulos e cenas, inclusive de pais
  com filhos, uma vez por item. Manter separadores explícitos, quebras de linha, diálogos,
  listas aninhadas e ênfases. O título de cena pode ficar oculto sem excluir a prosa.
- **Abertura.** Capa, folha de rosto, créditos, dedicatória, epígrafe, prefácio e sumário.
  **Encerramento.** Agradecimentos e biografia. Definir a ordem, a inclusão e a autoria
  por edição. Não inferir o nome do autor a partir da conta do Windows.
- **Exclusões.** Remover as marcas de comentário preservando as palavras comentadas.
  Excluir lixeira, versões, comentários, metas, sinopses internas, conversas, sugestões
  pendentes, rascunhos de planejamento, fichas e arquivos sem referência explícita.
  Uma sugestão de IA já aceita faz parte do manuscrito atual.
- **Recorte.** A prévia identifica capítulos omitidos e o destino de títulos de partes.
  Em uma seleção parcial, excluir a prosa de ancestrais fora do intervalo. Elementos
  editoriais começam desligados nesse caso e podem ser incluídos individualmente.
- **Capa impressa.** Tratar a capa aberta como saída separada do miolo. Exigir medidas
  de corte, sangria e lombada fornecidas pela gráfica antes de montar a capa aberta.
  Se o número de páginas mudar, pedir reconferência das medidas. EPUB e DOCX usam só a frente.

## O que muda conforme a saída

| Saída | Prévia e compromisso de fidelidade                                                     | Tratamento de perdas                                                                       |
| ----- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| TXT   | Texto efetivamente salvo, UTF-8, quebras consistentes, títulos e separadores legíveis. | Explicar a perda de estilos e imagens. Manter as palavras e a hierarquia em texto simples. |
| PDF   | Prova paginada gerada pelo mesmo motor e com as mesmas fontes do arquivo final.        | Bloquear um glifo ausente, uma página cortada ou uma fonte que não possa ser incorporada.  |
| EPUB  | Prévia de leitura em largura ajustável, navegação sem depender de páginas fixas.       | Não prometer posição de página, cabeçalho ou rodapé fixo. Indicar adaptações de estilo.    |
| DOCX  | Prévia de estrutura e estilos com exemplos de paginação.                               | Avisar que o editor de destino pode recalcular páginas, fontes e o sumário.                |

## Projeto técnico

- **Rust.** Em `author-core`, compor uma representação de publicação somente para leitura a
  partir de `BookOutline` e dos documentos validados do Tiptap. Reaproveitar as regras de
  `Manuscript::outline`, `Manuscript::document` e `domain/document`. Usar uma leitura
  consistente do banco e liberar a transação antes de diagramar. Cada formato recebe a
  estrutura semântica, sem depender do HTML da tela do editor.
- **Coerência.** Aguardar o salvamento do editor e falhar de modo explícito se ele falhar.
  Associar a prévia à sessão, ao livro, à ordem, às revisões, às opções e aos hashes das
  imagens. Antes de finalizar, rejeitar prévia vencida, mudança de projeto ou arquivo
  alterado. Reusar os bytes já conferidos do PDF quando a prévia continuar válida.
- **Interface.** Em React, oferecer comandos Tauri tipados para preparar, conferir, exportar
  e cancelar. Exibir progresso por etapa, recuperar foco na origem do problema e oferecer
  alternativa textual à visualização gráfica. Permitir zoom e navegação por teclado.
- **Persistência.** Na 5.1, usar opções temporárias. Na 5.2, propor migração incremental
  depois da última migração existente, com padrões vazios para livros antigos, referências
  de acervo por ID e versão do modelo. Incluir opções em backups e testar restauração.
  Não guardar caminhos absolutos do computador de origem nem arquivos exportados no banco.
- **Segurança.** Trabalhar sem IA, internet, scripts, macros ou carregamento de fontes remotas.
  Validar imagens por conteúdo, dimensões e tamanho. Escapar texto em XML e HTML e limitar
  recursos da prévia. Gravar temporário exclusivo ao lado do destino e substituir somente
  com confirmação, após validar o arquivo. Impedir gravação sobre bancos, acervo ou backups
  do projeto. Cancelamento, falha de espaço e arquivo em uso preservam a saída anterior.

### Decisão do motor de PDF na 5.1

Gerar a mesma prova curta e o mesmo livro longo com duas opções, motor embutido em Rust
e Pandoc auxiliar com um renderizador identificado. Documentar todas as dependências de
cada alternativa. Testar instalação limpa offline, licenças de redistribuição, tamanho do
instalador, incorporação de fontes, acentuação, hifenização em português, órfãs e viúvas,
tempo, memória e correspondência entre prévia e resultado.

Eliminar uma opção que dependa de rede para publicar, exija um programa não distribuível
ou quebre a correspondência da prova. Se as duas passarem, preferir a solução com menos
dependências de instalação, desde que a qualidade tipográfica seja equivalente. Registrar
evidências e limitações em `docs/DECISIONS.md` antes da diagramação completa.

### Critérios de saída da fase

- Livro pequeno, livro longo e documento de teste `editor-all-features.json` cobrem todos
  os tipos de bloco permitidos. Conferir apóstrofos, travessões, acentos, espaços, listas,
  caracteres combinados e títulos iguais. Comparar o conteúdo extraído aos textos esperados.
- Uma obra vazia, uma imagem obrigatória ausente e conteúdo sem conversão segura bloqueiam
  a saída. Um capítulo vazio ou uma adaptação conhecida abre um aviso com a origem e
  a opção de voltar. Nenhum caso elimina prosa em silêncio.
- Procurar marcadores exclusivos inseridos em comentários, conversas, fichas, versões e
  lixeira nos arquivos finais e nos pacotes descompactados. Nenhum marcador pode aparecer.
- Em cada formato, testar arquivo já existente, destino bloqueado, falta de espaço,
  cancelamento, troca de projeto e caminhos com acentos. Conferir a limpeza de temporários.
- No Windows, completar o percurso só pelo teclado nos dois temas, validar leitura por
  tecnologia assistiva e executar a suíte de regressão. Registrar a primeira medição de
  desempenho antes de definir metas para livros extensos.

**Limite desta fase.** Entregar arquivos locais e provas. Envio a lojas, serviços de impressão,
colaboração em nuvem e atualização automática ficam fora desta proposta.

Referências internas no repositório — `docs/spec/MASTER_SPECIFICATION.md`, seções 15 e 26,
`docs/DECISIONS.md`, `docs/ROADMAP.md` e `docs/DATABASE_SCHEMA.md`.
