import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Input } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

function NameForm({
  label,
  initial,
  submitLabel,
  pendingLabel,
  pending,
  error,
  errorTitle,
  onSubmit,
  children,
}: {
  label: string;
  initial: string;
  submitLabel: string;
  pendingLabel: string;
  pending: boolean;
  error: unknown;
  errorTitle: string;
  onSubmit: (name: string) => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (pending || name.trim() === '') return;
    onSubmit(name);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label={label}>
        {(control) => (
          <Input
            {...control}
            name="name"
            value={name}
            autoComplete="off"
            autoFocus
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        )}
      </Field>
      {children}
      {error ? <ErrorState error={error} title={errorTitle} /> : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending || name.trim() === ''}>
          {pending ? pendingLabel : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Diálogo com um nome para dar (criar ou renomear) e, se preciso, outros
 * campos logo abaixo (`children`). O nome volta ao valor inicial a cada
 * abertura.
 */
export function NameDialog({
  open,
  title,
  description,
  label,
  initial = '',
  submitLabel,
  pendingLabel,
  pending,
  error,
  errorTitle,
  onSubmit,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  label: string;
  initial?: string;
  submitLabel: string;
  pendingLabel: string;
  pending: boolean;
  error: unknown;
  errorTitle: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {open ? (
        <DialogContent title={title} description={description}>
          <NameForm
            label={label}
            initial={initial}
            submitLabel={submitLabel}
            pendingLabel={pendingLabel}
            pending={pending}
            error={error}
            errorTitle={errorTitle}
            onSubmit={onSubmit}
          >
            {children}
          </NameForm>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
