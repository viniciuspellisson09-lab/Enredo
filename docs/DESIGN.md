# Enredo: identidade visual e regras de interface

Padrão permanente desde a FASE 2 (etapa 2.2), pedido do autor (princípios "anti UI slop" e, na
revisão seguinte, as partes da taste-skill que valem para um aplicativo): toda tela, componente,
interação e recurso novo segue estas regras. Não é um ajuste único. Na dúvida entre enfeitar e
deixar quieto, deixar quieto.

## Princípios

1. **Todo elemento precisa de um motivo.** Ícone, fio, cor ou caixa que não ajuda a ler, achar ou
   agir sai.
2. **Hierarquia forte e pouca.** Um título por tela, cabeças de seção discretas, o conteúdo do
   autor (nomes, textos, fichas) sempre com mais peso que a interface em volta.
3. **Editorial, não painel.** O Enredo é uma mesa de trabalho de escritor: parece um livro bem
   composto, não um dashboard de SaaS.
4. **Feito para horas de uso.** Contraste confortável, sem movimento gratuito, sem cor que
   disputa atenção com o texto.
5. **Cada módulo tem a forma do seu trabalho.** O Elenco não tem o mesmo desenho do Mundo, que
   não tem o desenho da escrita. Reaproveitar componentes, não layouts inteiros.

## Tipografia

| Uso                                                   | Fonte                                            |
| ----------------------------------------------------- | ------------------------------------------------ |
| Texto do autor (manuscrito, textos longos das fichas) | Literata (serifa, com tamanho óptico)            |
| Títulos de tela, nomes de projetos, livros, fichas    | Literata, semibold                               |
| Interface (rótulos, botões, menus, metadados)         | IBM Plex Sans                                    |
| Cabeça de seção                                       | IBM Plex Sans, 11 px, versal, espaçamento 0,14em |
| Caminhos e nomes de arquivo                           | Fonte monoespaçada do sistema                    |

As duas famílias são OFL-1.1, vêm em `@fontsource-variable/*` e ficam dentro do aplicativo (nada
vem da internet). Títulos de tela: 28 px no máximo (`1.75rem`); nada de títulos gigantes. Gênero
e subtítulo em itálico da serifa, não em etiqueta.

## Cor

- **Papel** (tema claro): fundo creme quente, texto quase preto.
- **Tinta** (tema escuro, padrão): fundo marrom muito escuro, texto marfim.
- **Lacre**: a única cor de destaque, um vermelho-terracota. Marca o item ativo, o botão
  principal, a categoria da ficha. Não usar como enfeite.
- Sem gradientes, sem vidro, sem sombras grandes. Sombras só em menus e diálogos, que flutuam.
- Todo par de cores passa no teste de contraste (`src/styles/contrast.test.ts`) e na auditoria
  axe-core das telas, nos dois temas.

## Forma

- Uma escala só de cantos: 2 px (`rounded-sm`) e 4 px (`rounded-md`/`rounded-lg`). Nada de pílulas e
  cartões muito arredondados.
- **Listas são linhas com fio**, não grades de cartões: Biblioteca, livros, lixeira, backups,
  fichas. A linha inteira é clicável quando abre algo.
- **Cabeça de seção** (`PageSection`): versal pequeno sobre um fio da cor do texto, ações à
  direita, descrição curta embaixo.
- **Item ativo**: fio de lacre de 2 px à esquerda, sem fundo preenchido.
- **Avisos**: fio à esquerda (lacre para atenção, cinza para informação), sem caixa colorida.
- **Controles silenciosos** nas fichas: o campo parece texto até receber o cursor; borda só no
  foco ou na passagem do ponteiro. Listas de escolha sem o botão cinza do sistema.
- Ícones só onde ajudam a reconhecer uma ação (histórico, menu, ocultar). Nunca um ícone em
  cada linha só para preencher, e nenhum na navegação: ela é um índice de palavras.
- **Ação repetida em cada linha** (restaurar um backup, voltar um valor do histórico): botão
  fantasma em cinza, que só ganha cor na passagem do ponteiro. Um botão com contorno ou cheio por
  linha vira ruído.
- Botões respondem ao clique descendo 1 px; mudança de cor na passagem do ponteiro.
- Texto de botão é verbo com objeto quando o contexto não diz o objeto ("Criar ficha"). Em um
  diálogo cujo título já diz o que se cria, basta o verbo.
- Sem separadores soltos entre seções: o fio da cabeça de seção já separa.

## Movimento

Só transições curtas de cor (≤ 150 ms). Sem zoom em diálogos e menus, sem animação de entrada,
sem efeitos ao rolar. O modo foco e a troca de tema não animam o layout.

## Layout por módulo

| Módulo        | Forma                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------- |
| Biblioteca    | Catálogo: uma coluna de linhas, título em serifa, gênero em itálico, sinopse e progresso. |
| Projeto       | Página de leitura (até 48 rem) com seções em sequência, como um sumário.                  |
| Estrutura     | Árvore com alças de arrastar; partes, capítulos e cenas por recuo.                        |
| Escrita       | Folha centrada em serifa; ferramentas em uma faixa fina; estrutura do livro à esquerda.   |
| Personagens   | Elenco (lista com apelidos e resumo) + dossiê da ficha.                                   |
| Mundo         | Atlas: índice de categorias agrupado, com fios pontilhados e contagens, + lista + ficha.  |
| Lixeira       | Seções por origem (Manuscrito, Fichas), linhas com restaurar e apagar de vez.             |
| Configurações | Seções em sequência; dados técnicos em lista de definições com fios.                      |

## Ao criar uma tela nova

- Usar `Page`, `PageHeader` e `PageSection` (`src/shared/ui/page.tsx`) ou justificar outra forma.
- Estados vazios: frase em serifa itálica e uma dica curta, alinhados à esquerda; sem
  ilustração, sem caixa tracejada.
- Conferir a tela nos dois temas (captura do E2E) e incluí-la na auditoria de acessibilidade.
- Evitar: cartões em grade, etiquetas coloridas em tudo, gradientes, glassmorphism, títulos
  enormes, combinações genéricas de ícones, espaço vazio sem função, animações.
