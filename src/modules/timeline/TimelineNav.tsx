import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const linkClasses = [
  'relative py-2 text-[0.8125rem] text-muted-foreground outline-none transition-colors',
  'hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring rounded-sm',
  'aria-[current=page]:text-foreground aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0',
  'aria-[current=page]:after:-bottom-px aria-[current=page]:after:h-0.5 aria-[current=page]:after:bg-primary',
].join(' ');

/**
 * Cabeça da Cronologia: o nome e as três vistas (lista, régua, verificação)
 * como abas sobre um fio, com as ações da vista à direita.
 */
export function TimelineNav({
  projectId,
  openConflicts = 0,
  actions,
}: {
  projectId: string;
  /** Conflitos em aberto, ao lado do nome da Verificação. */
  openConflicts?: number;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const options = { exact: true, includeSearch: false } as const;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-b border-border px-8 pt-5">
      <div className="flex items-end gap-8">
        <h1 className="pb-2 font-serif text-[1.25rem] leading-none font-semibold tracking-[-0.01em] text-foreground">
          {t('timeline.title')}
        </h1>
        <nav aria-label={t('timeline.viewsLabel')}>
          <ul className="flex items-end gap-6">
            <li>
              <Link
                to="/projects/$projectId/timeline"
                params={{ projectId }}
                activeOptions={options}
                className={linkClasses}
              >
                {t('timeline.views.list')}
              </Link>
            </li>
            <li>
              <Link
                to="/projects/$projectId/timeline/ruler"
                params={{ projectId }}
                activeOptions={options}
                className={linkClasses}
              >
                {t('timeline.views.ruler')}
              </Link>
            </li>
            <li>
              <Link
                to="/projects/$projectId/timeline/checks"
                params={{ projectId }}
                activeOptions={options}
                className={linkClasses}
              >
                {t('timeline.views.checks')}
                {openConflicts > 0 ? (
                  <span className="ml-1.5 text-primary tabular-nums">
                    <span className="sr-only">{t('timeline.checks.openConflictsShort')}</span>
                    {openConflicts}
                  </span>
                ) : null}
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      {actions ? <div className="flex items-center gap-2 pb-2">{actions}</div> : null}
    </div>
  );
}
