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
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { EllipsisVertical, GripVertical, Plus, Trash2 } from 'lucide-react';
import { memo, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useBooks } from '@/modules/manuscript';
import { NameDialog } from '@/modules/sheets/NameDialog';
import {
  commands,
  type Board,
  type BoardColumn,
  type BoardStarter,
  type CardPlace,
  type PlotCard,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Field, Select } from '@/shared/ui/field';
import { quietControl, quietSelect } from '@/shared/ui/quiet-controls';
import { RadioCard, RadioCards } from '@/shared/ui/radio-cards';
import { ErrorState, LoadingState } from '@/shared/ui/states';
import { UndoNotice } from '@/shared/ui/undo-notice';

import {
  besideCard,
  cellKey,
  cellsOf,
  endOfCell,
  isSameCardPlace,
  stepColumn,
  stepInCell,
} from './boards';
import { CardPanel } from './CardPanel';
import { PlotNav } from './PlotNav';
import { useBoard, useBoardMutation, useBoards, usePlotMutation, useThreads } from './queries';
import { ThreadMark } from './ThreadMark';

const STARTERS: BoardStarter[] = ['blank', 'threeActs', 'fourParts', 'chapters'];
const CELL_PREFIX = 'casa:';

const versal = 'text-[0.6875rem] font-semibold tracking-[0.12em] uppercase';

/** Prefere o cartão sob o ponteiro; só sem cartão vale a casa (fim dela). */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const cards = hits.filter((hit) => !String(hit.id).startsWith(CELL_PREFIX));
  return cards.length > 0 ? cards : hits;
};

/** Metade de cima ou de baixo do cartão, pelo ponteiro. */
function sideOf(event: DragMoveEvent | DragEndEvent): 'before' | 'after' | null {
  const over = event.over?.rect;
  const start = event.activatorEvent;
  if (!over || !(start instanceof MouseEvent)) return null;
  const pointer = start.clientY + event.delta.y;
  return pointer < over.top + over.height / 2 ? 'before' : 'after';
}

interface Row {
  laneId: string | null;
  label: string;
}

interface Indicator {
  overId: string;
  side: 'before' | 'after' | 'end';
}

interface CardActions {
  board: Board;
  rows: Row[];
  columnName: (id: string) => string;
  open: (card: PlotCard) => void;
  move: (card: PlotCard, to: CardPlace) => void;
}

