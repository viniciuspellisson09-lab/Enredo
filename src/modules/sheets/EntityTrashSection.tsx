import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { EntitySummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { PageSection } from '@/shared/ui/page';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { useCategories, useEntityTrash, usePurgeEntity, useRestoreEntity } from './queries';

/** Fichas na lixeira do projeto: restaurar ou apagar de vez. */
export function EntityTrashSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const trash = useEntityTrash(projectId);
  const categories = useCategories(projectId);
  const restore = useRestoreEntity(projectId);
  const purge = usePurgeEntity(projectId);
  const [purging, setPurging] = useState<EntitySummary | null>(null);
  const busy = restore.isPending || purge.isPending;
  const categoryName = (id: string) =>
    categories.data?.find((category) => category.id === id)?.name ?? '';

  return (
    <PageSection id="fichas-na-lixeira" title={t('sheets.trash.title')}>
      {restore.error ? <ErrorState error={restore.error} title={t('trash.actionError')} /> : null}
      {trash.isPending ? (
        <LoadingState label={t('trash.loading')} />
      ) : trash.isError ? (
        <ErrorState
          error={trash.error}
          title={t('trash.loadError')}
          onRetry={() => {
            void trash.refetch();
          }}
        />
      ) : trash.data.length === 0 ? (
        <p className="text-muted-foreground">{t('sheets.trash.empty')}</p>
      ) : (
        <ul aria-label={t('sheets.trash.title')} className="-mt-4 flex flex-col">
          {trash.data.map((entity) => (
            <li
              key={entity.id}
              className="flex items-center gap-4 border-b border-border px-1 py-3.5"
            >
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="break-words text-foreground">
                  <span className="text-muted-foreground">{categoryName(entity.categoryId)}: </span>
                  {entity.name}
                </p>
                {entity.summary ? (
                  <p className="line-clamp-1 text-[0.8125rem] text-muted-foreground">
                    {entity.summary}
                  </p>
                ) : null}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={t('sheets.trash.restoreItem', { name: entity.name })}
                onClick={() => {
                  restore.mutate(entity.id);
                }}
              >
                {t('trash.restore')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                aria-label={t('sheets.trash.purgeItem', { name: entity.name })}
                onClick={() => {
                  purge.reset();
                  setPurging(entity);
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
        title={t('sheets.trash.purgeDialog.title')}
        description={t('sheets.trash.purgeDialog.description', { name: purging?.name ?? '' })}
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
