import { Link, useLocation } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { modules } from '@/app/modules';
import type { ModuleDefinition } from '@/shared/navigation';
import { cn } from '@/shared/lib/utils';

import { AppMark } from './AppMark';

function NavItem({ module }: { module: ModuleDefinition }) {
  const { t } = useTranslation();
  const Icon = module.icon;
  const pathname = useLocation({ select: (location) => location.pathname });
  // Telas internas do módulo (um projeto aberto, por exemplo) mantêm o item marcado.
  const within =
    module.alsoActiveUnder !== undefined && pathname.startsWith(`${module.alsoActiveUnder}/`);
  return (
    <li>
      <Link
        to={module.to}
        activeOptions={{ exact: true }}
        {...(within ? { 'aria-current': 'true' as const } : {})}
        className={cn(
          'flex h-9 items-center gap-3 rounded-md px-3 text-sidebar-foreground transition-colors outline-none',
          'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
          'focus-visible:ring-2 focus-visible:ring-ring',
          'data-[status=active]:bg-sidebar-accent data-[status=active]:font-medium data-[status=active]:text-sidebar-accent-foreground',
          within && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
        )}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">{t(module.labelKey)}</span>
      </Link>
    </li>
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  const primary = modules.filter((module) => module.placement === 'primary');
  const footer = modules.filter((module) => module.placement === 'footer');

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar">
      <div className="flex h-14 items-center gap-2.5 px-4">
        <AppMark className="size-6" />
        <span className="font-semibold tracking-tight text-sidebar-accent-foreground">
          {t('app.name')}
        </span>
      </div>
      <nav aria-label={t('nav.label')} className="flex min-h-0 flex-1 flex-col p-2">
        <ul className="flex flex-col gap-1">
          {primary.map((module) => (
            <NavItem key={module.id} module={module} />
          ))}
        </ul>
        <ul className="mt-auto flex flex-col gap-1">
          {footer.map((module) => (
            <NavItem key={module.id} module={module} />
          ))}
        </ul>
      </nav>
    </aside>
  );
}
