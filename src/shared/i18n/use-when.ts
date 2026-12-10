import { useTranslation } from 'react-i18next';

import { dayRelativeTo, formatDate, formatTime } from '@/shared/lib/format';

/**
 * Formata um instante como o autor fala dele: `Hoje, 14:05`, `Ontem, 09:10`
 * ou `3 de dez. de 2026, 14:05`.
 */
export function useWhen(): (iso: string) => string {
  const { t } = useTranslation();
  return (iso: string) => {
    const time = formatTime(iso);
    switch (dayRelativeTo(iso)) {
      case 'today':
        return t('time.today', { time });
      case 'yesterday':
        return t('time.yesterday', { time });
      default:
        return t('time.onDate', { date: formatDate(iso), time });
    }
  };
}
