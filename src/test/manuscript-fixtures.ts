import type { BookSeed, NodeSeed, VersionSeed } from './fake-manuscript';

/**
 * Livro de exemplo com estrutura completa, em ordem de leitura:
 *
 * - Prólogo (capítulo na raiz)
 * - Parte Um
 *   - A chegada
 *     - A estação
 *     - A casa
 *   - O sótão
 *     - A carta
 * - Epílogo (capítulo na raiz)
 *
 * `texts` dá texto já salvo a itens, pelo id (um parágrafo por linha), e
 * `versions`, versões já guardadas desses textos.
 */
export function maresBook(
  texts: Record<string, string> = {},
  versions: Record<string, VersionSeed[]> = {},
): BookSeed {
  const withTexts = (nodes: NodeSeed[]): NodeSeed[] =>
    nodes.map((node) => {
      const text = texts[node.id];
      const history = versions[node.id];
      return {
        ...node,
        ...(text === undefined ? {} : { text }),
        ...(history === undefined ? {} : { versions: history }),
        ...(node.children ? { children: withTexts(node.children) } : {}),
      };
    });
  const book = {
    id: 'livro-mares',
    title: 'A Casa das Marés',
    subtitle: 'Volume um',
    genre: 'Romance',
    nodes: [
      { id: 'prologo', kind: 'chapter', title: 'Prólogo' },
      {
        id: 'parte-1',
        kind: 'part',
        title: 'Parte Um',
        children: [
          {
            id: 'chegada',
            kind: 'chapter',
            title: 'A chegada',
            summary: 'As irmãs chegam à cidade.',
            children: [
              { id: 'estacao', kind: 'scene', title: 'A estação' },
              { id: 'casa', kind: 'scene', title: 'A casa' },
            ],
          },
          {
            id: 'sotao',
            kind: 'chapter',
            title: 'O sótão',
            children: [{ id: 'carta', kind: 'scene', title: 'A carta' }],
          },
        ],
      },
      { id: 'epilogo', kind: 'chapter', title: 'Epílogo' },
    ],
  } satisfies BookSeed;
  return { ...book, nodes: withTexts(book.nodes) };
}

/** Segundo livro, vazio. */
export function contosBook(): BookSeed {
  return { id: 'livro-contos', title: 'Contos do Farol' };
}
