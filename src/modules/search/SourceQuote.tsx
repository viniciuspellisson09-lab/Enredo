import { useTranslation } from 'react-i18next';

import type { ContextSource, Evidence, SearchHit } from '@/shared/api';

interface Props {
  evidence: Evidence;
  sources: ContextSource[];
  openSource: (hit: SearchHit) => void;
}

export function SourceQuote({ evidence, sources, openSource }: Props) {
  const { t } = useTranslation();
  const source = sources[evidence.source - 1];
  if (!source?.excerpt.includes(evidence.quote)) return null;
  const title = source.hit.title || t('relationships.untitled');
  return (
    <div className="border-l-2 border-border pl-3">
      <button
        type="button"
        className="text-left text-xs font-semibold break-words text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={t('canon.evidence', { number: evidence.source, title })}
        onClick={() => {
          openSource(source.hit);
        }}
      >
        F{evidence.source} · {title}
      </button>
      <blockquote className="font-serif text-base break-words whitespace-pre-wrap select-text">
        {evidence.quote}
      </blockquote>
    </div>
  );
}
