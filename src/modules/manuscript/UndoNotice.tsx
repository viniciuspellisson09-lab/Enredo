import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/shared/ui/button';

/**
 * Aviso de que algo foi para a lixeira, com o caminho de volta ao lado.
 * Fica na tela até ser dispensado ou até a próxima exclusão.
 */
export function UndoNotice({
  message,
  undoLabel,
  onUndo,
  onDismiss,
}: {
  message: string;
  undoLabel: string;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-lg border border-border bg-muted/50 py-2 pr-2 pl-4"
    >
      <p className="min-w-0 flex-1 break-words text-foreground">{message}</p>
      <Button variant="outline" size="sm" onClick={onUndo}>
        {undoLabel}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground"
        aria-label={t('states.close')}
        onClick={onDismiss}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
