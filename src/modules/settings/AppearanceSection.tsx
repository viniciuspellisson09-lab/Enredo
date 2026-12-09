import { Check, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Theme } from '@/shared/api';
import { PageSection } from '@/shared/ui/page';
import { RadioCard, RadioCards } from '@/shared/ui/radio-cards';
import { Skeleton } from '@/shared/ui/skeleton';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { useAppearance, useSetTheme } from './appearance';

function isTheme(value: string): value is Theme {
  return value === 'dark' || value === 'light';
}

export function AppearanceSection() {
  const { t } = useTranslation();
  const appearance = useAppearance();
  const setTheme = useSetTheme();

  return (
    <PageSection
      id="aparencia"
      title={t('settings.appearance.title')}
      description={t('settings.appearance.description')}
    >
      {appearance.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : appearance.isError ? (
        <ErrorState error={appearance.error} onRetry={() => void appearance.refetch()} />
      ) : (
        <>
          <RadioCards
            aria-label={t('settings.appearance.themeLabel')}
            value={appearance.data.theme}
            onValueChange={(value) => {
              if (isTheme(value) && value !== appearance.data.theme) setTheme.mutate(value);
            }}
          >
            <RadioCard
              value="dark"
              label={t('settings.appearance.dark')}
              hint={t('settings.appearance.darkHint')}
              icon={<Moon aria-hidden="true" />}
            />
            <RadioCard
              value="light"
              label={t('settings.appearance.light')}
              hint={t('settings.appearance.lightHint')}
              icon={<Sun aria-hidden="true" />}
            />
          </RadioCards>

          <div className="min-h-5 text-[0.8125rem]">
            {setTheme.isPending ? (
              <LoadingState label={t('settings.appearance.saving')} />
            ) : setTheme.isSuccess ? (
              <p role="status" className="flex items-center gap-2 text-muted-foreground">
                <Check aria-hidden="true" className="size-4 text-success" />
                {t('settings.appearance.saved')}
              </p>
            ) : null}
          </div>

          {setTheme.isError ? (
            <ErrorState
              error={setTheme.error}
              title={t('settings.appearance.saveError')}
              onRetry={() => {
                setTheme.mutate(setTheme.variables);
              }}
            />
          ) : null}
        </>
      )}
    </PageSection>
  );
}
