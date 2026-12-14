import { CircleCheck } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { BackupEntry, ProjectSummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Input } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

import { useDeleteProject } from './queries';

function DeleteForm({
  project,
  onDeleted,
}: {
  project: ProjectSummary;
  onDeleted: (backup: BackupEntry) => void;
}) {
  const { t } = useTranslation();
  const remove = useDeleteProject();
  const [typed, setTyped] = useState('');
  // O núcleo confere de novo; aqui só se evita um clique que seria recusado.
  const matches = typed.trim() === project.name;

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (!matches || remove.isPending) return;
    remove.mutate({ id: project.id, confirmName: typed }, { onSuccess: onDeleted });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="rounded-md border border-border bg-muted/50 px-3 py-2 font-medium break-words text-foreground select-text">
        {project.name}
      </p>
      <Field label={t('library.delete.confirmLabel')}>
        {(control) => (
          <Input
            {...control}
            name="confirmName"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />
        )}
      </Field>

      {remove.error ? (
        <ErrorState error={remove.error} title={t('library.delete.submitError')} />
      ) : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" variant="destructive" disabled={!matches || remove.isPending}>
          {remove.isPending ? t('library.delete.deleting') : t('library.delete.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Deleted({ backup, doneLabel }: { backup: BackupEntry; doneLabel: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="flex items-start gap-2 break-words text-foreground">
        <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
        <span className="min-w-0">
          {t('library.delete.doneDescription', { file: backup.fileName })}
        </span>
      </p>
      <DialogFooter>
        <DialogClose asChild>
          <Button>{doneLabel}</Button>
        </DialogClose>
      </DialogFooter>
    </div>
  );
}

/**
 * Exclui um projeto. Pede o nome digitado; o núcleo faz o backup final antes
 * de apagar a pasta e, se o backup falhar, não apaga nada.
 */
export function DeleteProjectDialog({
  project,
  onClose,
  leaveAfterDelete = false,
}: {
  /** Projeto a excluir; `undefined` mantém o diálogo fechado. */
  project: ProjectSummary | undefined;
  /** Chamado ao fechar, com `true` se o projeto foi excluído. */
  onClose: (deleted: boolean) => void;
  /** Na tela do próprio projeto, o botão final leva à Biblioteca. */
  leaveAfterDelete?: boolean;
}) {
  const { t } = useTranslation();
  const [finalBackup, setFinalBackup] = useState<BackupEntry | undefined>();

  return (
    <Dialog
      open={project !== undefined}
      onOpenChange={(open) => {
        if (open) return;
        const deleted = finalBackup !== undefined;
        setFinalBackup(undefined);
        onClose(deleted);
      }}
    >
      {project ? (
        finalBackup ? (
          <DialogContent title={t('library.delete.doneTitle')}>
            <Deleted
              backup={finalBackup}
              doneLabel={
                leaveAfterDelete ? t('library.delete.doneAction') : t('library.delete.close')
              }
            />
          </DialogContent>
        ) : (
          <DialogContent
            title={t('library.delete.title')}
            description={t('library.delete.description', { name: project.name })}
          >
            <DeleteForm project={project} onDeleted={setFinalBackup} />
          </DialogContent>
        )
      ) : null}
    </Dialog>
  );
}
