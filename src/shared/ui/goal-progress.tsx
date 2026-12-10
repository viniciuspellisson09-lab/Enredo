import { goalPercent } from '@/shared/lib/goal';
import { cn } from '@/shared/lib/utils';

/** Barra de progresso de uma meta de palavras, com o texto ao lado. */
export function GoalProgress({
  done,
  goal,
  label,
  text,
  className,
}: {
  done: number;
  goal: number;
  /** Nome acessível da barra. */
  label: string;
  /** Texto visível, por exemplo `350 de 500 palavras`. */
  text: string;
  className?: string;
}) {
  const percent = goalPercent(done, goal);
  return (
    <div
      className={cn('flex items-center gap-3 text-[0.8125rem] text-muted-foreground', className)}
    >
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={text}
        className="h-1.5 w-28 shrink-0 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn('h-full rounded-full', percent >= 100 ? 'bg-success' : 'bg-primary')}
          style={{ width: `${String(percent)}%` }}
        />
      </div>
      <span>{text}</span>
    </div>
  );
}
