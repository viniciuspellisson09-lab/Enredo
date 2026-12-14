import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from './button';
import { ConfirmDialog } from './confirm-dialog';
import { PageSection } from './page';
import { ErrorState, LoadingState } from './states';

export interface TrashListItem {
  id: string;
  label: string;
  /** Texto miúdo antes do nome, por exemplo o tipo do arquivo. */
  kind?: string;
}

/**
 * Uma seção da Lixeira (notas, arquivos): restaurar ou apagar de vez, com
 * confirmação.
 */
export function TrashListSection({
  id,
  title,
  empty,
  items,
  loading,
  error,
  onRetry,
  restoreLabel,
  purgeLabel,
  purgeTitle,
  purgeDescription,
  restore,
  purge,
}: {
  id: string;
  title: string;
  empty: string;
  items: TrashListItem[] | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  restoreLabel: (name: string) => string;
  purgeLabel: (name: string) => string;
  purgeTitle: string;
  purgeDescription: (name: string) => string;
  restore: { mutate: (id: string) => void; isPending: boolean; error: unknown };
  purge: {
    mutate: (id: string, options: { onSuccess: () => void }) => void;
    reset: () => void;
    isPending: boolean;
    error: unknown;
  };
}) {
  const { t } = useTranslation();
  const [purging, setPurging] = useState<TrashListItem | null>(null);
  const busy = restore.isPending || purge.isPending;

  return (
    <PageSection id={id} title={title}>
      {restore.error ? <ErrorState error={restore.error} title={t('trash.actionError')} /> : null}
      {loading ? (
        <LoadingState label={t('trash.loading')} />
      ) : error ? (
        <ErrorState error={error} title={t('trash.loadError')} onRetry={onRetry} />
      ) : !items || items.length === 0 ? (
        <p className="text-muted-foreground">{empty}</p>
      ) : (
        <ul aria-label={title} className="-mt-4 flex flex-col">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-4 border-b border-border px-1 py-3.5"
            >
              <p className="min-w-0 flex-1 break-words text-foreground">
                {item.kind ? <span className="text-muted-foreground">{item.kind}: </span> : null}
                {item.label}
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={restoreLabel(item.label)}
                onClick={() => {
                  restore.mutate(item.id);
                }}
              >
                {t('trash.restore')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                aria-label={purgeLabel(item.label)}
                onClick={() => {
                  purge.reset();
                  setPurging(item);
                }}
              >
                {t('trash.purge')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={purging !== null}
        title={purgeTitle}
        description={purgeDescription(purging?.label ?? '')}
        confirmLabel={t('trash.purgeDialog.confirm')}
        pendingLabel={t('trash.purgeDialog.purging')}
        errorTitle={t('trash.purgeDialog.submitError')}
        pending={purge.isPending}
        error={purge.error}
        onConfirm={() => {
          if (!purging) return;
          purge.mutate(purging.id, {
            onSuccess: () => {
              setPurging(null);
            },
          });
        }}
        onClose={() => {
          setPurging(null);
        }}
      />
    </PageSection>
  );
}
