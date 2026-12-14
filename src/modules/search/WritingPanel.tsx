import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AppError,
  commands,
  queryKeys,
  type AiTurn,
  type ContextRequest,
  type ContextReview,
  type WritingMode,
} from '@/shared/api';
import { GuardianTimeline } from '@/modules/timeline/GuardianTimeline';
import { useWhen } from '@/shared/i18n/use-when';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Field, Select, Textarea } from '@/shared/ui/field';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import type { WritingTarget } from './ContextDialog';
import { SourceList, WritingResult } from './WritingResult';
import { editorialModes, isEditorial } from './editorial-modes';
import { useOpenSource } from './use-open-source';

interface Props {
  initialMode: WritingMode;
  onApplied: () => void;
  projectId: string;
  review: (ContextReview & { context: ContextRequest; revision: number }) | null;
  target: WritingTarget | undefined;
  conversation: string;
  onConversation: (id: string) => void;
  onClose: () => void;
  onBack: () => void;
}

export function WritingPanel({
  initialMode,
  onApplied,
  projectId,
  review,
  target,
  conversation,
  onConversation,
  onClose,
  onBack,
}: Props) {
  const { t } = useTranslation();
  const when = useWhen();
  const cache = useQueryClient();
  const openSource = useOpenSource(projectId, onClose);
  const [mode, setMode] = useState<WritingMode>(initialMode);
  const [instruction, setInstruction] = useState<string | null>(null);
  const [includePrevious, setIncludePrevious] = useState(false);
  const [pending, setPending] = useState(false);
  const [partial, setPartial] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [fresh, setFresh] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const active = useRef<string | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const preferences = useQuery({ queryKey: queryKeys.ai, queryFn: commands.aiGetSettings });
  const list = useQuery({
    queryKey: queryKeys.aiConversations(projectId),
    queryFn: () => commands.aiConversations(projectId),
    gcTime: 0,
  });
  const history = useQuery({
    queryKey: queryKeys.aiHistory(projectId, conversation),
    queryFn: () => commands.aiHistory(projectId, conversation),
    enabled: !!conversation,
    gcTime: 0,
  });
  const turns = history.data ?? [];
  const last = turns.at(-1);
  const settings = preferences.data?.settings;
  const provider = settings?.lastTest?.provider ?? 'freellmapi';
  const local = provider === 'ollama';
  const model =
    settings?.enabled && (local || preferences.data?.hasKey) ? settings.lastTest?.model : null;
  const selection = review?.sources.find((s) => s.reason === 'selection');
  const canRevise = selection && !selection.truncated;
  const editorial = isEditorial(mode);
  const heading = editorial ? t(`assistant.modes.${mode}`) : t('assistant.open');
  const example = t(`assistant.examples.${mode}`);
  const draft = instruction ?? (editorial ? example : '');
  const prompt = draft.trim() || (mode === 'continuity' ? example : '');
  const ready =
    !!review?.sources.length && !!model && !!prompt && !pending && (!conversation || !!last);

  useEffect(
    () => () => {
      const id = active.current;
      active.current = null;
      if (id) void commands.aiCancel(id).catch(() => undefined);
    },
    [],
  );
  useEffect(() => {
    if (fresh || error) result.current?.focus();
  }, [fresh, error]);

  function choose(id: string) {
    onConversation(id);
    setIncludePrevious(false);
    setFresh('');
    setError(null);
    setInstruction(null);
  }

  async function erase() {
    setDeleting(true);
    try {
      await commands.aiDeleteConversation(projectId, conversation);
      choose('');
      setConfirm(false);
      cache.removeQueries({ queryKey: queryKeys.aiHistory(projectId, conversation) });
      await list.refetch();
    } catch (reason) {
      setDeleteError(reason);
    } finally {
      setDeleting(false);
    }
  }

  async function send() {
    if (!ready || !model || active.current) return;
    const id = crypto.randomUUID();
    active.current = id;
    setPending(true);
    setError(null);
    setFresh('');
    setPartial('');
    try {
      const turn = await commands.aiWrite(
        projectId,
        id,
        {
          model,
          provider,
          mode,
          instruction: prompt,
          context: review.context,
          reviewId: review.reviewId,
          conversationId: conversation || null,
          previousTurnId: includePrevious && last ? last.id : null,
        },
        (text) => {
          if (!editorial && mode !== 'continuity' && active.current === id)
            setPartial((old) => old + text);
        },
      );
      if (active.current !== id) return;
      cache.setQueryData<AiTurn[]>(queryKeys.aiHistory(projectId, turn.conversationId), [
        ...turns,
        turn,
      ]);
      onConversation(turn.conversationId);
      setFresh(turn.id);
      setInstruction(null);
      setIncludePrevious(false);
      void list.refetch();
    } catch (reason) {
      if (active.current === id) setError(reason);
    } finally {
      if (active.current === id) {
        active.current = null;
        setPartial('');
        setPending(false);
      }
    }
  }

  return (
    <div className="grid min-h-0 gap-5 md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="flex min-w-0 flex-col gap-3" aria-label={t('assistant.history')}>
        <Button variant="outline" disabled={pending} onClick={onBack} autoFocus>
          <ArrowLeft aria-hidden="true" />
          {t('assistant.back')}
        </Button>
        <h3 className="pt-1 font-serif text-base font-semibold">{t('assistant.history')}</h3>
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => {
            choose('');
          }}
        >
          <Plus aria-hidden="true" />
          {t('assistant.new')}
        </Button>
        {list.isPending ? (
          <LoadingState />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : (
          <ul className="min-h-0 max-h-[35vh] overflow-y-auto p-1">
            {list.data.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={item.id === conversation}
                  disabled={pending}
                  className="flex w-full flex-col items-start gap-1 rounded-sm p-2 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent"
                  onClick={() => {
                    if (item.id !== conversation) choose(item.id);
                  }}
                >
                  <span className="line-clamp-2 break-all">{item.title}</span>
                  <span className="text-xs text-muted-foreground">{when(item.updatedAt)}</span>
                </button>
              </li>
            ))}
            {!list.data.length ? (
              <li className="text-sm text-muted-foreground">{t('assistant.empty')}</li>
            ) : null}
          </ul>
        )}
        {conversation ? (
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setDeleteError(null);
              setConfirm(true);
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('assistant.delete')}
          </Button>
        ) : null}
      </aside>
      <section
        className="flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto px-1 pb-2 md:max-h-[65vh] md:border-l md:border-border md:pl-5"
        aria-label={heading}
      >
        <h3 className="font-serif text-lg font-semibold">{heading}</h3>
        {mode === 'continuity' ? (
          <GuardianTimeline projectId={projectId} onClose={onClose} />
        ) : null}
        {conversation && history.isPending ? (
          <LoadingState />
        ) : history.error ? (
          <ErrorState error={history.error} onRetry={() => void history.refetch()} />
        ) : null}
        {turns.length > 1 ? (
          <details className="text-sm">
            <summary className="cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {t('assistant.earlier', { count: turns.length - 1 })}
            </summary>
            <div className="mt-4 flex flex-col gap-4">
              {turns.slice(0, -1).map((turn) => (
                <WritingResult
                  onApplied={onApplied}
                  projectId={projectId}
                  key={turn.id}
                  turn={turn}
                  target={undefined}
                  revision={0}
                  openSource={openSource}
                  onClose={onClose}
                />
              ))}
            </div>
          </details>
        ) : null}
        <div tabIndex={-1} ref={result} className="outline-none">
          {last ? (
            <WritingResult
              onApplied={onApplied}
              projectId={projectId}
              key={last.id}
              turn={last}
              target={last.id === fresh && !pending ? target : undefined}
              revision={review?.revision ?? 0}
              openSource={openSource}
              onClose={onClose}
            />
          ) : null}
          {error ? (
            <ErrorState
              error={error}
              title={
                error instanceof AppError &&
                error.code === 'AI_RESPONSE' &&
                (editorial || mode === 'continuity')
                  ? t(editorial ? 'editorial.invalid' : 'canon.invalid')
                  : t('states.errorTitle')
              }
            />
          ) : null}
        </div>
        {pending ? (
          <div className="flex flex-col gap-3">
            <LoadingState label={t(editorial ? 'editorial.wait' : 'assistant.wait')} />
            <Button
              autoFocus
              variant="outline"
              className="self-start"
              onClick={() => {
                const id = active.current;
                if (id) void commands.aiCancel(id).catch(setError);
              }}
            >
              {t('assistant.cancel')}
            </Button>
            <p className="font-serif break-words whitespace-pre-wrap select-text">{partial}</p>
          </div>
        ) : !review?.sources.length ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{t('assistant.needReview')}</p>
            <Button onClick={onBack}>{t('assistant.review')}</Button>
          </div>
        ) : preferences.isPending ? (
          <LoadingState />
        ) : preferences.error ? (
          <ErrorState error={preferences.error} onRetry={() => void preferences.refetch()} />
        ) : !model ? (
          <p role="status">{t('assistant.disabled')}</p>
        ) : (
          <form
            className="flex min-w-0 flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <Field
              label={t('assistant.mode')}
              hint={
                editorial
                  ? t(`editorial.hints.${mode}`)
                  : mode === 'continuity'
                    ? t('canon.suggest')
                    : canRevise
                      ? ''
                      : t(
                          selection?.truncated
                            ? 'assistant.shorterSelection'
                            : 'assistant.selectionHint',
                        )
              }
            >
              {(control) => (
                <Select
                  {...control}
                  value={mode}
                  onChange={(event) => {
                    setError(null);
                    setMode(event.target.value as WritingMode);
                  }}
                >
                  <option value="continuity">{t('assistant.modes.continuity')}</option>
                  <option value="analyze">{t('assistant.modes.analyze')}</option>
                  <option value="revise" disabled={!canRevise}>
                    {t('assistant.modes.revise')}
                  </option>
                  <option value="suggest">{t('assistant.modes.suggest')}</option>
                  <optgroup label={t('editorial.open')}>
                    {editorialModes.map((item) => (
                      <option key={item} value={item}>
                        {t(`assistant.modes.${item}`)}
                      </option>
                    ))}
                  </optgroup>
                </Select>
              )}
            </Field>
            <Field
              label={t('assistant.prompt')}
              hint={mode === 'continuity' ? t('canon.defaultPrompt') : t('assistant.promptHint')}
            >
              {(control) => (
                <Textarea
                  {...control}
                  maxLength={600}
                  value={draft}
                  placeholder={example}
                  onChange={(event) => {
                    setInstruction(event.target.value);
                  }}
                />
              )}
            </Field>
            {editorial && draft !== example ? (
              <Button
                size="sm"
                variant="ghost"
                className="self-start"
                onClick={() => {
                  setInstruction(null);
                }}
              >
                {t('editorial.reset')}
              </Button>
            ) : null}
            {last ? (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={includePrevious}
                  onChange={(event) => {
                    setIncludePrevious(event.target.checked);
                  }}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                {t('assistant.previous')}
              </label>
            ) : null}
            {includePrevious && last ? (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">{t('assistant.lastSent')}</summary>
                <p className="mt-2 break-words whitespace-pre-wrap">{last.instruction}</p>
                <p className="mt-1 font-serif break-words whitespace-pre-wrap">{last.answer}</p>
              </details>
            ) : null}
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">
                {t('assistant.outgoing', { count: review.sources.length })}
              </summary>
              <SourceList sources={review.sources} openSource={openSource} />
            </details>
            <div className="border-l-2 border-primary pl-3 text-sm">
              <p className="font-medium break-words">
                {t(`providers.${provider}`)} · {model}
              </p>
              <p className="mt-1 text-muted-foreground">
                {local
                  ? t(includePrevious && last ? 'assistant.localPrevious' : 'assistant.local')
                  : includePrevious && last
                    ? t('assistant.externalPrevious')
                    : t('assistant.external')}
              </p>
              {local ? <p className="mt-1">{t('assistant.localReview')}</p> : null}
            </div>
            <Button type="submit" disabled={!ready} className="self-start">
              {t(`assistant.send.${provider}`)}
            </Button>
          </form>
        )}
      </section>
      <ConfirmDialog
        open={confirm}
        title={t('assistant.deleteTitle')}
        description={t('assistant.deleteHint')}
        confirmLabel={t('assistant.delete')}
        pendingLabel={t('assistant.deleting')}
        errorTitle={t('states.errorTitle')}
        pending={deleting}
        error={deleteError}
        onConfirm={() => void erase()}
        onClose={() => {
          if (!deleting) setConfirm(false);
        }}
      />
    </div>
  );
}
