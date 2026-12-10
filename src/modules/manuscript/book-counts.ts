import { useTranslation } from 'react-i18next';

import type { Book } from '@/shared/api';

/** Texto com o tamanho da estrutura de um livro, por exemplo `2 partes · 12 capítulos`. */
export function useBookCounts() {
  const { t } = useTranslation();
  return (book: Book): string => {
    const pieces = [
      book.partCount > 0 ? t('books.counts.parts', { count: book.partCount }) : null,
      book.chapterCount > 0 ? t('books.counts.chapters', { count: book.chapterCount }) : null,
      book.sceneCount > 0 ? t('books.counts.scenes', { count: book.sceneCount }) : null,
    ].filter((piece) => piece !== null);
    return pieces.length > 0 ? pieces.join(' · ') : t('books.counts.empty');
  };
}
