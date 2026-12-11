import { useTranslation } from 'react-i18next';

import { commands } from '@/shared/api';
import { TrashListSection } from '@/shared/ui/trash-list';

import { useAssetTrash, useFilesMutation } from './queries';

/** Arquivos na lixeira do projeto: restaurar ou apagar de vez (também do disco). */
export function AssetTrashSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const trash = useAssetTrash(projectId);
  const restore = useFilesMutation(projectId, (id: string) => commands.assetRestore(projectId, id));
  const purge = useFilesMutation(projectId, (id: string) => commands.assetPurge(projectId, id));
  return (
    <TrashListSection
      id="arquivos-na-lixeira"
      title={t('files.trash.title')}
      empty={t('files.trash.empty')}
      items={trash.data?.map((asset) => ({
        id: asset.id,
        label: asset.name,
        kind: t(`files.groupOne.${asset.group}`),
      }))}
      loading={trash.isPending}
      error={trash.error}
      onRetry={() => {
        void trash.refetch();
      }}
      restoreLabel={(name) => t('files.trash.restoreItem', { name })}
      purgeLabel={(name) => t('files.trash.purgeItem', { name })}
      purgeTitle={t('files.trash.purgeDialog.title')}
      purgeDescription={(name) => t('files.trash.purgeDialog.description', { name })}
      restore={restore}
      purge={purge}
    />
  );
}
