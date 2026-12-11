import { useTranslation } from 'react-i18next';

import { commands } from '@/shared/api';
import { TrashListSection } from '@/shared/ui/trash-list';

import { useNoteMutation, useNoteTrash } from './queries';

/** Notas na lixeira do projeto: restaurar ou apagar de vez. */
export function NoteTrashSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const trash = useNoteTrash(projectId);
  const restore = useNoteMutation(projectId, (id: string) => commands.noteRestore(projectId, id));
  const purge = useNoteMutation(projectId, (id: string) => commands.notePurge(projectId, id));
  return (
    <TrashListSection
      id="notas-na-lixeira"
      title={t('notes.trash.title')}
      empty={t('notes.trash.empty')}
      items={trash.data?.map((note) => ({ id: note.id, label: note.title }))}
      loading={trash.isPending}
      error={trash.error}
      onRetry={() => {
        void trash.refetch();
      }}
      restoreLabel={(name) => t('notes.trash.restoreItem', { name })}
      purgeLabel={(name) => t('notes.trash.purgeItem', { name })}
      purgeTitle={t('notes.trash.purgeDialog.title')}
      purgeDescription={(name) => t('notes.trash.purgeDialog.description', { name })}
      restore={restore}
      purge={purge}
    />
  );
}
