import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { ProjectDetails, ProjectSummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Input, Textarea } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

import { useCreateProject, useUpdateProject } from './queries';
import { PROJECT_LIMITS, validateProjectDetails, type ProjectProblems } from './validation';

interface ProjectFormProps {
  /** Projeto em edição. Sem ele, o formulário cria um projeto novo. */
  project?: ProjectSummary | undefined;
  onDone: (project: ProjectSummary) => void;
}

function ProjectForm({ project, onDone }: ProjectFormProps) {
  const { t } = useTranslation();
  const create = useCreateProject();
  const update = useUpdateProject();
  const [details, setDetails] = useState<ProjectDetails>({
    name: project?.name ?? '',
    genre: project?.genre ?? '',
    description: project?.description ?? '',
  });
  const [problems, setProblems] = useState<ProjectProblems>({});

  const pending = create.isPending || update.isPending;
  const submitError = create.error ?? update.error;

  function change(field: keyof ProjectDetails, value: string) {
    setDetails((current) => ({ ...current, [field]: value }));
    // O aviso de um campo some assim que ele volta a ser editado.
    setProblems((current) =>
      Object.fromEntries(Object.entries(current).filter(([key]) => key !== field)),
    );
  }

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (pending) return;
    const found = validateProjectDetails(details);
    setProblems(found);
    if (Object.keys(found).length > 0) return;

    const options = { onSuccess: onDone };
    if (project) {
      update.mutate({ id: project.id, details }, options);
    } else {
      create.mutate(details, options);
    }
  }

  const nameError =
    problems.name === 'required'
      ? t('library.form.errors.nameRequired')
      : problems.name === 'tooLong'
        ? t('library.form.errors.nameTooLong', { max: PROJECT_LIMITS.name })
        : undefined;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label={t('library.form.name')} error={nameError}>
        {(control) => (
          <Input
            {...control}
            name="name"
            value={details.name}
            onChange={(event) => {
              change('name', event.target.value);
            }}
            autoComplete="off"
            autoFocus
          />
        )}
      </Field>
      <Field
        label={t('library.form.genre')}
        optionalLabel={t('library.form.optional')}
        error={
          problems.genre
            ? t('library.form.errors.genreTooLong', { max: PROJECT_LIMITS.genre })
            : undefined
        }
      >
        {(control) => (
          <Input
            {...control}
            name="genre"
            value={details.genre}
            onChange={(event) => {
              change('genre', event.target.value);
            }}
            autoComplete="off"
          />
        )}
      </Field>
      <Field
        label={t('library.form.description')}
        optionalLabel={t('library.form.optional')}
        error={
          problems.description
            ? t('library.form.errors.descriptionTooLong', { max: PROJECT_LIMITS.description })
            : undefined
        }
      >
        {(control) => (
          <Textarea
            {...control}
            name="description"
            value={details.description}
            onChange={(event) => {
              change('description', event.target.value);
            }}
          />
        )}
      </Field>

      {submitError ? (
        <ErrorState error={submitError} title={t('library.form.submitError')} />
      ) : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {project
            ? pending
              ? t('library.form.saving')
              : t('library.form.save')
            : pending
              ? t('library.form.creating')
              : t('library.form.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Diálogo para criar um projeto ou editar as informações de um existente. */
export function ProjectFormDialog({
  open,
  onOpenChange,
  project,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project?: ProjectSummary | undefined;
  /** Chamado depois que o núcleo confirma a gravação. */
  onDone?: (project: ProjectSummary) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={project ? t('library.form.editTitle') : t('library.form.createTitle')}
        description={project ? undefined : t('library.form.createDescription')}
      >
        {/* O conteúdo é montado a cada abertura: o formulário sempre começa limpo. */}
        <ProjectForm
          project={project}
          onDone={(saved) => {
            onOpenChange(false);
            onDone?.(saved);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
