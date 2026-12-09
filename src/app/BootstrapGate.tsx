import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useBootstrap } from '@/shared/api';
import { ErrorState, LoadingState } from '@/shared/ui/states';

/**
 * Só libera a interface depois que o núcleo responde. Se o núcleo não
 * iniciou (por exemplo, banco corrompido), explica o problema em tela cheia.
 *
 * Não há botão de nova tentativa: o banco é aberto uma vez, na partida do
 * processo, então só reabrir o aplicativo muda o resultado.
 */
export function BootstrapGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const bootstrap = useBootstrap();

  if (bootstrap.isPending) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingState label={t('startup.loading')} />
      </div>
    );
  }

  if (bootstrap.isError) {
    return (
      <div className="flex h-full items-center justify-center p-10">
        <div className="flex w-full max-w-xl flex-col gap-4">
          <ErrorState error={bootstrap.error} title={t('startup.errorTitle')} />
          <p className="text-muted-foreground">{t('startup.errorHint')}</p>
        </div>
      </div>
    );
  }

  return children;
}