const CardItem = memo(function CardItem({
  card,
  selected,
  indicator,
  dragging,
  actions,
}: {
  card: PlotCard;
  selected: boolean;
  indicator: 'before' | 'after' | null;
  dragging: boolean;
  actions: CardActions;
}) {
  const { t } = useTranslation();
  const { setNodeRef: setDropRef } = useDroppable({ id: card.id });
  const { setNodeRef: setHandleRef, listeners } = useDraggable({ id: card.id });
  const { board, rows } = actions;
  const targets = {
    up: stepInCell(board, card.id, -1),
    down: stepInCell(board, card.id, 1),
    left: stepColumn(board, card.id, -1),
    right: stepColumn(board, card.id, 1),
  };
  const lane = rows.find((row) => row.laneId === card.laneId)?.label ?? '';
  const place = t('plot.boards.cardPlace', { column: actions.columnName(card.columnId), lane });

  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const to = {
      ArrowUp: targets.up,
      ArrowDown: targets.down,
      ArrowLeft: targets.left,
      ArrowRight: targets.right,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (to) actions.move(card, to);
  };
  const moveItem = (to: CardPlace | null, label: string) => (
    <DropdownMenuItem
      disabled={!to}
      onSelect={() => {
        if (to) actions.move(card, to);
      }}
    >
      {label}
    </DropdownMenuItem>
  );

  return (
    <li ref={setDropRef} data-card-id={card.id} onKeyDown={onKeyDown} className="relative">
      {indicator ? (
        <span
          aria-hidden="true"
          data-drop-indicator={indicator}
          className={cn(
            'pointer-events-none absolute inset-x-0 h-0.5 bg-primary',
            indicator === 'before' ? '-top-1.5' : '-bottom-1.5',
          )}
        />
      ) : null}
      <article
        aria-label={card.title}
        className={cn(
          'group relative flex flex-col gap-1 rounded-sm border bg-card px-2.5 pt-1.5 pb-2 text-card-foreground',
          selected
            ? 'border-foreground/50 before:absolute before:inset-y-1.5 before:-left-px before:w-0.5 before:bg-primary'
            : 'border-border hover:border-foreground/30',
          dragging && 'opacity-40',
        )}
      >
        <div className="flex items-center gap-1">
          <span className={cn(versal, 'min-w-0 flex-1 text-[0.625rem] text-muted-foreground')}>
            {t(`plot.boards.kinds.${card.kind}`)}
            {card.status ? ` · ${t(`plot.planStatuses.${card.status}`)}` : ''}
          </span>
          <button
            type="button"
            ref={setHandleRef}
            {...listeners}
            tabIndex={-1}
            aria-label={t('plot.boards.drag', { title: card.title })}
            className="flex size-5 cursor-grab touch-none items-center justify-center rounded-sm text-muted-foreground opacity-40 outline-none group-focus-within:opacity-100 group-hover:opacity-100 active:cursor-grabbing"
          >
            <GripVertical aria-hidden="true" className="size-3.5" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-5 text-muted-foreground"
                aria-label={t('plot.boards.cardActions', { title: card.title })}
              >
                <EllipsisVertical aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-80 overflow-y-auto">
              {moveItem(targets.up, t('plot.boards.moveUp'))}
              {moveItem(targets.down, t('plot.boards.moveDown'))}
              {moveItem(targets.left, t('plot.boards.moveLeft'))}
              {moveItem(targets.right, t('plot.boards.moveRight'))}
              {rows.length > 1 ? (
                <>
                  <DropdownMenuSeparator />
                  <p className={cn(versal, 'px-2 pt-1 pb-0.5 text-muted-foreground')}>
                    {t('plot.boards.moveToLane')}
                  </p>
                  {rows
                    .filter((row) => row.laneId !== card.laneId)
                    .map((row) => (
                      <DropdownMenuItem
                        key={row.laneId ?? ''}
                        onSelect={() => {
                          actions.move(card, endOfCell(board, card.columnId, row.laneId, card.id));
                        }}
                      >
                        {row.label}
                      </DropdownMenuItem>
                    ))}
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <button
          type="button"
          data-card-main
          {...(selected ? { 'aria-current': 'true' as const } : {})}
          onClick={() => {
            actions.open(card);
          }}
          className="rounded-sm text-left font-serif text-[0.875rem] leading-snug break-words text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {card.title}
          <span className="sr-only">, {place}</span>
        </button>
        {card.scene ? (
          <p className="text-[0.6875rem] break-words text-muted-foreground">
            {t('plot.boards.card.scene')}: {card.scene.title}
          </p>
        ) : null}
        {card.threads.length > 0 ? (
          <ul className="flex flex-col text-[0.6875rem] text-foreground/80">
            {card.threads.map((thread) => (
              <li key={thread.id}>
                <ThreadMark thread={thread} />
              </li>
            ))}
          </ul>
        ) : null}
      </article>
    </li>
  );
});

function Cell({
  column,
  row,
  cards,
  selectedId,
  indicator,
  draggedId,
  actions,
  onAdd,
}: {
  column: BoardColumn;
  row: Row;
  cards: PlotCard[];
  selectedId: string | undefined;
  indicator: Indicator | null;
  draggedId: string | null;
  actions: CardActions;
  onAdd: (column: BoardColumn, row: Row) => void;
}) {
  const { t } = useTranslation();
  const key = cellKey(column.id, row.laneId);
  const { setNodeRef } = useDroppable({ id: `${CELL_PREFIX}${key}` });
  const atEnd = indicator?.side === 'end' && indicator.overId === key;
  return (
    <div
      ref={setNodeRef}
      role="gridcell"
      className={cn(
        'flex min-h-20 flex-col gap-2 border-t border-l border-border/70 p-2',
        atEnd && 'bg-accent/60',
      )}
    >
      {cards.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {cards.map((card) => (
            <CardItem
              key={card.id}
              card={card}
              selected={card.id === selectedId}
              indicator={
                indicator?.overId === card.id && indicator.side !== 'end' ? indicator.side : null
              }
              dragging={draggedId === card.id}
              actions={actions}
            />
          ))}
        </ol>
      ) : null}
      <button
        type="button"
        aria-label={t('plot.boards.newCard', { column: column.name, lane: row.label })}
        onClick={() => {
          onAdd(column, row);
        }}
        className="flex h-6 items-center justify-center self-start rounded-sm px-1 text-muted-foreground opacity-50 outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  );
}

function DeleteColumnDialog({
  board,
  column,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  board: Board;
  column: BoardColumn | null;
  pending: boolean;
  error: unknown;
  onConfirm: (moveTo: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const others = board.columns.filter((candidate) => candidate.id !== column?.id);
  const [moveTo, setMoveTo] = useState('');
  const target = moveTo !== '' ? moveTo : (others[0]?.id ?? '');
  return (
    <Dialog
      open={column !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {column ? (
        <DialogContent
          title={t('plot.boards.deleteColumnTitle', { name: column.name })}
          description={t('plot.boards.deleteColumnHint')}
        >
          <Field label={t('plot.boards.moveCardsTo')}>
            {(control) => (
              <Select
                {...control}
                value={target}
                onChange={(event) => {
                  setMoveTo(event.target.value);
                }}
              >
                {others.map((other) => (
                  <option key={other.id} value={other.id}>
                    {other.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {error ? <ErrorState error={error} title={t('plot.boards.saveError')} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">{t('states.cancel')}</Button>
            </DialogClose>
            <Button
              disabled={pending || target === ''}
              onClick={() => {
                onConfirm(target);
              }}
            >
              {t('plot.boards.deleteColumnConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function BoardView({
  projectId,
  board,
  selectedCard,
  onSelectCard,
  onDeleted,
}: {
  projectId: string;
  board: Board;
  selectedCard: string | undefined;
  onSelectCard: (id: string | undefined) => void;
  onDeleted: (board: Board) => void;
}) {
  const { t } = useTranslation();
  const threads = useThreads(projectId).data ?? [];
  const laneSelect = useId();
  const [draft, setDraft] = useState({ name: board.name, description: board.description });
  const [picked, setPicked] = useState('');
  const [newColumn, setNewColumn] = useState(false);
  const [renaming, setRenaming] = useState<BoardColumn | null>(null);
  const [removing, setRemoving] = useState<BoardColumn | null>(null);
  const [adding, setAdding] = useState<{ column: BoardColumn; row: Row } | null>(null);
  const [deletedCard, setDeletedCard] = useState<PlotCard | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [indicator, setIndicator] = useState<Indicator | null>(null);
  const focusAfter = useRef<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const id = board.id;
  const update = useBoardMutation(projectId, id, (fields: { name: string; description: string }) =>
    commands.boardUpdate(projectId, id, fields),
  );
  const addColumn = useBoardMutation(projectId, id, (name: string) =>
    commands.boardColumnAdd(projectId, id, name),
  );
  const renameColumn = useBoardMutation(projectId, id, (input: { id: string; name: string }) =>
    commands.boardColumnRename(projectId, input.id, input.name),
  );
  const moveColumn = useBoardMutation(projectId, id, (input: { id: string; index: number }) =>
    commands.boardColumnMove(projectId, input.id, input.index),
  );
  const deleteColumn = useBoardMutation(projectId, id, (input: { id: string; moveTo: string }) =>
    commands.boardColumnDelete(projectId, input.id, input.moveTo),
  );
  const addLane = useBoardMutation(projectId, id, (threadId: string) =>
    commands.boardLaneAdd(projectId, id, threadId),
  );
  const moveLane = useBoardMutation(projectId, id, (input: { id: string; index: number }) =>
    commands.boardLaneMove(projectId, input.id, input.index),
  );
  const removeLane = useBoardMutation(projectId, id, (laneId: string) =>
    commands.boardLaneRemove(projectId, laneId),
  );
  const moveCard = useBoardMutation(projectId, id, (input: { id: string; place: CardPlace }) =>
    commands.plotCardMove(projectId, input.id, input.place),
  );
  const createCard = usePlotMutation(
    projectId,
    (input: { columnId: string; laneId: string | null; title: string }) =>
      commands.plotCardCreate(projectId, id, input.columnId, input.laneId, {
        title: input.title,
        summary: '',
        kind: 'scene',
        status: null,
      }),
  );
  const restoreCard = usePlotMutation(projectId, (cardId: string) =>
    commands.plotCardRestore(projectId, cardId),
  );
  const remove = usePlotMutation(projectId, () => commands.boardDelete(projectId, id));

  const columns = useMemo(
    () => [...board.columns].sort((a, b) => a.position - b.position),
    [board.columns],
  );
  const lanes = useMemo(
    () => [...board.lanes].sort((a, b) => a.position - b.position),
    [board.lanes],
  );
  const noLane = t('plot.boards.noLane');
  const rows: Row[] = useMemo(
    () => [
      { laneId: null, label: noLane },
      ...lanes.map((lane) => ({ laneId: lane.id, label: lane.thread.name })),
    ],
    [lanes, noLane],
  );
  const cells = useMemo(() => cellsOf(board), [board]);
  const freeThreads = threads.filter(
    (thread) => !lanes.some((lane) => lane.thread.id === thread.id),
  );

  useEffect(() => {
    const cardId = focusAfter.current;
    if (!cardId) return;
    focusAfter.current = null;
    gridRef.current
      ?.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(cardId)}"] [data-card-main]`)
      ?.focus();
  }, [board]);

  const mutateMove = moveCard.mutate;
  const actions = useMemo<CardActions>(
    () => ({
      board,
      rows,
      columnName: (columnId) => columns.find((column) => column.id === columnId)?.name ?? '',
      open: (card) => {
        onSelectCard(card.id);
      },
      move: (card, to) => {
        if (isSameCardPlace(board, card.id, to)) return;
        focusAfter.current = card.id;
        mutateMove({ id: card.id, place: to });
      },
    }),
    [board, rows, columns, onSelectCard, mutateMove],
  );

  const resolve = (event: DragMoveEvent | DragEndEvent) => {
    const overId = event.over ? String(event.over.id) : null;
    const cardId = String(event.active.id);
    if (overId === null) return null;
    if (overId.startsWith(CELL_PREFIX)) {
      const key = overId.slice(CELL_PREFIX.length);
      const [columnId = '', lane = ''] = key.split('|');
      const to = endOfCell(board, columnId, lane === '' ? null : lane, cardId);
      if (isSameCardPlace(board, cardId, to)) return null;
      return { indicator: { overId: key, side: 'end' as const }, to };
    }
    const side = sideOf(event);
    if (!side) return null;
    const to = besideCard(board, cardId, overId, side);
    if (!to || isSameCardPlace(board, cardId, to)) return null;
    return { indicator: { overId, side }, to };
  };

  const selected = board.cards.find((card) => card.id === selectedCard);
  const saveHeader = () => {
    const name = draft.name.trim();
    if (name === '') {
      setDraft({ ...draft, name: board.name });
      return;
    }
    if (name !== board.name || draft.description.trim() !== board.description) {
      update.mutate({ name, description: draft.description.trim() });
    }
  };
  const error =
    update.error ??
    addColumn.error ??
    moveColumn.error ??
    addLane.error ??
    moveLane.error ??
    removeLane.error ??
    moveCard.error ??
    restoreCard.error ??
    remove.error;
  const dragged = board.cards.find((card) => card.id === draggedId);

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto px-8 pt-6 pb-12">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="flex max-w-2xl min-w-56 flex-1 flex-col gap-1">
            <input
              aria-label={t('plot.boards.name')}
              className={cn(
                quietControl,
                'py-0 font-serif text-[1.5rem] leading-tight font-semibold tracking-[-0.01em]',
              )}
              value={draft.name}
              maxLength={120}
              onChange={(event) => {
                setDraft({ ...draft, name: event.target.value });
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
              onBlur={saveHeader}
            />
            <input
              aria-label={t('plot.boards.description')}
              placeholder={t('plot.boards.descriptionPlaceholder')}
              className={cn(quietControl, 'text-[0.875rem] text-muted-foreground')}
              value={draft.description}
              maxLength={2000}
              onChange={(event) => {
                setDraft({ ...draft, description: event.target.value });
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
              onBlur={saveHeader}
            />
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate(undefined, {
                onSuccess: () => {
                  onDeleted(board);
                },
              });
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('plot.boards.delete')}
          </Button>
        </header>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border pb-3 text-[0.8125rem]">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              addColumn.reset();
              setNewColumn(true);
            }}
          >
            <Plus aria-hidden="true" />
            {t('plot.boards.newColumn')}
          </Button>
          {freeThreads.length > 0 ? (
            <form
              className="flex items-baseline gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!picked) return;
                addLane.mutate(picked, {
                  onSuccess: () => {
                    setPicked('');
                  },
                });
              }}
            >
              <label htmlFor={laneSelect} className="text-muted-foreground">
                {t('plot.boards.addLane')}
              </label>
              <select
                id={laneSelect}
                className={cn(quietSelect, 'mx-0 w-auto')}
                value={picked}
                onChange={(event) => {
                  setPicked(event.target.value);
                }}
              >
                <option value="">—</option>
                {freeThreads.map((thread) => (
                  <option key={thread.id} value={thread.id}>
                    {thread.name}
                  </option>
                ))}
              </select>
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                disabled={!picked || addLane.isPending}
              >
                {t('plot.boards.addLaneAction')}
              </Button>
            </form>
          ) : threads.length === 0 ? (
            <p className="text-muted-foreground">{t('plot.boards.noThreadsForLanes')}</p>
          ) : null}
        </div>

        {deletedCard ? (
          <UndoNotice
            message={t('plot.boards.card.deleted', { title: deletedCard.title })}
            undoLabel={t('plot.boards.undo')}
            onUndo={() => {
              restoreCard.mutate(deletedCard.id, {
                onSuccess: () => {
                  setDeletedCard(null);
                },
              });
            }}
            onDismiss={() => {
              setDeletedCard(null);
            }}
          />
        ) : null}
        {error ? <ErrorState error={error} title={t('plot.boards.saveError')} /> : null}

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
            const card = board.cards.find((candidate) => candidate.id === event.active.id);
            setDraggedId(null);
            setIndicator(null);
            if (drop && card) actions.move(card, drop.to);
          }}
        >
          {/* Só a grade rola para o lado; o nome das faixas fica preso à esquerda. */}
          <div className="max-w-full scroll-pl-(--lane-column) overflow-x-auto pb-1 [--card-column:13.5rem] [--lane-column:7.5rem] xl:[--card-column:15rem] xl:[--lane-column:10rem]">
            <div
              ref={gridRef}
              role="grid"
              aria-label={t('plot.boards.gridLabel', { name: board.name })}
              className="grid w-max border-r border-b border-border/70"
              style={{
                gridTemplateColumns: `var(--lane-column) repeat(${String(columns.length)}, var(--card-column))`,
              }}
            >
              <div role="row" className="contents">
                <div
                  role="columnheader"
                  className="sticky left-0 z-10 border-t border-l border-border/70 bg-background"
                />
                {columns.map((column, index) => (
                  <div
                    key={column.id}
                    role="columnheader"
                    className="flex items-center gap-1 border-t border-l border-border/70 bg-muted/40 px-2.5 py-1.5"
                  >
                    <span className={cn(versal, 'min-w-0 flex-1 break-words text-foreground')}>
                      {column.name}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-6 text-muted-foreground"
                          aria-label={t('plot.boards.columnActions', { name: column.name })}
                        >
                          <EllipsisVertical aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem
                          onSelect={() => {
                            renameColumn.reset();
                            setRenaming(column);
                          }}
                        >
                          {t('plot.boards.renameColumn')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={index === 0}
                          onSelect={() => {
                            moveColumn.mutate({ id: column.id, index: index - 1 });
                          }}
                        >
                          {t('plot.boards.moveColumnLeft')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={index === columns.length - 1}
                          onSelect={() => {
                            moveColumn.mutate({ id: column.id, index: index + 1 });
                          }}
                        >
                          {t('plot.boards.moveColumnRight')}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          disabled={columns.length < 2}
                          onSelect={() => {
                            deleteColumn.reset();
                            setRemoving(column);
                          }}
                        >
                          {t('plot.boards.deleteColumn')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ))}
              </div>
              {rows.map((row, rowIndex) => {
                const lane = lanes.find((candidate) => candidate.id === row.laneId);
                return (
                  <div key={row.laneId ?? ''} role="row" className="contents">
                    <div
                      role="rowheader"
                      className="sticky left-0 z-10 flex items-start gap-1 border-t border-l border-border/70 bg-background px-2.5 py-2 text-[0.8125rem]"
                    >
                      <span className="min-w-0 flex-1 pt-0.5">
                        {lane ? (
                          <ThreadMark thread={lane.thread} className="text-foreground" />
                        ) : (
                          <span className="text-muted-foreground italic">{row.label}</span>
                        )}
                      </span>
                      {lane ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-6 text-muted-foreground"
                              aria-label={t('plot.boards.laneActions', { name: lane.thread.name })}
                            >
                              <EllipsisVertical aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem
                              disabled={rowIndex === 1}
                              onSelect={() => {
                                moveLane.mutate({ id: lane.id, index: rowIndex - 2 });
                              }}
                            >
                              {t('plot.boards.moveLaneUp')}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={rowIndex === rows.length - 1}
                              onSelect={() => {
                                moveLane.mutate({ id: lane.id, index: rowIndex });
                              }}
                            >
                              {t('plot.boards.moveLaneDown')}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() => {
                                removeLane.mutate(lane.id);
                              }}
                            >
                              {t('plot.boards.removeLane')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>
                    {columns.map((column) => (
                      <Cell
                        key={column.id}
                        column={column}
                        row={row}
                        cards={cells.get(cellKey(column.id, row.laneId)) ?? []}
                        selectedId={selectedCard}
                        indicator={indicator}
                        draggedId={draggedId}
                        actions={actions}
                        onAdd={(target, targetRow) => {
                          createCard.reset();
                          setAdding({ column: target, row: targetRow });
                        }}
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
          <DragOverlay dropAnimation={null}>
            {dragged ? (
              <div className="w-56 rounded-sm border border-border bg-popover px-2.5 py-1.5 font-serif text-[0.875rem] text-popover-foreground shadow-md">
                {dragged.title}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
        <p className="text-[0.8125rem] text-muted-foreground">{t('plot.boards.shortcuts')}</p>
      </div>

      {selected ? (
        <CardPanel
          key={selected.id}
          projectId={projectId}
          card={selected}
          place={t('plot.boards.cardPlace', {
            column: columns.find((column) => column.id === selected.columnId)?.name ?? '',
            lane: rows.find((row) => row.laneId === selected.laneId)?.label ?? '',
          })}
          onClose={() => {
            onSelectCard(undefined);
          }}
          onDeleted={(card) => {
            setDeletedCard(card);
            onSelectCard(undefined);
          }}
        />
      ) : null}

      <NameDialog
        open={newColumn}
        title={t('plot.boards.newColumnTitle')}
        label={t('plot.boards.columnName')}
        submitLabel={t('plot.boards.addColumn')}
        pendingLabel={t('plot.boards.saving')}
        pending={addColumn.isPending}
        error={addColumn.error}
        errorTitle={t('plot.boards.saveError')}
        onSubmit={(name) => {
          addColumn.mutate(name, {
            onSuccess: () => {
              setNewColumn(false);
            },
          });
        }}
        onClose={() => {
          setNewColumn(false);
        }}
      />
      <NameDialog
        open={renaming !== null}
        title={t('plot.boards.renameColumnTitle')}
        label={t('plot.boards.columnName')}
        initial={renaming?.name ?? ''}
        submitLabel={t('plot.boards.save')}
        pendingLabel={t('plot.boards.saving')}
        pending={renameColumn.isPending}
        error={renameColumn.error}
        errorTitle={t('plot.boards.saveError')}
        onSubmit={(name) => {
          if (!renaming) return;
          renameColumn.mutate(
            { id: renaming.id, name },
            {
              onSuccess: () => {
                setRenaming(null);
              },
            },
          );
        }}
        onClose={() => {
          setRenaming(null);
        }}
      />
      <NameDialog
        open={adding !== null}
        title={t('plot.boards.newCardTitle')}
        {...(adding
          ? {
              description: t('plot.boards.cardPlace', {
                column: adding.column.name,
                lane: adding.row.label,
              }),
            }
          : {})}
        label={t('plot.boards.cardTitle')}
        submitLabel={t('plot.boards.createCard')}
        pendingLabel={t('plot.boards.saving')}
        pending={createCard.isPending}
        error={createCard.error}
        errorTitle={t('plot.boards.saveError')}
        onSubmit={(title) => {
          if (!adding) return;
          createCard.mutate(
            { columnId: adding.column.id, laneId: adding.row.laneId, title },
            {
              onSuccess: (card) => {
                setAdding(null);
                onSelectCard(card.id);
              },
            },
          );
        }}
        onClose={() => {
          setAdding(null);
        }}
      />
      <DeleteColumnDialog
        board={board}
        column={removing}
        pending={deleteColumn.isPending}
        error={deleteColumn.error}
        onConfirm={(moveTo) => {
          if (!removing) return;
          deleteColumn.mutate(
            { id: removing.id, moveTo },
            {
              onSuccess: () => {
                setRemoving(null);
              },
            },
          );
        }}
        onClose={() => {
          setRemoving(null);
        }}
      />
    </div>
  );
}

function SelectedBoard({
  projectId,
  boardId,
  cardId,
  onSelectCard,
  onDeleted,
}: {
  projectId: string;
  boardId: string;
  cardId: string | undefined;
  onSelectCard: (id: string | undefined) => void;
  onDeleted: (board: Board) => void;
}) {
  const { t } = useTranslation();
  const board = useBoard(projectId, boardId);
  if (board.isError) {
    return (
      <div className="p-8">
        <ErrorState
          error={board.error}
          title={t('plot.boards.loadError')}
          onRetry={() => {
            void board.refetch();
          }}
        />
      </div>
    );
  }
  if (!board.data) return <LoadingState className="p-8" label={t('plot.boards.loading')} />;
  return (
    <BoardView
      key={board.data.id}
      projectId={projectId}
      board={board.data}
      selectedCard={cardId}
      onSelectCard={onSelectCard}
      onDeleted={onDeleted}
    />
  );
}

/**
 * Quadros de enredo: a lista de quadros numa coluna estreita e o quadro
 * escolhido em grade (colunas do autor × faixas das linhas), com o cartão
 * aberto ao lado.
 */
export function BoardsPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId/plot/boards' });
  const search = useSearch({ from: '/projects/$projectId/plot/boards' });
  const navigate = useNavigate({ from: '/projects/$projectId/plot/boards' });
  const boards = useBoards(projectId);
  const books = useBooks(projectId).data ?? [];
  const [creating, setCreating] = useState(false);
  const [starter, setStarter] = useState<BoardStarter>('threeActs');
  const [bookId, setBookId] = useState('');
  const [deleted, setDeleted] = useState<Board | null>(null);
  const create = usePlotMutation(projectId, (name: string) =>
    commands.boardCreate(projectId, {
      name,
      description: '',
      starter,
      bookId: starter === 'chapters' ? bookId || (books[0]?.id ?? null) : null,
    }),
  );
  const restore = usePlotMutation(projectId, (id: string) => commands.boardRestore(projectId, id));
  const selectedId = boards.data?.some((board) => board.id === search.board)
    ? search.board
    : boards.data?.[0]?.id;
  const selectBoard = (id: string | undefined) => {
    void navigate({ search: id === undefined ? {} : { board: id } });
  };
  const selectCard = useMemo(
    () => (card: string | undefined) => {
      void navigate({
        search: (previous) => ({
          ...(previous.board === undefined ? {} : { board: previous.board }),
          ...(card === undefined ? {} : { card }),
        }),
      });
    },
    [navigate],
  );

  return (
    <div className="flex h-full flex-col">
      <PlotNav projectId={projectId} />
      {boards.isError ? (
        <div className="p-10">
          <ErrorState
            error={boards.error}
            title={t('plot.boards.loadError')}
            onRetry={() => {
              void boards.refetch();
            }}
          />
        </div>
      ) : !boards.data ? (
        <LoadingState className="p-10" label={t('plot.boards.loading')} />
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* Em janelas estreitas, com um cartão aberto, a lista cede lugar à grade. */}
          <div
            className={cn(
              'flex w-56 shrink-0 flex-col border-r border-border',
              search.card !== undefined && 'max-xl:hidden',
            )}
          >
            <div className="px-4 pt-5 pb-3">
              <Button
                onClick={() => {
                  create.reset();
                  setCreating(true);
                }}
              >
                <Plus aria-hidden="true" />
                {t('plot.boards.new')}
              </Button>
            </div>
            {boards.data.length === 0 ? (
              <div className="flex flex-col gap-1.5 px-4">
                <p className="font-serif text-foreground">{t('plot.boards.empty')}</p>
                <p className="text-[0.8125rem] text-muted-foreground">
                  {t('plot.boards.emptyHint')}
                </p>
              </div>
            ) : (
              <ul aria-label={t('plot.boards.listLabel')} className="flex flex-col overflow-y-auto">
                {boards.data.map((board) => (
                  <li key={board.id}>
                    <button
                      type="button"
                      {...(board.id === selectedId ? { 'aria-current': 'true' as const } : {})}
                      className="relative flex w-full flex-col gap-0.5 border-b border-border/60 px-4 py-2 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current]:before:absolute aria-[current]:before:inset-y-2 aria-[current]:before:left-0 aria-[current]:before:w-0.5 aria-[current]:before:bg-primary"
                      onClick={() => {
                        selectBoard(board.id);
                      }}
                    >
                      <span className="font-serif text-[0.9375rem] leading-snug break-words text-foreground">
                        {board.name}
                      </span>
                      <span className="text-[0.75rem] text-muted-foreground">
                        {t('plot.boards.cardCount', { count: board.cardCount })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {deleted ? (
              <div className="px-8 pt-5">
                <UndoNotice
                  message={t('plot.boards.deleted', { name: deleted.name })}
                  undoLabel={t('plot.boards.undo')}
                  onUndo={() => {
                    restore.mutate(deleted.id, {
                      onSuccess: () => {
                        setDeleted(null);
                        selectBoard(deleted.id);
                      },
                    });
                  }}
                  onDismiss={() => {
                    setDeleted(null);
                  }}
                />
              </div>
            ) : null}
            {selectedId ? (
              <SelectedBoard
                key={selectedId}
                projectId={projectId}
                boardId={selectedId}
                cardId={search.card}
                onSelectCard={selectCard}
                onDeleted={(board) => {
                  setDeleted(board);
                  selectBoard(undefined);
                }}
              />
            ) : null}
          </div>
        </div>
      )}
      <NameDialog
        open={creating}
        title={t('plot.boards.newTitle')}
        label={t('plot.boards.name')}
        submitLabel={t('plot.boards.create')}
        pendingLabel={t('plot.boards.creating')}
        pending={create.isPending}
        error={create.error}
        errorTitle={t('plot.boards.saveError')}
        onSubmit={(name) => {
          create.mutate(name, {
            onSuccess: (board) => {
              setCreating(false);
              selectBoard(board.id);
            },
          });
        }}
        onClose={() => {
          setCreating(false);
        }}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-1.5 text-sm font-medium text-foreground">
            {t('plot.boards.starter')}
          </legend>
          <RadioCards
            value={starter}
            onValueChange={(value) => {
              setStarter(value as BoardStarter);
            }}
          >
            {STARTERS.filter((option) => option !== 'chapters' || books.length > 0).map(
              (option) => (
                <RadioCard
                  key={option}
                  value={option}
                  label={t(`plot.boards.starters.${option}`)}
                  hint={t(`plot.boards.starterHints.${option}`)}
                />
              ),
            )}
          </RadioCards>
          {starter === 'chapters' && books.length > 1 ? (
            <Field label={t('plot.boards.book')}>
              {(control) => (
                <Select
                  {...control}
                  value={bookId || (books[0]?.id ?? '')}
                  onChange={(event) => {
                    setBookId(event.target.value);
                  }}
                >
                  {books.map((book) => (
                    <option key={book.id} value={book.id}>
                      {book.title}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
        </fieldset>
      </NameDialog>
    </div>
  );
}
