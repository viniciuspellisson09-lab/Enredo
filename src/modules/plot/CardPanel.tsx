import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus, Trash2, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useBooks, useOutline } from '@/modules/manuscript';
import { useAllEntities, useCategories } from '@/modules/sheets/queries';
import {
  commands,
  queryKeys,
  type CardFields,
  type CardKind,
  type PlanStatus,
  type PlotCard,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { quietControl, quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState } from '@/shared/ui/states';

import { CARD_KINDS } from './boards';
import { usePlotMutation, useThreads } from './queries';
import { ThreadMark } from './ThreadMark';

const PLAN_STATUSES: PlanStatus[] = ['idea', 'draft', 'revision', 'done'];

function fieldsOf(card: PlotCard): CardFields {
  return { title: card.title, summary: card.summary, kind: card.kind, status: card.status };
}

function Heading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3
      id={id}
      className="border-b border-foreground/70 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
    >
      {children}
    </h3>
  );
}

/** Escolha de capítulo (livro e capítulo) para criar a cena a partir do cartão. */
function CreateScene({ projectId, card }: { projectId: string; card: PlotCard }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const books = useBooks(projectId).data ?? [];
  const [bookId, setBookId] = useState('');
  const chosenBook = bookId !== '' ? bookId : (books[0]?.id ?? '');
  const outline = useOutline(projectId, chosenBook);
  const chapters = (outline.data?.nodes ?? []).filter((node) => node.kind === 'chapter');
  const [chapterId, setChapterId] = useState('');
  const create = useMutation({
    mutationFn: (chapter: string) => commands.plotCardCreateScene(projectId, card.id, chapter),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.plot(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.outlines(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.books(projectId) }),
      ]),
  });
  const ids = { book: useId(), chapter: useId() };

  if (books.length === 0 || (outline.data && chapters.length === 0 && books.length === 1)) {
    return (
      <p className="text-[0.8125rem] text-muted-foreground">{t('plot.boards.card.noChapters')}</p>
    );
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (chapterId) create.mutate(chapterId);
      }}
    >
      <p className="text-[0.75rem] text-muted-foreground">
        {t('plot.boards.card.createSceneHint')}
      </p>
      <div className="grid grid-cols-[5rem_1fr] items-baseline gap-x-2 gap-y-1">
        {books.length > 1 ? (
          <>
            <label htmlFor={ids.book} className="text-[0.75rem] text-muted-foreground">
              {t('plot.boards.book')}
            </label>
            <select
              id={ids.book}
              className={cn(quietSelect, 'mx-0 min-w-0 text-[0.8125rem]')}
              value={chosenBook}
              onChange={(event) => {
                setBookId(event.target.value);
                setChapterId('');
              }}
            >
              {books.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title}
                </option>
              ))}
            </select>
          </>
        ) : null}
        {outline.data && chapters.length === 0 ? null : (
          <>
            <label htmlFor={ids.chapter} className="text-[0.75rem] text-muted-foreground">
              {t('plot.boards.card.chapter')}
            </label>
            <select
              id={ids.chapter}
              className={cn(quietSelect, 'mx-0 min-w-0 text-[0.8125rem]')}
              value={chapterId}
              onChange={(event) => {
                setChapterId(event.target.value);
              }}
            >
              <option value="">{t('plot.boards.card.pickChapter')}</option>
              {chapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {chapter.title || t('structure.untitled.chapter')}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {outline.data && chapters.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t('plot.boards.card.noChapters')}</p>
      ) : (
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={!chapterId || create.isPending}
        >
          {t('plot.boards.card.createScene')}
        </Button>
      )}
      {create.isError ? (
        <ErrorState error={create.error} title={t('plot.boards.saveError')} />
      ) : null}
    </form>
  );
}

