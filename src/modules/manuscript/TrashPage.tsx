import { useParams } from '@tanstack/react-router';
import { BookMarked, BookText, FileText, Layers, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AssetTrashSection } from '@/modules/files';
import { NoteTrashSection } from '@/modules/notes';
import { PlotTrashSection } from '@/modules/plot';
import { EntityTrashSection } from '@/modules/sheets';
import type { TrashItem, TrashKind } from '@/shared/api';
import { formatDate } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Page, PageHeader, PageSection } from '@/shared/ui/page';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { useEmptyTrash, usePurgeFromTrash, useRestoreFromTrash, useTrash } from './queries';

const KIND_ICONS: Record<TrashKind, LucideIcon> = {
  book: BookMarked,
  part: Layers,
  chapter: BookText,
  scene: FileText,
};

function useTrashTitle() {
  const { t } = useTranslation();
  return (item: TrashItem) =>
    item.title || (item.kind === 'book' ? '' : t(`structure.untitled.${item.kind}`));
}

function TrashRow({
  item,
  busy,
  onRestore,
  onPurge,
}: {
  item: TrashItem;
  busy: boolean;
  onRestore: () => void;
  onPurge: () => void;
}) {
  const { t } = useTranslation();
  const title = useTrashTitle()(item);
  const Icon = KIND_ICONS[item.kind];
  const origin =
    item.kind === 'book'
      ? null
      : item.parentTitle !== null
        ? t('trash.fromParent', {
            book: item.bookTitle,
            parent: item.parentTitle || t('structure.untitled.chapter'),
          })
        : t('trash.fromBook', { book: item.bookTitle });

  return (
    <li
      data-trash-id={item.id}
      className="flex items-start gap-4 border-b border-border px-1 py-3.5"
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-medium break-words text-foreground">
          <span className="font-normal text-muted-foreground">
            {t(`trash.kinds.${item.kind}`)}:{' '}
          </span>
          {title}
        </p>
        <p className="text-[0.8125rem] break-words text-muted-foreground">
          {[
            origin,
            item.descendantCount > 0 ? t('trash.contents', { count: item.descendantCount }) : null,
            t('trash.deletedAt', { date: formatDate(item.deletedAt) }),
          ]
            .filter((piece) => piece !== null)
            .join(' · ')}
        </p>
        {item.restorable ? null : (
          <p className="text-[0.8125rem] text-muted-foreground">{t('trash.notRestorable')}</p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !item.restorable}
          aria-label={t('trash.restoreItem', { title })}
          onClick={onRestore}
        >
          {t('trash.restore')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          aria-label={t('trash.purgeItem', { title })}
          onClick={onPurge}
        >
          {t('trash.purge')}
        </Button>
      </div>
    </li>
  );
}

/** Lixeira do projeto: restaurar o que foi excluído ou apagar de vez. */
export function TrashPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId/trash' });
  const trash = useTrash(projectId);
  const restore = useRestoreFromTrash(projectId);
  const purge = usePurgeFromTrash(projectId);
  const emptyTrash = useEmptyTrash(projectId);
  const titleOf = useTrashTitle();
  const [purging, setPurging] = useState<TrashItem | null>(null);
  const [emptying, setEmptying] = useState(false);

  const items = trash.data ?? [];
  const busy = restore.isPending || purge.isPending || emptyTrash.isPending;

  return (
    <Page>
      <PageHeader title={t('trash.title')} description={t('trash.description')} />

      {restore.error ? <ErrorState error={restore.error} title={t('trash.actionError')} /> : null}

      <PageSection
        id="manuscrito-na-lixeira"
        title={t('trash.manuscriptTitle')}
        actions={
          items.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                emptyTrash.reset();
                setEmptying(true);
              }}
            >
              {t('trash.emptyAll')}
            </Button>
          ) : null
        }
      >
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
        ) : items.length === 0 ? (
          <p className="text-muted-foreground">{t('trash.empty')}</p>
        ) : (
          <ul aria-label={t('trash.listLabel')} className="-mt-4 flex flex-col">
            {items.map((item) => (
              <TrashRow
                key={item.id}
                item={item}
                busy={busy}
                onRestore={() => {
                  restore.mutate(item.id);
                }}
                onPurge={() => {
                  purge.reset();
                  setPurging(item);
                }}
              />
            ))}
          </ul>
        )}
      </PageSection>

      <ConfirmDialog
        open={purging !== null}
        title={t('trash.purgeDialog.title')}
        description={t('trash.purgeDialog.description', {
          title: purging ? titleOf(purging) : '',
        })}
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
      <ConfirmDialog
        open={emptying}
        title={t('trash.emptyDialog.title')}
        description={t('trash.emptyDialog.description', { count: items.length })}
        confirmLabel={t('trash.emptyDialog.confirm')}
        pendingLabel={t('trash.emptyDialog.emptying')}
        errorTitle={t('trash.emptyDialog.submitError')}
        pending={emptyTrash.isPending}
        error={emptyTrash.error}
        onConfirm={() => {
          emptyTrash.mutate(undefined, {
            onSuccess: () => {
              setEmptying(false);
            },
          });
        }}
        onClose={() => {
          setEmptying(false);
        }}
      />
      <EntityTrashSection projectId={projectId} />
      <PlotTrashSection projectId={projectId} />
      <NoteTrashSection projectId={projectId} />
      <AssetTrashSection projectId={projectId} />
    </Page>
  );
}
