import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { commands, queryKeys, type EntitySheet } from '@/shared/api';
import { ErrorState } from '@/shared/ui/states';

/**
 * Capítulos e cenas em que a ficha participa, na ordem do manuscrito. A
 * ligação é feita no painel "Nesta cena" do editor.
 */
export function AppearancesSection({
  sheet,
  projectId,
}: {
  sheet: EntitySheet;
  projectId: string;
}) {
  const { t } = useTranslation();
  const appearances = useQuery({
    queryKey: queryKeys.appearances(projectId, sheet.id),
    queryFn: () => commands.entityAppearances(projectId, sheet.id),
  });
  const items = appearances.data ?? [];
  const books = new Set(items.map((item) => item.bookId));

  return (
    <section aria-labelledby={`aparece-${sheet.id}`} className="flex flex-col">
      <h3
        id={`aparece-${sheet.id}`}
        className="border-b border-foreground/80 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
      >
        {t('sheets.appearances.title')}
      </h3>
      {appearances.isError ? (
        <ErrorState
          className="mt-3"
          error={appearances.error}
          title={t('sheets.appearances.loadError')}
          onRetry={() => {
            void appearances.refetch();
          }}
        />
      ) : appearances.isPending ? null : items.length === 0 ? (
        <p className="py-3 text-[0.8125rem] text-muted-foreground">
          {t('sheets.appearances.empty')}
        </p>
      ) : (
        <ol aria-label={t('sheets.appearances.listOf', { name: sheet.name })}>
          {items.map((item) => (
            <li
              key={item.nodeId}
              className="flex items-baseline gap-3 border-b border-border/70 py-1.5"
            >
              <span className="w-16 shrink-0 text-[0.75rem] text-muted-foreground">
                {t(`structure.kinds.${item.nodeKind}`)}
              </span>
              <Link
                from="/projects/$projectId"
                to="./books/$bookId/write/$nodeId"
                params={{ bookId: item.bookId, nodeId: item.nodeId }}
                className="min-w-0 flex-1 rounded-sm font-serif break-words text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring"
              >
                {item.title || t(`structure.untitled.${item.nodeKind}`)}
              </Link>
              {books.size > 1 ? (
                <span className="text-[0.75rem] text-muted-foreground">{item.bookTitle}</span>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
