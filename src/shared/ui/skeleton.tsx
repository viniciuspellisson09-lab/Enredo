import type { ComponentProps } from 'react';

import { cn } from '@/shared/lib/utils';

/** Bloco de espera, usado enquanto um dado real está sendo carregado. */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-muted', className)}
      {...props}
    />
  );
}
