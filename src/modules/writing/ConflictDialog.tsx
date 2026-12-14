import { useTranslation } from 'react-i18next';

import type { TextDocument } from '@/shared/api';
import { formatTime } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { plainText } from './plain-text';

function Version({ heading, text, empty }: { heading: string; text: string; empty: string }) {
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-2">
      <h3 className="text-[0.8125rem] font-semibold text-foreground">{heading}</h3>
      <div className="max-h-64 overflow-y-auto rounded-md border border-border bg-background p-3 font-serif text-[0.875rem] leading-relaxed whitespace-pre-wrap text-foreground">
        {text || <span className="text-muted-foreground italic">{empty}</span>}
      </div>
    </section>
  );
}

/**
 * O texto foi gravado por outro caminho desde que foi aberto. Nada é
 * sobrescrito sozinho: a pessoa vê as duas versões e escolhe qual fica.
 */
export function ConflictDialog({
  open,
  localText,
  stored,
  storedError,
  onRetryLoad,
  onKeepLocal,
  onUseStored,
}: {
  open: boolean;
  localText: string;
  stored: TextDocument | undefined;
  storedError: unknown;
  onRetryLoad: () => void;
  onKeepLocal: (stored: TextDocument) => void;
  onUseStored: (stored: TextDocument) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open}>
      <DialogContent
        hideClose
        title={t('writing.conflict.title')}
        description={t('writing.conflict.description')}
        className="max-w-3xl"
        onEscapeKeyDown={(event) => {
          event.preventDefault();
        }}
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
      >
        {stored ? (
          <div className="flex flex-col gap-4 sm:flex-row">
            <Version
              heading={t('writing.conflict.local')}
              text={localText}
              empty={t('writing.conflict.empty')}
            />
            <Version
              heading={
                stored.updatedAt
                  ? t('writing.conflict.storedAt', { time: formatTime(stored.updatedAt) })
                  : t('writing.conflict.stored')
              }
              text={plainText(stored.content)}
              empty={t('writing.conflict.empty')}
            />
          </div>
        ) : storedError ? (
          <ErrorState
            error={storedError}
            title={t('writing.conflict.loadError')}
            onRetry={onRetryLoad}
          />
        ) : (
          <LoadingState label={t('writing.conflict.loading')} />
        )}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={!stored}
            onClick={() => {
              if (stored) onUseStored(stored);
            }}
          >
            {t('writing.conflict.useStored')}
          </Button>
          <Button
            disabled={!stored}
            onClick={() => {
              if (stored) onKeepLocal(stored);
            }}
          >
            {t('writing.conflict.keepLocal')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
