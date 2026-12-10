import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEditorState, type Editor } from '@tiptap/react';
import { MessageSquare, StickyNote, X } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { commands, queryKeys, type Comment, type CommentKind } from '@/shared/api';
import { useWhen } from '@/shared/i18n/use-when';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Textarea } from '@/shared/ui/field';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { anchoredComments, commentRange } from './comment-mark';
import { useComments } from './comments-query';

/** Um comentário novo esperando o texto: o trecho selecionado no editor. */
export interface CommentDraft {
  from: number;
  to: number;
  quote: string;
}

function useCommentCache(projectId: string, nodeId: string) {
  const queryClient = useQueryClient();
  const key = queryKeys.comments(projectId, nodeId);
  return {
    put: (comment: Comment) => {
      queryClient.setQueryData<Comment[]>(key, (old = []) =>
        old.some((item) => item.id === comment.id)
          ? old.map((item) => (item.id === comment.id ? comment : item))
          : [...old, comment],
      );
    },
    drop: (id: string) => {
      queryClient.setQueryData<Comment[]>(key, (old = []) => old.filter((item) => item.id !== id));
    },
  };
}

function CommentForm({
  label,
  submitLabel,
  initial = '',
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  initial?: string;
  pending: boolean;
  error: Error | null;
  onSubmit: (body: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [body, setBody] = useState(initial);
  const [empty, setEmpty] = useState(false);

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (pending) return;
    if (!body.trim()) {
      setEmpty(true);
      return;
    }
    onSubmit(body);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      <Field label={label} error={empty ? t('writing.comments.form.required') : undefined}>
        {(control) => (
          <Textarea
            {...control}
            autoFocus
            rows={3}
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              setEmpty(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit(event);
              if (event.key === 'Escape') {
                event.preventDefault();
                onCancel();
              }
            }}
          />
        )}
      </Field>
      {error ? <ErrorState error={error} title={t('writing.comments.form.error')} /> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t('writing.comments.form.cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t('writing.comments.form.saving') : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function CommentItem({
  comment,
  orphan,
  current,
  projectId,
  onSelect,
  onDelete,
}: {
  comment: Comment;
  orphan: boolean;
  current: boolean;
  projectId: string;
  onSelect: (comment: Comment) => void;
  onDelete: (comment: Comment) => void;
}) {
  const { t } = useTranslation();
  const when = useWhen();
  const cache = useCommentCache(projectId, comment.nodeId);
  const [editing, setEditing] = useState(false);
  const update = useMutation({
    mutationFn: (body: string) => commands.commentUpdate(projectId, comment.id, body),
    onSuccess: (saved) => {
      cache.put(saved);
      setEditing(false);
    },
  });
  const resolve = useMutation({
    mutationFn: (resolved: boolean) => commands.commentSetResolved(projectId, comment.id, resolved),
    onSuccess: cache.put,
  });
  const resolved = comment.resolvedAt !== null;
  const isNote = comment.kind === 'note';

  return (
    <li>
      <article
        aria-label={isNote ? t('writing.comments.noteLabel') : t('writing.comments.commentLabel')}
        className={cn(
          'flex flex-col gap-1.5 rounded-md border px-3 py-2.5 text-[0.8125rem]',
          current ? 'border-primary bg-card' : 'border-border bg-card/60',
        )}
      >
        {isNote ? (
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <StickyNote aria-hidden="true" className="size-3.5" />
            {t('writing.comments.note')}
          </p>
        ) : orphan ? (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-destructive">{t('writing.comments.orphan')}</span>
            {comment.quote ? <> · “{comment.quote}”</> : null}
          </p>
        ) : (
          <button
            type="button"
            title={t('writing.comments.goTo')}
            onClick={() => {
              onSelect(comment);
            }}
            className="line-clamp-2 rounded-sm text-left text-xs text-muted-foreground italic outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            “{comment.quote}”
          </button>
        )}

        {editing ? (
          <CommentForm
            label={t('writing.comments.form.editLabel')}
            submitLabel={t('writing.comments.form.save')}
            initial={comment.body}
            pending={update.isPending}
            error={update.error}
            onSubmit={(body) => {
              update.mutate(body);
            }}
            onCancel={() => {
              setEditing(false);
              update.reset();
            }}
          />
        ) : (
          <p data-testid="comment-body" className="break-words whitespace-pre-wrap text-foreground">
            {comment.body}
          </p>
        )}

        <p className="text-xs text-muted-foreground">
          {resolved && comment.resolvedAt
            ? t('writing.comments.resolvedAt', { when: when(comment.resolvedAt) })
            : when(comment.createdAt)}
        </p>
        {resolve.error ? (
          <ErrorState error={resolve.error} title={t('writing.comments.resolveError')} />
        ) : null}
        {editing ? null : (
          <div className="-mx-1.5 flex flex-wrap gap-0.5">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-xs"
              disabled={resolve.isPending}
              onClick={() => {
                resolve.mutate(!resolved);
              }}
            >
              {resolved ? t('writing.comments.reopen') : t('writing.comments.resolve')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-xs"
              onClick={() => {
                setEditing(true);
              }}
            >
              {t('writing.comments.edit')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-xs text-destructive hover:text-destructive"
              onClick={() => {
                onDelete(comment);
              }}
            >
              {t('writing.comments.delete')}
            </Button>
          </div>
        )}
      </article>
    </li>
  );
}

function DeleteCommentDialog({
  projectId,
  editor,
  comment,
  onDone,
}: {
  projectId: string;
  editor: Editor;
  comment: Comment;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const cache = useCommentCache(projectId, comment.nodeId);
  const remove = useMutation({
    mutationFn: () => commands.commentDelete(projectId, comment.id),
    onSuccess: () => {
      // O trecho deixa de ter a marca; o salvamento automático grava isso.
      if (!editor.isDestroyed) editor.commands.unsetComment(comment.id);
      cache.drop(comment.id);
      onDone();
    },
  });
  return (
    <>
      <p className="text-[0.8125rem] break-words whitespace-pre-wrap text-foreground">
        {comment.body}
      </p>
      {remove.error ? (
        <ErrorState error={remove.error} title={t('writing.comments.deleteDialog.error')} />
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('writing.comments.deleteDialog.cancel')}</Button>
        </DialogClose>
        <Button
          variant="destructive"
          disabled={remove.isPending}
          onClick={() => {
            remove.mutate();
          }}
        >
          {remove.isPending
            ? t('writing.comments.deleteDialog.deleting')
            : t('writing.comments.deleteDialog.confirm')}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Painel lateral com os comentários e notas do texto aberto. Um comentário
 * cujo trecho foi apagado continua listado, como órfão.
 */
export function CommentsPanel({
  projectId,
  nodeId,
  editor,
  draft,
  current,
  onCurrent,
  onDraftDone,
  onClose,
}: {
  projectId: string;
  nodeId: string;
  editor: Editor;
  draft: CommentDraft | null;
  current: string | null;
  onCurrent: (id: string | null) => void;
  onDraftDone: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const comments = useComments(projectId, nodeId);
  const cache = useCommentCache(projectId, nodeId);
  const [writingNote, setWritingNote] = useState(false);
  const [deleting, setDeleting] = useState<Comment | null>(null);
  // Ids com trecho no texto, atualizados a cada mudança no editor.
  const anchored = useEditorState({
    editor,
    selector: ({ editor: live }) => [...anchoredComments(live.state.doc)].sort().join(' '),
  });
  const anchoredIds = new Set(anchored.split(' '));

  const create = useMutation({
    mutationFn: ({ kind, body }: { kind: CommentKind; body: string }) =>
      commands.commentCreate(projectId, nodeId, {
        kind,
        body,
        quote: kind === 'comment' ? (draft?.quote ?? '') : '',
      }),
    onSuccess: (comment) => {
      if (comment.kind === 'comment' && draft && !editor.isDestroyed) {
        const end = editor.state.doc.content.size;
        const from = Math.min(draft.from, end);
        const to = Math.min(draft.to, end);
        if (from < to) editor.chain().setTextSelection({ from, to }).setComment(comment.id).run();
        onDraftDone();
      } else {
        setWritingNote(false);
      }
      cache.put(comment);
      onCurrent(comment.id);
    },
  });

  const select = (comment: Comment) => {
    onCurrent(comment.id);
    const range = commentRange(editor.state.doc, comment.id);
    if (range) editor.chain().focus().setTextSelection(range).scrollIntoView().run();
  };

  const all = comments.data ?? [];
  const open = all.filter((comment) => comment.resolvedAt === null);
  const resolved = all.filter((comment) => comment.resolvedAt !== null);
  const item = (comment: Comment) => (
    <CommentItem
      key={comment.id}
      comment={comment}
      orphan={comment.kind === 'comment' && !anchoredIds.has(comment.id)}
      current={current === comment.id}
      projectId={projectId}
      onSelect={select}
      onDelete={setDeleting}
    />
  );

  return (
    <aside
      aria-labelledby="comentarios-titulo"
      className="flex w-72 shrink-0 flex-col border-l border-border bg-muted/30"
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <h2
          id="comentarios-titulo"
          className="flex items-center gap-2 text-[0.875rem] font-semibold text-foreground"
        >
          <MessageSquare aria-hidden="true" className="size-4 text-muted-foreground" />
          {t('writing.comments.title')}
        </h2>
        <button
          type="button"
          aria-label={t('writing.comments.close')}
          onClick={onClose}
          className="rounded-sm p-1 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <p className="px-4 pt-1 pb-3 text-[0.8125rem] text-muted-foreground">
        {t('writing.comments.description')}
      </p>

      <div className="flex flex-col gap-3 px-4 pb-3">
        {draft ? (
          <div className="flex flex-col gap-1.5 rounded-md border border-primary bg-card p-3">
            <p className="line-clamp-3 text-xs text-muted-foreground italic">“{draft.quote}”</p>
            <CommentForm
              label={t('writing.comments.form.commentLabel')}
              submitLabel={t('writing.comments.form.comment')}
              pending={create.isPending}
              error={create.error}
              onSubmit={(body) => {
                create.mutate({ kind: 'comment', body });
              }}
              onCancel={() => {
                create.reset();
                onDraftDone();
              }}
            />
          </div>
        ) : writingNote ? (
          <div className="rounded-md border border-primary bg-card p-3">
            <CommentForm
              label={t('writing.comments.form.noteLabel')}
              submitLabel={t('writing.comments.form.addNote')}
              pending={create.isPending}
              error={create.error}
              onSubmit={(body) => {
                create.mutate({ kind: 'note', body });
              }}
              onCancel={() => {
                create.reset();
                setWritingNote(false);
              }}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                setWritingNote(true);
              }}
            >
              <StickyNote aria-hidden="true" />
              {t('writing.comments.newNote')}
            </Button>
            <p className="text-xs text-muted-foreground">{t('writing.comments.howTo')}</p>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-border px-3 py-3">
        {comments.data ? (
          all.length === 0 ? (
            <p className="px-1 text-[0.8125rem] text-muted-foreground">
              {t('writing.comments.empty')}
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {open.length > 0 ? (
                <ul aria-label={t('writing.comments.openList')} className="flex flex-col gap-2">
                  {open.map(item)}
                </ul>
              ) : null}
              {resolved.length > 0 ? (
                <details className="group">
                  <summary className="cursor-pointer px-1 text-xs font-medium text-muted-foreground select-none hover:text-foreground">
                    {t('writing.comments.resolvedList', { count: resolved.length })}
                  </summary>
                  <ul
                    aria-label={t('writing.comments.resolvedListLabel')}
                    className="mt-2 flex flex-col gap-2"
                  >
                    {resolved.map(item)}
                  </ul>
                </details>
              ) : null}
            </div>
          )
        ) : comments.isError ? (
          <ErrorState
            error={comments.error}
            title={t('writing.comments.loadError')}
            onRetry={() => {
              void comments.refetch();
            }}
          />
        ) : (
          <LoadingState label={t('writing.comments.loading')} />
        )}
      </div>

      <Dialog
        open={deleting !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDeleting(null);
        }}
      >
        {deleting ? (
          <DialogContent
            title={
              deleting.kind === 'note'
                ? t('writing.comments.deleteDialog.noteTitle')
                : t('writing.comments.deleteDialog.title')
            }
            description={t('writing.comments.deleteDialog.description')}
          >
            <DeleteCommentDialog
              projectId={projectId}
              editor={editor}
              comment={deleting}
              onDone={() => {
                setDeleting(null);
                if (current === deleting.id) onCurrent(null);
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </aside>
  );
}
