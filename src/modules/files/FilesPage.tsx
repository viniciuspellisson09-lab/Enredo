import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { FolderPlus, MoreHorizontal, Upload } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { NameDialog } from '@/modules/sheets/NameDialog';
import { commands, type AssetFolder, type AssetGroup, type AssetSummary } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Input, Select } from '@/shared/ui/field';
import { ErrorState, LoadingState } from '@/shared/ui/states';
import { UndoNotice } from '@/shared/ui/undo-notice';

import { AssetDetailsPane } from './AssetDetailsPane';
import { matchesQuery } from './filter';
import { ImportReportNotice } from './ImportReportNotice';
import { formatSize } from './format';
import { AssetThumb } from './media';
import { useAssetFolders, useAssets, useFilesMutation } from './queries';

/** Qual pasta está aberta: todas, só as sem pasta, ou uma pasta. */
type FolderFilter = { kind: 'all' } | { kind: 'none' } | { kind: 'folder'; id: string };

const GROUPS: AssetGroup[] = ['image', 'document', 'audio'];

/** Item ativo de uma lista: fio de lacre à esquerda, como na navegação. */
const rowActive =
  'aria-[current]:before:absolute aria-[current]:before:inset-y-1.5 aria-[current]:before:left-0 aria-[current]:before:w-0.5 aria-[current]:before:bg-primary';

function FolderRow({
  label,
  count,
  active,
  onSelect,
  actions,
}: {
  label: string;
  count: number;
  active: boolean;
  onSelect: () => void;
  actions?: ReactNode;
}) {
  return (
    <li className="group flex items-center">
      <button
        type="button"
        {...(active ? { 'aria-current': 'true' as const } : {})}
        className={cn(
          'relative flex h-8 min-w-0 flex-1 items-center gap-2 rounded-sm px-3 text-left text-[0.875rem] text-foreground/85 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current]:font-medium aria-[current]:text-foreground',
          rowActive,
        )}
        onClick={onSelect}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="text-[0.75rem] text-muted-foreground tabular-nums">{count}</span>
      </button>
      {actions}
    </li>
  );
}

function FolderColumn({
  projectId,
  folders,
  assets,
  filter,
  onFilter,
}: {
  projectId: string;
  folders: AssetFolder[];
  assets: AssetSummary[];
  filter: FolderFilter;
  onFilter: (filter: FolderFilter) => void;
}) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<
    { kind: 'create' } | { kind: 'rename' | 'delete'; folder: AssetFolder } | null
  >(null);
  const create = useFilesMutation(projectId, (name: string) =>
    commands.assetFolderCreate(projectId, name),
  );
  const rename = useFilesMutation(projectId, ({ id, name }: { id: string; name: string }) =>
    commands.assetFolderRename(projectId, id, name),
  );
  const remove = useFilesMutation(projectId, (id: string) =>
    commands.assetFolderDelete(projectId, id),
  );
  const withoutFolder = assets.filter((asset) => asset.folderId === null).length;

  return (
    <div className="flex w-56 shrink-0 flex-col gap-2 border-r border-border px-2 pt-5 pb-4">
      <div className="mx-3 flex items-end justify-between border-b border-foreground/70 pb-1.5">
        <h2 className="text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase">
          {t('files.folders')}
        </h2>
        <button
          type="button"
          aria-label={t('files.newFolder')}
          title={t('files.newFolder')}
          className="rounded-sm p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            create.reset();
            setDialog({ kind: 'create' });
          }}
        >
          <FolderPlus aria-hidden="true" className="size-4" />
        </button>
      </div>
      <ul aria-label={t('files.folders')} className="flex flex-col gap-0.5">
        <FolderRow
          label={t('files.allFiles')}
          count={assets.length}
          active={filter.kind === 'all'}
          onSelect={() => {
            onFilter({ kind: 'all' });
          }}
        />
        <FolderRow
          label={t('files.noFolder')}
          count={withoutFolder}
          active={filter.kind === 'none'}
          onSelect={() => {
            onFilter({ kind: 'none' });
          }}
        />
        {folders.map((folder) => (
          <FolderRow
            key={folder.id}
            label={folder.name}
            count={folder.assetCount}
            active={filter.kind === 'folder' && filter.id === folder.id}
            onSelect={() => {
              onFilter({ kind: 'folder', id: folder.id });
            }}
            actions={
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 text-muted-foreground"
                    aria-label={t('files.folderActions', { name: folder.name })}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem
                    onSelect={() => {
                      rename.reset();
                      setDialog({ kind: 'rename', folder });
                    }}
                  >
                    {t('files.renameFolder')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      remove.reset();
                      setDialog({ kind: 'delete', folder });
                    }}
                  >
                    {t('files.deleteFolder')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            }
          />
        ))}
      </ul>

      <NameDialog
        open={dialog?.kind === 'create'}
        title={t('files.newFolder')}
        label={t('files.folderName')}
        submitLabel={t('files.create')}
        pendingLabel={t('files.creating')}
        pending={create.isPending}
        error={create.error}
        errorTitle={t('files.saveError')}
        onSubmit={(name) => {
          create.mutate(name, {
            onSuccess: (folder) => {
              setDialog(null);
              onFilter({ kind: 'folder', id: folder.id });
            },
          });
        }}
        onClose={() => {
          setDialog(null);
        }}
      />
      <NameDialog
        open={dialog?.kind === 'rename'}
        title={t('files.renameFolder')}
        label={t('files.folderName')}
        initial={dialog?.kind === 'rename' ? dialog.folder.name : ''}
        submitLabel={t('files.rename')}
        pendingLabel={t('files.renaming')}
        pending={rename.isPending}
        error={rename.error}
        errorTitle={t('files.saveError')}
        onSubmit={(name) => {
          if (dialog?.kind !== 'rename') return;
          rename.mutate(
            { id: dialog.folder.id, name },
            {
              onSuccess: () => {
                setDialog(null);
              },
            },
          );
        }}
        onClose={() => {
          setDialog(null);
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title={t('files.deleteFolderDialog.title')}
        description={t('files.deleteFolderDialog.description', {
          name: dialog?.kind === 'delete' ? dialog.folder.name : '',
        })}
        confirmLabel={t('files.deleteFolderDialog.confirm')}
        pendingLabel={t('files.deleteFolderDialog.deleting')}
        errorTitle={t('files.saveError')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (dialog?.kind !== 'delete') return;
          const id = dialog.folder.id;
          remove.mutate(id, {
            onSuccess: () => {
              setDialog(null);
              if (filter.kind === 'folder' && filter.id === id) onFilter({ kind: 'all' });
            },
          });
        }}
        onClose={() => {
          setDialog(null);
        }}
      />
    </div>
  );
}

