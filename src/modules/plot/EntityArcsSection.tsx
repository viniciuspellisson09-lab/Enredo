import { Link, useNavigate } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { commands, type EntitySheet } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { ErrorState } from '@/shared/ui/states';

import { clip } from './arcs';
import { useEntityArcs, usePlotMutation } from './queries';

/**
 * Arcos da ficha na própria ficha: os dela e os das linhas ligadas a ela,
 * cada um com o caminho para a tela de Arcos.
 */
export function EntityArcsSection({ sheet, projectId }: { sheet: EntitySheet; projectId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const arcs = useEntityArcs(projectId, sheet.id);
  const create = usePlotMutation(projectId, () =>
    commands.arcCreate(projectId, {
      name: clip(t('plot.arcs.ofEntity', { name: sheet.name })),
      description: '',
      entityId: sheet.id,
      threadId: null,
    }),
  );
  const items = arcs.data ?? [];

  return (
    <section aria-labelledby={`arcos-${sheet.id}`} className="flex flex-col">
      <div className="flex items-end justify-between gap-4 border-b border-foreground/80 pb-1">
        <h3
          id={`arcos-${sheet.id}`}
          className="pb-0.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
        >
          {t('plot.arcs.onSheet.title')}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          className="-mr-2 h-7"
          disabled={create.isPending}
          onClick={() => {
            create.mutate(undefined, {
              onSuccess: (arc) => {
                void navigate({
                  to: '/projects/$projectId/plot/arcs',
                  params: { projectId },
                  search: { arc: arc.id },
                });
              },
            });
          }}
        >
          <Plus aria-hidden="true" />
          {t('plot.arcs.onSheet.newArc')}
        </Button>
      </div>
      {arcs.isError ? (
        <ErrorState
          className="mt-3"
          error={arcs.error}
          title={t('plot.arcs.loadError')}
          onRetry={() => {
            void arcs.refetch();
          }}
        />
      ) : arcs.isPending ? null : items.length === 0 ? (
        <p className="py-3 text-[0.8125rem] text-muted-foreground">
          {t('plot.arcs.onSheet.empty')}
        </p>
      ) : (
        <ul aria-label={t('plot.arcs.onSheet.title')}>
          {items.map((arc) => (
            <li key={arc.id} className="flex items-baseline gap-3 border-b border-border/70 py-1.5">
              <Link
                to="/projects/$projectId/plot/arcs"
                params={{ projectId }}
                search={{ arc: arc.id }}
                className="min-w-0 flex-1 rounded-sm font-serif break-words text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring"
              >
                {arc.name}
              </Link>
              <span className="shrink-0 text-[0.75rem] text-muted-foreground">
                {arc.thread && !arc.entity
                  ? `${t('plot.arcs.onSheet.viaThread', { name: arc.thread.name })} · ${t('plot.arcs.pointCount', { count: arc.pointCount })}`
                  : t('plot.arcs.pointCount', { count: arc.pointCount })}
              </span>
            </li>
          ))}
        </ul>
      )}
      {create.isError ? (
        <ErrorState className="mt-3" error={create.error} title={t('plot.arcs.saveError')} />
      ) : null}
    </section>
  );
}
