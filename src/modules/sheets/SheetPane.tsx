import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { UndoNotice } from '@/shared/ui/undo-notice';
import type { Category, EntitySheet } from '@/shared/api';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { EntitySheetView } from './EntitySheetView';
import { useAllEntities, useEntity, useRestoreEntity } from './queries';

/**
 * Área da ficha aberta, à direita do índice. Mostra também o aviso de
 * "foi para a lixeira", com o caminho de volta.
 */
export function SheetPane({
  projectId,
  entityId,
  categories,
  onSelect,
  onCleared,
}: {
  projectId: string;
  entityId: string | undefined;
  categories: Category[];
  onSelect: (sheet: EntitySheet) => void;
  onCleared: () => void;
}) {
  const { t } = useTranslation();
  const entity = useEntity(projectId, entityId);
  const all = useAllEntities(projectId);
  const restore = useRestoreEntity(projectId);
  const [deleted, setDeleted] = useState<EntitySheet | null>(null);

  return (
    <div className="h-full min-w-0 flex-1 overflow-y-auto">
      {deleted ? (
        <div className="mx-auto w-full max-w-[46rem] px-10 pt-6">
          <UndoNotice
            message={t('sheets.deleted', { name: deleted.name })}
            undoLabel={t('sheets.undoDelete')}
            onUndo={() => {
              restore.mutate(deleted.id, {
                onSuccess: (sheet) => {
                  setDeleted(null);
                  onSelect(sheet);
                },
              });
            }}
            onDismiss={() => {
              setDeleted(null);
            }}
          />
        </div>
      ) : null}
      {entityId === undefined ? (
        deleted ? null : (
          <p className="mx-auto w-full max-w-[46rem] px-10 pt-10 font-serif text-muted-foreground italic">
            {t('sheets.selectHint')}
          </p>
        )
      ) : entity.data && all.data ? (
        <EntitySheetView
          key={entity.data.id}
          sheet={entity.data}
          projectId={projectId}
          categories={categories}
          entities={all.data}
          onDeleted={(sheet) => {
            setDeleted(sheet);
            onCleared();
          }}
          onDuplicated={onSelect}
        />
      ) : entity.isError || all.isError ? (
        <div className="px-10 pt-8">
          <ErrorState
            error={entity.error ?? all.error}
            title={t('sheets.loadError')}
            onRetry={() => {
              void entity.refetch();
              void all.refetch();
            }}
          />
        </div>
      ) : (
        <LoadingState className="px-10 pt-8" label={t('sheets.loading')} />
      )}
    </div>
  );
}