function AssetRow({
  projectId,
  asset,
  active,
  onSelect,
}: {
  projectId: string;
  asset: AssetSummary;
  active: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const facts = [
    t(`files.groupOne.${asset.group}`),
    asset.width !== null && asset.height !== null
      ? t('files.dimensions', { width: asset.width, height: asset.height })
      : null,
    formatSize(asset.byteSize),
  ].filter((fact) => fact !== null);
  return (
    <li>
      <button
        type="button"
        {...(active ? { 'aria-current': 'true' as const } : {})}
        className={cn(
          'relative flex w-full items-center gap-3 border-b border-border/70 py-2.5 pr-3 pl-4 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          rowActive,
        )}
        onClick={onSelect}
      >
        <AssetThumb projectId={projectId} asset={asset} className="size-12" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-serif text-[0.9375rem] leading-snug break-words text-foreground">
            {asset.name}
          </span>
          <span className="text-[0.75rem] text-muted-foreground">{facts.join(' · ')}</span>
          {asset.tags.length > 0 ? (
            <span className="text-[0.75rem] text-muted-foreground italic">
              {asset.tags.join(', ')}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

/**
 * Acervo do projeto: pastas à esquerda, o registro dos arquivos no meio
 * (miniatura, nome, tipo e tamanho) e os dados do arquivo escolhido à
 * direita, como a ficha de um arquivo de biblioteca.
 */
export function FilesPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId/files' });
  const { asset: selectedId } = useSearch({ from: '/projects/$projectId/files' });
  const navigate = useNavigate({ from: '/projects/$projectId/files' });
  const assets = useAssets(projectId);
  const folders = useAssetFolders(projectId);
  const [filter, setFilter] = useState<FolderFilter>({ kind: 'all' });
  const [group, setGroup] = useState<AssetGroup | 'all'>('all');
  const [query, setQuery] = useState('');
  const [deleted, setDeleted] = useState<AssetSummary | null>(null);
  const folderId = filter.kind === 'folder' ? filter.id : null;
  const importFiles = useFilesMutation(projectId, () => commands.assetImport(projectId, folderId));
  const restore = useFilesMutation(projectId, (id: string) => commands.assetRestore(projectId, id));
  const select = (id: string | undefined) => {
    void navigate({ search: id === undefined ? {} : { asset: id } });
  };

  if (assets.isError || folders.isError) {
    return (
      <div className="p-10">
        <ErrorState
          error={assets.error ?? folders.error}
          title={t('files.loadError')}
          onRetry={() => {
            void assets.refetch();
            void folders.refetch();
          }}
        />
      </div>
    );
  }
  if (!assets.data || !folders.data) {
    return <LoadingState className="p-10" label={t('files.loading')} />;
  }

  const inFolder = assets.data.filter((asset) =>
    filter.kind === 'all'
      ? true
      : filter.kind === 'none'
        ? asset.folderId === null
        : asset.folderId === filter.id,
  );
  const shown = inFolder.filter(
    (asset) => (group === 'all' || asset.group === group) && matchesQuery(asset, query),
  );

  return (
    <div className="flex h-full">
      <h1 className="sr-only">{t('files.title')}</h1>
      <FolderColumn
        projectId={projectId}
        folders={folders.data}
        assets={assets.data}
        filter={filter}
        onFilter={setFilter}
      />
      <div className="flex min-w-0 flex-1 flex-col border-r border-border">
        <div className="flex flex-col gap-3 px-4 pt-5 pb-3">
          <div className="flex items-center justify-between gap-3">
            <Button
              className="shrink-0"
              disabled={importFiles.isPending}
              title={t('files.importHint')}
              onClick={() => {
                importFiles.mutate(undefined);
              }}
            >
              <Upload aria-hidden="true" />
              {importFiles.isPending ? t('files.importing') : t('files.import')}
            </Button>
            <span className="text-[0.75rem] text-muted-foreground">{t('files.importLimit')}</span>
          </div>
          <div className="flex items-center gap-2">
            <Input
              aria-label={t('files.search')}
              placeholder={t('files.search')}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
            />
            <Select
              aria-label={t('files.type')}
              className="w-40 shrink-0"
              value={group}
              onChange={(event) => {
                const value = event.target.value;
                setGroup(GROUPS.find((candidate) => candidate === value) ?? 'all');
              }}
            >
              <option value="all">{t('files.types.all')}</option>
              {GROUPS.map((candidate) => (
                <option key={candidate} value={candidate}>
                  {t(`files.types.${candidate}`)}
                </option>
              ))}
            </Select>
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
          {deleted ? (
            <UndoNotice
              message={t('files.deleted', { name: deleted.name })}
              undoLabel={t('files.undo')}
              onUndo={() => {
                restore.mutate(deleted.id, {
                  onSuccess: (asset) => {
                    setDeleted(null);
                    select(asset.id);
                  },
                });
              }}
              onDismiss={() => {
                setDeleted(null);
              }}
            />
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-border">
          {assets.data.length === 0 ? (
            <div className="flex flex-col gap-1.5 px-4 pt-6">
              <p className="font-serif text-foreground">{t('files.empty')}</p>
              <p className="text-[0.8125rem] text-muted-foreground">{t('files.emptyHint')}</p>
              <p className="text-[0.8125rem] text-muted-foreground">{t('files.importHint')}</p>
            </div>
          ) : shown.length === 0 ? (
            <p className="px-4 pt-6 text-muted-foreground">{t('files.noMatch')}</p>
          ) : (
            <ul aria-label={t('files.listLabel')}>
              {shown.map((asset) => (
                <AssetRow
                  key={asset.id}
                  projectId={projectId}
                  asset={asset}
                  active={asset.id === selectedId}
                  onSelect={() => {
                    select(asset.id);
                  }}
                />
              ))}
            </ul>
          )}
        </div>
        <p className="border-t border-border px-4 py-2 text-[0.75rem] text-muted-foreground">
          {t('files.count', { count: shown.length })}
        </p>
      </div>
      <div className="h-full w-[24rem] shrink-0 overflow-y-auto">
        {selectedId === undefined ? (
          <p className="px-6 pt-10 font-serif text-muted-foreground italic">
            {t('files.selectHint')}
          </p>
        ) : (
          <AssetDetailsPane
            key={selectedId}
            projectId={projectId}
            assetId={selectedId}
            folders={folders.data}
            onDeleted={(asset) => {
              setDeleted(asset);
              select(undefined);
            }}
          />
        )}
      </div>
    </div>
  );
}
