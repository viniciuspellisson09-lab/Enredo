import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ProjectSummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Page } from '@/shared/ui/page';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states';

import { DuplicateProjectDialog } from './DuplicateProjectDialog';
import { ForgetProjectDialog } from './ForgetProjectDialog';
import { ProjectCard, type ProjectCardActions } from './ProjectCard';
import { ProjectFormDialog } from './ProjectFormDialog';
import { useLibrary, useSetProjectArchived } from './queries';

type OpenDialog =
  | { kind: 'create' }
  | { kind: 'edit'; project: ProjectSummary }
  | { kind: 'duplicate'; project: ProjectSummary }
  | { kind: 'forget'; project: ProjectSummary };

function ProjectGrid({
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
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-base font-semibold text-foreground">
          {title}
        </h2>
        {description ? <p className="text-muted-foreground">{description}</p> : null}
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
        {projects.map((project) => (
          <ProjectCard key={project.id} project={project} actions={actions} />
        ))}
      </ul>
    </section>
  );
}

export function LibraryPage() {
  const { t } = useTranslation();
  const library = useLibrary();
  const setArchived = useSetProjectArchived();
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
  };

  const projects = library.data ?? [];
  const active = projects.filter((project) => project.archivedAt === null);
  const archived = projects.filter((project) => project.archivedAt !== null);
  const openCreate = () => {
    setDialog({ kind: 'create' });
  };

  return (
    <Page className="max-w-5xl">
      <header className="flex items-start justify-between gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t('library.title')}
          </h1>
          <p className="text-muted-foreground">{t('library.description')}</p>
        </div>
        {projects.length > 0 ? (
          <Button onClick={openCreate}>
            <Plus aria-hidden="true" />
            {t('library.newProject')}
          </Button>
        ) : null}
      </header>

      {setArchived.error ? (
        <ErrorState error={setArchived.error} title={t('library.actionError')} />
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
            <Button onClick={openCreate}>
              <Plus aria-hidden="true" />
              {t('library.emptyAction')}
            </Button>
          }
        />
      ) : (
        <>
          {active.length > 0 ? (
            <ProjectGrid
              id="projetos"
              title={t('library.activeTitle')}
              projects={active}
              actions={actions}
            />
          ) : (
            <p className="text-muted-foreground">{t('library.noActive')}</p>
          )}
          {archived.length > 0 ? (
            <ProjectGrid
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
    </Page>
  );
}
