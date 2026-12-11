import { Link } from '@tanstack/react-router';
import { ExternalLink, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCategories } from '@/modules/sheets/queries';
import { EntityLink } from '@/modules/timeline/EventSection';
import {
  commands,
  type AssetDetails,
  type AssetFields,
  type AssetFolder,
  type AssetSummary,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { quietControl, quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';
import { TagInput } from '@/shared/ui/tag-input';

import { formatSize } from './format';
import { AssetAudio, AssetImage, AssetThumb } from './media';
import { useAssetDetails, useFilesMutation, useTags } from './queries';

function fieldsOf(asset: AssetSummary): AssetFields {
  return {
    name: asset.name,
    source: asset.source,
    description: asset.description,
    folderId: asset.folderId,
  };
}

const labelClass = 'text-[0.75rem] text-muted-foreground';

/** Nome, pasta, origem e descrição: cada um grava ao sair do campo. */
function AssetForm({
  projectId,
  asset,
  folders,
}: {
  projectId: string;
  asset: AssetSummary;
  folders: AssetFolder[];
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => fieldsOf(asset));
  const update = useFilesMutation(projectId, (fields: AssetFields) =>
    commands.assetUpdate(projectId, asset.id, fields),
  );
  const save = (next: AssetFields) => {
    if (next.name.trim() === '') {
      setDraft((current) => ({ ...current, name: asset.name }));
      return;
    }
    const stored = fieldsOf(asset);
    if (
      next.name.trim() === stored.name &&
      next.source.trim() === stored.source &&
      next.description.trim() === stored.description &&
      next.folderId === stored.folderId
    ) {
      return;
    }
    update.mutate(next);
  };
  const id = `arquivo-${asset.id}`;

  return (
    <div className="flex flex-col gap-3">
      <input
        aria-label={t('files.details.name')}
        className={cn(quietControl, 'font-serif text-[1.25rem] leading-snug font-semibold')}
        value={draft.name}
        onChange={(event) => {
          setDraft({ ...draft, name: event.target.value });
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        onBlur={() => {
          save(draft);
        }}
      />
      <div className="flex flex-col">
        <label htmlFor={`${id}-pasta`} className={labelClass}>
          {t('files.details.folder')}
        </label>
        <select
          id={`${id}-pasta`}
          className={cn(quietSelect, 'pl-2')}
          value={draft.folderId ?? ''}
          onChange={(event) => {
            const next = {
              ...draft,
              folderId: event.target.value === '' ? null : event.target.value,
            };
            setDraft(next);
            save(next);
          }}
        >
          <option value="">{t('files.noFolder')}</option>
          {folders.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col">
        <label htmlFor={`${id}-origem`} className={labelClass}>
          {t('files.details.source')}
        </label>
        <input
          id={`${id}-origem`}
          className={quietControl}
          value={draft.source}
          placeholder={t('files.details.sourcePlaceholder')}
          onChange={(event) => {
            setDraft({ ...draft, source: event.target.value });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          onBlur={() => {
            save(draft);
          }}
        />
      </div>
      <div className="flex flex-col">
        <label htmlFor={`${id}-descricao`} className={labelClass}>
          {t('files.details.description')}
        </label>
        <textarea
          id={`${id}-descricao`}
          rows={Math.max(2, Math.ceil(draft.description.length / 48))}
          className={cn(quietControl, 'resize-none leading-relaxed')}
          value={draft.description}
          onChange={(event) => {
            setDraft({ ...draft, description: event.target.value });
          }}
          onBlur={() => {
            save(draft);
          }}
        />
      </div>
      {update.isError ? <ErrorState error={update.error} title={t('files.saveError')} /> : null}
    </div>
  );
}

function Preview({
  projectId,
  asset,
  onOpen,
}: {
  projectId: string;
  asset: AssetSummary;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  if (asset.group === 'image') {
    return (
      <AssetImage
        projectId={projectId}
        assetId={asset.id}
        mime={asset.mime}
        alt={t('files.preview', { name: asset.name })}
        fit="contain"
        className="max-h-72 w-full bg-muted/40"
      />
    );
  }
  if (asset.group === 'audio') {
    return (
      <AssetAudio
        projectId={projectId}
        assetId={asset.id}
        mime={asset.mime}
        label={t('files.audio', { name: asset.name })}
      />
    );
  }
  return (
    <div className="flex items-center gap-3">
      <AssetThumb projectId={projectId} asset={asset} className="size-12" />
      <Button variant="outline" size="sm" onClick={onOpen}>
        <ExternalLink aria-hidden="true" />
        {t('files.open')}
      </Button>
    </div>
  );
}

function UsedIn({ details, projectId }: { details: AssetDetails; projectId: string }) {
  const { t } = useTranslation();
  const categories = useCategories(projectId).data ?? [];
  const nothing =
    details.entities.length === 0 &&
    details.notes.length === 0 &&
    details.imageOf.length === 0 &&
    !details.usedAsCover;
  return (
    <section aria-labelledby="arquivo-usos" className="flex flex-col gap-2">
      <h3
        id="arquivo-usos"
        className="border-b border-foreground/70 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
      >
        {t('files.details.usedIn')}
      </h3>
      {nothing ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t('files.details.notUsed')}</p>
      ) : (
        <dl className="flex flex-col gap-2 text-[0.875rem]">
          {details.usedAsCover ? (
            <div>
              <dd className="text-foreground">{t('files.details.usedAsCover')}</dd>
            </div>
          ) : null}
          {details.imageOf.length > 0 ? (
            <div className="flex flex-col gap-0.5">
              <dt className={labelClass}>{t('files.details.imageOf')}</dt>
              {details.imageOf.map((entity) => (
                <dd key={entity.id}>
                  <EntityLink entity={entity} categories={categories} />
                </dd>
              ))}
            </div>
          ) : null}
          {details.entities.length > 0 ? (
            <div className="flex flex-col gap-0.5">
              <dt className={labelClass}>{t('files.details.sheets')}</dt>
              {details.entities.map((entity) => (
                <dd key={entity.id}>
                  <EntityLink entity={entity} categories={categories} />
                </dd>
              ))}
            </div>
          ) : null}
          {details.notes.length > 0 ? (
            <div className="flex flex-col gap-0.5">
              <dt className={labelClass}>{t('files.details.notes')}</dt>
              {details.notes.map((note) => (
                <dd key={note.id}>
                  <Link
                    from="/projects/$projectId"
                    to="./notes"
                    search={{ note: note.id }}
                    className="rounded-sm font-serif text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {note.title}
                  </Link>
                </dd>
              ))}
            </div>
          ) : null}
        </dl>
      )}
    </section>
  );
}

/** Os dados de um arquivo do acervo, com onde ele é usado. */
export function AssetDetailsPane({
  projectId,
  assetId,
  folders,
  onDeleted,
}: {
  projectId: string;
  assetId: string;
  folders: AssetFolder[];
  onDeleted: (asset: AssetSummary) => void;
}) {
  const { t } = useTranslation();
  const details = useAssetDetails(projectId, assetId);
  const tags = useTags(projectId);
  const [opening, setOpening] = useState(false);
  const setTags = useFilesMutation(projectId, (next: string[]) =>
    commands.assetSetTags(projectId, assetId, next),
  );
  const remove = useFilesMutation(projectId, () => commands.assetDelete(projectId, assetId));
  const open = useFilesMutation(projectId, () => commands.assetOpen(projectId, assetId));

  if (details.isError) {
    return (
      <div className="px-6 pt-8">
        <ErrorState error={details.error} title={t('files.loadError')} />
      </div>
    );
  }
  if (!details.data) {
    return <LoadingState className="px-6 pt-8" label={t('files.loading')} />;
  }
  const { asset } = details.data;
  const inUse = details.data.usedAsCover || details.data.imageOf.length > 0;
  const facts: [string, string][] = [
    [
      t('files.details.type'),
      `${t(`files.groupOne.${asset.group}`)} (${asset.extension.toUpperCase()})`,
    ],
    [t('files.details.size'), formatSize(asset.byteSize)],
    ...(asset.width !== null && asset.height !== null
      ? [
          [
            t('files.details.dimensions'),
            t('files.dimensions', { width: asset.width, height: asset.height }),
          ] as [string, string],
        ]
      : []),
    [t('files.details.added'), new Date(asset.createdAt).toLocaleDateString('pt-BR')],
  ];

  return (
    <article aria-label={asset.name} className="flex flex-col gap-6 px-6 pt-6 pb-12">
      <Preview
        projectId={projectId}
        asset={asset}
        onOpen={() => {
          open.reset();
          setOpening(true);
        }}
      />
      <AssetForm key={asset.updatedAt} projectId={projectId} asset={asset} folders={folders} />
      <div className="flex flex-col gap-1">
        <span className={labelClass}>{t('tags.label')}</span>
        <TagInput
          label={t('files.details.tags', { name: asset.name })}
          tags={asset.tags}
          suggestions={tags.data ?? []}
          disabled={setTags.isPending}
          onChange={(next) => {
            setTags.mutate(next);
          }}
        />
        {setTags.isError ? <ErrorState error={setTags.error} title={t('files.saveError')} /> : null}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[0.8125rem]">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
      <UsedIn details={details.data} projectId={projectId} />
      <div className="flex flex-col items-start gap-2 border-t border-border pt-4">
        <Button
          variant="ghost"
          size="sm"
          disabled={inUse || remove.isPending}
          onClick={() => {
            remove.mutate(undefined, {
              onSuccess: () => {
                onDeleted(asset);
              },
            });
          }}
        >
          <Trash2 aria-hidden="true" />
          {t('files.delete')}
        </Button>
        {inUse ? (
          <p className="text-[0.8125rem] text-muted-foreground">{t('files.deleteBlocked')}</p>
        ) : null}
        {remove.isError ? <ErrorState error={remove.error} title={t('files.saveError')} /> : null}
      </div>

      <ConfirmDialog
        open={opening}
        title={t('files.openDialog.title')}
        description={t('files.openDialog.description', {
          name: asset.name,
          extension: asset.extension.toUpperCase(),
        })}
        confirmLabel={t('files.openDialog.confirm')}
        pendingLabel={t('files.openDialog.opening')}
        errorTitle={t('files.openDialog.error')}
        pending={open.isPending}
        error={open.error}
        onConfirm={() => {
          open.mutate(undefined, {
            onSuccess: () => {
              setOpening(false);
            },
          });
        }}
        onClose={() => {
          setOpening(false);
        }}
      />
    </article>
  );
}
