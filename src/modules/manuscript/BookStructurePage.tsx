import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
} from '@dnd-kit/core';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookText,
  EllipsisVertical,
  FileText,
  GripVertical,
  IndentDecrease,
  IndentIncrease,
  Layers,
  Pencil,
  Plus,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { ManuscriptNode, NodeKind } from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';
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
import { Page } from '@/shared/ui/page';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states';

import { useBookCounts, useBookGoal } from './book-counts';
import { NodeFormDialog, type NodeFormTarget } from './NodeFormDialog';
import { PublicationDialog } from './PublicationDialog';
import { useDeleteNode, useMoveNode, useOutline, useRestoreFromTrash } from './queries';
import {
  depthOf,
  dropTarget,
  isSamePlace,
  moveTarget,
  wordTotals,
  type MoveDirection,
  type Placement,
} from './structure';
import { UndoNotice } from '@/shared/ui/undo-notice';

const KIND_ICONS: Record<NodeKind, LucideIcon> = {
  part: Layers,
  chapter: BookText,
  scene: FileText,
};

/** Tipo de item que pode ser criado dentro de cada tipo. */
const CHILD_KIND: Partial<Record<NodeKind, NodeKind>> = { part: 'chapter', chapter: 'scene' };

const SHORTCUTS: Record<string, MoveDirection> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowRight: 'in',
  ArrowLeft: 'out',
};

interface DropIndicator {
  overId: string;
  side: 'before' | 'after';
}

interface RowActions {
  /** Abre o texto do item; partes, que não têm texto, abrem a edição. */
  onOpen: (node: ManuscriptNode) => void;
  onEdit: (node: ManuscriptNode) => void;
  onAddChild: (node: ManuscriptNode, kind: NodeKind) => void;
  onMove: (node: ManuscriptNode, to: Placement) => void;
  onDelete: (node: ManuscriptNode) => void;
}

function useNodeTitle() {
  const { t } = useTranslation();
  return (node: ManuscriptNode) => node.title || t(`structure.untitled.${node.kind}`);
}

