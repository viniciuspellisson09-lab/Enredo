import type { BookSeed } from './fake-manuscript';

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
 */
export function maresBook(): BookSeed {
  return {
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
  };
}

/** Segundo livro, vazio. */
export function contosBook(): BookSeed {
  return { id: 'livro-contos', title: 'Contos do Farol' };
}
