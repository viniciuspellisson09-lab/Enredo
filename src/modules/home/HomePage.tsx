import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useBootstrap } from '@/shared/api';
import type { SettingsSection } from '@/shared/navigation';
import { Page, PageSection } from '@/shared/ui/page';

function Destination({
  section,
  title,
  description,
}: {
  section: SettingsSection;
  title: string;
  description: string;
}) {
  return (
    <li>
      <Link
        to="/settings"
        search={{ section }}
        className="group flex items-center gap-4 rounded-lg border border-border bg-card p-4 transition-colors outline-none hover:border-input focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-medium text-foreground">{title}</span>
          <span className="text-muted-foreground">{description}</span>
        </span>
        <ArrowRight
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        />
      </Link>
    </li>
  );
}

export function HomePage() {
  const { t } = useTranslation();
  const { data } = useBootstrap();

  return (
    <Page>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{t('home.title')}</h1>
        <p className="text-base text-muted-foreground">{t('app.tagline')}</p>
        {data ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            {t('home.version', { version: data.appVersion })}
          </p>
        ) : null}
      </header>

      <PageSection
        id="fundacao"
        title={t('home.foundationTitle')}
        description={t('home.foundationBody')}
      >
        <div className="flex flex-col gap-3">
          <h3 className="text-[0.8125rem] font-medium text-muted-foreground">
            {t('home.availableTitle')}
          </h3>
          <ul className="flex flex-col gap-3">
            <Destination
              section="aparencia"
              title={t('home.appearanceLink')}
              description={t('home.appearanceDescription')}
            />
            <Destination
              section="diagnostico"
              title={t('home.diagnosticsLink')}
              description={t('home.diagnosticsDescription')}
            />
          </ul>
        </div>
      </PageSection>
    </Page>
  );
}
