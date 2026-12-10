import { ImagePlus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useChooseProjectCover, useRemoveProjectCover } from '@/modules/library';
import type { ProjectSummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Cover } from '@/shared/ui/cover';
import { PageSection } from '@/shared/ui/page';
import { ErrorState } from '@/shared/ui/states';

/** Capa do projeto: mostra a imagem e deixa escolher, trocar ou remover. */
export function ProjectCoverSection({ project }: { project: ProjectSummary }) {
  const { t } = useTranslation();
  const choose = useChooseProjectCover();
  const remove = useRemoveProjectCover();
  const busy = choose.isPending || remove.isPending;
  const error = choose.error ?? remove.error;

  return (
    <PageSection id="capa" title={t('covers.title')} description={t('covers.description')}>
      <div className="flex items-start gap-4">
        <Cover
          projectId={project.id}
          file={project.cover}
          alt={t('covers.projectAlt', { name: project.name })}
          className="w-28"
        />
        <div className="flex flex-col items-start gap-2">
          {project.cover === null ? (
            <p className="text-muted-foreground">{t('covers.none')}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                remove.reset();
                choose.mutate(project.id);
              }}
            >
              <ImagePlus aria-hidden="true" />
              {project.cover === null ? t('covers.choose') : t('covers.replace')}
            </Button>
            {project.cover !== null ? (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  choose.reset();
                  remove.mutate(project.id);
                }}
              >
                <Trash2 aria-hidden="true" />
                {t('covers.remove')}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {error ? <ErrorState error={error} title={t('covers.error')} /> : null}
    </PageSection>
  );
}
