import type { ThreadRef } from '@/shared/api';
import { cn } from '@/shared/lib/utils';

import { toneClass } from './tones';

/**
 * Uma linha de enredo citada: um fio curto no tom dela e o nome. A cor nunca
 * aparece sozinha.
 */
export function ThreadMark({ thread, className }: { thread: ThreadRef; className?: string }) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
      <span
        aria-hidden="true"
        className={cn('h-3 w-[3px] shrink-0 rounded-[1px]', toneClass(thread.tone))}
      />
      <span className="min-w-0 break-words">{thread.name}</span>
    </span>
  );
}
