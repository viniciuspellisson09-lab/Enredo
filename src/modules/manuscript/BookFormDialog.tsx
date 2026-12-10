import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { Book, BookDetails } from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';
import { GOAL_LIMITS, parseGoal } from '@/shared/lib/goal';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Input, Textarea } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

import { useCreateBook, useUpdateBook } from './queries';
import { BOOK_LIMITS, validateBookDetails, type BookProblems } from './validation';

function BookForm({
  projectId,
  book,
  onDone,
}: {
  projectId: string;
  book: Book | undefined;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const create = useCreateBook(projectId);
  const update = useUpdateBook(projectId);
  const [details, setDetails] = useState<BookDetails>({
    title: book?.title ?? '',
    subtitle: book?.subtitle ?? '',
    genre: book?.genre ?? '',
    description: book?.description ?? '',
    wordGoal: book?.wordGoal ?? null,
  });
  const [goalText, setGoalText] = useState(() =>
    book?.wordGoal ? formatNumber(book.wordGoal) : '',
  );
  const [goalInvalid, setGoalInvalid] = useState(false);
  const [problems, setProblems] = useState<BookProblems>({});

  const pending = create.isPending || update.isPending;
  const submitError = create.error ?? update.error;

  function change(field: Exclude<keyof BookDetails, 'wordGoal'>, value: string) {
    setDetails((current) => ({ ...current, [field]: value }));
    setProblems((current) =>
      Object.fromEntries(Object.entries(current).filter(([key]) => key !== field)),
    );
  }

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (pending) return;
    const found = validateBookDetails(details);
    setProblems(found);
    const wordGoal = parseGoal(goalText, GOAL_LIMITS.book);
    setGoalInvalid(wordGoal === undefined);
    if (Object.keys(found).length > 0 || wordGoal === undefined) return;

    const options = { onSuccess: onDone };
    const submitted = { ...details, wordGoal };
    if (book) {
      update.mutate({ id: book.id, details: submitted }, options);
    } else {
      create.mutate(submitted, options);
    }
  }

  const tooLong = (field: 'subtitle' | 'genre' | 'description') =>
    problems[field]
      ? t(`books.form.errors.${field}TooLong`, { max: BOOK_LIMITS[field] })
      : undefined;
  const titleError =
    problems.title === 'required'
      ? t('books.form.errors.titleRequired')
      : problems.title === 'tooLong'
        ? t('books.form.errors.titleTooLong', { max: BOOK_LIMITS.title })
        : undefined;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label={t('books.form.title')} error={titleError}>
        {(control) => (
          <Input
            {...control}
            name="title"
            value={details.title}
            onChange={(event) => {
              change('title', event.target.value);
            }}
            autoComplete="off"
            autoFocus
          />
        )}
      </Field>
      <Field
        label={t('books.form.subtitle')}
        optionalLabel={t('books.form.optional')}
        error={tooLong('subtitle')}
      >
        {(control) => (
          <Input
            {...control}
            name="subtitle"
            value={details.subtitle}
            onChange={(event) => {
              change('subtitle', event.target.value);
            }}
            autoComplete="off"
          />
        )}
      </Field>
      <Field
        label={t('books.form.genre')}
        optionalLabel={t('books.form.optional')}
        error={tooLong('genre')}
      >
        {(control) => (
          <Input
            {...control}
            name="genre"
            value={details.genre}
            onChange={(event) => {
              change('genre', event.target.value);
            }}
            autoComplete="off"
          />
        )}
      </Field>
      <Field
        label={t('books.form.description')}
        optionalLabel={t('books.form.optional')}
        error={tooLong('description')}
      >
        {(control) => (
          <Textarea
            {...control}
            name="description"
            value={details.description}
            onChange={(event) => {
              change('description', event.target.value);
            }}
          />
        )}
      </Field>

      <Field
        label={t('books.form.wordGoal')}
        optionalLabel={t('books.form.optional')}
        hint={t('books.form.wordGoalHint')}
        error={
          goalInvalid
            ? t('books.form.errors.wordGoalInvalid', { max: formatNumber(GOAL_LIMITS.book) })
            : undefined
        }
      >
        {(control) => (
          <Input
            {...control}
            name="wordGoal"
            inputMode="numeric"
            className="w-40"
            value={goalText}
            onChange={(event) => {
              setGoalText(event.target.value);
              setGoalInvalid(false);
            }}
            autoComplete="off"
          />
        )}
      </Field>

      {submitError ? <ErrorState error={submitError} title={t('books.form.submitError')} /> : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {book
            ? pending
              ? t('books.form.saving')
              : t('books.form.save')
            : pending
              ? t('books.form.creating')
              : t('books.form.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Diálogo para criar um livro ou editar as informações de um existente. */
export function BookFormDialog({
  projectId,
  open,
  onOpenChange,
  book,
}: {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  book?: Book | undefined;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={book ? t('books.form.editTitle') : t('books.form.createTitle')}>
        <BookForm
          projectId={projectId}
          book={book}
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
