import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';

/** Atalho para a tela de ajustes, onde ficam categorias e modelos. */
export function SetupLink({ projectId, className }: { projectId: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/projects/$projectId/setup"
      params={{ projectId }}
      className={cn(
        'rounded-sm text-[0.8125rem] text-muted-foreground underline decoration-border underline-offset-4 outline-none',
        'hover:text-foreground hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {t('setup.link')}
    </Link>
  );
}

/** Quando todas as categorias de uma parte estão ocultas. */
export function NoCategories({ projectId, title }: { projectId: string; title: string }) {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex w-full max-w-[40rem] flex-col gap-3 px-10 pt-10">
      <h1 className="font-serif text-[1.375rem] leading-tight font-semibold">{title}</h1>
      <div className="flex flex-col gap-1.5 border-l-2 border-border pl-4">
        <p className="font-serif text-foreground">{t('sheets.noCategories')}</p>
        <p className="text-[0.8125rem] text-muted-foreground">{t('sheets.noCategoriesHint')}</p>
        <SetupLink projectId={projectId} className="self-start" />
      </div>
    </div>
  );
}
