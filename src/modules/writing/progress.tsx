import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { commands, queryKeys, type WritingProgress } from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';
import { GOAL_LIMITS, parseGoal } from '@/shared/lib/goal';
import { Button } from '@/shared/ui/button';
import { Field, Input } from '@/shared/ui/field';
import { GoalProgress } from '@/shared/ui/goal-progress';
import { PageSection } from '@/shared/ui/page';
import { ErrorState } from '@/shared/ui/states';

function useWritingProgress(projectId: string) {
  return useQuery({
    queryKey: queryKeys.writingProgress(projectId),
    queryFn: () => commands.writingProgressGet(projectId),
  });
}

/** Um dia de cortes não mostra palavras negativas. */
const shown = (progress: WritingProgress) => Math.max(0, progress.wordsToday);

/** "Hoje: 350 palavras", com a barra da meta diária quando houver. */
export function TodayProgress({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const progress = useWritingProgress(projectId);
  if (!progress.data) return null;
  const words = shown(progress.data);
  const goal = progress.data.dailyGoal;
  if (goal === null) {
    return (
      <span data-testid="words-today">
        {t('writing.today.words', { count: words, formatted: formatNumber(words) })}
      </span>
    );
  }
  return (
    <GoalProgress
      done={words}
      goal={goal}
      label={t('writing.today.goalLabel')}
      text={t('writing.today.withGoal', { done: formatNumber(words), goal: formatNumber(goal) })}
    />
  );
}

/** Seção do projeto: palavras de hoje e a meta diária. */
export function DailyGoalSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const progress = useWritingProgress(projectId);
  const save = useMutation({
    mutationFn: (goal: number | null) => commands.writingSetDailyGoal(projectId, goal),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.writingProgress(projectId), updated);
    },
  });
  const [text, setText] = useState<string | undefined>();
  const [invalid, setInvalid] = useState(false);
  const current = progress.data?.dailyGoal ?? null;
  const value = text ?? (current === null ? '' : formatNumber(current));

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (save.isPending) return;
    const goal = parseGoal(value, GOAL_LIMITS.daily);
    if (goal === undefined) {
      setInvalid(true);
      return;
    }
    save.mutate(goal, {
      onSuccess: () => {
        setText(undefined);
      },
    });
  }

  return (
    <PageSection
      id="escrita-hoje"
      title={t('writing.today.title')}
      description={t('writing.today.description')}
    >
      <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
        <TodayProgress projectId={projectId} />
        <form onSubmit={submit} noValidate className="max-w-md">
          <Field
            label={t('writing.today.goal')}
            hint={t('writing.today.goalHint')}
            error={
              invalid
                ? t('writing.today.goalInvalid', { max: formatNumber(GOAL_LIMITS.daily) })
                : undefined
            }
          >
            {(control) => (
              <div className="flex items-center gap-2">
                <Input
                  {...control}
                  name="dailyGoal"
                  inputMode="numeric"
                  className="w-32"
                  value={value}
                  onChange={(event) => {
                    setText(event.target.value);
                    setInvalid(false);
                  }}
                  autoComplete="off"
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={save.isPending || text === undefined}
                >
                  {save.isPending ? t('writing.today.saving') : t('writing.today.save')}
                </Button>
              </div>
            )}
          </Field>
        </form>
        {progress.error ? (
          <ErrorState error={progress.error} title={t('writing.today.loadError')} />
        ) : null}
        {save.error ? <ErrorState error={save.error} title={t('writing.today.saveError')} /> : null}
      </div>
    </PageSection>
  );
}
