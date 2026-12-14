import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ImportReport } from '@/shared/api';
import { Button } from '@/shared/ui/button';

/**
 * Resultado de uma importação, com fio lateral: quantos entraram, quantos
 * já estavam no acervo e quais foram recusados, com o motivo.
 */
export function ImportReportNotice({
  report,
  onDismiss,
}: {
  report: ImportReport;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const warn = report.rejected.length > 0;
  return (
    <div
      role="status"
      className={
        warn
          ? 'flex items-start gap-3 rounded-sm border-l-2 border-destructive/80 bg-muted/60 py-2 pr-2 pl-4'
          : 'flex items-start gap-3 rounded-sm border-l-2 border-primary bg-muted/60 py-2 pr-2 pl-4'
      }
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-[0.875rem]">
        <p className="text-foreground">
          {t('files.report.imported', { count: report.imported.length })}
        </p>
        {report.duplicates.length > 0 ? (
          <p className="text-muted-foreground">
            {t('files.report.duplicates', { count: report.duplicates.length })}
          </p>
        ) : null}
        {warn ? (
          <>
            <p className="text-foreground">
              {t('files.report.rejected', { count: report.rejected.length })}
            </p>
            <ul className="flex flex-col gap-0.5 text-[0.8125rem] text-muted-foreground">
              {report.rejected.map((file, index) => (
                <li key={`${file.name}-${String(index)}`} className="break-words">
                  <span className="text-foreground">{file.name}</span>:{' '}
                  {t(`files.report.reasons.${file.reason}`)}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground"
        aria-label={t('files.report.dismiss')}
        onClick={onDismiss}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
