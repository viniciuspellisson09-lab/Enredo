import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { commands, queryKeys, type CanonStatus, type EntitySheet } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/shared/ui/dialog';
import { Select } from '@/shared/ui/field';
import { ErrorState, LoadingState } from '@/shared/ui/states';

const statuses: CanonStatus[] = ['unclassified', 'canon', 'provisional', 'proposal', 'deprecated'];

export function CanonDialog({
  projectId,
  sheet,
  event,
}: {
  projectId: string;
  sheet: EntitySheet;
  event: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const cache = useQueryClient();
  const queryKey = queryKeys.canonLabels(projectId, sheet.id);
  const labels = useQuery({
    queryKey,
    queryFn: () => commands.canonLabels(projectId, sheet.id),
    enabled: open,
  });
  const save = useMutation({
    mutationFn: ({ target, status }: { target: string; status: CanonStatus | null }) =>
      commands.canonSet(projectId, sheet.id, target, status),
    onSuccess: (data) => {
      cache.setQueryData(queryKey, data);
    },
  });
  const assigned = new Map(labels.data?.map((item) => [item.target, item.status]));
  const fallback = assigned.get('') ?? 'unclassified';
  const row = (target: string, name: string) => {
    const value = assigned.get(target) ?? (target ? '' : fallback);
    return (
      <label
        key={target}
        className="grid grid-cols-[minmax(0,1fr)_minmax(11rem,50%)] items-center gap-3 py-1.5 text-sm"
      >
        <span className="break-words">{name}</span>
        <Select
          value={value}
          disabled={save.isPending}
          onChange={(event) => {
            const next = event.target.value;
            save.mutate({ target, status: statuses.find((item) => item === next) ?? null });
          }}
        >
          {target ? (
            <option value="">
              {t('canon.inherit', { status: t(`canon.status.${fallback}`) })}
            </option>
          ) : null}
          {statuses.map((status) => (
            <option key={status} value={status}>
              {t(`canon.status.${status}`)}
            </option>
          ))}
        </Select>
      </label>
    );
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">
          {t('canon.open')}
        </Button>
      </DialogTrigger>
      {open ? (
        <DialogContent
          title={t('canon.title', { name: sheet.name })}
          description={t('canon.hint')}
          className="max-w-xl"
        >
          {labels.error ? (
            <ErrorState error={labels.error} onRetry={() => void labels.refetch()} />
          ) : !labels.data ? (
            <LoadingState />
          ) : (
            <>
              <div className="border-y border-border py-2">
                {row('', t('canon.default'))}
                {row('summary', t('sheets.summary'))}
                {event ? (
                  <>
                    {row('eventStart', t('events.start'))}
                    {row('eventEnd', t('events.end'))}
                  </>
                ) : null}
              </div>
              <div className="min-h-0 space-y-5 overflow-y-auto pr-2">
                {sheet.template.sections.map((section) =>
                  section.fields.length ? (
                    <fieldset key={section.id}>
                      <legend className="font-serif font-semibold">{section.title}</legend>
                      {section.fields.map((field) => row(field.id, field.label))}
                    </fieldset>
                  ) : null,
                )}
              </div>
              {save.error ? (
                <ErrorState error={save.error} />
              ) : (
                <p role="status" className="text-xs text-muted-foreground">
                  {save.isPending
                    ? t('canon.saving')
                    : save.isSuccess
                      ? t('canon.saved')
                      : t('canon.auto')}
                </p>
              )}
            </>
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