function NodeRow({
  node,
  depth,
  words,
  nodes,
  indicator,
  dragging,
  actions,
}: {
  node: ManuscriptNode;
  depth: number;
  /** Palavras do item somadas às dos itens dentro dele. */
  words: number;
  nodes: readonly ManuscriptNode[];
  indicator: DropIndicator | null;
  dragging: boolean;
  actions: RowActions;
}) {
  const { t } = useTranslation();
  const titleOf = useNodeTitle();
  const title = titleOf(node);
  const Icon = KIND_ICONS[node.kind];
  const childKind = CHILD_KIND[node.kind];
  const { setNodeRef: setDropRef } = useDroppable({ id: node.id });
  const { setNodeRef: setHandleRef, listeners: handleListeners } = useDraggable({ id: node.id });

  const targets: Record<MoveDirection, Placement | null> = {
    up: moveTarget(nodes, node.id, 'up'),
    down: moveTarget(nodes, node.id, 'down'),
    in: moveTarget(nodes, node.id, 'in'),
    out: moveTarget(nodes, node.id, 'out'),
  };

  function onKeyDown(event: KeyboardEvent) {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const direction = SHORTCUTS[event.key];
    if (!direction) return;
    // O atalho é do item em foco; não deve chegar ao menu aberto nem à página.
    event.preventDefault();
    const to = targets[direction];
    if (to) actions.onMove(node, to);
  }

  const moveItem = (direction: MoveDirection, label: string, ItemIcon: LucideIcon) => {
    const to = targets[direction];
    return (
      <DropdownMenuItem
        disabled={!to}
        onSelect={() => {
          if (to) actions.onMove(node, to);
        }}
      >
        <ItemIcon aria-hidden="true" />
        {label}
      </DropdownMenuItem>
    );
  };

  const showIndicator = indicator?.overId === node.id;

  return (
    <li
      ref={setDropRef}
      data-node-id={node.id}
      data-kind={node.kind}
      onKeyDown={onKeyDown}
      className={cn(
        'group relative flex items-start gap-1 rounded-md py-1.5 pr-1 transition-colors',
        'focus-within:bg-accent/60 hover:bg-accent/60',
        dragging && 'opacity-40',
      )}
      style={{ paddingLeft: `${String(depth * 1.5)}rem` }}
    >
      {showIndicator ? (
        <span
          aria-hidden="true"
          data-drop-indicator={indicator.side}
          className={cn(
            'pointer-events-none absolute right-0 left-0 h-0.5 rounded-full bg-primary',
            indicator.side === 'before' ? '-top-px' : '-bottom-px',
          )}
        />
      ) : null}

      {/* Alça só para o mouse: o teclado usa os atalhos e o menu do item. */}
      <button
        type="button"
        ref={setHandleRef}
        {...handleListeners}
        tabIndex={-1}
        aria-label={t('structure.row.drag', { title })}
        className="mt-0.5 flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm text-muted-foreground opacity-40 transition-opacity outline-none group-focus-within:opacity-100 group-hover:opacity-100 active:cursor-grabbing"
      >
        <GripVertical aria-hidden="true" className="size-4" />
      </button>

      <button
        type="button"
        data-row-main
        onClick={() => {
          actions.onOpen(node);
        }}
        aria-label={`${t(`structure.kinds.${node.kind}`)}: ${title}`}
        className="flex min-w-0 flex-1 items-start gap-2.5 rounded-sm px-1 py-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className={cn(
              'break-words',
              node.kind === 'part' ? 'font-semibold' : node.kind === 'chapter' && 'font-medium',
              node.title ? 'text-foreground' : 'text-muted-foreground italic',
            )}
          >
            {title}
          </span>
          {node.summary ? (
            <span className="line-clamp-2 text-[0.8125rem] break-words text-muted-foreground">
              {node.summary}
            </span>
          ) : null}
        </span>
        {words > 0 ? (
          <span className="mt-0.5 shrink-0 text-xs text-muted-foreground tabular-nums">
            {t('structure.row.words', { count: words, formatted: formatNumber(words) })}
          </span>
        ) : null}
      </button>

      {childKind ? (
        <Button
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground"
          aria-label={
            childKind === 'chapter' ? t('structure.row.addChapter') : t('structure.row.addScene')
          }
          title={
            childKind === 'chapter' ? t('structure.row.addChapter') : t('structure.row.addScene')
          }
          onClick={() => {
            actions.onAddChild(node, childKind);
          }}
        >
          <Plus aria-hidden="true" />
        </Button>
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground"
            aria-label={t('structure.row.actions', { title })}
          >
            <EllipsisVertical aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem
            onSelect={() => {
              actions.onEdit(node);
            }}
          >
            <Pencil aria-hidden="true" />
            {t('structure.row.edit')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {moveItem('up', t('structure.row.moveUp'), ArrowUp)}
          {moveItem('down', t('structure.row.moveDown'), ArrowDown)}
          {node.kind === 'chapter' ? (
            <>
              {moveItem('in', t('structure.row.moveIn'), IndentIncrease)}
              {moveItem('out', t('structure.row.moveOut'), IndentDecrease)}
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              actions.onDelete(node);
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('structure.row.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** Lado da linha em que o item arrastado está: metade de cima ou de baixo. */
function sideOf(event: DragMoveEvent | DragEndEvent): 'before' | 'after' | null {
  const dragged = event.active.rect.current.translated;
  const over = event.over?.rect;
  if (!dragged || !over) return null;
  const draggedCenter = dragged.top + dragged.height / 2;
  return draggedCenter < over.top + over.height / 2 ? 'before' : 'after';
}

/** Estrutura de um livro: partes, capítulos e cenas, com criação, edição e ordem. */
export function BookStructurePage() {
  const { t } = useTranslation();
  const { projectId, bookId } = useParams({ from: '/projects/$projectId/books/$bookId' });
  const outline = useOutline(projectId, bookId);
  const moveNode = useMoveNode(projectId);
  const deleteNode = useDeleteNode(projectId);
  const restore = useRestoreFromTrash(projectId);
  const counts = useBookCounts();
  const goalText = useBookGoal();
  const titleOf = useNodeTitle();
  const navigate = useNavigate();

  const [form, setForm] = useState<NodeFormTarget | null>(null);
  const [deleted, setDeleted] = useState<ManuscriptNode | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [indicator, setIndicator] = useState<DropIndicator | null>(null);
  // Item que deve receber o foco quando a lista for redesenhada: ao mudar de
  // lugar, a linha é reinserida na página e perderia o foco do teclado.
  const focusAfterUpdate = useRef<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const nodes = outline.data?.nodes;
  useEffect(() => {
    const id = focusAfterUpdate.current;
    if (!id || !nodes?.some((node) => node.id === id)) return;
    focusAfterUpdate.current = null;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(id)}"] [data-row-main]`)
      ?.focus();
  }, [nodes]);

  const move = (node: ManuscriptNode, to: Placement) => {
    focusAfterUpdate.current = node.id;
    moveNode.mutate({ id: node.id, to });
  };

  const actions: RowActions = {
    onOpen: (node) => {
      if (node.kind === 'part') {
        setForm({ mode: 'edit', node });
        return;
      }
      void navigate({
        to: '/projects/$projectId/books/$bookId/write/$nodeId',
        params: { projectId, bookId, nodeId: node.id },
      });
    },
    onEdit: (node) => {
      setForm({ mode: 'edit', node });
    },
    onAddChild: (node, kind) => {
      setForm({ mode: 'create', kind, parentId: node.id });
    },
    onMove: move,
    onDelete: (node) => {
      deleteNode.mutate(node.id, {
        onSuccess: () => {
          setDeleted(node);
        },
      });
    },
  };

  function resolveDrop(event: DragMoveEvent | DragEndEvent): {
    indicator: DropIndicator;
    to: Placement;
  } | null {
    const side = sideOf(event);
    const overId = event.over?.id;
    if (!nodes || !side || typeof overId !== 'string') return null;
    const id = String(event.active.id);
    const to = dropTarget(nodes, id, overId, side);
    if (!to || isSamePlace(nodes, id, to)) return null;
    return { indicator: { overId, side }, to };
  }

  const actionError = moveNode.error ?? deleteNode.error ?? restore.error;
  const depths = nodes ? depthOf(nodes) : new Map<string, number>();
  const totals = nodes ? wordTotals(nodes) : new Map<string, number>();
  const dragged = nodes?.find((node) => node.id === draggedId);

  return (
    <Page>
      <Link
        to="/projects/$projectId"
        params={{ projectId }}
        className="inline-flex items-center gap-1.5 self-start rounded-sm text-[0.8125rem] text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-3.5" />
        {t('structure.back')}
      </Link>

      {outline.isPending ? (
        <LoadingState label={t('structure.loading')} />
      ) : outline.isError ? (
        <ErrorState
          error={outline.error}
          title={t('structure.loadError')}
          onRetry={() => {
            void outline.refetch();
          }}
        />
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-4">
            {outline.data.book.cover !== null ? (
              <Cover
                projectId={projectId}
                file={outline.data.book.cover}
                alt={t('covers.bookAlt', { title: outline.data.book.title })}
                className="w-16"
              />
            ) : null}
            <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1.5">
              <h1 className="font-serif text-[1.75rem] leading-tight font-semibold tracking-[-0.015em] break-words text-foreground">
                {outline.data.book.title}
              </h1>
              {outline.data.book.subtitle ? (
                <p className="font-serif text-[1.0625rem] break-words text-foreground/80 italic">
                  {outline.data.book.subtitle}
                </p>
              ) : null}
              <p className="text-[0.8125rem] text-muted-foreground">{counts(outline.data.book)}</p>
              {outline.data.book.wordGoal !== null ? (
                <GoalProgress
                  done={outline.data.book.wordCount}
                  goal={outline.data.book.wordGoal}
                  label={t('books.goalLabel')}
                  text={goalText(outline.data.book) ?? ''}
                />
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <PublicationDialog key={bookId} projectId={projectId} outline={outline.data} />
              <Button
                variant="outline"
                onClick={() => {
                  setForm({ mode: 'create', kind: 'part', parentId: null });
                }}
              >
                <Plus aria-hidden="true" />
                {t('structure.newPart')}
              </Button>
              <Button
                onClick={() => {
                  setForm({ mode: 'create', kind: 'chapter', parentId: null });
                }}
              >
                <Plus aria-hidden="true" />
                {t('structure.newChapter')}
              </Button>
            </div>
          </header>

          {deleted ? (
            <UndoNotice
              message={t('structure.deleted', { title: titleOf(deleted) })}
              undoLabel={t('structure.undo')}
              onUndo={() => {
                focusAfterUpdate.current = deleted.id;
                restore.mutate(deleted.id);
                setDeleted(null);
              }}
              onDismiss={() => {
                setDeleted(null);
              }}
            />
          ) : null}
          {actionError ? (
            <ErrorState error={actionError} title={t('structure.actionError')} />
          ) : null}

          {outline.data.nodes.length === 0 ? (
            <EmptyState
              title={t('structure.emptyTitle')}
              description={t('structure.emptyDescription')}
            />
          ) : (
            <section aria-labelledby="estrutura-heading" className="flex flex-col gap-3">
              <h2
                id="estrutura-heading"
                className="border-b border-foreground/70 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
              >
                {t('structure.heading')}
              </h2>
              <DndContext
                sensors={sensors}
                collisionDetection={pointerWithin}
                onDragStart={(event) => {
                  setDraggedId(String(event.active.id));
                }}
                onDragMove={(event) => {
                  setIndicator(resolveDrop(event)?.indicator ?? null);
                }}
                onDragCancel={() => {
                  setDraggedId(null);
                  setIndicator(null);
                }}
                onDragEnd={(event) => {
                  const drop = resolveDrop(event);
                  const node = outline.data.nodes.find((item) => item.id === event.active.id);
                  setDraggedId(null);
                  setIndicator(null);
                  if (drop && node) move(node, drop.to);
                }}
              >
                <ul
                  ref={listRef}
                  aria-label={t('structure.listLabel')}
                  className="flex flex-col gap-0.5"
                >
                  {outline.data.nodes.map((node) => (
                    <NodeRow
                      key={node.id}
                      node={node}
                      depth={depths.get(node.id) ?? 0}
                      words={totals.get(node.id) ?? 0}
                      nodes={outline.data.nodes}
                      indicator={indicator}
                      dragging={draggedId === node.id}
                      actions={actions}
                    />
                  ))}
                </ul>
                <DragOverlay dropAnimation={null}>
                  {dragged ? (
                    <div className="inline-flex max-w-xs items-center gap-2 rounded-md border border-border bg-popover px-3 py-1.5 text-popover-foreground shadow-md">
                      <span className="truncate">{titleOf(dragged)}</span>
                    </div>
                  ) : null}
                </DragOverlay>
              </DndContext>
              <p className="text-[0.8125rem] text-muted-foreground">{t('structure.shortcuts')}</p>
            </section>
          )}
        </>
      )}

      <NodeFormDialog
        projectId={projectId}
        bookId={bookId}
        target={form}
        onClose={() => {
          setForm(null);
        }}
        onDone={(node) => {
          focusAfterUpdate.current = node.id;
        }}
      />
    </Page>
  );
}
