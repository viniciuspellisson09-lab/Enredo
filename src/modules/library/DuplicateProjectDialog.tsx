import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { ProjectSummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Input } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

import { useDuplicateProject } from './queries';
import {
  PROJECT_LIMITS,
  truncateCharacters,
  validateProjectName,
  type ProjectFieldProblem,
} from './validation';

function DuplicateForm({ project, onDone }: { project: ProjectSummary; onDone: () => void }) {
  const { t } = useTranslation();
  const duplicate = useDuplicateProject();
  const [name, setName] = useState(() =>
    // O nome sugerido respeita o limite mesmo quando o original já está nele.
    truncateCharacters(
      t('library.duplicate.defaultName', { name: project.name }),
      PROJECT_LIMITS.name,
    ),
  );
  const [problem, setProblem] = useState<ProjectFieldProblem | undefined>();

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (duplicate.isPending) return;
    const found = validateProjectName(name);
    setProblem(found);
    if (found) return;
    duplicate.mutate({ id: project.id, name }, { onSuccess: onDone });
  }

  const nameError =
    problem === 'required'
      ? t('library.form.errors.nameRequired')
      : problem === 'tooLong'
        ? t('library.form.errors.nameTooLong', { max: PROJECT_LIMITS.name })
        : undefined;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label={t('library.duplicate.name')} error={nameError}>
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

      {duplicate.error ? (
        <ErrorState error={duplicate.error} title={t('library.duplicate.submitError')} />
      ) : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={duplicate.isPending}>
          {duplicate.isPending
            ? t('library.duplicate.duplicating')
            : t('library.duplicate.confirm')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Pede o nome da cópia e duplica o projeto. */
export function DuplicateProjectDialog({
  project,
  onClose,
}: {
  /** Projeto a duplicar; `undefined` mantém o diálogo fechado. */
  project: ProjectSummary | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={project !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {project ? (
        <DialogContent
          title={t('library.duplicate.title')}
          description={t('library.duplicate.description', { name: project.name })}
        >
          <DuplicateForm project={project} onDone={onClose} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
