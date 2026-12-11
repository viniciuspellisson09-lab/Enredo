import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Archive, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ProjectBackupsSection } from '@/modules/backup';
import { DeleteProjectDialog, ProjectFormDialog, useSetProjectArchived } from '@/modules/library';
import { BooksSection, MaintenanceSection } from '@/modules/manuscript';
import { DailyGoalSection } from '@/modules/writing';
import { commands, queryKeys, type ProjectSummary } from '@/shared/api';
import { formatDate } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { Page, PageSection } from '@/shared/ui/page';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { PreviousSessionNotice } from './PreviousSessionNotice';
import { ProjectCoverSection } from './ProjectCoverSection';

function ProjectDetailsView({ project }: { project: ProjectSummary }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const setArchived = useSetProjectArchived();
  const navigate = useNavigate();

  return (
    <>
      <header className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-6">
          <h1 className="min-w-0 font-serif text-[1.75rem] leading-tight font-semibold tracking-[-0.015em] break-words text-foreground">
            {project.name}
          </h1>
          <Button
            variant="outline"
            onClick={() => {
              setEditing(true);
            }}
          >
            <Pencil aria-hidden="true" />
            {t('project.edit')}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground">
          {project.genre ? (
            <>
              <span className="font-serif text-[0.875rem] text-foreground/80 italic">
                {project.genre}
              </span>
              <span aria-hidden="true">·</span>
            </>
          ) : null}
          <span>{t('project.created', { date: formatDate(project.createdAt) })}</span>
          <span aria-hidden="true">·</span>
          <span>{t('project.updated', { date: formatDate(project.updatedAt) })}</span>
        </div>
        <p className="max-w-prose font-serif text-[1.0625rem] leading-relaxed break-words whitespace-pre-line text-foreground/85">
          {project.description || t('project.noDescription')}
        </p>
      </header>

      {project.archivedAt !== null ? (
        <div className="flex items-center justify-between gap-4 border-l-2 border-muted-foreground/60 py-1 pl-4">
          <p className="flex items-center gap-2 text-foreground">
            <Archive aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            {t('project.archivedNotice')}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={setArchived.isPending}
            onClick={() => {
              setArchived.mutate({ id: project.id, archived: false });
            }}
          >
            {t('project.unarchive')}
          </Button>
        </div>
      ) : null}
      {setArchived.error ? (
        <ErrorState error={setArchived.error} title={t('library.actionError')} />
      ) : null}

      <PreviousSessionNotice projectId={project.id} />
      <BooksSection projectId={project.id} />
      <DailyGoalSection projectId={project.id} />
      <ProjectCoverSection project={project} />
      <MaintenanceSection projectId={project.id} />
      <ProjectBackupsSection projectId={project.id} />
      <PageSection
        id="excluir"
        title={t('library.delete.title')}
        description={t('project.deleteHint')}
        actions={
          <Button
            variant="outline"
            size="sm"
            className="text-destructive"
            onClick={() => {
              setDeleting(true);
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('library.delete.action')}
          </Button>
        }
      />

      <ProjectFormDialog open={editing} onOpenChange={setEditing} project={project} />
      <DeleteProjectDialog
        project={deleting ? project : undefined}
        leaveAfterDelete
        onClose={(deleted) => {
          setDeleting(false);
          if (deleted) void navigate({ to: '/' });
        }}
      />
    </>
  );
}

/** Tela de um projeto. Entrar nela abre o projeto no núcleo. */
export function ProjectPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId' });
  const project = useQuery({
    queryKey: queryKeys.project(projectId),
    queryFn: () => commands.projectOpen(projectId),
    // Cada entrada na tela abre o projeto de verdade, mesmo com dados em cache.
    refetchOnMount: 'always',
  });

  return (
    <Page>
      {project.data ? (
        // A chave recomeça a tela ao trocar de projeto (por exemplo, depois
        // de restaurar um backup como projeto novo).
        <ProjectDetailsView key={project.data.id} project={project.data} />
      ) : project.isError ? (
        <ErrorState
          error={project.error}
          title={t('project.openError')}
          onRetry={() => {
            void project.refetch();
          }}
        />
      ) : (
        <LoadingState label={t('project.loading')} />
      )}
    </Page>
  );
}
