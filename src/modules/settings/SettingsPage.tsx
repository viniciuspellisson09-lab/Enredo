import { useSearch } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { BackupSettingsSection } from '@/modules/backup';
import { Page, PageHeader } from '@/shared/ui/page';
import { Separator } from '@/shared/ui/separator';

import { AppearanceSection } from './AppearanceSection';
import { DiagnosticsSection } from './DiagnosticsSection';

export function SettingsPage() {
  const { t } = useTranslation();
  const { section } = useSearch({ from: '/settings' });

  // Um link direto para uma seção rola a tela até ela.
  useEffect(() => {
    if (section) {
      document.getElementById(section)?.scrollIntoView({ block: 'start' });
    }
  }, [section]);

  return (
    <Page>
      <PageHeader title={t('settings.title')} description={t('settings.description')} />
      <AppearanceSection />
      <Separator />
      <BackupSettingsSection />
      <Separator />
      <DiagnosticsSection />
    </Page>
  );
}
