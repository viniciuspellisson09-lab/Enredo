import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
} from '@dnd-kit/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { EllipsisVertical, GripVertical } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useBooks, useOutline } from '@/modules/manuscript';
import {
  commands,
  queryKeys,
  type ManuscriptNode,
  type PlanStatus,
  type ScenePlan,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { PlotNav } from './PlotNav';
import { useBookPlans, useThreads } from './queries';
import {
  besideTarget,
  chapterTarget,
  endOf,
  isSamePlace,
  lanesOf,
  matches,
  stepTarget,
  type Lane,
  type Placement,
  type StoryboardFilter,
} from './storyboard';
import { ThreadMark } from './ThreadMark';

const PLAN_STATUSES: PlanStatus[] = ['idea', 'draft', 'revision', 'done'];
const LANE_PREFIX = 'faixa:';

interface Indicator {
  overId: string;
  side: 'before' | 'after' | 'end';
}

interface CardActions {
  open: (scene: ManuscriptNode) => void;
  move: (scene: ManuscriptNode, to: Placement) => void;
  lanes: Lane[];
  chapters: { id: string; title: string }[];
}

/** Prefere a cena sob o ponteiro; só sem cena vale a faixa (fim do capítulo). */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const scenes = hits.filter((hit) => !String(hit.id).startsWith(LANE_PREFIX));
  return scenes.length > 0 ? scenes : hits;
};

/**
 * Lado da cena em que o ponteiro está. Conta o ponteiro, não o retângulo
 * arrastado: a ficha que acompanha o mouse é mais larga que a alça.
 */
function sideOf(event: DragMoveEvent | DragEndEvent): 'before' | 'after' | null {
  const over = event.over?.rect;
  const start = event.activatorEvent;
  if (!over || !(start instanceof MouseEvent)) return null;
  const pointer = start.clientX + event.delta.x;
  return pointer < over.left + over.width / 2 ? 'before' : 'after';
}

