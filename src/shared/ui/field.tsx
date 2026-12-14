import { Label as LabelPrimitive } from 'radix-ui';
import { useId, type ComponentProps, type ReactNode } from 'react';

import { cn } from '@/shared/lib/utils';

const controlClasses = [
  'w-full rounded-md border border-input bg-background px-3 text-sm text-foreground transition-colors outline-none',
  'placeholder:text-muted-foreground',
  'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40',
  'disabled:cursor-not-allowed disabled:opacity-60',
  'aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/40',
];

export function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return (
    <input
      data-slot="input"
      type={type ?? 'text'}
      className={cn(controlClasses, 'h-9', className)}
      {...props}
    />
  );
}

/** Lista de escolha nativa (teclado e leitor de tela do sistema), com a seta do Enredo. */
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      data-slot="select"
      className={cn(controlClasses, 'enredo-select h-9 cursor-pointer', className)}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(controlClasses, 'min-h-24 resize-y py-2 leading-relaxed', className)}
      {...props}
    />
  );
}

/**
 * Campo de formulário: rótulo, controle, dica e mensagem de erro, ligados
 * entre si para leitores de tela. O controle é criado por `children`, que
 * recebe os atributos de acessibilidade prontos.
 */
export function Field({
  label,
  hint,
  error,
  optionalLabel,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | undefined;
  /** Texto exibido ao lado do rótulo de campos não obrigatórios. */
  optionalLabel?: string;
  children: (control: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby': string | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <LabelPrimitive.Root htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
        {optionalLabel ? (
          <span className="ml-1.5 font-normal text-muted-foreground">{optionalLabel}</span>
        ) : null}
      </LabelPrimitive.Root>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy })}
      {hint ? (
        <p id={hintId} className="text-[0.8125rem] text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-[0.8125rem] text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
