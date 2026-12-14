import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { ErrorState, LoadingState } from '@/shared/ui/states';

import { useCheckText } from './check-text';
import { useTimelineChecks } from './queries';

export function GuardianTimeline({
  projectId,
  onClose,
}: {
  projectId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const checks = useTimelineChecks(projectId);
  const text = useCheckText();
  const open = checks.data?.checks.filter((check) => !check.ignored) ?? [];
  return (
    <section
      className="space-y-2 border-l-2 border-primary pl-3 text-sm"
      aria-label={t('canon.local')}
    >
      <h4 className="font-semibold">{t('canon.local')}</h4>
      <p className="text-xs text-muted-foreground">{t('canon.localHint')}</p>
      {checks.error ? (
        <ErrorState error={checks.error} onRetry={() => void checks.refetch()} />
      ) : !checks.data ? (
        <LoadingState />
      ) : open.length ? (
        <ul className="max-h-40 space-y-2 overflow-y-auto">
          {open.map((check) => (
            <li key={check.warning.key}>
              <span className="font-medium">
                {check.severity === 'conflict' ? t('canon.conflict') : t('canon.notice')} ·{' '}
              </span>
              {text(check.warning)}
            </li>
          ))}
        </ul>
      ) : (
        <p>{t('canon.clear')}</p>
      )}
      <Link
        to="/projects/$projectId/timeline/checks"
        params={{ projectId }}
        onClick={onClose}
        className="inline-block text-primary underline underline-offset-4"
      >
        {t('canon.inspect')}
      </Link>
    </section>
  );
}