/** Uma lista de citações (fichas ou linhas) com tirar e acrescentar. */
function Picks<T extends { id: string; name: string }>({
  items,
  options,
  empty,
  pickLabel,
  addLabel,
  removeLabel,
  render,
  onChange,
  pending,
  listLabel,
}: {
  items: T[];
  options: { id: string; name: string; group?: string }[];
  empty: string;
  pickLabel: string;
  addLabel: string;
  removeLabel: (name: string) => string;
  render: (item: T) => ReactNode;
  onChange: (ids: string[]) => void;
  pending: boolean;
  listLabel: string;
}) {
  const [picked, setPicked] = useState('');
  const current = items.map((item) => item.id);
  const available = options.filter((option) => !current.includes(option.id));
  const groups = [...new Set(available.map((option) => option.group ?? ''))];
  return (
    <div className="flex flex-col gap-1">
      {items.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">{empty}</p>
      ) : (
        <ul aria-label={listLabel} className="flex flex-col">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-2 border-b border-border/70 py-0.5 text-[0.8125rem]"
            >
              <span className="min-w-0 flex-1 text-foreground">{render(item)}</span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
                aria-label={removeLabel(item.name)}
                disabled={pending}
                onClick={() => {
                  onChange(current.filter((id) => id !== item.id));
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {available.length > 0 ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (!picked) return;
            onChange([...current, picked]);
            setPicked('');
          }}
        >
          <select
            aria-label={pickLabel}
            className={cn(quietSelect, 'mx-0 min-w-0 flex-1 text-[0.8125rem]')}
            value={picked}
            onChange={(event) => {
              setPicked(event.target.value);
            }}
          >
            <option value="">{pickLabel}</option>
            {groups.map((group) =>
              group === '' ? (
                available
                  .filter((option) => !option.group)
                  .map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))
              ) : (
                <optgroup key={group} label={group}>
                  {available
                    .filter((option) => option.group === group)
                    .map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                </optgroup>
              ),
            )}
          </select>
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={addLabel}
            disabled={!picked || pending}
          >
            <Plus aria-hidden="true" />
          </Button>
        </form>
      ) : null}
    </div>
  );
}

