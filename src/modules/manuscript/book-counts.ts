import { useTranslation } from 'react-i18next';

import type { Book } from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';
import { goalPercent } from '@/shared/lib/goal';

/**
 * Texto com o tamanho de um livro, por exemplo `2 partes · 12 capítulos ·
 * 31.200 palavras`.
 */
export function useBookCounts() {
  const { t } = useTranslation();
  return (book: Book): string => {
    const pieces = [
      book.partCount > 0 ? t('books.counts.parts', { count: book.partCount }) : null,
      book.chapterCount > 0 ? t('books.counts.chapters', { count: book.chapterCount }) : null,
      book.sceneCount > 0 ? t('books.counts.scenes', { count: book.sceneCount }) : null,
      book.wordCount > 0
        ? t('books.counts.words', {
            count: book.wordCount,
            formatted: formatNumber(book.wordCount),
          })
        : null,
    ].filter((piece) => piece !== null);
    return pieces.length > 0 ? pieces.join(' · ') : t('books.counts.empty');
  };
}

/** Texto do progresso da meta do livro, ou `null` sem meta. */
export function useBookGoal() {
  const { t } = useTranslation();
  return (book: Book): string | null =>
    book.wordGoal === null
      ? null
      : t('books.goal', {
          done: formatNumber(book.wordCount),
          goal: formatNumber(book.wordGoal),
          percent: goalPercent(book.wordCount, book.wordGoal),
        });
}
