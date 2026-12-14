import type { BookDetails, NodeDetails } from '@/shared/api';
import { characterCount } from '@/shared/lib/text';

/**
 * Limites de livros e itens da estrutura. São os mesmos do núcleo
 * (`crates/author-core/src/domain/manuscript.rs`), que valida de novo e é
 * quem decide; aqui eles servem para avisar antes de enviar.
 */
export const BOOK_LIMITS = { title: 200, subtitle: 200, genre: 80, description: 2000 } as const;
export const NODE_LIMITS = { title: 200, summary: 2000 } as const;

export type FieldProblem = 'required' | 'tooLong';
export type BookProblems = Partial<Record<keyof typeof BOOK_LIMITS, FieldProblem>>;
export type NodeProblems = Partial<Record<keyof typeof NODE_LIMITS, FieldProblem>>;

export function validateBookDetails(details: BookDetails): BookProblems {
  const problems: BookProblems = {};
  if (characterCount(details.title) === 0) problems.title = 'required';
  for (const field of ['title', 'subtitle', 'genre', 'description'] as const) {
    if (characterCount(details[field]) > BOOK_LIMITS[field]) problems[field] = 'tooLong';
  }
  return problems;
}

/** O título de um item pode ficar vazio; só os limites de tamanho são conferidos. */
export function validateNodeDetails(details: NodeDetails): NodeProblems {
  const problems: NodeProblems = {};
  for (const field of ['title', 'summary'] as const) {
    if (characterCount(details[field]) > NODE_LIMITS[field]) problems[field] = 'tooLong';
  }
  return problems;
}
