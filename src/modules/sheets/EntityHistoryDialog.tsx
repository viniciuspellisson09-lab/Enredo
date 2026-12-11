import { useTranslation } from 'react-i18next';

import type { EntityChange, EntitySheet, EntitySummary, TemplateField } from '@/shared/api';
import { formatDate, formatTime } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent } from '@/shared/ui/dialog';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { useCalendars } from '@/modules/timeline/queries';

import { useEntityHistory, useRestoreChange } from './queries';
import { useValueText } from './value-text';

function fieldOf(sheet: EntitySheet, fieldId: string | null): TemplateField | null {
  if (fieldId === null) return null;
  for (const section of sheet.template.sections) {
    const field = section.fields.find((candidate) => candidate.id === fieldId);
    if (field) return field;
  }
  return null;
}

function ChangeRow({
  change,
  sheet,
  projectId,
  entities,
}: {
  change: EntityChange;
  sheet: EntitySheet;
  projectId: string;
  entities: EntitySummary[];
}) {
  const { t } = useTranslation();
  const restore = useRestoreChange(projectId);
  const calendars = useCalendars(projectId);
  const valueText = useValueText(calendars.data ?? []);
  const field = fieldOf(sheet, change.fieldId);
  const target =
    change.target === 'field'
      ? (change.fieldLabel ?? t('sheets.historyDialog.targets.field'))
      : t(`sheets.historyDialog.targets.${change.target}`);
  const shape =
    field ??
    (change.target === 'aliases'
      ? { fieldType: 'textList' as const, options: { choices: [], categories: [] } }
      : null);

  return (
    <li className="grid grid-cols-[7.5rem_1fr_auto] items-start gap-x-5 border-b border-border/70 py-3 last:border-b-0">
      <p className="text-[0.8125rem] text-muted-foreground tabular-nums">
        {formatDate(change.changedAt)}
        <br />
        {formatTime(change.changedAt)}
      </p>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-medium text-foreground">{target}</p>
        <div className="grid grid-cols-2 gap-x-5 text-[0.8125rem]">
          <p className="break-words text-muted-foreground">
            <span className="block text-[0.6875rem] tracking-[0.1em] uppercase">
              {t('sheets.historyDialog.before')}
            </span>{' '}
            <span className="line-clamp-3">{valueText(shape, change.oldValue, entities)}</span>
          </p>
          <p className="break-words text-foreground">
            <span className="block text-[0.6875rem] tracking-[0.1em] text-muted-foreground uppercase">
              {t('sheets.historyDialog.after')}
            </span>{' '}
            <span className="line-clamp-3">{valueText(shape, change.newValue, entities)}</span>
          </p>
        </div>
        {restore.isError ? (
          <ErrorState error={restore.error} title={t('sheets.historyDialog.restoreError')} />
        ) : null}
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="-mt-1 text-muted-foreground hover:text-foreground"
        disabled={restore.isPending}
        aria-label={t('sheets.historyDialog.restoreItem', { target })}
        onClick={() => {
          restore.mutate(change.id);
        }}
      >
        {t('sheets.historyDialog.restore')}
      </Button>
    </li>
  );
}

export function EntityHistoryDialog({
  open,
  onOpenChange,
  sheet,
  projectId,
  entities,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sheet: EntitySheet;
  projectId: string;
  entities: EntitySummary[];
}) {
  const { t } = useTranslation();
  const history = useEntityHistory(projectId, sheet.id, open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('sheets.historyDialog.title', { name: sheet.name })}
        description={t('sheets.historyDialog.description')}
        className="max-w-2xl"
      >
        {history.data ? (
          history.data.length === 0 ? (
            <p className="text-muted-foreground">{t('sheets.historyDialog.empty')}</p>
          ) : (
            <ol className="flex flex-col">
              {history.data.map((change) => (
                <ChangeRow
                  key={change.id}
                  change={change}
                  sheet={sheet}
                  projectId={projectId}
                  entities={entities}
                />
              ))}
            </ol>
          )
        ) : history.isError ? (
          <ErrorState error={history.error} title={t('sheets.historyDialog.loadError')} />
        ) : (
          <LoadingState label={t('sheets.historyDialog.loading')} />
        )}
      </DialogContent>
    </Dialog>
  );
}
