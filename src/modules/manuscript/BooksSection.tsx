import { Link, useNavigate } from '@tanstack/react-router';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  EllipsisVertical,
  ImageMinus,
  ImagePlus,
  ListTree,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Book } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Cover } from '@/shared/ui/cover';
import { GoalProgress } from '@/shared/ui/goal-progress';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { PageSection } from '@/shared/ui/page';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states';

import { useBookCounts, useBookGoal } from './book-counts';
import { BookFormDialog } from './BookFormDialog';
import {
  useBooks,
  useChooseBookCover,
  useDeleteBook,
  useMoveBook,
  useRemoveBookCover,
  useRestoreFromTrash,
  useSetBookArchived,
} from './queries';
import { UndoNotice } from '@/shared/ui/undo-notice';

interface BookRowActions {
  onEdit: (book: Book) => void;
  onMove: (book: Book, index: number) => void;
  onSetArchived: (book: Book, archived: boolean) => void;
  onDelete: (book: Book) => void;
  onChooseCover: (book: Book) => void;
  onRemoveCover: (book: Book) => void;
}

function BookRow({
  projectId,
  book,
  previous,
  next,
  actions,
}: {
  projectId: string;
  book: Book;
  /** Vizinhos na mesma lista (ativos ou arquivados), para subir e descer. */
  previous: Book | undefined;
  next: Book | undefined;
  actions: BookRowActions;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const counts = useBookCounts();
  const goalText = useBookGoal();
  const archived = book.archivedAt !== null;
  const destination = {
    to: '/projects/$projectId/books/$bookId',
    params: { projectId, bookId: book.id },
  } as const;

  return (
    <li
      data-book-id={book.id}
      className="relative flex items-start gap-5 border-b border-border px-1 py-4 transition-colors focus-within:bg-accent/40 hover:bg-accent/40"
    >
      {book.cover !== null ? (
        <Cover
          projectId={projectId}
          file={book.cover}
          alt={t('covers.bookAlt', { title: book.title })}
          className="w-10 shrink-0"
        />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="font-serif text-[1.125rem] leading-snug font-semibold break-words text-foreground">
          <Link
            {...destination}
            className="rounded-sm outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {book.title}
          </Link>
        </h3>
        {book.subtitle ? (
          <p className="font-serif break-words text-foreground/80 italic">{book.subtitle}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[0.8125rem] text-muted-foreground">
          {book.genre ? (
            <>
              <span>{book.genre}</span>
              <span aria-hidden="true">·</span>
            </>
          ) : null}
          <span>{counts(book)}</span>
        </div>
        {book.wordGoal !== null ? (
          <div className="max-w-xs pt-1">
            <GoalProgress
              done={book.wordCount}
              goal={book.wordGoal}
              label={t('books.goalLabel')}
              text={goalText(book) ?? ''}
            />
          </div>
        ) : null}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="relative z-10 size-8 text-muted-foreground"
            aria-label={t('books.card.actions', { title: book.title })}
          >
            <EllipsisVertical aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem
            onSelect={() => {
              void navigate(destination);
            }}
          >
            <ListTree aria-hidden="true" />
            {t('books.card.open')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              actions.onEdit(book);
            }}
          >
            <Pencil aria-hidden="true" />
            {t('books.card.edit')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              actions.onChooseCover(book);
            }}
          >
            <ImagePlus aria-hidden="true" />
            {book.cover === null ? t('covers.choose') : t('covers.replace')}
          </DropdownMenuItem>
          {book.cover !== null ? (
            <DropdownMenuItem
              onSelect={() => {
                actions.onRemoveCover(book);
              }}
            >
              <ImageMinus aria-hidden="true" />
              {t('covers.remove')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!previous}
            onSelect={() => {
              if (previous) actions.onMove(book, previous.position);
            }}
          >
            <ArrowUp aria-hidden="true" />
            {t('books.card.moveUp')}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!next}
            onSelect={() => {
              if (next) actions.onMove(book, next.position);
            }}
          >
            <ArrowDown aria-hidden="true" />
            {t('books.card.moveDown')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              actions.onSetArchived(book, !archived);
            }}
          >
            {archived ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}
            {archived ? t('books.card.unarchive') : t('books.card.archive')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              actions.onDelete(book);
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('books.card.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** Livros de um projeto: lista ordenada, criação, edição, arquivo e lixeira. */
export function BooksSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const books = useBooks(projectId);
  const moveBook = useMoveBook(projectId);
  const setArchived = useSetBookArchived(projectId);
  const deleteBook = useDeleteBook(projectId);
  const restore = useRestoreFromTrash(projectId);
  const chooseCover = useChooseBookCover(projectId);
  const removeCover = useRemoveBookCover(projectId);
  const [dialog, setDialog] = useState<{ book?: Book } | null>(null);
  const [deleted, setDeleted] = useState<Book | null>(null);

  const all = books.data ?? [];
  const active = all.filter((book) => book.archivedAt === null);
  const archived = all.filter((book) => book.archivedAt !== null);
  const actionError = moveBook.error ?? setArchived.error ?? deleteBook.error ?? restore.error;
  const coverError = chooseCover.error ?? removeCover.error;

  const actions: BookRowActions = {
    onEdit: (book) => {
      setDialog({ book });
    },
    onMove: (book, index) => {
      moveBook.mutate({ id: book.id, index });
    },
    onSetArchived: (book, archivedNow) => {
      setArchived.mutate({ id: book.id, archived: archivedNow });
    },
    onDelete: (book) => {
      deleteBook.mutate(book.id, {
        onSuccess: () => {
          setDeleted(book);
        },
      });
    },
    onChooseCover: (book) => {
      removeCover.reset();
      chooseCover.mutate(book.id);
    },
    onRemoveCover: (book) => {
      chooseCover.reset();
      removeCover.mutate(book.id);
    },
  };
  const openCreate = () => {
    setDialog({});
  };

  const list = (items: Book[], className?: string) => (
    <ul className={cn('flex flex-col', className)}>
      {items.map((book, index) => (
        <BookRow
          key={book.id}
          projectId={projectId}
          book={book}
          previous={items[index - 1]}
          next={items[index + 1]}
          actions={actions}
        />
      ))}
    </ul>
  );

  return (
    <PageSection
      id="livros"
      title={t('books.title')}
      actions={
        all.length > 0 ? (
          <Button size="sm" onClick={openCreate}>
            <Plus aria-hidden="true" />
            {t('books.newBook')}
          </Button>
        ) : null
      }
    >
      {deleted ? (
        <UndoNotice
          message={t('books.deleted', { title: deleted.title })}
          undoLabel={t('books.undo')}
          onUndo={() => {
            restore.mutate(deleted.id);
            setDeleted(null);
          }}
          onDismiss={() => {
            setDeleted(null);
          }}
        />
      ) : null}
      {actionError ? <ErrorState error={actionError} title={t('books.actionError')} /> : null}
      {coverError ? <ErrorState error={coverError} title={t('covers.error')} /> : null}

      {books.isPending ? (
        <LoadingState label={t('books.loading')} />
      ) : books.isError ? (
        <ErrorState
          error={books.error}
          title={t('books.loadError')}
          onRetry={() => {
            void books.refetch();
          }}
        />
      ) : all.length === 0 ? (
        <EmptyState
          title={t('books.emptyTitle')}
          description={t('books.emptyDescription')}
          action={
            <Button onClick={openCreate}>
              <Plus aria-hidden="true" />
              {t('books.emptyAction')}
            </Button>
          }
        />
      ) : (
        <>
          {active.length > 0 ? list(active, '-mt-4') : null}
          {archived.length > 0 ? (
            <div className="flex flex-col gap-1">
              <h3 className="pt-2 text-[0.8125rem] font-medium text-muted-foreground">
                {t('books.archivedTitle')}
              </h3>
              {list(archived, 'border-t border-border')}
            </div>
          ) : null}
        </>
      )}

      <BookFormDialog
        projectId={projectId}
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        book={dialog?.book}
      />
    </PageSection>
  );
}
