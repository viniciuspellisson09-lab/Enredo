import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { isDesktopRuntime, useBootstrap } from '@/shared/api';
import { ErrorState, LoadingState } from '@/shared/ui/states';

/**
 * Só libera a interface depois que o núcleo responde. Se o núcleo não
 * iniciou (por exemplo, banco corrompido), explica o problema em tela cheia.
 *
 * Não há botão de nova tentativa: o banco é aberto uma vez, na partida do
 * processo, então só reabrir o aplicativo muda o resultado.
 *
 * Fora do aplicativo (em um navegador comum) não existe núcleo a consultar:
 * nesse caso a tela explica como abrir o Enredo, em vez de mostrar um erro.
 */
export function BootstrapGate({ children }: { children: ReactNode }) {
  return isDesktopRuntime() ? <CoreGate>{children}</CoreGate> : <BrowserNotice />;
}

const DEV_COMMAND = 'pnpm tauri dev';

function BrowserNotice() {
  const { t } = useTranslation();
  return (
    <main className="flex h-full items-center justify-center p-10">
      <div className="flex w-full max-w-xl flex-col gap-3">
        <h1 className="text-lg font-semibold text-foreground">{t('startup.browserTitle')}</h1>
        <p className="text-muted-foreground">{t('startup.browserDescription')}</p>
        <p className="text-muted-foreground">{t('startup.browserDevHint')}</p>
        <code className="w-fit rounded-md border border-border bg-muted px-3 py-2 font-mono text-sm text-foreground">
          {DEV_COMMAND}
        </code>
      </div>
    </main>
  );
}

function CoreGate({ children }: { children: ReactNode }) {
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
