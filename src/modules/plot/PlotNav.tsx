import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

const linkClasses = [
  'relative py-2 text-[0.8125rem] text-muted-foreground outline-none transition-colors',
  'hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring rounded-sm',
  'aria-[current=page]:text-foreground aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0',
  'aria-[current=page]:after:-bottom-px aria-[current=page]:after:h-0.5 aria-[current=page]:after:bg-primary',
].join(' ');

/**
 * Cabeça das telas do Enredo: o nome do módulo e as vistas, como abas sobre
 * um fio. A vista atual tem o fio de 2 px do item ativo.
 */
export function PlotNav({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-end gap-8 border-b border-border px-8 pt-5">
      <h1 className="pb-2 font-serif text-[1.25rem] leading-none font-semibold tracking-[-0.01em] text-foreground">
        {t('plot.title')}
      </h1>
      <nav aria-label={t('plot.viewsLabel')}>
        <ul className="flex items-end gap-6">
          <li>
            <Link
              to="/projects/$projectId/plot/threads"
              params={{ projectId }}
              activeOptions={{ exact: true, includeSearch: false }}
              className={linkClasses}
            >
              {t('plot.views.threads')}
            </Link>
          </li>
          <li>
            <Link
              to="/projects/$projectId/plot/storyboard"
              params={{ projectId }}
              activeOptions={{ exact: true, includeSearch: false }}
              className={linkClasses}
            >
              {t('plot.views.storyboard')}
            </Link>
          </li>
          <li>
            <Link
              to="/projects/$projectId/plot/boards"
              params={{ projectId }}
              activeOptions={{ exact: true, includeSearch: false }}
              className={linkClasses}
            >
              {t('plot.views.boards')}
            </Link>
          </li>
          <li>
            <Link
              to="/projects/$projectId/plot/arcs"
              params={{ projectId }}
              activeOptions={{ exact: true, includeSearch: false }}
              className={linkClasses}
            >
              {t('plot.views.arcs')}
            </Link>
          </li>
        </ul>
      </nav>
    </div>
  );
}
