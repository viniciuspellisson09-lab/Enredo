import { useTranslation } from 'react-i18next';

import type { BackupEntry } from '@/shared/api';
import { formatDate, formatTime } from '@/shared/lib/format';

/** Quando o backup foi feito, por exemplo `10 de dez. de 2026 às 08:30`. */
export function useBackupMoment(): (backup: BackupEntry) => string {
  const { t } = useTranslation();
  return (backup) =>
    t('backup.madeAt', { date: formatDate(backup.createdAt), time: formatTime(backup.createdAt) });
}
