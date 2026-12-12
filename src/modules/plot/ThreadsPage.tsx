import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { NameDialog } from '@/modules/sheets/NameDialog';
import { useAllEntities, useCategories } from '@/modules/sheets/queries';
import {
  commands,
  type PlotThread,
  type ThreadFields,
  type ThreadKind,
  type ThreadStatus,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { quietControl, quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';
import { UndoNotice } from '@/shared/ui/undo-notice';

import { clip } from './arcs';
import { PlotNav } from './PlotNav';
import { usePlotMutation, useThreads, useThreadUses } from './queries';
import { TONES, toneClass, useToneName } from './tones';

const KINDS: ThreadKind[] = ['main', 'subplot', 'character'];
const STATUSES: ThreadStatus[] = ['open', 'resolved', 'dropped'];

const rowActive =
  'aria-[current]:before:absolute aria-[current]:before:inset-y-2 aria-[current]:before:left-0 aria-[current]:before:w-0.5 aria-[current]:before:bg-primary';

function fieldsOf(thread: PlotThread): ThreadFields {
  return {
    name: thread.name,
    description: thread.description,
    kind: thread.kind,
    status: thread.status,
    tone: thread.tone,
    entityId: thread.entity?.id ?? null,
  };
}

function ThreadList({
  threads,
  selectedId,
  onSelect,
  onMove,
}: {
  threads: PlotThread[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  onMove: (thread: PlotThread, index: number) => void;
}) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLUListElement>(null);
  const focusAfter = useRef<string | null>(null);
  useEffect(() => {
    const id = focusAfter.current;
    if (!id) return;
    focusAfter.current = null;
    listRef.current?.querySelector<HTMLElement>(`[data-thread-id="${CSS.escape(id)}"]`)?.focus();
  }, [threads]);

  const onKeyDown = (event: KeyboardEvent, thread: PlotThread, index: number) => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const to =
      event.key === 'ArrowUp' ? index - 1 : event.key === 'ArrowDown' ? index + 1 : undefined;
    if (to === undefined) return;
    event.preventDefault();
    if (to < 0 || to >= threads.length) return;
    focusAfter.current = thread.id;
    onMove(thread, to);
  };

  return (
    <ul ref={listRef} aria-label={t('plot.threads.listLabel')} className="flex flex-col">
      {threads.map((thread, index) => (
        <li key={thread.id}>
          <button
            type="button"
            data-thread-id={thread.id}
            {...(thread.id === selectedId ? { 'aria-current': 'true' as const } : {})}
            className={cn(
              'relative flex w-full gap-3 border-b border-border/60 py-2.5 pr-4 pl-5 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
              rowActive,
            )}
            onClick={() => {
              onSelect(thread.id);
            }}
            onKeyDown={(event) => {
              onKeyDown(event, thread, index);
            }}
          >
            <span
              aria-hidden="true"
              className={cn('mt-1 h-8 w-[3px] shrink-0 rounded-[1px]', toneClass(thread.tone))}
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-serif text-[0.9375rem] leading-snug break-words text-foreground">
                {thread.name}
              </span>
              <span className="text-[0.75rem] text-muted-foreground">
                {t(`plot.kinds.${thread.kind}`)} · {t(`plot.statuses.${thread.status}`)} ·{' '}
                {t('plot.threads.scenesCount', { count: thread.sceneCount })}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Rótulo e controle numa linha, como num fichário. */
function Row({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid grid-cols-[7.5rem_1fr] items-baseline gap-3 border-b border-border/60 py-1">
      <label htmlFor={id} className="text-[0.8125rem] text-muted-foreground">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

function ThreadSheet({
  projectId,
  thread,
  onDeleted,
}: {
  projectId: string;
  thread: PlotThread;
  onDeleted: (thread: PlotThread) => void;
}) {
  const { t } = useTranslation();
  const toneName = useToneName();
  const categories = useCategories(projectId).data ?? [];
  const entities = useAllEntities(projectId).data ?? [];
  const characters = entities.filter(
    (entity) =>
      categories.find((category) => category.id === entity.categoryId)?.group === 'characters',
  );
  const uses = useThreadUses(projectId, thread.id);
  const [draft, setDraft] = useState<ThreadFields>(() => fieldsOf(thread));
  const update = usePlotMutation(projectId, (fields: ThreadFields) =>
    commands.plotThreadUpdate(projectId, thread.id, fields),
  );
  const remove = usePlotMutation(projectId, () => commands.plotThreadDelete(projectId, thread.id));
  const navigate = useNavigate();
  const newArc = usePlotMutation(projectId, () =>
    commands.arcCreate(projectId, {
      name: clip(t('plot.arcs.ofThread', { name: thread.name })),
      description: '',
      entityId: null,
      threadId: thread.id,
    }),
  );

  const save = (next: ThreadFields) => {
    const fields = { ...next, name: next.name.trim() };
    if (fields.name === '') {
      setDraft({ ...next, name: thread.name });
      return;
    }
    setDraft(fields);
    const current = fieldsOf(thread);
    if (JSON.stringify(current) !== JSON.stringify(fields)) update.mutate(fields);
  };
  const choose = <K extends keyof ThreadFields>(key: K, value: ThreadFields[K]) => {
    save({ ...draft, [key]: value });
  };
  const bookCount = new Set(uses.data?.scenes.map((scene) => scene.bookId)).size;

  return (
    <article aria-label={thread.name} className="flex w-full max-w-[44rem] flex-col gap-8">
      <header className="flex gap-4">
        <span
          aria-hidden="true"
          className={cn('w-1 shrink-0 self-stretch rounded-[1px]', toneClass(draft.tone))}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <input
            aria-label={t('plot.threads.fields.name')}
            className={cn(
              quietControl,
              'py-0 font-serif text-[1.875rem] leading-tight font-semibold tracking-[-0.01em]',
            )}
            value={draft.name}
            maxLength={120}
            onChange={(event) => {
              setDraft({ ...draft, name: event.target.value });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') setDraft({ ...draft, name: thread.name });
            }}
            onBlur={() => {
              save(draft);
            }}
          />
          <div className="flex flex-col">
            <Row label={t('plot.threads.fields.kind')}>
              {(id) => (
                <select
                  id={id}
                  className={cn(quietSelect, 'mx-0')}
                  value={draft.kind}
                  onChange={(event) => {
                    choose('kind', event.target.value as ThreadKind);
                  }}
                >
                  {KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {t(`plot.kinds.${kind}`)}
                    </option>
                  ))}
                </select>
              )}
            </Row>
            <Row label={t('plot.threads.fields.status')}>
              {(id) => (
                <select
                  id={id}
                  className={cn(quietSelect, 'mx-0')}
                  value={draft.status}
                  onChange={(event) => {
                    choose('status', event.target.value as ThreadStatus);
                  }}
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {t(`plot.statuses.${status}`)}
                    </option>
                  ))}
                </select>
              )}
            </Row>
            <Row label={t('plot.threads.fields.tone')}>
              {(id) => (
                <select
                  id={id}
                  className={cn(quietSelect, 'mx-0')}
                  value={draft.tone}
                  onChange={(event) => {
                    choose('tone', Number(event.target.value));
                  }}
                >
                  {TONES.map((tone) => (
                    <option key={tone} value={tone}>
                      {toneName(tone)}
                    </option>
                  ))}
                </select>
              )}
            </Row>
            <Row label={t('plot.threads.fields.character')}>
              {(id) => (
                <select
                  id={id}
                  className={cn(quietSelect, 'mx-0')}
                  value={draft.entityId ?? ''}
                  onChange={(event) => {
                    choose('entityId', event.target.value === '' ? null : event.target.value);
                  }}
                >
                  <option value="">{t('plot.threads.fields.noCharacter')}</option>
                  {characters.map((entity) => (
                    <option key={entity.id} value={entity.id}>
                      {entity.name}
                    </option>
                  ))}
                </select>
              )}
            </Row>
          </div>
          <textarea
            aria-label={t('plot.threads.fields.description')}
            placeholder={t('plot.threads.fields.descriptionPlaceholder')}
            className={cn(quietControl, 'min-h-24 resize-y leading-relaxed')}
            value={draft.description}
            maxLength={4000}
            onChange={(event) => {
              setDraft({ ...draft, description: event.target.value });
            }}
            onBlur={() => {
              save(draft);
            }}
          />
          {update.isError ? (
            <ErrorState error={update.error} title={t('plot.threads.saveError')} />
          ) : null}
        </div>
      </header>

      <section aria-labelledby="linha-cenas" className="flex flex-col gap-2">
        <div className="flex items-end justify-between gap-4 border-b border-foreground/70 pb-1.5">
          <h2
            id="linha-cenas"
            className="text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
          >
            {t('plot.threads.scenes')}
          </h2>
          <span className="text-[0.75rem] text-muted-foreground">
            {t('plot.threads.scenesHint')}
          </span>
        </div>
        {uses.isError ? (
          <ErrorState error={uses.error} title={t('plot.threads.usesError')} />
        ) : !uses.data ? (
          <LoadingState label={t('plot.threads.loading')} />
        ) : uses.data.scenes.length === 0 ? (
          <p className="text-[0.8125rem] text-muted-foreground">{t('plot.threads.scenesEmpty')}</p>
        ) : (
          <ol aria-label={t('plot.threads.scenes')} className="flex flex-col">
            {uses.data.scenes.map((scene, index) => (
              <li
                key={scene.id}
                className="flex items-baseline gap-3 border-b border-border/60 py-1.5"
              >
                <span className="w-6 shrink-0 text-right text-[0.75rem] text-muted-foreground tabular-nums">
                  {index + 1}
                </span>
                <Link
                  to="/projects/$projectId/books/$bookId/write/$nodeId"
                  params={{ projectId, bookId: scene.bookId, nodeId: scene.id }}
                  className="min-w-0 flex-1 rounded-sm font-serif break-words text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {scene.title}
                </Link>
                {bookCount > 1 ? (
                  <span className="shrink-0 text-[0.75rem] text-muted-foreground">
                    {scene.bookTitle}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="linha-cartoes" className="flex flex-col gap-2">
        <h2
          id="linha-cartoes"
          className="border-b border-foreground/70 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
        >
          {t('plot.threads.cards')}
        </h2>
        {uses.data && uses.data.cards.length > 0 ? (
          <ul aria-label={t('plot.threads.cards')} className="flex flex-col">
            {uses.data.cards.map((card) => (
              <li
                key={card.id}
                className="flex items-baseline justify-between gap-3 border-b border-border/60 py-1.5"
              >
                <span className="font-serif break-words text-foreground">{card.title}</span>
                <span className="shrink-0 text-[0.75rem] text-muted-foreground">
                  {card.boardName}
                </span>
              </li>
            ))}
          </ul>
        ) : uses.data ? (
          <p className="text-[0.8125rem] text-muted-foreground">{t('plot.threads.cardsEmpty')}</p>
        ) : null}
      </section>

      <section aria-labelledby="linha-arcos" className="flex flex-col gap-2">
        <h2
          id="linha-arcos"
          className="border-b border-foreground/70 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
        >
          {t('plot.threads.arcs')}
        </h2>
        {uses.data && uses.data.arcs.length > 0 ? (
          <ul aria-label={t('plot.threads.arcs')} className="flex flex-col">
            {uses.data.arcs.map((arc) => (
              <li key={arc.id} className="border-b border-border/60 py-1.5">
                <Link
                  to="/projects/$projectId/plot/arcs"
                  params={{ projectId }}
                  search={{ arc: arc.id }}
                  className="rounded-sm font-serif break-words text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {arc.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : uses.data ? (
          <div className="flex flex-col items-start gap-1">
            <p className="text-[0.8125rem] text-muted-foreground">{t('plot.threads.arcsEmpty')}</p>
            <Button
              variant="outline"
              size="sm"
              disabled={newArc.isPending}
              onClick={() => {
                newArc.mutate(undefined, {
                  onSuccess: (arc) => {
                    void navigate({
                      to: '/projects/$projectId/plot/arcs',
                      params: { projectId },
                      search: { arc: arc.id },
                    });
                  },
                });
              }}
            >
              <Plus aria-hidden="true" />
              {t('plot.threads.newArc')}
            </Button>
            {newArc.isError ? (
              <ErrorState error={newArc.error} title={t('plot.arcs.saveError')} />
            ) : null}
          </div>
        ) : null}
      </section>

      <div className="flex flex-col items-start gap-2 border-t border-border pt-4">
        <Button
          variant="ghost"
          size="sm"
          disabled={remove.isPending}
          onClick={() => {
            remove.mutate(undefined, {
              onSuccess: () => {
                onDeleted(thread);
              },
            });
          }}
        >
          <Trash2 aria-hidden="true" />
          {t('plot.threads.delete')}
        </Button>
        {remove.isError ? (
          <ErrorState error={remove.error} title={t('plot.threads.saveError')} />
        ) : null}
      </div>
    </article>
  );
}

/**
 * Linhas de enredo: a lista na ordem do autor à esquerda, com o fio do tom de
 * cada uma, e a ficha da linha escolhida, com as cenas por onde ela passa.
 */
export function ThreadsPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId/plot/threads' });
  const { thread: selectedId } = useSearch({ from: '/projects/$projectId/plot/threads' });
  const navigate = useNavigate({ from: '/projects/$projectId/plot/threads' });
  const threads = useThreads(projectId);
  const [creating, setCreating] = useState(false);
  const [deleted, setDeleted] = useState<PlotThread | null>(null);
  const create = usePlotMutation(projectId, (name: string) =>
    commands.plotThreadCreate(projectId, {
      name,
      description: '',
      kind: 'subplot',
      status: 'open',
      tone: (threads.data?.length ?? 0) % 8,
      entityId: null,
    }),
  );
  const move = usePlotMutation(projectId, ({ id, index }: { id: string; index: number }) =>
    commands.plotThreadMove(projectId, id, index),
  );
  const restore = usePlotMutation(projectId, (id: string) =>
    commands.plotThreadRestore(projectId, id),
  );
  const select = (id: string | undefined) => {
    void navigate({ search: id === undefined ? {} : { thread: id } });
  };
  const selected = threads.data?.find((thread) => thread.id === selectedId);

  return (
    <div className="flex h-full flex-col">
      <PlotNav projectId={projectId} />
      {threads.isError ? (
        <div className="p-10">
          <ErrorState
            error={threads.error}
            title={t('plot.threads.loadError')}
            onRetry={() => {
              void threads.refetch();
            }}
          />
        </div>
      ) : !threads.data ? (
        <LoadingState className="p-10" label={t('plot.threads.loading')} />
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex w-72 shrink-0 flex-col border-r border-border">
            <div className="px-4 pt-5 pb-3">
              <Button
                onClick={() => {
                  create.reset();
                  setCreating(true);
                }}
              >
                <Plus aria-hidden="true" />
                {t('plot.threads.new')}
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-6">
              {threads.data.length === 0 ? (
                <div className="flex flex-col gap-1.5 px-4">
                  <p className="font-serif text-foreground">{t('plot.threads.empty')}</p>
                  <p className="text-[0.8125rem] text-muted-foreground">
                    {t('plot.threads.emptyHint')}
                  </p>
                </div>
              ) : (
                <>
                  <ThreadList
                    threads={threads.data}
                    selectedId={selectedId}
                    onSelect={select}
                    onMove={(thread, index) => {
                      move.mutate({ id: thread.id, index });
                    }}
                  />
                  <p className="px-4 pt-3 text-[0.75rem] text-muted-foreground">
                    {t('plot.threads.reorderHint')}
                  </p>
                  {move.isError ? (
                    <div className="px-4 pt-2">
                      <ErrorState error={move.error} title={t('plot.threads.saveError')} />
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            <div className="flex flex-col gap-6 px-10 pt-8 pb-16">
              {deleted ? (
                <UndoNotice
                  message={t('plot.threads.deleted', { name: deleted.name })}
                  undoLabel={t('plot.threads.undo')}
                  onUndo={() => {
                    restore.mutate(deleted.id, {
                      onSuccess: () => {
                        setDeleted(null);
                        select(deleted.id);
                      },
                    });
                  }}
                  onDismiss={() => {
                    setDeleted(null);
                  }}
                />
              ) : null}
              {selected ? (
                <ThreadSheet
                  key={selected.id}
                  projectId={projectId}
                  thread={selected}
                  onDeleted={(thread) => {
                    setDeleted(thread);
                    select(undefined);
                  }}
                />
              ) : deleted ? null : threads.data.length > 0 ? (
                <p className="font-serif text-muted-foreground italic">
                  {t('plot.threads.selectHint')}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      )}
      <NameDialog
        open={creating}
        title={t('plot.threads.newTitle')}
        label={t('plot.threads.fields.name')}
        submitLabel={t('plot.threads.create')}
        pendingLabel={t('plot.threads.creating')}
        pending={create.isPending}
        error={create.error}
        errorTitle={t('plot.threads.saveError')}
        onSubmit={(name) => {
          create.mutate(name, {
            onSuccess: (thread) => {
              setCreating(false);
              select(thread.id);
            },
          });
        }}
        onClose={() => {
          setCreating(false);
        }}
      />
    </div>
  );
}
