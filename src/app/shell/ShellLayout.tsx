import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export const MAIN_CONTENT_ID = 'conteudo-principal';

interface ShellLayoutProps {
  sidebar: ReactNode;
  children: ReactNode;
  /** Painel contextual à direita. Só ocupa espaço quando um módulo o fornece. */
  panel?: ReactNode;
}

/** Estrutura da janela: barra lateral, área central e painel contextual opcional. */
export function ShellLayout({ sidebar, children, panel }: ShellLayoutProps) {
  const { t } = useTranslation();

  return (
    <div className="flex h-full">
      <button
        type="button"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
        onClick={() => document.getElementById(MAIN_CONTENT_ID)?.focus()}
      >
        {t('app.skipToContent')}
      </button>
      {sidebar}
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="min-w-0 flex-1 outline-none">
        {children}
      </main>
      {panel ? (
        <aside className="w-80 shrink-0 overflow-y-auto border-l border-border bg-card">
          {panel}
        </aside>
      ) : null}
    </div>
  );
}
