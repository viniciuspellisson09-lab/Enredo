import type { ReactNode } from 'react';

import { cn } from '@/shared/lib/utils';

/** Área rolável de uma tela, com largura de leitura confortável. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="h-full overflow-y-auto">
      <div
        className={cn(
          'mx-auto flex w-full max-w-3xl flex-col gap-12 px-6 pt-8 pb-16 sm:px-10 sm:pt-10',
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string | undefined;
  actions?: ReactNode | undefined;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="font-serif text-[1.75rem] leading-tight font-semibold tracking-[-0.015em] text-foreground">
          {title}
        </h1>
        {description ? <p className="max-w-prose text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function PageSection({
  id,
  title,
  description,
  actions,
  children,
}: {
  id: string;
  title: string;
  description?: string | undefined;
  actions?: ReactNode | undefined;
  children?: ReactNode;
}) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className="flex scroll-mt-12 flex-col gap-4">
      {/* Cabeça de seção como num livro: versaletes sobre um fio, ações à direita. */}
      <div className="flex flex-col gap-1.5">
        <div className="flex min-h-8 flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-foreground/70 pb-1.5">
          <h2
            id={headingId}
            className="text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
          >
            {title}
          </h2>
          {actions ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
          ) : null}
        </div>
        {description ? (
          <p className="max-w-prose text-[0.8125rem] text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}
