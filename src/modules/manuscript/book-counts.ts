import { useTranslation } from 'react-i18next';

import type { Book } from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';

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
