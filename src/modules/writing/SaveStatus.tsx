import { CircleAlert, CircleCheck, CircleDot, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { formatTime } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

import type { SaveState } from './save-controller';

/**
 * Situação do salvamento do texto aberto. Só diz "Salvo" depois que o núcleo
 * confirma a gravação.
 */
export function SaveStatus({
  state,
  onRetry,
  onCopy,
  copied,
}: {
  state: SaveState;
  onRetry: () => void;
  onCopy: () => void;
  copied: 'idle' | 'done' | 'failed';
}) {
  const { t } = useTranslation();

  let icon = <CircleCheck aria-hidden="true" className="size-3.5 text-success" />;
  let label: string;
  switch (state.status) {
    case 'saved':
      label = state.savedAt
        ? t('writing.save.savedAt', { time: formatTime(state.savedAt) })
        : t('writing.save.nothingYet');
      break;
    case 'dirty':
      icon = <CircleDot aria-hidden="true" className="size-3.5 text-muted-foreground" />;
      label = t('writing.save.dirty');
      break;
    case 'saving':
      icon = <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />;
      label = t('writing.save.saving');
      break;
    case 'error':
      icon = <CircleAlert aria-hidden="true" className="size-3.5 text-destructive" />;
      label = t('writing.save.error');
      break;
    case 'conflict':
      icon = <CircleAlert aria-hidden="true" className="size-3.5 text-destructive" />;
      label = t('writing.save.conflict');
      break;
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      <p
        role="status"
        aria-live="polite"
        data-save-status={state.status}
        className={cn(
          'inline-flex items-center gap-1.5 text-[0.8125rem] whitespace-nowrap',
          state.status === 'error' || state.status === 'conflict'
            ? 'font-medium text-destructive'
            : 'text-muted-foreground',
        )}
      >
        {icon}
        {label}
      </p>
      {state.status === 'error' ? (
        <>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t('writing.save.retryNow')}
          </Button>
          <Button variant="ghost" size="sm" onClick={onCopy}>
            {t('writing.save.copy')}
          </Button>
          {copied !== 'idle' ? (
            <span role="status" className="text-[0.8125rem] text-muted-foreground">
              {copied === 'done' ? t('writing.save.copied') : t('writing.save.copyFailed')}
            </span>
          ) : null}
          <p className="basis-full text-right text-[0.8125rem] text-muted-foreground">
            {t('writing.save.errorHint')}
          </p>
        </>
      ) : null}
    </div>
  );
}
