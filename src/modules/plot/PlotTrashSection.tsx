import { useTranslation } from 'react-i18next';

import { commands, type PlotTrashItem } from '@/shared/api';
import { TrashListSection } from '@/shared/ui/trash-list';

import { usePlotMutation, usePlotTrash } from './queries';

function restoreCommand(projectId: string, item: PlotTrashItem) {
  switch (item.kind) {
    case 'thread':
      return commands.plotThreadRestore(projectId, item.id);
    case 'board':
      return commands.boardRestore(projectId, item.id);
    case 'card':
      return commands.plotCardRestore(projectId, item.id);
    case 'arc':
      return commands.arcRestore(projectId, item.id);
  }
}

function purgeCommand(projectId: string, item: PlotTrashItem) {
  switch (item.kind) {
    case 'thread':
      return commands.plotThreadPurge(projectId, item.id);
    case 'board':
      return commands.boardPurge(projectId, item.id);
    case 'card':
      return commands.plotCardPurge(projectId, item.id);
    case 'arc':
      return commands.arcPurge(projectId, item.id);
  }
}

/** Linhas, quadros, cartões e arcos na lixeira do projeto: restaurar ou apagar de vez. */
export function PlotTrashSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const trash = usePlotTrash(projectId);
  const find = (id: string) => trash.data?.find((item) => item.id === id);
  const restore = usePlotMutation(projectId, async (id: string) => {
    const item = find(id);
    if (item) await restoreCommand(projectId, item);
  });
  const purge = usePlotMutation(projectId, async (id: string) => {
    const item = find(id);
    if (item) await purgeCommand(projectId, item);
  });
  return (
    <TrashListSection
      id="enredo-na-lixeira"
      title={t('plot.trash.title')}
      empty={t('plot.trash.empty')}
      items={trash.data?.map((item) => ({
        id: item.id,
        label: item.boardName === null ? item.title : `${item.title} (${item.boardName})`,
        kind: t(`plot.trash.kinds.${item.kind}`),
      }))}
      loading={trash.isPending}
      error={trash.error}
      onRetry={() => {
        void trash.refetch();
      }}
      restoreLabel={(name) => t('plot.trash.restoreItem', { name })}
      purgeLabel={(name) => t('plot.trash.purgeItem', { name })}
      purgeTitle={t('plot.trash.purgeDialog.title')}
      purgeDescription={(name) => t('plot.trash.purgeDialog.description', { name })}
      restore={restore}
      purge={purge}
    />
  );
}
