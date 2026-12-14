import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { ManuscriptNode, NodeDetails, NodeKind } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Input, Textarea } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

import { useCreateNode, useUpdateNode } from './queries';
import { NODE_LIMITS, validateNodeDetails, type NodeProblems } from './validation';

/** O que o diálogo faz: criar um item em um lugar, ou editar um existente. */
export type NodeFormTarget =
  | { mode: 'create'; kind: NodeKind; parentId: string | null }
  | { mode: 'edit'; node: ManuscriptNode };

function NodeForm({
  projectId,
  bookId,
  target,
  onDone,
}: {
  projectId: string;
  bookId: string;
  target: NodeFormTarget;
  onDone: (node: ManuscriptNode) => void;
}) {
  const { t } = useTranslation();
  const create = useCreateNode(projectId, bookId);
  const update = useUpdateNode(projectId);
  const editing = target.mode === 'edit' ? target.node : undefined;
  const [details, setDetails] = useState<NodeDetails>({
    title: editing?.title ?? '',
    summary: editing?.summary ?? '',
  });
  const [problems, setProblems] = useState<NodeProblems>({});

  const pending = create.isPending || update.isPending;
  const submitError = create.error ?? update.error;

  function change(field: keyof NodeDetails, value: string) {
    setDetails((current) => ({ ...current, [field]: value }));
    setProblems((current) =>
      Object.fromEntries(Object.entries(current).filter(([key]) => key !== field)),
    );
  }

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (pending) return;
    const found = validateNodeDetails(details);
    setProblems(found);
    if (Object.keys(found).length > 0) return;

    const options = { onSuccess: onDone };
    if (target.mode === 'edit') {
      update.mutate({ id: target.node.id, details }, options);
    } else {
      create.mutate(
        { kind: target.kind, parentId: target.parentId, title: details.title },
        options,
      );
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field
        label={t('structure.form.title')}
        hint={t('structure.form.titleHint')}
        error={
          problems.title
            ? t('structure.form.errors.titleTooLong', { max: NODE_LIMITS.title })
            : undefined
        }
      >
        {(control) => (
          <Input
            {...control}
            name="title"
            value={details.title}
            onChange={(event) => {
              change('title', event.target.value);
            }}
            autoComplete="off"
            autoFocus
          />
        )}
      </Field>
      {/* O resumo só existe na edição: criar um item pede o mínimo. */}
      {target.mode === 'edit' ? (
        <Field
          label={t('structure.form.summary')}
          optionalLabel={t('structure.form.optional')}
          error={
            problems.summary
              ? t('structure.form.errors.summaryTooLong', { max: NODE_LIMITS.summary })
              : undefined
          }
        >
          {(control) => (
            <Textarea
              {...control}
              name="summary"
              value={details.summary}
              onChange={(event) => {
                change('summary', event.target.value);
              }}
            />
          )}
        </Field>
      ) : null}

      {submitError ? (
        <ErrorState error={submitError} title={t('structure.form.submitError')} />
      ) : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {target.mode === 'edit'
            ? pending
              ? t('structure.form.saving')
              : t('structure.form.save')
            : pending
              ? t('structure.form.creating')
              : t('structure.form.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Diálogo para criar uma parte, um capítulo ou uma cena, ou editar um deles. */
export function NodeFormDialog({
  projectId,
  bookId,
  target,
  onClose,
  onDone,
}: {
  projectId: string;
  bookId: string;
  /** `null` mantém o diálogo fechado. */
  target: NodeFormTarget | null;
  onClose: () => void;
  onDone: (node: ManuscriptNode) => void;
}) {
  const { t } = useTranslation();
  const kind = target?.mode === 'edit' ? target.node.kind : target?.kind;
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {target && kind ? (
        <DialogContent
          title={
            target.mode === 'edit'
              ? t(`structure.form.editTitle.${kind}`)
              : t(`structure.form.createTitle.${kind}`)
          }
        >
          <NodeForm
            projectId={projectId}
            bookId={bookId}
            target={target}
            onDone={(node) => {
              onClose();
              onDone(node);
            }}
          />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
