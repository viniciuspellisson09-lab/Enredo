import { FileUp, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { BackupCheck, ProjectSummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Page, PageHeader, PageSection } from '@/shared/ui/page';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states';

import { DeleteProjectDialog } from './DeleteProjectDialog';
import { DuplicateProjectDialog } from './DuplicateProjectDialog';
import { ForgetProjectDialog } from './ForgetProjectDialog';
import { ProjectCard, type ProjectCardActions } from './ProjectCard';
import { ProjectFormDialog } from './ProjectFormDialog';
import { useChooseBackupFile, useLibrary, useSetProjectArchived } from './queries';
import { RestoreBackupDialog } from './RestoreBackupDialog';

type OpenDialog =
  | { kind: 'create' }
  | { kind: 'edit'; project: ProjectSummary }
  | { kind: 'duplicate'; project: ProjectSummary }
  | { kind: 'forget'; project: ProjectSummary }
  | { kind: 'delete'; project: ProjectSummary }
  | { kind: 'restore'; check: BackupCheck };

function ProjectList({
  id,
  title,
  description,
  projects,
  actions,
}: {
  id: string;
  title: string;
  description?: string;
  projects: ProjectSummary[];
  actions: ProjectCardActions;
}) {
  return (
    <PageSection id={id} title={title} description={description}>
      <ul className="-mt-4 flex flex-col">
        {projects.map((project) => (
          <ProjectCard key={project.id} project={project} actions={actions} />
        ))}
      </ul>
    </PageSection>
  );
}

export function LibraryPage() {
  const { t } = useTranslation();
  const library = useLibrary();
  const setArchived = useSetProjectArchived();
  const chooseBackup = useChooseBackupFile();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

  const closeDialog = () => {
    setDialog(null);
  };
  const actions: ProjectCardActions = {
    onEdit: (project) => {
      setDialog({ kind: 'edit', project });
    },
    onDuplicate: (project) => {
      setDialog({ kind: 'duplicate', project });
    },
    onSetArchived: (project, archived) => {
      setArchived.mutate({ id: project.id, archived });
    },
    onForget: (project) => {
      setDialog({ kind: 'forget', project });
    },
    onDelete: (project) => {
      setDialog({ kind: 'delete', project });
    },
  };
  // O seletor de arquivos é do sistema; o núcleo confere o arquivo escolhido.
  const importBackup = () => {
    chooseBackup.mutate(undefined, {
      onSuccess: (check) => {
        if (check) setDialog({ kind: 'restore', check });
      },
    });
  };
  const importButton = (
    <Button variant="outline" disabled={chooseBackup.isPending} onClick={importBackup}>
      <FileUp aria-hidden="true" />
      {chooseBackup.isPending ? t('backup.import.opening') : t('backup.import.action')}
    </Button>
  );

  const projects = library.data ?? [];
  const active = projects.filter((project) => project.archivedAt === null);
  const archived = projects.filter((project) => project.archivedAt !== null);
  const openCreate = () => {
    setDialog({ kind: 'create' });
  };

  return (
    <Page className="max-w-4xl">
      <PageHeader
        title={t('library.title')}
        description={t('library.description')}
        actions={
          projects.length > 0 ? (
            <>
              {importButton}
              <Button onClick={openCreate}>
                <Plus aria-hidden="true" />
                {t('library.newProject')}
              </Button>
            </>
          ) : undefined
        }
      />

      {setArchived.error ? (
        <ErrorState error={setArchived.error} title={t('library.actionError')} />
      ) : null}
      {chooseBackup.error ? (
        <ErrorState error={chooseBackup.error} title={t('backup.import.error')} />
      ) : null}

      {library.isPending ? (
        <LoadingState label={t('library.loading')} />
      ) : library.isError ? (
        <ErrorState
          error={library.error}
          title={t('library.loadError')}
          onRetry={() => {
            void library.refetch();
          }}
        />
      ) : projects.length === 0 ? (
        <EmptyState
          title={t('library.emptyTitle')}
          description={t('library.emptyDescription')}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={openCreate}>
                <Plus aria-hidden="true" />
                {t('library.emptyAction')}
              </Button>
              {importButton}
            </div>
          }
        />
      ) : (
        <>
          {active.length > 0 ? (
            <ProjectList
              id="projetos"
              title={t('library.activeTitle')}
              projects={active}
              actions={actions}
            />
          ) : (
            <p className="text-muted-foreground">{t('library.noActive')}</p>
          )}
          {archived.length > 0 ? (
            <ProjectList
              id="arquivados"
              title={t('library.archivedTitle')}
              description={t('library.archivedDescription')}
              projects={archived}
              actions={actions}
            />
          ) : null}
        </>
      )}

      <ProjectFormDialog
        open={dialog?.kind === 'create' || dialog?.kind === 'edit'}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
        project={dialog?.kind === 'edit' ? dialog.project : undefined}
      />
      <DuplicateProjectDialog
        project={dialog?.kind === 'duplicate' ? dialog.project : undefined}
        onClose={closeDialog}
      />
      <ForgetProjectDialog
        project={dialog?.kind === 'forget' ? dialog.project : undefined}
        onClose={closeDialog}
      />
      <DeleteProjectDialog
        project={dialog?.kind === 'delete' ? dialog.project : undefined}
        onClose={closeDialog}
      />
      <RestoreBackupDialog
        check={dialog?.kind === 'restore' ? dialog.check : undefined}
        onClose={closeDialog}
      />
    </Page>
  );
}
