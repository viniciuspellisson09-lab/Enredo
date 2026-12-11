import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { TemplateSummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Select } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

function PickForm({
  label,
  templates,
  initial,
  submitLabel,
  pendingLabel,
  pending,
  error,
  errorTitle,
  onSubmit,
}: {
  label: string;
  templates: TemplateSummary[];
  initial: string;
  submitLabel: string;
  pendingLabel: string;
  pending: boolean;
  error: unknown;
  errorTitle: string;
  onSubmit: (templateId: string) => void;
}) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState(initial);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (pending || choice === initial) return;
    onSubmit(choice);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label={label}>
        {(control) => (
          <Select
            {...control}
            name="template"
            value={choice}
            autoFocus
            onChange={(event) => {
              setChoice(event.target.value);
            }}
          >
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {error ? <ErrorState error={error} title={errorTitle} /> : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending || choice === initial}>
          {pending ? pendingLabel : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Escolher outro modelo, para uma categoria ou para uma ficha. */
export function TemplatePickDialog({
  open,
  title,
  description,
  templates,
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  templates: TemplateSummary[];
  initial: string;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (templateId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {open ? (
        <DialogContent title={title} description={description}>
          <PickForm
            label={t('setup.changeTemplate.label')}
            templates={templates}
            initial={initial}
            submitLabel={submitLabel}
            pendingLabel={t('setup.saving')}
            pending={pending}
            error={error}
            errorTitle={t('setup.actionError')}
            onSubmit={onSubmit}
          />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
