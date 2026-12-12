import { Link } from '@tanstack/react-router';
import { Plus, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAllEntities, useCategories } from '@/modules/sheets/queries';
import { commands, type PlanStatus, type ScenePlan, type ScenePlanFields } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { quietControl, quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { usePlotMutation, useScenePlan, useThreads } from './queries';
import { ThreadMark } from './ThreadMark';

const PLAN_STATUSES: PlanStatus[] = ['idea', 'draft', 'revision', 'done'];
const TEXTS = ['goal', 'conflict', 'outcome'] as const;

function fieldsOf(plan: ScenePlan): ScenePlanFields {
  return {
    status: plan.status,
    povEntityId: plan.pov?.id ?? null,
    goal: plan.goal,
    conflict: plan.conflict,
    outcome: plan.outcome,
  };
}

function PlanForm({ projectId, plan }: { projectId: string; plan: ScenePlan }) {
  const { t } = useTranslation();
  const ids = { status: useId(), pov: useId(), goal: useId(), conflict: useId(), outcome: useId() };
  const categories = useCategories(projectId).data ?? [];
  const entities = useAllEntities(projectId).data ?? [];
  const threads = useThreads(projectId).data ?? [];
  const characters = entities.filter(
    (entity) =>
      categories.find((category) => category.id === entity.categoryId)?.group === 'characters',
  );
  const [draft, setDraft] = useState<ScenePlanFields>(() => fieldsOf(plan));
  const [picked, setPicked] = useState('');
  const save = usePlotMutation(projectId, (fields: ScenePlanFields) =>
    commands.scenePlanSet(projectId, plan.nodeId, fields),
  );
  const setThreads = usePlotMutation(projectId, (threadIds: string[]) =>
    commands.scenePlanSetThreads(projectId, plan.nodeId, threadIds),
  );
  const store = (next: ScenePlanFields) => {
    setDraft(next);
    if (JSON.stringify(next) !== JSON.stringify(fieldsOf(plan))) save.mutate(next);
  };
  const marked = plan.threads.map((thread) => thread.id);
  const available = threads.filter((thread) => !marked.includes(thread.id));
  const label = 'text-[0.75rem] text-muted-foreground';

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-[6.5rem_1fr] items-baseline gap-x-2 gap-y-1">
        <label htmlFor={ids.status} className={label}>
          {t('plot.planning.status')}
        </label>
        <select
          id={ids.status}
          className={cn(quietSelect, 'mx-0 min-w-0 text-[0.8125rem]')}
          value={draft.status ?? ''}
          onChange={(event) => {
            store({
              ...draft,
              status: event.target.value === '' ? null : (event.target.value as PlanStatus),
            });
          }}
        >
          <option value="">{t('plot.noPlanStatus')}</option>
          {PLAN_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`plot.planStatuses.${status}`)}
            </option>
          ))}
        </select>
        <label htmlFor={ids.pov} className={label}>
          {t('plot.planning.pov')}
        </label>
        <select
          id={ids.pov}
          className={cn(quietSelect, 'mx-0 min-w-0 text-[0.8125rem]')}
          value={draft.povEntityId ?? ''}
          onChange={(event) => {
            store({
              ...draft,
              povEntityId: event.target.value === '' ? null : event.target.value,
            });
          }}
        >
          <option value="">{t('plot.planning.noPov')}</option>
          {characters.map((entity) => (
            <option key={entity.id} value={entity.id}>
              {entity.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <p className={label}>{t('plot.planning.threads')}</p>
        {plan.threads.length === 0 ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            {threads.length === 0 ? t('plot.planning.noThreadsYet') : t('plot.planning.noThreads')}
          </p>
        ) : (
          <ul aria-label={t('plot.planning.threads')} className="flex flex-col">
            {plan.threads.map((thread) => (
              <li
                key={thread.id}
                className="flex items-center gap-2 border-b border-border/70 py-0.5 text-[0.8125rem]"
              >
                <Link
                  to="/projects/$projectId/plot/threads"
                  params={{ projectId }}
                  search={{ thread: thread.id }}
                  className="flex min-w-0 flex-1 rounded-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ThreadMark thread={thread} />
                </Link>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label={t('plot.planning.removeThread', { name: thread.name })}
                  disabled={setThreads.isPending}
                  onClick={() => {
                    setThreads.mutate(marked.filter((id) => id !== thread.id));
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {available.length > 0 ? (
          <form
            className="flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              if (!picked) return;
              setThreads.mutate([...marked, picked], {
                onSuccess: () => {
                  setPicked('');
                },
              });
            }}
          >
            <select
              aria-label={t('plot.planning.pickThread')}
              className={cn(quietSelect, 'mx-0 min-w-0 flex-1 text-[0.8125rem]')}
              value={picked}
              onChange={(event) => {
                setPicked(event.target.value);
              }}
            >
              <option value="">{t('plot.planning.pickThread')}</option>
              {available.map((thread) => (
                <option key={thread.id} value={thread.id}>
                  {thread.name}
                </option>
              ))}
            </select>
            <Button
              type="submit"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t('plot.planning.addThread')}
              disabled={!picked || setThreads.isPending}
            >
              <Plus aria-hidden="true" />
            </Button>
          </form>
        ) : null}
      </div>

      {TEXTS.map((key) => (
        <div key={key} className="flex flex-col gap-0.5">
          <label htmlFor={ids[key]} className={label}>
            {t(`plot.planning.${key}`)}
          </label>
          <textarea
            id={ids[key]}
            rows={2}
            maxLength={2000}
            placeholder={t(`plot.planning.${key}Placeholder`)}
            className={cn(quietControl, 'mx-0 resize-y text-[0.8125rem] leading-relaxed')}
            value={draft[key]}
            onChange={(event) => {
              setDraft({ ...draft, [key]: event.target.value });
            }}
            onBlur={() => {
              store(draft);
            }}
          />
        </div>
      ))}

      {save.isError || setThreads.isError ? (
        <ErrorState error={save.error ?? setThreads.error} title={t('plot.planning.saveError')} />
      ) : null}
    </div>
  );
}

/** Planejamento da cena, no painel do editor: situação, ponto de vista, linhas e o essencial. */
export function PlanningSection({ projectId, nodeId }: { projectId: string; nodeId: string }) {
  const { t } = useTranslation();
  const plan = useScenePlan(projectId, nodeId);
  return (
    <section aria-labelledby="cena-planejamento" className="flex flex-col gap-2">
      <h3
        id="cena-planejamento"
        className="border-b border-foreground/70 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
      >
        {t('plot.planning.heading')}
      </h3>
      {plan.isError ? (
        <ErrorState
          error={plan.error}
          title={t('plot.planning.loadError')}
          onRetry={() => {
            void plan.refetch();
          }}
        />
      ) : plan.data ? (
        <PlanForm key={plan.data.nodeId} projectId={projectId} plan={plan.data} />
      ) : (
        <LoadingState label={t('plot.planning.loading')} />
      )}
    </section>
  );
}
