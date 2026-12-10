import { useMutation, useQuery } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, FolderOpen, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { commands, queryKeys, type DiagnosticsReport } from '@/shared/api';
import { formatBytes, formatSystem } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { PageSection } from '@/shared/ui/page';
import { Skeleton } from '@/shared/ui/skeleton';
import { ErrorState } from '@/shared/ui/states';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[0.8125rem] font-medium text-muted-foreground">{title}</h3>
      <dl className="divide-y divide-border rounded-lg border border-border bg-card">{children}</dl>
    </div>
  );
}

function Field({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[11rem_1fr] gap-4 px-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'min-w-0 break-words text-foreground select-text',
          mono && 'font-mono text-[0.8125rem]',
        )}
      >
        {children}
      </dd>
    </div>
  );
}

function Integrity({ report }: { report: DiagnosticsReport['database'] }) {
  const { t } = useTranslation();

  if (report.integrityOk) {
    return (
      <span className="flex items-center gap-2">
        <CircleCheck aria-hidden="true" className="size-4 text-success" />
        {t('settings.diagnostics.integrityOk')}
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center gap-2">
        <CircleAlert aria-hidden="true" className="size-4 text-destructive" />
        {t('settings.diagnostics.integrityProblems')}
      </span>
      <ul className="list-disc pl-5 font-mono text-[0.8125rem] text-muted-foreground">
        {report.integrityProblems.map((problem) => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
    </div>
  );
}

function Report({ report }: { report: DiagnosticsReport }) {
  const { t } = useTranslation();
  const { database } = report;

  return (
    <div className="flex flex-col gap-6">
      <Group title={t('settings.diagnostics.groups.app')}>
        <Field label={t('settings.diagnostics.fields.appVersion')}>{report.appVersion}</Field>
        <Field label={t('settings.diagnostics.fields.tauriVersion')}>{report.tauriVersion}</Field>
        <Field label={t('settings.diagnostics.fields.webviewVersion')}>
          {report.webviewVersion ?? t('settings.diagnostics.unknown')}
        </Field>
        <Field label={t('settings.diagnostics.fields.system')}>
          {formatSystem(report.os, report.arch)}
        </Field>
      </Group>

      <Group title={t('settings.diagnostics.groups.database')}>
        <Field label={t('settings.diagnostics.fields.integrity')}>
          <Integrity report={database} />
        </Field>
        <Field label={t('settings.diagnostics.fields.schemaVersion')}>
          {t('settings.diagnostics.schemaVersionValue', {
            current: database.schemaVersion,
            latest: database.latestSchemaVersion,
          })}
        </Field>
        <Field label={t('settings.diagnostics.fields.databaseSize')}>
          {formatBytes(database.sizeBytes)}
        </Field>
        <Field label={t('settings.diagnostics.fields.sqliteVersion')}>
          {database.sqliteVersion}
        </Field>
        <Field label={t('settings.diagnostics.fields.journalMode')}>
          {database.journalMode.toUpperCase()}
        </Field>
        <Field label={t('settings.diagnostics.fields.databasePath')} mono>
          {database.path}
        </Field>
      </Group>

      <Group title={t('settings.diagnostics.groups.folders')}>
        <Field label={t('settings.diagnostics.fields.dataDir')} mono>
          {report.dataDir}
        </Field>
        <Field label={t('settings.diagnostics.fields.libraryDir')} mono>
          {report.libraryDir}
        </Field>
        <Field label={t('settings.diagnostics.fields.logDir')} mono>
          {report.logDir}
        </Field>
      </Group>
    </div>
  );
}

export function DiagnosticsSection() {
  const { t } = useTranslation();
  const diagnostics = useQuery({
    queryKey: queryKeys.diagnostics,
    queryFn: commands.diagnosticsGet,
  });
  const openLogs = useMutation({ mutationFn: commands.diagnosticsOpenLogsFolder });

  return (
    <PageSection
      id="diagnostico"
      title={t('settings.diagnostics.title')}
      description={t('settings.diagnostics.description')}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            disabled={diagnostics.isFetching}
            onClick={() => void diagnostics.refetch()}
          >
            <RefreshCw
              aria-hidden="true"
              className={cn(diagnostics.isFetching && 'animate-spin')}
            />
            {t('settings.diagnostics.refresh')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={openLogs.isPending}
            onClick={() => {
              openLogs.mutate();
            }}
          >
            <FolderOpen aria-hidden="true" />
            {t('settings.diagnostics.openLogs')}
          </Button>
        </>
      }
    >
      {openLogs.isError ? (
        <ErrorState error={openLogs.error} title={t('settings.diagnostics.openLogsError')} />
      ) : null}

      {diagnostics.isPending ? (
        <div
          role="status"
          aria-label={t('settings.diagnostics.loading')}
          className="flex flex-col gap-3"
        >
          <Skeleton className="h-40" />
          <Skeleton className="h-56" />
        </div>
      ) : diagnostics.isError ? (
        <ErrorState error={diagnostics.error} onRetry={() => void diagnostics.refetch()} />
      ) : (
        <Report report={diagnostics.data} />
      )}
    </PageSection>
  );
}
