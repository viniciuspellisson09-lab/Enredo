import { diffWordsWithSpace } from 'diff';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AiTurn, ContextSource, SearchHit } from '@/shared/api';
import { useWhen } from '@/shared/i18n/use-when';
import { formatNumber } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';

import { ContinuityReport } from './ContinuityReport';
import type { WritingTarget } from './ContextDialog';
import { EditorialResult } from './EditorialResult';
import { isEditorial } from './editorial-modes';

type OpenSource = (hit: SearchHit) => void;

export function SourceList({
  sources,
  openSource,
}: {
  sources: ContextSource[];
  openSource: OpenSource;
}) {
  const { t } = useTranslation();
  return (
    <ol className="flex flex-col gap-3 py-2">
      {sources.map(({ key, hit, excerpt, truncated }, index) => (
        <li key={key}>
          <Button
            variant="ghost"
            size="sm"
            className="max-w-full px-0 text-primary"
            onClick={() => {
              openSource(hit);
            }}
          >
            <span className="truncate">
              F{index + 1} · {hit.title || t('relationships.untitled')}
            </span>
          </Button>
          <p className="text-xs text-muted-foreground">
            {hit.context}
            {truncated ? ' · ' + t('aiContext.cut') : ''}
          </p>
          <blockquote className="mt-1 border-l-2 border-border pl-3 font-serif break-words whitespace-pre-wrap select-text">
            {excerpt}
          </blockquote>
        </li>
      ))}
    </ol>
  );
}

/** A resposta não fornece URLs ou destinos. Só referências desta troca são interativas. */
function Answer({ turn, openSource }: { turn: AiTurn; openSource: OpenSource }) {
  const { t } = useTranslation();
  return (
    <p className="font-serif leading-relaxed break-words whitespace-pre-wrap select-text">
      {turn.answer.split(/(\[F[1-9]\d*\])/u).map((part, i) => {
        const source = i % 2 === 1 ? turn.sources[Number(part.slice(2, -1)) - 1] : undefined;
        if (!source) return part;
        return (
          <button
            key={i}
            type="button"
            className="rounded-sm font-sans text-sm text-primary underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={t('aiContext.open', {
              reference: part.slice(1, -1),
              title: source.hit.title || t('relationships.untitled'),
            })}
            onClick={() => {
              openSource(source.hit);
            }}
          >
            {part}
          </button>
        );
      })}
    </p>
  );
}

type Change = NonNullable<ReturnType<WritingTarget['preview']>>;

function Comparison({
  change,
  revision,
  onClose,
}: {
  change: Change;
  revision: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<'ready' | 'applying' | 'changed'>('ready');
  // Limita o custo de comparar trechos muito diferentes. Se necessário,
  // mostra a substituição integral, preservando todas as palavras e espaços.
  const pieces = useMemo(
    () =>
      diffWordsWithSpace(change.before, change.after, { maxEditLength: 512 }) ?? [
        { removed: true, added: false, value: change.before },
        { removed: false, added: true, value: change.after },
      ],
    [change.before, change.after],
  );
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function apply() {
    setState('applying');
    try {
      if (await change.apply(revision, () => mounted.current)) {
        onClose();
        return;
      }
    } catch {
      // Se a revisão gravada não puder ser confirmada, o manuscrito fica intacto.
    }
    setState('changed');
  }
  return (
    <section
      aria-label={t('assistant.diff')}
      className="flex flex-col gap-2 rounded-md border border-border p-3"
    >
      <h4 className="font-medium">{t('assistant.diff')}</h4>
      {change.before && change.before !== change.after ? (
        <p className="text-xs text-muted-foreground">{t('assistant.compareHint')}</p>
      ) : null}
      <p className="font-serif leading-relaxed break-words whitespace-pre-wrap select-text">
        {change.left}
        {pieces.map((part, i) => {
          if (part.removed)
            return (
              <del key={i} className="bg-destructive/10 decoration-destructive">
                <span className="sr-only">{t('assistant.removal')} </span>
                {part.value}
              </del>
            );
          if (part.added)
            return (
              <ins key={i} className="bg-success/10 decoration-success underline-offset-4">
                <span className="sr-only">{t('assistant.addition')} </span>
                {part.value}
              </ins>
            );
          return part.value;
        })}
        {change.right}
      </p>
      {state === 'changed' ? (
        <p role="alert">{t('assistant.changed')}</p>
      ) : change.before === change.after ? (
        <p>{t('assistant.identical')}</p>
      ) : (
        <Button className="self-start" disabled={state !== 'ready'} onClick={() => void apply()}>
          {change.before ? t('assistant.replace') : t('assistant.insert')}
        </Button>
      )}
    </section>
  );
}

export function WritingResult({
  onApplied,
  projectId,
  turn,
  openSource,
  target,
  revision,
  onClose,
}: {
  onApplied: () => void;
  projectId: string;
  turn: AiTurn;
  openSource: OpenSource;
  target: WritingTarget | undefined;
  revision: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const when = useWhen();
  const { metrics } = turn;
  const change =
    (turn.mode === 'revise' || turn.mode === 'suggest') && target
      ? target.preview(turn.mode === 'revise', turn.answer)
      : null;
  return (
    <article className="flex min-w-0 flex-col gap-2 border-b border-border pb-4">
      <p className="text-xs text-muted-foreground">
        {t(`assistant.modes.${turn.mode}`)} · {when(turn.createdAt)}
      </p>
      <h4 className="font-medium break-words whitespace-pre-wrap select-text">
        {turn.instruction}
      </h4>
      {isEditorial(turn.mode) && turn.editorial ? (
        <EditorialResult report={turn.editorial} sources={turn.sources} openSource={openSource} />
      ) : turn.mode === 'continuity' && turn.issues.length ? (
        <ContinuityReport
          onApplied={onApplied}
          projectId={projectId}
          turn={turn}
          openSource={openSource}
        />
      ) : change ? (
        <Comparison change={change} revision={revision} onClose={onClose} />
      ) : (
        <Answer turn={turn} openSource={openSource} />
      )}
      {target && !change && (turn.mode === 'revise' || turn.mode === 'suggest') ? (
        <p className="text-sm text-muted-foreground">{t('assistant.manual')}</p>
      ) : null}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">
          {t('assistant.receipt', { count: turn.sources.length })}
        </summary>
        <div className="mt-2 text-xs break-words text-muted-foreground">
          <p>
            {t(`providers.${metrics.provider}`)} · {t('settings.ai.requested')} · {metrics.model}
          </p>
          <p>
            {t('settings.ai.route')} · {metrics.route ?? t('settings.ai.unknown')}
          </p>
          <p>{t('settings.ai.timing', { first: metrics.firstTextMs, total: metrics.elapsedMs })}</p>
          {metrics.outputTokens !== null ? (
            <p>{t('settings.ai.tokens', { count: metrics.outputTokens })}</p>
          ) : null}
          {metrics.remainingTokens !== null ? (
            <p>
              {t('settings.ai.quota')} · {formatNumber(metrics.remainingTokens)}
            </p>
          ) : null}
          {turn.previousTurnId ? <p>{t('assistant.includedPrevious')}</p> : null}
        </div>
        <SourceList sources={turn.sources} openSource={openSource} />
      </details>
    </article>
  );
}
