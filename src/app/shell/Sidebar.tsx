import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useParams } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { modules } from '@/app/modules';
import { ContextDialog, ProjectSearch } from '@/modules/search';
import { commands, queryKeys } from '@/shared/api';
import type { ModuleDefinition } from '@/shared/navigation';
import { cn } from '@/shared/lib/utils';

import { AppMark } from './AppMark';

/**
 * Item de navegação: texto e, quando ativo, um fio de lacre à esquerda. Sem
 * fundo preenchido: a barra lateral é um índice, não uma pilha de botões.
 */
const itemClasses = cn(
  'relative flex h-8 items-center gap-3 rounded-sm px-3 text-[0.875rem] text-sidebar-foreground transition-colors outline-none',
  'hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-ring',
  'aria-[current]:font-medium aria-[current]:text-sidebar-accent-foreground',
  'aria-[current]:before:absolute aria-[current]:before:inset-y-1.5 aria-[current]:before:left-0 aria-[current]:before:w-0.5 aria-[current]:before:bg-primary',
);

function NavItem({ module }: { module: ModuleDefinition }) {
  const { t } = useTranslation();
  const pathname = useLocation({ select: (location) => location.pathname });
  const active =
    pathname === module.to ||
    (module.alsoActiveUnder !== undefined && pathname.startsWith(`${module.alsoActiveUnder}/`));
  return (
    <li>
      <Link
        to={module.to}
        activeOptions={{ exact: true }}
        {...(active ? { 'aria-current': 'page' as const } : {})}
        className={itemClasses}
      >
        <span className="truncate">{t(module.labelKey)}</span>
      </Link>
    </li>
  );
}

function ProjectLink({
  to,
  projectId,
  active,
  children,
}: {
  to:
    | '/projects/$projectId'
    | '/projects/$projectId/plot/threads'
    | '/projects/$projectId/characters'
    | '/projects/$projectId/world'
    | '/projects/$projectId/timeline'
    | '/projects/$projectId/notes'
    | '/projects/$projectId/files'
    | '/projects/$projectId/trash'
    | '/projects/$projectId/setup';
  projectId: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <li>
      <Link
        to={to}
        params={{ projectId }}
        activeOptions={{ exact: true }}
        {...(active ? { 'aria-current': 'page' as const } : {})}
        className={itemClasses}
      >
        {children}
      </Link>
    </li>
  );
}

/** Seções do projeto aberto, no lugar dos módulos do aplicativo. */
function ProjectNav({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const pathname = useLocation({ select: (location) => location.pathname });
  // O mesmo cache da tela do projeto: o nome aparece sem reabrir nada.
  const project = useQuery({
    queryKey: queryKeys.project(projectId),
    queryFn: () => commands.projectOpen(projectId),
  });
  const base = `/projects/${projectId}`;
  const under = (path: string) =>
    pathname === `${base}/${path}` || pathname.startsWith(`${base}/${path}/`);
  const inManuscript = ![
    'plot',
    'characters',
    'world',
    'timeline',
    'notes',
    'files',
    'trash',
    'setup',
  ].some(under);

  return (
    <div className="flex flex-col gap-4">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 self-start rounded-sm px-3 text-[0.75rem] text-sidebar-foreground/80 outline-none hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-3" />
        {t('nav.library')}
      </Link>
      <p className="px-3 font-serif text-[1.0625rem] leading-snug font-semibold break-words text-sidebar-accent-foreground">
        {project.data?.name ?? ' '}
      </p>
      <div className="flex flex-col gap-0.5">
        <ProjectSearch projectId={projectId} triggerClassName={itemClasses} />
        {!pathname.includes('/write/') && project.data ? (
          <ContextDialog key={projectId} projectId={projectId} triggerClassName={itemClasses} />
        ) : null}
      </div>
      <ul aria-label={t('nav.projectLabel')} className="flex flex-col gap-0.5">
        <ProjectLink to="/projects/$projectId" projectId={projectId} active={inManuscript}>
          {t('nav.manuscript')}
        </ProjectLink>
        <ProjectLink
          to="/projects/$projectId/plot/threads"
          projectId={projectId}
          active={under('plot')}
        >
          {t('nav.plot')}
        </ProjectLink>
        <ProjectLink
          to="/projects/$projectId/characters"
          projectId={projectId}
          active={under('characters')}
        >
          {t('nav.characters')}
        </ProjectLink>
        <ProjectLink to="/projects/$projectId/world" projectId={projectId} active={under('world')}>
          {t('nav.world')}
        </ProjectLink>
        <ProjectLink
          to="/projects/$projectId/timeline"
          projectId={projectId}
          active={under('timeline')}
        >
          {t('nav.timeline')}
        </ProjectLink>
        <ProjectLink to="/projects/$projectId/notes" projectId={projectId} active={under('notes')}>
          {t('nav.notes')}
        </ProjectLink>
        <ProjectLink to="/projects/$projectId/files" projectId={projectId} active={under('files')}>
          {t('nav.files')}
        </ProjectLink>
        <ProjectLink to="/projects/$projectId/trash" projectId={projectId} active={under('trash')}>
          {t('nav.trash')}
        </ProjectLink>
        <ProjectLink to="/projects/$projectId/setup" projectId={projectId} active={under('setup')}>
          {t('nav.setup')}
        </ProjectLink>
      </ul>
    </div>
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  const { projectId } = useParams({ strict: false });
  const primary = modules.filter((module) => module.placement === 'primary');
  const footer = modules.filter((module) => module.placement === 'footer');

  return (
    <aside className="flex w-44 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:w-56">
      <div className="flex h-14 shrink-0 items-center gap-2.5 px-4">
        <AppMark className="size-5" />
        <span className="font-serif text-[1.0625rem] font-semibold tracking-[-0.01em] text-sidebar-accent-foreground">
          {t('app.name')}
        </span>
      </div>
      <nav
        aria-label={t('nav.label')}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pt-2 pb-3"
      >
        {projectId === undefined ? (
          <ul className="flex flex-col gap-0.5">
            {primary.map((module) => (
              <NavItem key={module.id} module={module} />
            ))}
          </ul>
        ) : (
          <ProjectNav projectId={projectId} />
        )}
        <ul className="mt-auto flex flex-col gap-0.5 border-t border-sidebar-border pt-3">
          {footer.map((module) => (
            <NavItem key={module.id} module={module} />
          ))}
        </ul>
      </nav>
    </aside>
  );
}
