import { Link } from '@tanstack/react-router';
import { ChevronRight, CircleCheck, Trash2, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { StructureProblemKind } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { PageSection } from '@/shared/ui/page';
import { ErrorState } from '@/shared/ui/states';

import { useCheckStructure, useTrash } from './queries';

/** Lixeira e verificação da estrutura do projeto. */
export function MaintenanceSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const trash = useTrash(projectId);
  const check = useCheckStructure(projectId);

  // Problemas agrupados por tipo, para uma lista curta e legível.
  const problems = new Map<StructureProblemKind, number>();
  for (const problem of check.data ?? []) {
    problems.set(problem.kind, (problems.get(problem.kind) ?? 0) + 1);
  }

  return (
    <PageSection id="manutencao" title={t('project.maintenance.title')}>
      <div className="flex flex-col gap-3">
        <Link
          to="/projects/$projectId/trash"
          params={{ projectId }}
          className="group flex items-center gap-4 rounded-lg border border-border bg-card p-4 transition-colors outline-none hover:border-input focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Trash2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="font-medium text-foreground">{t('project.maintenance.trash')}</span>
            <span className="text-muted-foreground">{t('project.maintenance.trashHint')}</span>
          </span>
          {trash.data ? (
            <span className="shrink-0 text-[0.8125rem] text-muted-foreground">
              {t('project.maintenance.trashCount', { count: trash.data.length })}
            </span>
          ) : null}
          <ChevronRight
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
          />
        </Link>

        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="font-medium text-foreground">{t('project.maintenance.check')}</p>
              <p className="text-muted-foreground">{t('project.maintenance.checkHint')}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={check.isPending}
              onClick={() => {
                check.mutate();
              }}
            >
              {check.isPending ? t('project.maintenance.checking') : t('project.maintenance.check')}
            </Button>
          </div>
          {check.isError ? (
            <ErrorState error={check.error} title={t('project.maintenance.checkError')} />
          ) : null}
          {check.data ? (
            <div role="status" className="flex flex-col gap-2">
              {check.data.length === 0 ? (
                <p className="flex items-center gap-2 text-foreground">
                  <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-success" />
                  {t('project.maintenance.checkOk')}
                </p>
              ) : (
                <>
                  <p className="flex items-center gap-2 text-foreground">
                    <TriangleAlert
                      aria-hidden="true"
                      className="size-4 shrink-0 text-destructive"
                    />
                    {t('project.maintenance.checkProblems', { count: check.data.length })}
                  </p>
                  <ul className="flex list-disc flex-col gap-1 pl-10 text-muted-foreground">
                    {[...problems].map(([kind, count]) => (
                      <li key={kind}>
                        {t(`project.maintenance.problems.${kind}`)} ({count})
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </PageSection>
  );
}
