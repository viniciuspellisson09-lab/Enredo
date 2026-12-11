import { useTranslation } from 'react-i18next';

import { Button } from './button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from './dialog';
import { ErrorState } from './states';

/** Confirmação de uma ação sem volta, com o erro do núcleo se ela falhar. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  pendingLabel,
  errorTitle,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel: string;
  errorTitle: string;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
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
      <DialogContent title={title} description={description}>
        {error ? <ErrorState error={error} title={errorTitle} /> : null}
        <DialogFooter>
          {/* O foco começa em Cancelar: Enter por reflexo não apaga nada. */}
          <DialogClose asChild>
            <Button variant="ghost" autoFocus>
              {t('states.cancel')}
            </Button>
          </DialogClose>
          <Button variant="destructive" disabled={pending} onClick={onConfirm}>
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
