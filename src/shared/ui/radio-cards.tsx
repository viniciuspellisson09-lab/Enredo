import { RadioGroup } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';

import { cn } from '@/shared/lib/utils';

/** Grupo de opções mutuamente exclusivas apresentadas como cartões. */
export function RadioCards({ className, ...props }: ComponentProps<typeof RadioGroup.Root>) {
  return (
    <RadioGroup.Root
      data-slot="radio-cards"
      className={cn('grid gap-3 sm:grid-cols-2', className)}
      {...props}
    />
  );
}

type RadioCardProps = Omit<ComponentProps<typeof RadioGroup.Item>, 'children'> & {
  label: string;
  hint?: string;
  icon?: ReactNode;
};

export function RadioCard({ className, label, hint, icon, ...props }: RadioCardProps) {
  return (
    <RadioGroup.Item
      data-slot="radio-card"
      className={cn(
        'group flex items-start gap-3 rounded-lg border border-border bg-card p-4 text-left transition-colors outline-none',
        'hover:border-input focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'data-[state=checked]:border-primary data-[state=checked]:bg-accent',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    >
      {icon ? (
        <span className="mt-0.5 text-muted-foreground group-data-[state=checked]:text-primary [&_svg]:size-4">
          {icon}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-medium text-foreground">{label}</span>
        {hint ? <span className="text-[0.8125rem] text-muted-foreground">{hint}</span> : null}
      </span>
      <span
        aria-hidden="true"
        className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input group-data-[state=checked]:border-primary"
      >
        <RadioGroup.Indicator className="size-2 rounded-full bg-primary" />
      </span>
    </RadioGroup.Item>
  );
}
