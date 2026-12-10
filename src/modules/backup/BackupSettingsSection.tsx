import { CircleCheck, FolderOpen, FolderSearch, RotateCcw } from 'lucide-react';
import { useId, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { BackupSettingsView } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Field, Input } from '@/shared/ui/field';
import { PageSection } from '@/shared/ui/page';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import {
  useBackupSettings,
  useChooseBackupFolder,
  useOpenBackupsFolder,
  useResetBackupFolder,
  useSetBackupOptions,
} from './queries';

/** Limites de backups automáticos guardados, os mesmos do núcleo. */
const KEEP_LIMITS = { min: 1, max: 100 } as const;

function parseKeep(value: string): number | undefined {
  if (!/^\d+$/.test(value.trim())) return undefined;
  const keep = Number(value.trim());
  return keep >= KEEP_LIMITS.min && keep <= KEEP_LIMITS.max ? keep : undefined;
}

function FolderSetting({ settings }: { settings: BackupSettingsView }) {
  const { t } = useTranslation();
  const choose = useChooseBackupFolder();
  const reset = useResetBackupFolder();
  const open = useOpenBackupsFolder();
  const error = choose.error ?? reset.error;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-col gap-1">
        <p className="font-medium text-foreground">{t('settings.backup.folder')}</p>
        <p className="font-mono text-[0.8125rem] break-all text-foreground select-text">
          {settings.folder}
        </p>
        <p className="text-[0.8125rem] text-muted-foreground">
          {settings.customFolder
            ? t('settings.backup.customFolder')
            : t('settings.backup.defaultFolder')}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={choose.isPending}
          onClick={() => {
            choose.mutate();
          }}
        >
          <FolderSearch aria-hidden="true" />
          {t('settings.backup.chooseFolder')}
        </Button>
        {settings.customFolder ? (
          <Button
            variant="outline"
            size="sm"
            disabled={reset.isPending}
            onClick={() => {
              reset.mutate();
            }}
          >
            <RotateCcw aria-hidden="true" />
            {t('settings.backup.resetFolder')}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          disabled={open.isPending}
          onClick={() => {
            open.mutate();
          }}
        >
          <FolderOpen aria-hidden="true" />
          {t('settings.backup.openFolder')}
        </Button>
      </div>
      {error ? <ErrorState error={error} title={t('settings.backup.folderError')} /> : null}
      {open.error ? (
        <ErrorState error={open.error} title={t('settings.backup.openFolderError')} />
      ) : null}
    </div>
  );
}

function AutoSetting({ settings }: { settings: BackupSettingsView }) {
  const { t } = useTranslation();
  const save = useSetBackupOptions();
  const autoId = useId();
  const [keepText, setKeepText] = useState(String(settings.keep));
  const [keepInvalid, setKeepInvalid] = useState(false);
  const parsedKeep = parseKeep(keepText);

  function submitKeep(event: SyntheticEvent) {
    event.preventDefault();
    if (save.isPending) return;
    if (parsedKeep === undefined) {
      setKeepInvalid(true);
      return;
    }
    save.mutate({ autoEnabled: settings.autoEnabled, keep: parsedKeep });
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <input
          id={autoId}
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 accent-primary"
          checked={settings.autoEnabled}
          disabled={save.isPending}
          onChange={(event) => {
            save.mutate({ autoEnabled: event.target.checked, keep: settings.keep });
          }}
        />
        <label htmlFor={autoId} className="flex flex-col gap-1">
          <span className="font-medium text-foreground">{t('settings.backup.auto')}</span>
          <span className="text-muted-foreground">{t('settings.backup.autoHint')}</span>
        </label>
      </div>

      <form onSubmit={submitKeep} noValidate className="max-w-md">
        <Field
          label={t('settings.backup.keep')}
          hint={t('settings.backup.keepHint', KEEP_LIMITS)}
          error={keepInvalid ? t('settings.backup.keepInvalid', KEEP_LIMITS) : undefined}
        >
          {(control) => (
            <div className="flex items-center gap-2">
              <Input
                {...control}
                name="keep"
                inputMode="numeric"
                className="w-24"
                value={keepText}
                onChange={(event) => {
                  setKeepText(event.target.value);
                  setKeepInvalid(false);
                }}
                autoComplete="off"
              />
              <Button
                type="submit"
                variant="outline"
                disabled={save.isPending || parsedKeep === settings.keep}
              >
                {save.isPending ? t('settings.backup.saving') : t('settings.backup.save')}
              </Button>
            </div>
          )}
        </Field>
      </form>

      {save.isSuccess ? (
        <p role="status" className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground">
          <CircleCheck aria-hidden="true" className="size-4 text-success" />
          {t('settings.backup.saved')}
        </p>
      ) : null}
      {save.error ? <ErrorState error={save.error} title={t('settings.backup.saveError')} /> : null}
    </div>
  );
}

/** Pasta dos backups, backup automático e quantos guardar. */
export function BackupSettingsSection() {
  const { t } = useTranslation();
  const settings = useBackupSettings();

  return (
    <PageSection
      id="backups"
      title={t('settings.backup.title')}
      description={t('settings.backup.description')}
    >
      {settings.isPending ? (
        <LoadingState label={t('settings.backup.loading')} />
      ) : settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      ) : (
        <div className="flex flex-col gap-3">
          <FolderSetting settings={settings.data} />
          <AutoSetting settings={settings.data} />
        </div>
      )}
    </PageSection>
  );
}
