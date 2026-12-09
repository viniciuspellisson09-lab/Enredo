import { CircleAlert, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AppError } from '@/shared/api';
import { cn } from '@/shared/lib/utils';

import { Button } from './button';

/** Indica que um dado real está sendo carregado. */
export function LoadingState({ label, className }: { label?: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('flex items-center gap-2 text-muted-foreground', className)}
    >
      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      <span>{label ?? t('states.loading')}</span>
    </div>
  );
}

/** Ausência de dados, com uma explicação e, se houver, a ação para criar o primeiro. */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-10 text-center',
        className,
      )}
    >
      <p className="font-medium text-foreground">{title}</p>
      {description ? <p className="max-w-prose text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * Erro de uma operação. A mensagem para o usuário vem do código estável do
 * erro; a mensagem técnica fica recolhida em "Detalhes técnicos".
 */
export function ErrorState({
  error,
  title,
  onRetry,
  className,
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const appError = error instanceof AppError ? error : new AppError('INTERNAL', String(error));

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-medium text-foreground">{title ?? t('states.errorTitle')}</p>
          <p className="text-muted-foreground">{t(`errors.${appError.code}`)}</p>
        </div>
      </div>
      <details className="text-[0.8125rem] text-muted-foreground">
        <summary className="cursor-pointer select-none rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t('states.technicalDetails')}
        </summary>
        <p className="mt-2 font-mono break-words select-text">
          {appError.code}: {appError.message}
        </p>
      </details>
      {onRetry ? (
        <div>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t('states.retry')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