/** O cartão aberto, ao lado do quadro: texto, tipo, situação, cena, fichas e linhas. */
export function CardPanel({
  projectId,
  card,
  place,
  onClose,
  onDeleted,
}: {
  projectId: string;
  card: PlotCard;
  /** Coluna e faixa, em texto. */
  place: string;
  onClose: () => void;
  onDeleted: (card: PlotCard) => void;
}) {
  const { t } = useTranslation();
  const ids = { kind: useId(), status: useId(), summary: useId() };
  const categories = useCategories(projectId).data ?? [];
  const entities = useAllEntities(projectId).data ?? [];
  const threads = useThreads(projectId).data ?? [];
  const [draft, setDraft] = useState<CardFields>(() => fieldsOf(card));
  const update = usePlotMutation(projectId, (fields: CardFields) =>
    commands.plotCardUpdate(projectId, card.id, fields),
  );
  const setEntities = usePlotMutation(projectId, (entityIds: string[]) =>
    commands.plotCardSetEntities(projectId, card.id, entityIds),
  );
  const setThreads = usePlotMutation(projectId, (threadIds: string[]) =>
    commands.plotCardSetThreads(projectId, card.id, threadIds),
  );
  const unlink = usePlotMutation(projectId, () =>
    commands.plotCardSetScene(projectId, card.id, null),
  );
  const remove = usePlotMutation(projectId, () => commands.plotCardDelete(projectId, card.id));
  const save = (next: CardFields) => {
    const fields = { ...next, title: next.title.trim() };
    if (fields.title === '') {
      setDraft({ ...next, title: card.title });
      return;
    }
    setDraft(fields);
    if (JSON.stringify(fields) !== JSON.stringify(fieldsOf(card))) update.mutate(fields);
  };
  const error =
    update.error ?? setEntities.error ?? setThreads.error ?? unlink.error ?? remove.error;
  const label = 'text-[0.75rem] text-muted-foreground';

  return (
    <aside
      aria-labelledby="cartao-titulo"
      className="flex w-80 shrink-0 flex-col border-l border-border bg-muted/30"
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <h2
          id="cartao-titulo"
          className="text-[0.6875rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase"
        >
          {t('plot.boards.card.label')} · {place}
        </h2>
        <button
          type="button"
          aria-label={t('plot.boards.card.close')}
          onClick={onClose}
          className="rounded-sm p-1 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pt-2 pb-6">
        <div className="flex flex-col gap-2">
          <input
            aria-label={t('plot.boards.cardTitle')}
            className={cn(
              quietControl,
              'mx-0 font-serif text-[1.25rem] leading-snug font-semibold',
            )}
            value={draft.title}
            maxLength={200}
            onChange={(event) => {
              setDraft({ ...draft, title: event.target.value });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') setDraft({ ...draft, title: card.title });
            }}
            onBlur={() => {
              save(draft);
            }}
          />
          <div className="grid grid-cols-[5rem_1fr] items-baseline gap-x-2 gap-y-1">
            <label htmlFor={ids.kind} className={label}>
              {t('plot.boards.card.kind')}
            </label>
            <select
              id={ids.kind}
              className={cn(quietSelect, 'mx-0 min-w-0 text-[0.8125rem]')}
              value={draft.kind}
              onChange={(event) => {
                save({ ...draft, kind: event.target.value as CardKind });
              }}
            >
              {CARD_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`plot.boards.kinds.${kind}`)}
                </option>
              ))}
            </select>
            <label htmlFor={ids.status} className={label}>
              {t('plot.boards.card.status')}
            </label>
            <select
              id={ids.status}
              className={cn(quietSelect, 'mx-0 min-w-0 text-[0.8125rem]')}
              value={(card.scene ? card.status : draft.status) ?? ''}
              disabled={card.scene !== null}
              {...(card.scene ? { 'aria-describedby': `${ids.status}-nota` } : {})}
              onChange={(event) => {
                save({
                  ...draft,
                  status: event.target.value === '' ? null : (event.target.value as PlanStatus),
                });
              }}
            >
              <option value="">{t('plot.noPlanStatus')}</option>
              {PLAN_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {t(`plot.planStatuses.${status}`)}
                </option>
              ))}
            </select>
          </div>
          {card.scene ? (
            <p id={`${ids.status}-nota`} className="text-[0.75rem] text-muted-foreground">
              {t('plot.boards.card.statusFromScene')}
            </p>
          ) : null}
          <label htmlFor={ids.summary} className={label}>
            {t('plot.boards.card.summary')}
          </label>
          <textarea
            id={ids.summary}
            rows={4}
            maxLength={4000}
            placeholder={t('plot.boards.card.summaryPlaceholder')}
            className={cn(quietControl, 'mx-0 resize-y text-[0.875rem] leading-relaxed')}
            value={draft.summary}
            onChange={(event) => {
              setDraft({ ...draft, summary: event.target.value });
            }}
            onBlur={() => {
              save(draft);
            }}
          />
        </div>

        <section aria-labelledby="cartao-cena" className="flex flex-col gap-2">
          <Heading id="cartao-cena">{t('plot.boards.card.scene')}</Heading>
          {card.scene ? (
            <div className="flex flex-col items-start gap-1">
              <Link
                to="/projects/$projectId/books/$bookId/write/$nodeId"
                params={{ projectId, bookId: card.scene.bookId, nodeId: card.scene.id }}
                aria-label={t('plot.boards.card.openScene', { title: card.scene.title })}
                className="rounded-sm font-serif text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {card.scene.title}
              </Link>
              <span className="text-[0.75rem] text-muted-foreground">{card.scene.bookTitle}</span>
              <Button
                variant="ghost"
                size="sm"
                className="-ml-2"
                disabled={unlink.isPending}
                onClick={() => {
                  unlink.mutate(undefined);
                }}
              >
                {t('plot.boards.card.unlinkScene')}
              </Button>
            </div>
          ) : (
            <CreateScene projectId={projectId} card={card} />
          )}
        </section>

        <section aria-labelledby="cartao-fichas" className="flex flex-col gap-2">
          <Heading id="cartao-fichas">{t('plot.boards.card.entities')}</Heading>
          <Picks
            items={card.entities}
            options={entities.map((entity) => ({
              id: entity.id,
              name: entity.name,
              group: categories.find((category) => category.id === entity.categoryId)?.name ?? '',
            }))}
            empty={t('plot.boards.card.noEntities')}
            pickLabel={t('plot.boards.card.pickEntity')}
            addLabel={t('plot.boards.card.addEntity')}
            removeLabel={(name) => t('plot.boards.card.removeEntity', { name })}
            render={(entity) => <span className="font-serif">{entity.name}</span>}
            onChange={(next) => {
              setEntities.mutate(next);
            }}
            pending={setEntities.isPending}
            listLabel={t('plot.boards.card.entities')}
          />
        </section>

        <section aria-labelledby="cartao-linhas" className="flex flex-col gap-2">
          <Heading id="cartao-linhas">{t('plot.boards.card.threads')}</Heading>
          <Picks
            items={card.threads}
            options={threads.map((thread) => ({ id: thread.id, name: thread.name }))}
            empty={t('plot.boards.card.noThreads')}
            pickLabel={t('plot.boards.card.pickThread')}
            addLabel={t('plot.boards.card.addThread')}
            removeLabel={(name) => t('plot.boards.card.removeThread', { name })}
            render={(thread) => <ThreadMark thread={thread} />}
            onChange={(next) => {
              setThreads.mutate(next);
            }}
            pending={setThreads.isPending}
            listLabel={t('plot.boards.card.threads')}
          />
        </section>

        {error ? <ErrorState error={error} title={t('plot.boards.saveError')} /> : null}

        <div className="border-t border-border pt-4">
          <Button
            variant="ghost"
            size="sm"
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate(undefined, {
                onSuccess: () => {
                  onDeleted(card);
                },
              });
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('plot.boards.card.delete')}
          </Button>
        </div>
      </div>
    </aside>
  );
}
