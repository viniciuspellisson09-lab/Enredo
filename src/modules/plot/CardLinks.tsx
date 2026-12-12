import { Link } from '@tanstack/react-router';

import type { ThreadCard } from '@/shared/api';

/** Cartões ligados à cena ou à linha, com o quadro que distingue títulos iguais. */
export function CardLinks({
  projectId,
  cards,
  label,
}: {
  projectId: string;
  cards: ThreadCard[];
  label: string;
}) {
  return (
    <ul aria-label={label} className="flex flex-col">
      {cards.map((card) => (
        <li key={card.id} className="border-b border-border/60 py-1.5">
          <Link
            to="/projects/$projectId/plot/boards"
            params={{ projectId }}
            aria-label={`${card.title} · ${card.boardName}`}
            search={{ board: card.boardId, card: card.id }}
            className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="min-w-0 font-serif break-words">{card.title}</span>
            <span className="min-w-0 text-[0.75rem] break-words text-muted-foreground">
              {card.boardName}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