const SceneCard = memo(function SceneCard({
  scene,
  plan,
  dimmed,
  indicator,
  dragging,
  actions,
}: {
  scene: ManuscriptNode;
  plan: ScenePlan | undefined;
  dimmed: boolean;
  indicator: 'before' | 'after' | null;
  dragging: boolean;
  actions: CardActions;
}) {
  const { t } = useTranslation();
  const title = scene.title || t('structure.untitled.scene');
  const { setNodeRef: setDropRef } = useDroppable({ id: scene.id });
  const { setNodeRef: setHandleRef, listeners } = useDraggable({ id: scene.id });
  const targets = {
    before: stepTarget(actions.lanes, scene.id, -1),
    after: stepTarget(actions.lanes, scene.id, 1),
    previousChapter: chapterTarget(actions.lanes, scene.id, -1),
    nextChapter: chapterTarget(actions.lanes, scene.id, 1),
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const to = {
      ArrowLeft: targets.before,
      ArrowRight: targets.after,
      ArrowUp: targets.previousChapter,
      ArrowDown: targets.nextChapter,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (to) actions.move(scene, to);
  };

  const moveItem = (to: Placement | null, label: string) => (
    <DropdownMenuItem
      disabled={!to}
      onSelect={() => {
        if (to) actions.move(scene, to);
      }}
    >
      {label}
    </DropdownMenuItem>
  );

  return (
    <li
      ref={setDropRef}
      data-node-id={scene.id}
      onKeyDown={onKeyDown}
      className={cn('relative w-60 shrink-0', dragging && 'opacity-40')}
    >
      {indicator ? (
        <span
          aria-hidden="true"
          data-drop-indicator={indicator}
          className={cn(
            'pointer-events-none absolute inset-y-0 w-0.5 bg-primary',
            indicator === 'before' ? '-left-2' : '-right-2',
          )}
        />
      ) : null}
      <article
        aria-label={title}
        className={cn(
          'group flex h-full flex-col gap-2 rounded-sm border border-border bg-card px-3 pt-2 pb-3 text-card-foreground',
          'focus-within:border-foreground/40 hover:border-foreground/30',
          dimmed && 'opacity-45',
        )}
      >
        <div className="flex items-center gap-1">
          <span className="min-w-0 flex-1 text-[0.6875rem] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
            {plan?.status ? t(`plot.planStatuses.${plan.status}`) : t('plot.noPlanStatus')}
            {dimmed ? <span className="sr-only">, {t('plot.storyboard.dimmed')}</span> : null}
          </span>
          <button
            type="button"
            ref={setHandleRef}
            {...listeners}
            tabIndex={-1}
            aria-label={t('plot.storyboard.drag', { title })}
            className="flex size-6 cursor-grab touch-none items-center justify-center rounded-sm text-muted-foreground opacity-40 outline-none group-focus-within:opacity-100 group-hover:opacity-100 active:cursor-grabbing"
          >
            <GripVertical aria-hidden="true" className="size-3.5" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-6 text-muted-foreground"
                aria-label={t('plot.storyboard.actions', { title })}
              >
                <EllipsisVertical aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-80 overflow-y-auto">
              <DropdownMenuItem
                onSelect={() => {
                  actions.open(scene);
                }}
              >
                {t('plot.storyboard.open')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {moveItem(targets.before, t('plot.storyboard.moveBefore'))}
              {moveItem(targets.after, t('plot.storyboard.moveAfter'))}
              {moveItem(targets.previousChapter, t('plot.storyboard.previousChapter'))}
              {moveItem(targets.nextChapter, t('plot.storyboard.nextChapter'))}
              <DropdownMenuSeparator />
              <p className="px-2 pt-1 pb-0.5 text-[0.6875rem] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
                {t('plot.storyboard.moveTo')}
              </p>
              {actions.chapters
                .filter((chapter) => chapter.id !== scene.parentId)
                .map((chapter) => (
                  <DropdownMenuItem
                    key={chapter.id}
                    onSelect={() => {
                      actions.move(scene, { parentId: chapter.id, index: Number.MAX_SAFE_INTEGER });
                    }}
                  >
                    {chapter.title}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <button
          type="button"
          data-card-main
          onClick={() => {
            actions.open(scene);
          }}
          className="rounded-sm text-left font-serif text-[0.9375rem] leading-snug font-semibold break-words text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {title}
        </button>
        {scene.summary ? (
          <p className="line-clamp-4 text-[0.8125rem] leading-relaxed break-words text-muted-foreground">
            {scene.summary}
          </p>
        ) : null}
        {plan?.pov ? (
          <p className="text-[0.75rem] text-foreground/80">
            {t('plot.storyboard.povLabel', { name: plan.pov.name })}
          </p>
        ) : null}
        {plan && plan.threads.length > 0 ? (
          <ul className="flex flex-col gap-0.5 text-[0.75rem] text-foreground/80">
            {plan.threads.map((thread) => (
              <li key={thread.id}>
                <ThreadMark thread={thread} />
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mt-auto pt-1 text-[0.75rem] text-muted-foreground tabular-nums">
          {t('plot.storyboard.words', { count: scene.wordCount })}
        </p>
      </article>
    </li>
  );
});

function LaneRow({
  lane,
  showPart,
  plans,
  filter,
  indicator,
  draggedId,
  actions,
}: {
  lane: Lane;
  showPart: boolean;
  plans: Map<string, ScenePlan>;
  filter: StoryboardFilter;
  indicator: Indicator | null;
  draggedId: string | null;
  actions: CardActions;
}) {
  const { t } = useTranslation();
  const title = lane.chapter.title || t('structure.untitled.chapter');
  const { setNodeRef } = useDroppable({ id: `${LANE_PREFIX}${lane.chapter.id}` });
  const atEnd = indicator?.side === 'end' && indicator.overId === lane.chapter.id;

  return (
    <section
      aria-label={t('plot.storyboard.chapterLabel', { title })}
      className="flex flex-col gap-2"
    >
      {showPart && lane.part ? (
        <p className="pt-4 text-[0.6875rem] font-semibold tracking-[0.14em] text-primary uppercase">
          {lane.part.title || t('structure.untitled.part')}
        </p>
      ) : null}
      <div
        ref={setNodeRef}
        className="grid grid-cols-[11rem_1fr] gap-6 border-t border-foreground/70 pt-3"
      >
        <div className="flex flex-col gap-1">
          <h2 className="font-serif text-[1.0625rem] leading-snug font-semibold break-words text-foreground">
            {title}
          </h2>
          {lane.chapter.summary ? (
            <p className="line-clamp-3 text-[0.75rem] break-words text-muted-foreground">
              {lane.chapter.summary}
            </p>
          ) : null}
        </div>
        {lane.scenes.length === 0 ? (
          <p
            className={cn(
              'self-start rounded-sm py-2 text-[0.8125rem] text-muted-foreground',
              atEnd && 'outline-2 outline-offset-4 outline-primary outline-dashed',
            )}
          >
            {lane.chapter.wordCount > 0
              ? t('plot.storyboard.chapterText', { count: lane.chapter.wordCount })
              : t('plot.storyboard.noScenes')}
          </p>
        ) : (
          <ol
            aria-label={title}
            className={cn(
              'flex flex-wrap gap-4 pb-2',
              atEnd && 'outline-2 outline-offset-4 outline-primary outline-dashed',
            )}
          >
            {lane.scenes.map((scene) => (
              <SceneCard
                key={scene.id}
                scene={scene}
                plan={plans.get(scene.id)}
                dimmed={!matches(plans.get(scene.id), filter)}
                indicator={
                  indicator?.overId === scene.id && indicator.side !== 'end' ? indicator.side : null
                }
                dragging={draggedId === scene.id}
                actions={actions}
              />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

function useMoveScene(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, to }: { id: string; to: Placement }) =>
      commands.manuscriptMoveNode(projectId, id, to.parentId, to.index),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.outlines(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.plot(projectId) }),
      ]),
  });
}

function Board({
  projectId,
  bookId,
  filter,
}: {
  projectId: string;
  bookId: string;
  filter: StoryboardFilter;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const outline = useOutline(projectId, bookId);
  const plans = useBookPlans(projectId, bookId);
  const moveScene = useMoveScene(projectId);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [indicator, setIndicator] = useState<Indicator | null>(null);
  const focusAfter = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const nodes = outline.data?.nodes;
  const lanes = useMemo(() => (nodes ? lanesOf(nodes) : []), [nodes]);
  const byNode = new Map((plans.data ?? []).map((plan) => [plan.nodeId, plan]));

  useEffect(() => {
    const id = focusAfter.current;
    if (!id || !nodes?.some((node) => node.id === id)) return;
    focusAfter.current = null;
    rootRef.current
      ?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(id)}"] [data-card-main]`)
      ?.focus();
  }, [nodes]);

  // As ações só mudam quando a estrutura muda: os cartões memorizados são
  // refeitos quando a cena, o planejamento ou o filtro mudam.
  const untitled = t('structure.untitled.chapter');
  const mutateMove = moveScene.mutate;
  const actions = useMemo<CardActions>(
    () => ({
      lanes,
      open: (scene) => {
        void navigate({
          to: '/projects/$projectId/books/$bookId/write/$nodeId',
          params: { projectId, bookId, nodeId: scene.id },
        });
      },
      move: (scene, to) => {
        const target =
          to.index === Number.MAX_SAFE_INTEGER ? endOf(lanes, to.parentId, scene.id) : to;
        if (isSamePlace(lanes, scene.id, target)) return;
        focusAfter.current = scene.id;
        mutateMove({ id: scene.id, to: target });
      },
      chapters: lanes.map((lane) => ({
        id: lane.chapter.id,
        title: lane.chapter.title || untitled,
      })),
    }),
    [projectId, bookId, lanes, untitled, navigate, mutateMove],
  );

  if (outline.isError || plans.isError) {
    return (
      <ErrorState
        error={outline.error ?? plans.error}
        title={t('plot.storyboard.loadError')}
        onRetry={() => {
          void outline.refetch();
          void plans.refetch();
        }}
      />
    );
  }
  if (!outline.data || !plans.data) {
    return <LoadingState label={t('plot.storyboard.loading')} />;
  }
  if (lanes.length === 0) {
    return (
      <p className="font-serif text-muted-foreground italic">{t('plot.storyboard.emptyBook')}</p>
    );
  }

  const resolve = (event: DragMoveEvent | DragEndEvent) => {
    const overId = event.over ? String(event.over.id) : null;
    const id = String(event.active.id);
    if (overId === null) return null;
    if (overId.startsWith(LANE_PREFIX)) {
      const chapterId = overId.slice(LANE_PREFIX.length);
      const to = endOf(lanes, chapterId, id);
      if (isSamePlace(lanes, id, to)) return null;
      return { indicator: { overId: chapterId, side: 'end' as const }, to };
    }
    const side = sideOf(event);
    if (!side) return null;
    const to = besideTarget(lanes, id, overId, side);
    if (!to || isSamePlace(lanes, id, to)) return null;
    return { indicator: { overId, side }, to };
  };
  const dragged = nodes?.find((node) => node.id === draggedId);

  return (
    <div ref={rootRef} className="flex flex-col gap-6">
      {moveScene.isError ? (
        <ErrorState error={moveScene.error} title={t('plot.storyboard.moveError')} />
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={(event) => {
          setDraggedId(String(event.active.id));
        }}
        onDragMove={(event) => {
          setIndicator(resolve(event)?.indicator ?? null);
        }}
        onDragCancel={() => {
          setDraggedId(null);
          setIndicator(null);
        }}
        onDragEnd={(event) => {
          const drop = resolve(event);
          const scene = nodes?.find((node) => node.id === event.active.id);
          setDraggedId(null);
          setIndicator(null);
          if (drop && scene) actions.move(scene, drop.to);
        }}
      >
        {lanes.map((lane, index) => (
          <LaneRow
            key={lane.chapter.id}
            lane={lane}
            showPart={lane.part !== null && lane.part.id !== lanes[index - 1]?.part?.id}
            plans={byNode}
            filter={filter}
            indicator={indicator}
            draggedId={draggedId}
            actions={actions}
          />
        ))}
        <DragOverlay dropAnimation={null}>
          {dragged ? (
            <div className="w-60 rounded-sm border border-border bg-popover px-3 py-2 font-serif text-popover-foreground shadow-md">
              {dragged.title || t('structure.untitled.scene')}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      <p className="text-[0.8125rem] text-muted-foreground">{t('plot.storyboard.shortcuts')}</p>
    </div>
  );
}

/**
 * Storyboard: o livro como faixas de capítulos, com as cenas lado a lado em
 * fichas de papel. Mover uma cena aqui move a cena no manuscrito.
 */
export function StoryboardPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId/plot/storyboard' });
  const { book: bookParam } = useSearch({ from: '/projects/$projectId/plot/storyboard' });
  const navigate = useNavigate({ from: '/projects/$projectId/plot/storyboard' });
  const books = useBooks(projectId);
  const threads = useThreads(projectId);
  const [filter, setFilter] = useState<StoryboardFilter>({ threadId: '', status: '', povId: '' });

  const live = books.data ?? [];
  const bookId = live.some((book) => book.id === bookParam) ? bookParam : live[0]?.id;
  const plans = useBookPlans(projectId, bookId ?? '');
  const povs = new Map(
    (bookId ? (plans.data ?? []) : []).flatMap((plan) =>
      plan.pov ? [[plan.pov.id, plan.pov]] : [],
    ),
  );

  return (
    <div className="flex h-full flex-col">
      <PlotNav projectId={projectId} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-8 px-8 pt-6 pb-16">
          {books.isError ? (
            <ErrorState error={books.error} title={t('plot.storyboard.loadError')} />
          ) : !books.data ? (
            <LoadingState label={t('plot.storyboard.loading')} />
          ) : bookId === undefined ? (
            <p className="font-serif text-muted-foreground italic">
              {t('plot.storyboard.noBooks')}
            </p>
          ) : (
            <>
              <div
                role="group"
                aria-label={t('plot.storyboard.filtersLabel')}
                className="flex flex-wrap items-baseline gap-x-8 gap-y-2 border-b border-border pb-3 text-[0.8125rem]"
              >
                <label className="flex items-baseline gap-2">
                  <span className="text-muted-foreground">{t('plot.storyboard.book')}</span>
                  <select
                    className={cn(quietSelect, 'mx-0 w-auto font-serif')}
                    value={bookId}
                    onChange={(event) => {
                      void navigate({ search: { book: event.target.value } });
                    }}
                  >
                    {live.map((book) => (
                      <option key={book.id} value={book.id}>
                        {book.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-baseline gap-2">
                  <span className="text-muted-foreground">{t('plot.storyboard.thread')}</span>
                  <select
                    className={cn(quietSelect, 'mx-0 w-auto')}
                    value={filter.threadId}
                    onChange={(event) => {
                      setFilter({ ...filter, threadId: event.target.value });
                    }}
                  >
                    <option value="">{t('plot.storyboard.allThreads')}</option>
                    {(threads.data ?? []).map((thread) => (
                      <option key={thread.id} value={thread.id}>
                        {thread.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-baseline gap-2">
                  <span className="text-muted-foreground">{t('plot.storyboard.status')}</span>
                  <select
                    className={cn(quietSelect, 'mx-0 w-auto')}
                    value={filter.status}
                    onChange={(event) => {
                      setFilter({
                        ...filter,
                        status: event.target.value as StoryboardFilter['status'],
                      });
                    }}
                  >
                    <option value="">{t('plot.storyboard.allStatuses')}</option>
                    {PLAN_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {t(`plot.planStatuses.${status}`)}
                      </option>
                    ))}
                    <option value="none">{t('plot.noPlanStatus')}</option>
                  </select>
                </label>
                <label className="flex items-baseline gap-2">
                  <span className="text-muted-foreground">{t('plot.storyboard.pov')}</span>
                  <select
                    className={cn(quietSelect, 'mx-0 w-auto')}
                    value={filter.povId}
                    onChange={(event) => {
                      setFilter({ ...filter, povId: event.target.value });
                    }}
                  >
                    <option value="">{t('plot.storyboard.allPovs')}</option>
                    {[...povs.values()].map((pov) => (
                      <option key={pov.id} value={pov.id}>
                        {pov.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <Board key={bookId} projectId={projectId} bookId={bookId} filter={filter} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
