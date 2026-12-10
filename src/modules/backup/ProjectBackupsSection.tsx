import { Archive, CircleCheck, FolderOpen, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { RestoreBackupDialog, useBackupMoment, useCheckBackup } from '@/modules/library';
import type { BackupCheck, BackupEntry } from '@/shared/api';
import { formatBytes } from '@/shared/lib/format';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { PageSection } from '@/shared/ui/page';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { useBackupSettings, useBackups, useCreateBackup, useOpenBackupsFolder } from './queries';

function AutoBackupStatus() {
  const { t } = useTranslation();
  const settings = useBackupSettings();
  if (!settings.data) return null;
  return (
    <p className="text-[0.8125rem] text-muted-foreground">
      {settings.data.autoEnabled
        ? t('backup.project.autoOn', { count: settings.data.keep })
        : t('backup.project.autoOff')}
    </p>
  );
}

function BackupItem({
  backup,
  checking,
  onRestore,
}: {
  backup: BackupEntry;
  checking: boolean;
  onRestore: () => void;
}) {
  const { t } = useTranslation();
  const moment = useBackupMoment();
  const when = moment(backup);
  return (
    <li
      data-backup-file={backup.fileName}
      className="flex items-center gap-4 px-4 py-3 first:rounded-t-lg last:rounded-b-lg"
    >
      <Archive aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-foreground">{when}</span>
          <Badge>{t(`backup.kinds.${backup.kind}`)}</Badge>
        </div>
        <span className="font-mono text-[0.75rem] break-all text-muted-foreground">
          {backup.fileName} · {formatBytes(backup.sizeBytes)}
        </span>
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={checking}
        aria-label={t('backup.project.restoreOf', { when })}
        onClick={onRestore}
      >
        <RotateCcw aria-hidden="true" />
        {checking ? t('backup.project.checking') : t('backup.project.restore')}
      </Button>
    </li>
  );
}

/** Backups do projeto: fazer um agora, ver os existentes e restaurar. */
export function ProjectBackupsSection({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const backups = useBackups(projectId);
  const create = useCreateBackup(projectId);
  const openFolder = useOpenBackupsFolder();
  const check = useCheckBackup();
  const [restoring, setRestoring] = useState<BackupCheck | undefined>();

  return (
    <PageSection
      id="backups"
      title={t('backup.project.title')}
      description={t('backup.project.description')}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            disabled={openFolder.isPending}
            onClick={() => {
              openFolder.mutate();
            }}
          >
            <FolderOpen aria-hidden="true" />
            {t('backup.project.openFolder')}
          </Button>
          <Button
            size="sm"
            disabled={create.isPending}
            onClick={() => {
              create.mutate();
            }}
          >
            {create.isPending ? t('backup.project.creating') : t('backup.project.create')}
          </Button>
        </>
      }
    >
      <AutoBackupStatus />
      {create.data ? (
        <p role="status" className="flex items-center gap-2 break-all text-foreground">
          <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-success" />
          {t('backup.project.created', { file: create.data.fileName })}
        </p>
      ) : null}
      {create.error ? (
        <ErrorState error={create.error} title={t('backup.project.createError')} />
      ) : null}
      {openFolder.error ? (
        <ErrorState error={openFolder.error} title={t('backup.project.openFolderError')} />
      ) : null}
      {check.error ? (
        <ErrorState error={check.error} title={t('backup.project.checkError')} />
      ) : null}

      {backups.isPending ? (
        <LoadingState label={t('backup.project.loading')} />
      ) : backups.isError ? (
        <ErrorState
          error={backups.error}
          title={t('backup.project.loadError')}
          onRetry={() => {
            void backups.refetch();
          }}
        />
      ) : backups.data.length === 0 ? (
        <p className="text-muted-foreground">{t('backup.project.empty')}</p>
      ) : (
        <ul
          aria-label={t('backup.project.listLabel')}
          className="divide-y divide-border rounded-lg border border-border bg-card"
        >
          {backups.data.map((backup) => (
            <BackupItem
              key={backup.fileName}
              backup={backup}
              checking={check.isPending && check.variables === backup.fileName}
              onRestore={() => {
                check.mutate(backup.fileName, { onSuccess: setRestoring });
              }}
            />
          ))}
        </ul>
      )}

      <RestoreBackupDialog
        check={restoring}
        onClose={() => {
          setRestoring(undefined);
        }}
      />
    </PageSection>
  );
}
