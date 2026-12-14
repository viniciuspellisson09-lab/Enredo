import { Link, useBlocker, useParams } from '@tanstack/react-router';
import { ArrowLeft, Maximize2, Minimize2, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  depthOf,
  holdsText,
  NodeFormDialog,
  useOutline,
  wordTotals,
  type NodeFormTarget,
} from '@/modules/manuscript';
import type { ManuscriptNode, NodeKind } from '@/shared/api';
import { isFocusMode, setFocusMode, useFocusMode } from '@/shared/focus-mode';
import { formatNumber } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states';

import { DocumentEditor } from './DocumentEditor';
import { resetFind } from './find-store';
import { useDocument } from './queries';
import { flushAllSessions, hasUnsavedSessions } from './sessions';

function useNodeTitle() {
  const { t } = useTranslation();
  return (node: ManuscriptNode) => node.title || t(`structure.untitled.${node.kind}`);
}

/** Painel com a estrutura do livro, para ir de um texto a outro. */
function OutlineNav({
  projectId,
  bookId,
  nodes,
  currentId,
}: {
  projectId: string;
  bookId: string;
  nodes: readonly ManuscriptNode[];
  currentId: string;
}) {
  const { t } = useTranslation();
  const titleOf = useNodeTitle();
  const depths = depthOf(nodes);
  const totals = wordTotals(nodes);

  return (
    <nav aria-label={t('writing.outline.label')}>
      <ul className="flex flex-col gap-px">
        {nodes.map((node) => {
          const depth = depths.get(node.id) ?? 0;
          const style = { paddingLeft: `${String(0.75 + depth * 0.875)}rem` };
          const total = totals.get(node.id) ?? 0;
          const count =
            total > 0 ? (
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {formatNumber(total)}
              </span>
            ) : null;
          if (node.kind === 'part') {
            return (
              <li
                key={node.id}
                style={style}
                className="flex items-baseline gap-2 pt-3 pr-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
              >
                <span className="min-w-0 flex-1 truncate">{titleOf(node)}</span>
                {count}
              </li>
            );
          }
          const current = node.id === currentId;
          return (
            <li key={node.id}>
              <Link
                to="/projects/$projectId/books/$bookId/write/$nodeId"
                params={{ projectId, bookId, nodeId: node.id }}
                aria-current={current ? 'page' : undefined}
                style={style}
                className={cn(
                  'flex items-baseline gap-2 rounded-md py-1.5 pr-3 text-[0.8125rem] transition-colors outline-none',
                  'hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                  current ? 'bg-accent font-medium text-foreground' : 'text-foreground/85',
                  node.kind === 'chapter' && 'font-medium',
                  !node.title && 'text-muted-foreground italic',
                )}
              >
                <span className="min-w-0 flex-1 truncate">{titleOf(node)}</span>
                {count}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Carrega o texto gravado e abre o editor. */
function DocumentPane({
  projectId,
  bookId,
  nodeId,
  nodeKind,
  label,
}: {
  projectId: string;
  bookId: string;
  nodeId: string;
  nodeKind: NodeKind;
  label: string;
}) {
  const { t } = useTranslation();
  const document = useDocument(projectId, nodeId);

  if (document.isPending) {
    return <LoadingState label={t('writing.loading')} className="px-8 py-10" />;
  }
  if (document.isError) {
    return (
      <div className="px-8 py-10">
        <ErrorState
          error={document.error}
          title={t('writing.loadError')}
          onRetry={() => {
            void document.refetch();
          }}
        />
      </div>
    );
  }
  return (
    <DocumentEditor
      projectId={projectId}
      bookId={bookId}
      nodeId={nodeId}
      nodeKind={nodeKind}
      document={document.data}
      label={label}
    />
  );
}

/** Item sem texto próprio: parte, ou capítulo dividido em cenas. */
function NoOwnText({
  projectId,
  bookId,
  node,
  nodes,
}: {
  projectId: string;
  bookId: string;
  node: ManuscriptNode;
  nodes: readonly ManuscriptNode[];
}) {
  const { t } = useTranslation();
  const titleOf = useNodeTitle();
  const children = nodes.filter((other) => other.parentId === node.id);
  return (
    <div className="flex flex-col gap-4 px-8 py-10">
      <p id="sem-texto-proprio" className="max-w-prose text-muted-foreground">
        {node.kind === 'part' ? t('writing.noText.part') : t('writing.noText.chapter')}
      </p>
      <ul aria-labelledby="sem-texto-proprio" className="flex flex-col gap-1">
        {children.map((child) => (
          <li key={child.id}>
            <Link
              to="/projects/$projectId/books/$bookId/write/$nodeId"
              params={{ projectId, bookId, nodeId: child.id }}
              className="text-primary underline-offset-4 hover:underline"
            >
              {titleOf(child)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Pergunta antes de sair de um texto que não pôde ser salvo. Antes de
 * perguntar, tenta salvar: na maioria das vezes a saída segue direto.
 */
function LeaveGuard() {
  const { t } = useTranslation();
  const blocker = useBlocker({
    shouldBlockFn: async () => {
      await flushAllSessions();
      return hasUnsavedSessions();
    },
    enableBeforeUnload: false,
    withResolver: true,
  });

  return (
    <Dialog
      open={blocker.status === 'blocked'}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.();
      }}
    >
      {blocker.status === 'blocked' ? (
        <DialogContent
          title={t('writing.leave.title')}
          description={t('writing.leave.description')}
        >
          <DialogFooter>
            <Button variant="destructive" onClick={blocker.proceed}>
              {t('writing.leave.leave')}
            </Button>
            <Button onClick={blocker.reset}>{t('writing.leave.stay')}</Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/** Tela de escrita: estrutura do livro à esquerda e o texto do item escolhido. */
export function WritingPage() {
  const { t } = useTranslation();
  const { projectId, bookId, nodeId } = useParams({
    from: '/projects/$projectId/books/$bookId/write/$nodeId',
  });
  const outline = useOutline(projectId, bookId);
  const titleOf = useNodeTitle();
  const [form, setForm] = useState<NodeFormTarget | null>(null);
  const focus = useFocusMode();

  // Ctrl+Shift+F liga e desliga o modo de concentração; Esc sai dele.
  // Sair da tela de escrita sempre o desliga.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setFocusMode(!isFocusMode());
      } else if (event.key === 'Escape' && isFocusMode()) {
        setFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      setFocusMode(false);
      resetFind();
    };
  }, []);

  const nodes = outline.data?.nodes;
  const node = nodes?.find((item) => item.id === nodeId);

  let body;
  if (outline.isPending) {
    body = <LoadingState label={t('structure.loading')} className="px-8 py-10" />;
  } else if (outline.isError) {
    body = (
      <div className="px-8 py-10">
        <ErrorState
          error={outline.error}
          title={t('structure.loadError')}
          onRetry={() => {
            void outline.refetch();
          }}
        />
      </div>
    );
  } else if (!node || !nodes) {
    body = (
      <div className="px-8 py-10">
        <EmptyState
          title={t('writing.missing.title')}
          description={t('writing.missing.description')}
        />
      </div>
    );
  } else {
    const title = titleOf(node);
    const focusButton = (
      <Button
        variant="ghost"
        size="sm"
        className="shrink-0 text-muted-foreground"
        aria-pressed={focus}
        title={focus ? t('writing.focus.hint') : 'Ctrl+Shift+F'}
        onClick={() => {
          setFocusMode(!focus);
        }}
      >
        {focus ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
        {focus ? t('writing.focus.exit') : t('writing.focus.enter')}
      </Button>
    );
    body = (
      <>
        {focus ? (
          <div className="flex justify-end px-6 pt-3">{focusButton}</div>
        ) : (
          <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-6 pt-6 pb-4 sm:px-8">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-[0.6875rem] font-semibold tracking-[0.14em] text-primary uppercase">
                {t(`structure.kinds.${node.kind}`)}
              </p>
              <h1
                className={cn(
                  'font-serif text-[1.5rem] leading-tight font-semibold tracking-[-0.01em] break-words',
                  node.title ? 'text-foreground' : 'text-muted-foreground italic',
                )}
              >
                {title}
              </h1>
              {node.summary ? (
                <p className="line-clamp-2 max-w-prose text-[0.8125rem] text-muted-foreground">
                  {node.summary}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => {
                  setForm({ mode: 'edit', node });
                }}
              >
                <Pencil aria-hidden="true" />
                {t('structure.row.edit')}
              </Button>
              {focusButton}
            </div>
          </header>
        )}
        {holdsText(nodes, node) ? (
          <DocumentPane
            key={node.id}
            projectId={projectId}
            bookId={bookId}
            nodeId={node.id}
            nodeKind={node.kind}
            label={t('writing.editorLabel', { title })}
          />
        ) : (
          <NoOwnText projectId={projectId} bookId={bookId} node={node} nodes={nodes} />
        )}
      </>
    );
  }

  return (
    <div className="flex h-full">
      {focus ? null : (
        <aside className="flex w-44 shrink-0 flex-col gap-3 overflow-y-auto border-r border-border px-2 py-4 lg:w-60">
          <Link
            to="/projects/$projectId/books/$bookId"
            params={{ projectId, bookId }}
            className="mx-2 inline-flex items-center gap-1.5 self-start rounded-sm text-[0.8125rem] text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            {t('writing.back')}
          </Link>
          {outline.data ? (
            <>
              <p className="mx-2 text-sm font-semibold break-words text-foreground">
                {outline.data.book.title}
              </p>
              <OutlineNav
                projectId={projectId}
                bookId={bookId}
                nodes={outline.data.nodes}
                currentId={nodeId}
              />
            </>
          ) : null}
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">{body}</div>

      <LeaveGuard />
      <NodeFormDialog
        projectId={projectId}
        bookId={bookId}
        target={form}
        onClose={() => {
          setForm(null);
        }}
        onDone={() => undefined}
      />
    </div>
  );
}
