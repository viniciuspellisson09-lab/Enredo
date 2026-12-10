import { useTranslation } from 'react-i18next';

import type { ProjectSummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { ErrorState } from '@/shared/ui/states';

import { useForgetMissingProject } from './queries';

function ForgetConfirmation({ project, onDone }: { project: ProjectSummary; onDone: () => void }) {
  const { t } = useTranslation();
  const forget = useForgetMissingProject();

  return (
    <>
      {forget.error ? (
        <ErrorState error={forget.error} title={t('library.forget.submitError')} />
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button
          disabled={forget.isPending}
          onClick={() => {
            forget.mutate(project.id, { onSuccess: onDone });
          }}
        >
          {forget.isPending ? t('library.forget.removing') : t('library.forget.confirm')}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Confirma a retirada, da lista, de um projeto cuja pasta não existe mais.
 * Nenhum arquivo é apagado: o núcleo recusa o pedido se a pasta estiver lá.
 */
export function ForgetProjectDialog({
  project,
  onClose,
}: {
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
          title={t('library.forget.title')}
          description={t('library.forget.description', { name: project.name })}
        >
          <ForgetConfirmation project={project} onDone={onClose} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
