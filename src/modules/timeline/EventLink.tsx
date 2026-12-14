import { useParams, useRouter } from '@tanstack/react-router';
import { memo, type ReactNode } from 'react';

import { cn } from '@/shared/lib/utils';

const eventLinkClass =
  'rounded-sm font-serif text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Link leve para a ficha do acontecimento. A cronologia pode ter milhares de
 * linhas: um `Link` do roteador em cada uma pesava na abertura da tela.
 */
export const EventLink = memo(function EventLink({
  eventId,
  eventCategoryId,
  className,
  label,
  children,
}: {
  eventId: string;
  eventCategoryId: string;
  className?: string;
  label?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const location = {
    to: '/projects/$projectId/world',
    params: { projectId: useParams({ from: '/projects/$projectId' }).projectId },
    search: { category: eventCategoryId, entity: eventId },
  } as const;
  return (
    <a
      href={router.buildLocation(location).href}
      aria-label={label}
      className={cn(eventLinkClass, className)}
      onClick={(click) => {
        if (click.button !== 0 || click.ctrlKey || click.metaKey || click.shiftKey) return;
        click.preventDefault();
        void router.navigate(location);
      }}
    >
      {children}
    </a>
  );
});
