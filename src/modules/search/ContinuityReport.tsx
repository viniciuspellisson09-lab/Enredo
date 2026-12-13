import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { commands, queryKeys, type AiTurn, type SearchHit } from '@/shared/api';
import { useWhen } from '@/shared/i18n/use-when';
import { Button } from '@/shared/ui/button';
import { ErrorState } from '@/shared/ui/states';

interface Props {
  turn: AiTurn;
  projectId: string;
  onApplied: () => void;
  openSource: (hit: SearchHit) => void;
}

export function ContinuityReport({ turn, projectId, openSource, onApplied }: Props) {
  const { t } = useTranslation();
  const when = useWhen();
  const cache = useQueryClient();
  const [review, setReview] = useState<number | null>(null);
  const decision = useMutation({
    mutationFn: ({ index, accept }: { index: number; accept: boolean }) =>
      commands.canonDecide(projectId, turn.id, index, accept),
    onSuccess: (updated, { accept }) => {
      if (accept) onApplied();
      setReview(null);
      cache.setQueryData<AiTurn[]>(queryKeys.aiHistory(projectId, turn.conversationId), (old) =>
        old?.map((item) => (item.id === updated.id ? updated : item)),
      );
      void cache.invalidateQueries({ queryKey: queryKeys.sheets(projectId) });
    },
  });
  return (
    <div className="space-y-5">
      {turn.issues.map(({ finding, accepted, decidedAt }, index) => {
        const proposal = finding.proposal;
        const destination = proposal ? turn.sources[proposal.source - 1] : undefined;
        const fact = proposal ? destination?.facts[proposal.field - 1] : undefined;
        const busy = decision.isPending;
        return (
          <section key={index} className="space-y-3 border-t border-border pt-3 text-sm">
            <h5 className="font-semibold">{t('canon.issue', { number: index + 1 })}</h5>
            <p className="break-words">{finding.reason}</p>
            {[finding.first, finding.second].map((side, i) => {
              const source = turn.sources[side.source - 1];
              if (!source) return null;
              const title = source.hit.title || t('relationships.untitled');
              return (
                <div key={i} className="border-l-2 border-border pl-3">
                  <button
                    type="button"
                    className="text-left text-xs font-semibold break-words text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={t('canon.evidence', { number: side.source, title })}
                    onClick={() => {
                      openSource(source.hit);
                    }}
                  >
                    F{side.source} · {title}
                  </button>
                  <blockquote className="font-serif text-base break-words whitespace-pre-wrap select-text">
                    {side.quote}
                  </blockquote>
                </div>
              );
            })}
            {proposal && fact && destination ? (
              <div className="space-y-2 rounded-md border border-border p-3">
                <p className="font-medium break-words">
                  {destination.hit.title} · {fact.label} · {t(`canon.status.${fact.status}`)}
                </p>
                <p className="text-xs text-muted-foreground">{t('canon.original')}</p>
                <p className="break-words whitespace-pre-wrap select-text">{fact.value}</p>
                <p className="text-xs text-muted-foreground">{t('canon.replacement')}</p>
                <p className="break-words whitespace-pre-wrap select-text">{proposal.value}</p>
              </div>
            ) : null}
            {accepted !== null ? (
              <p role="status" className="text-muted-foreground">
                {accepted
                  ? t('canon.applied')
                  : proposal
                    ? t('canon.declined')
                    : t('canon.dismissed')}{' '}
                {decidedAt ? when(decidedAt) : null}
              </p>
            ) : review === index && proposal && fact ? (
              <div className="space-y-2">
                <p>{t('canon.keep')}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={busy}
                    onClick={() => {
                      decision.mutate({ index, accept: true });
                    }}
                  >
                    {t('canon.approve')}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setReview(null);
                    }}
                  >
                    {t('canon.cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {proposal && fact ? (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      decision.reset();
                      setReview(index);
                    }}
                  >
                    {t('canon.review')}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    decision.mutate({ index, accept: false });
                  }}
                >
                  {proposal ? t('canon.decline') : t('canon.dismiss')}
                </Button>
              </div>
            )}
            {decision.error && decision.variables.index === index ? (
              <ErrorState error={decision.error} />
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
