import { useNavigate } from '@tanstack/react-router';
import { CircleAlert } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { BackupCheck, BackupEntry } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Input } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

import { useBackupMoment } from './backup-moment';
import { useRestoreBackup } from './queries';
import {
  PROJECT_LIMITS,
  truncateCharacters,
  validateProjectName,
  type ProjectFieldProblem,
} from './validation';

function RestoreForm({
  token,
  backup,
  onDone,
}: {
  token: string;
  backup: BackupEntry;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const restore = useRestoreBackup();
  const moment = useBackupMoment();
  const [name, setName] = useState(() =>
    truncateCharacters(
      t('backup.restore.defaultName', { name: backup.projectName }),
      PROJECT_LIMITS.name,
    ),
  );
  const [problem, setProblem] = useState<ProjectFieldProblem | undefined>();

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (restore.isPending) return;
    const found = validateProjectName(name);
    setProblem(found);
    if (found) return;
    restore.mutate(
      { token, name },
      {
        onSuccess: (project) => {
          onDone();
          void navigate({ to: '/projects/$projectId', params: { projectId: project.id } });
        },
      },
    );
  }

  const nameError =
    problem === 'required'
      ? t('library.form.errors.nameRequired')
      : problem === 'tooLong'
        ? t('library.form.errors.nameTooLong', { max: PROJECT_LIMITS.name })
        : undefined;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="rounded-md border border-border bg-muted/50 px-3 py-2 break-words text-foreground">
        {t('backup.restore.source', { name: backup.projectName, when: moment(backup) })}
      </p>
      <Field label={t('backup.restore.name')} error={nameError}>
        {(control) => (
          <Input
            {...control}
            name="name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setProblem(undefined);
            }}
            onFocus={(event) => {
              event.target.select();
            }}
            autoComplete="off"
            autoFocus
          />
        )}
      </Field>

      {restore.error ? (
        <ErrorState error={restore.error} title={t('backup.restore.submitError')} />
      ) : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={restore.isPending}>
          {restore.isPending ? t('backup.restore.restoring') : t('backup.restore.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

function InvalidBackup({ check }: { check: Extract<BackupCheck, { status: 'invalid' }> }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <div role="alert" className="flex flex-col gap-2">
        <p className="flex items-start gap-2 text-foreground">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
          {t(`backup.problems.${check.problem}`)}
        </p>
        <p className="text-muted-foreground">{t('backup.restore.nothingChanged')}</p>
        <p className="font-mono text-[0.8125rem] break-all text-muted-foreground">
          {t('backup.restore.invalidFile', { file: check.fileName })}
        </p>
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button>{t('backup.restore.close')}</Button>
        </DialogClose>
      </DialogFooter>
    </div>
  );
}

/**
 * Mostra o resultado da conferência de um backup: o motivo, se ele não pode
 * ser restaurado, ou o nome do projeto novo que ele vai criar.
 */
export function RestoreBackupDialog({
  check,
  onClose,
}: {
  /** Backup conferido pelo núcleo; `undefined` mantém o diálogo fechado. */
  check: BackupCheck | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={check !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {check?.status === 'valid' ? (
        <DialogContent
          title={t('backup.restore.title')}
          description={t('backup.restore.description')}
        >
          <RestoreForm token={check.token} backup={check.backup} onDone={onClose} />
        </DialogContent>
      ) : check?.status === 'invalid' ? (
        <DialogContent title={t('backup.restore.invalidTitle')}>
          <InvalidBackup check={check} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
