import { useTranslation } from 'react-i18next';

import type { ContextSource, EditorialReport, SearchHit } from '@/shared/api';

import { SourceQuote } from './SourceQuote';

interface Props {
  report: EditorialReport;
  sources: ContextSource[];
  openSource: (hit: SearchHit) => void;
}

export function EditorialResult({ report, sources, openSource }: Props) {
  const { t } = useTranslation();
  return (
    <div className="divide-y divide-border text-sm leading-relaxed">
      {report.items.map((item, index) => (
        <section className="space-y-3 py-3" key={index}>
          <h5 className="font-serif text-lg font-semibold">{t(`editorial.focus.${item.focus}`)}</h5>
          <p className="break-words whitespace-pre-wrap select-text">{item.reading}</p>
          {item.evidence.map((evidence, i) => (
            <SourceQuote key={i} evidence={evidence} sources={sources} openSource={openSource} />
          ))}
          {item.suggestion ? (
            <p className="break-words whitespace-pre-wrap select-text">
              <span className="block text-xs font-semibold text-muted-foreground">
                {t('editorial.suggestion')}
              </span>
              {item.suggestion}
            </p>
          ) : null}
        </section>
      ))}
      {report.gap ? (
        <section className="space-y-1 py-3">
          <h5 className="font-semibold">
            {report.items.length ? t('editorial.gap') : t('editorial.insufficient')}
          </h5>
          <p className="break-words whitespace-pre-wrap select-text">{report.gap}</p>
          <p className="text-muted-foreground">{t('editorial.expand')}</p>
        </section>
      ) : null}
      <p className="pt-2 text-xs text-muted-foreground">{t('editorial.notice')}</p>
    </div>
  );
}
