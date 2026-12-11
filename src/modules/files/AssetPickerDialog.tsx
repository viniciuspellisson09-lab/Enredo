import { Upload } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { commands, type AssetGroup, type AssetSummary } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/field';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { matchesQuery } from './filter';
import { formatSize } from './format';
import { AssetThumb } from './media';
import { ImportReportNotice } from './ImportReportNotice';
import { useAssets, useFilesMutation } from './queries';

function PickerBody({
  projectId,
  only,
  exclude,
  onPick,
}: {
  projectId: string;
  only: AssetGroup | undefined;
  exclude: string[];
  onPick: (asset: AssetSummary) => void;
}) {
  const { t } = useTranslation();
  const assets = useAssets(projectId);
  const [query, setQuery] = useState('');
  const importFiles = useFilesMutation(projectId, () => commands.assetImport(projectId, null));
  const shown = (assets.data ?? []).filter(
    (asset) =>
      (only === undefined || asset.group === only) &&
      !exclude.includes(asset.id) &&
      matchesQuery(asset, query),
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Input
          aria-label={t('files.picker.search')}
          placeholder={t('files.picker.search')}
          value={query}
          autoFocus
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
        <Button
          variant="outline"
          disabled={importFiles.isPending}
          onClick={() => {
            importFiles.mutate(undefined);
          }}
        >
          <Upload aria-hidden="true" />
          {importFiles.isPending ? t('files.importing') : t('files.picker.importNew')}
        </Button>
      </div>
      {importFiles.data ? (
        <ImportReportNotice
          report={importFiles.data}
          onDismiss={() => {
            importFiles.reset();
          }}
        />
      ) : null}
      {importFiles.error ? (
        <ErrorState error={importFiles.error} title={t('files.importError')} />
      ) : null}
      {assets.isPending ? (
        <LoadingState label={t('files.loading')} />
      ) : assets.isError ? (
        <ErrorState error={assets.error} title={t('files.loadError')} />
      ) : shown.length === 0 ? (
        <p className="py-4 text-[0.875rem] text-muted-foreground">{t('files.picker.empty')}</p>
      ) : (
        <ul aria-label={t('files.picker.listLabel')} className="-mx-1 max-h-80 overflow-y-auto">
          {shown.map((asset) => (
            <li key={asset.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-sm border-b border-border/70 px-1 py-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  onPick(asset);
                }}
              >
                <AssetThumb projectId={projectId} asset={asset} className="size-10" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="break-words text-foreground">{asset.name}</span>
                  <span className="text-[0.75rem] text-muted-foreground">
                    {t(`files.groupOne.${asset.group}`)} · {formatSize(asset.byteSize)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Escolha de um arquivo do acervo (imagem de ficha, anexo de nota ou de
 * ficha). Dá para importar um arquivo novo sem sair do diálogo.
 */
export function AssetPickerDialog({
  open,
  projectId,
  title,
  description,
  only,
  exclude = [],
  onPick,
  onClose,
}: {
  open: boolean;
  projectId: string;
  title: string;
  description?: string;
  only?: AssetGroup;
  exclude?: string[];
  onPick: (asset: AssetSummary) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {open ? (
        <DialogContent title={title} description={description} className="max-w-xl">
          <PickerBody projectId={projectId} only={only} exclude={exclude} onPick={onPick} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
