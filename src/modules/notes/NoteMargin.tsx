import { Link } from '@tanstack/react-router';
import { ExternalLink, Paperclip, Plus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AssetPickerDialog, AssetThumb, useTags } from '@/modules/files';
import { useRelationshipAnchors } from '@/modules/sheets/relationship-queries';
import { useAllEntities, useCategories } from '@/modules/sheets/queries';
import { EntityLink } from '@/modules/timeline/EventSection';
import {
  AppError,
  commands,
  type LinkTarget,
  type LinkedItem,
  type Note,
  type RelationshipAnchor,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { quietControl, quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState } from '@/shared/ui/states';
import { TagInput } from '@/shared/ui/tag-input';

import { useNoteMutation } from './queries';

/** Cabeça de um bloco da margem: versaletes sobre fio. */
function MarginHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3
      id={id}
      className="border-b border-foreground/70 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
    >
      {children}
    </h3>
  );
}

const removeButton = 'size-7 shrink-0 self-center text-muted-foreground hover:text-foreground';

function targetOf(item: LinkedItem): LinkTarget {
  return item.kind === 'entity'
    ? { entityId: item.id, nodeId: null }
    : { entityId: null, nodeId: item.id };
}

function useNodeText() {
  const { t } = useTranslation();
  return (kind: string | null, label: string) =>
    `${kind === 'scene' ? t('relationships.scene') : t('relationships.chapter')}: ${
      label || t('relationships.untitled')
    }`;
}

/** Fichas, capítulos e cenas ligados à nota. */
function LinksBlock({ projectId, note }: { projectId: string; note: Note }) {
  const { t } = useTranslation();
  const categories = useCategories(projectId).data ?? [];
  const entities = useAllEntities(projectId).data ?? [];
  const anchors = useRelationshipAnchors(projectId, true).data ?? [];
  const nodeText = useNodeText();
  const [entity, setEntity] = useState('');
  const [node, setNode] = useState('');
  const add = useNoteMutation(projectId, (target: LinkTarget) =>
    commands.noteLinkAdd(projectId, note.id, target),
  );
  const remove = useNoteMutation(projectId, (target: LinkTarget) =>
    commands.noteLinkRemove(projectId, note.id, target),
  );
  const linked = new Set(note.links.map((item) => item.id));
  const entityGroups = categories
    .map((category) => ({
      category,
      items: entities.filter((e) => e.categoryId === category.id && !linked.has(e.id)),
    }))
    .filter((group) => group.items.length > 0);
  const nodeGroups = anchors
    .filter((anchor) => anchor.kind === 'node' && !linked.has(anchor.id))
    .reduce<{ group: string; items: RelationshipAnchor[] }[]>((result, anchor) => {
      const last = result.at(-1);
      if (last?.group === anchor.group) last.items.push(anchor);
      else result.push({ group: anchor.group, items: [anchor] });
      return result;
    }, []);
  const itemText = (item: LinkedItem) =>
    item.kind === 'entity' ? item.label : nodeText(item.nodeKind, item.label);

  return (
    <section aria-labelledby="nota-ligacoes" className="flex flex-col gap-2">
      <MarginHeading id="nota-ligacoes">{t('notes.links.title')}</MarginHeading>
      {note.links.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t('notes.links.empty')}</p>
      ) : (
        <ul aria-label={t('notes.links.title')} className="flex flex-col">
          {note.links.map((item) => (
            <li
              key={`${item.kind}:${item.id}`}
              className="flex items-baseline gap-2 border-b border-border/70 py-1"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                {item.kind === 'entity' && item.categoryId !== null ? (
                  <EntityLink
                    entity={{ id: item.id, name: item.label, categoryId: item.categoryId }}
                    categories={categories}
                  />
                ) : (
                  <span className="font-serif text-foreground">{itemText(item)}</span>
                )}
                <span className="text-[0.75rem] text-muted-foreground">{item.group}</span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                className={removeButton}
                aria-label={t('notes.links.remove', { name: itemText(item) })}
                onClick={() => {
                  remove.mutate(targetOf(item));
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {entityGroups.length > 0 ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (!entity) return;
            add.mutate(
              { entityId: entity, nodeId: null },
              {
                onSuccess: () => {
                  setEntity('');
                },
              },
            );
          }}
        >
          <select
            aria-label={t('notes.links.pickSheet')}
            className={cn(quietSelect, 'mx-0 min-w-0 flex-1 text-[0.8125rem]')}
            value={entity}
            onChange={(event) => {
              setEntity(event.target.value);
            }}
          >
            <option value="">{t('notes.links.pickSheet')}</option>
            {entityGroups.map(({ category, items }) => (
              <optgroup key={category.id} label={category.name}>
                {items.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t('notes.links.addSheet')}
            disabled={!entity || add.isPending}
          >
            <Plus aria-hidden="true" />
          </Button>
        </form>
      ) : null}
      {nodeGroups.length > 0 ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (!node) return;
            add.mutate(
              { entityId: null, nodeId: node },
              {
                onSuccess: () => {
                  setNode('');
                },
              },
            );
          }}
        >
          <select
            aria-label={t('notes.links.pickNode')}
            className={cn(quietSelect, 'mx-0 min-w-0 flex-1 text-[0.8125rem]')}
            value={node}
            onChange={(event) => {
              setNode(event.target.value);
            }}
          >
            <option value="">{t('notes.links.pickNode')}</option>
            {nodeGroups.map(({ group, items }) => (
              <optgroup key={group} label={group}>
                {items.map((anchor) => (
                  <option key={anchor.id} value={anchor.id}>
                    {nodeText(anchor.nodeKind, anchor.label)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t('notes.links.addNode')}
            disabled={!node || add.isPending}
          >
            <Plus aria-hidden="true" />
          </Button>
        </form>
      ) : null}
      {(add.error ?? remove.error) ? (
        <ErrorState error={add.error ?? remove.error} title={t('notes.saveError')} />
      ) : null}
    </section>
  );
}

/** Links externos: guardados como texto, abertos no navegador com confirmação. */
function UrlsBlock({ projectId, note }: { projectId: string; note: Note }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [opening, setOpening] = useState<{ id: string; url: string } | null>(null);
  const add = useNoteMutation(projectId, () =>
    commands.noteUrlAdd(projectId, note.id, { title, url }),
  );
  const remove = useNoteMutation(projectId, (urlId: string) =>
    commands.noteUrlRemove(projectId, urlId),
  );
  const open = useNoteMutation(projectId, (urlId: string) =>
    commands.noteUrlOpen(projectId, urlId),
  );
  const invalid = add.error instanceof AppError && add.error.code === 'VALIDATION';

  return (
    <section aria-labelledby="nota-links" className="flex flex-col gap-2">
      <MarginHeading id="nota-links">{t('notes.urls.title')}</MarginHeading>
      {note.urls.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t('notes.urls.empty')}</p>
      ) : (
        <ul aria-label={t('notes.urls.title')} className="flex flex-col">
          {note.urls.map((link) => {
            const name = link.title || link.url;
            return (
              <li key={link.id} className="flex items-center gap-1 border-b border-border/70 py-1">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-sm text-left text-[0.875rem] text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={t('notes.urls.open', { name })}
                  title={link.url}
                  onClick={() => {
                    open.reset();
                    setOpening({ id: link.id, url: link.url });
                  }}
                >
                  <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="min-w-0 break-all">{name}</span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className={removeButton}
                  aria-label={t('notes.urls.remove', { name })}
                  onClick={() => {
                    remove.mutate(link.id);
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="flex flex-col gap-1"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (url.trim() === '') return;
          add.mutate(undefined, {
            onSuccess: () => {
              setUrl('');
              setTitle('');
            },
          });
        }}
      >
        <input
          aria-label={t('notes.urls.url')}
          aria-invalid={invalid}
          type="url"
          inputMode="url"
          className={cn(quietControl, 'mx-0 px-1 text-[0.8125rem]')}
          placeholder={t('notes.urls.urlPlaceholder')}
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
          }}
        />
        <div className="flex items-center gap-1">
          <input
            aria-label={t('notes.urls.label')}
            className={cn(quietControl, 'mx-0 min-w-0 flex-1 px-1 text-[0.8125rem]')}
            placeholder={t('notes.urls.labelPlaceholder')}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
          <Button
            type="submit"
            variant="ghost"
            size="sm"
            disabled={url.trim() === '' || add.isPending}
          >
            <Plus aria-hidden="true" />
            {t('notes.urls.add')}
          </Button>
        </div>
        {invalid ? (
          <p role="alert" className="text-[0.8125rem] text-destructive">
            {t('notes.urls.invalid')}
          </p>
        ) : (add.error ?? remove.error) ? (
          <ErrorState error={add.error ?? remove.error} title={t('notes.saveError')} />
        ) : null}
      </form>
      <ConfirmDialog
        open={opening !== null}
        title={t('notes.urls.openDialog.title')}
        description={t('notes.urls.openDialog.description', { url: opening?.url ?? '' })}
        confirmLabel={t('notes.urls.openDialog.confirm')}
        pendingLabel={t('notes.urls.openDialog.opening')}
        errorTitle={t('notes.urls.openDialog.error')}
        pending={open.isPending}
        error={open.error}
        onConfirm={() => {
          if (!opening) return;
          open.mutate(opening.id, {
            onSuccess: () => {
              setOpening(null);
            },
          });
        }}
        onClose={() => {
          setOpening(null);
        }}
      />
    </section>
  );
}

/** Arquivos do acervo anexados à nota. */
function AttachmentsBlock({ projectId, note }: { projectId: string; note: Note }) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const attach = useNoteMutation(projectId, (assetId: string) =>
    commands.noteAttach(projectId, note.id, assetId),
  );
  const detach = useNoteMutation(projectId, (assetId: string) =>
    commands.noteDetach(projectId, note.id, assetId),
  );
  return (
    <section aria-labelledby="nota-anexos" className="flex flex-col gap-2">
      <MarginHeading id="nota-anexos">{t('notes.attachments.title')}</MarginHeading>
      {note.attachments.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t('notes.attachments.empty')}</p>
      ) : (
        <ul aria-label={t('notes.attachments.title')} className="flex flex-col">
          {note.attachments.map((asset) => (
            <li key={asset.id} className="flex items-center gap-2 border-b border-border/70 py-1.5">
              <AssetThumb projectId={projectId} asset={asset} className="size-8" />
              <Link
                from="/projects/$projectId"
                to="./files"
                search={{ asset: asset.id }}
                aria-label={t('notes.attachments.view', { name: asset.name })}
                className="min-w-0 flex-1 rounded-sm text-[0.875rem] break-words text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring"
              >
                {asset.name}
              </Link>
              <Button
                variant="ghost"
                size="icon"
                className={removeButton}
                aria-label={t('notes.attachments.remove', { name: asset.name })}
                onClick={() => {
                  detach.mutate(asset.id);
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={() => {
          attach.reset();
          setPicking(true);
        }}
      >
        <Paperclip aria-hidden="true" />
        {t('notes.attachments.add')}
      </Button>
      {(attach.error ?? detach.error) ? (
        <ErrorState error={attach.error ?? detach.error} title={t('notes.saveError')} />
      ) : null}
      <AssetPickerDialog
        open={picking}
        projectId={projectId}
        title={t('files.picker.title')}
        exclude={note.attachments.map((asset) => asset.id)}
        onPick={(asset) => {
          attach.mutate(asset.id, {
            onSuccess: () => {
              setPicking(false);
            },
          });
        }}
        onClose={() => {
          setPicking(false);
        }}
      />
    </section>
  );
}

function TagsBlock({ projectId, note }: { projectId: string; note: Note }) {
  const { t } = useTranslation();
  const suggestions = useTags(projectId).data ?? [];
  const setTags = useNoteMutation(projectId, (tags: string[]) =>
    commands.noteSetTags(projectId, note.id, tags),
  );
  return (
    <section aria-labelledby="nota-tags" className="flex flex-col gap-2">
      <MarginHeading id="nota-tags">{t('tags.label')}</MarginHeading>
      <TagInput
        label={t('notes.tagsOf', { title: note.title })}
        tags={note.tags}
        suggestions={suggestions}
        disabled={setTags.isPending}
        onChange={(tags) => {
          setTags.mutate(tags);
        }}
      />
      {setTags.isError ? <ErrorState error={setTags.error} title={t('notes.saveError')} /> : null}
    </section>
  );
}

/**
 * A margem da nota, como as anotações de um caderno de pesquisa: tags,
 * ligações, links externos e anexos.
 */
export function NoteMargin({
  projectId,
  note,
  children,
}: {
  projectId: string;
  note: Note;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <aside
      aria-label={t('notes.margin')}
      className="flex w-72 shrink-0 flex-col gap-7 overflow-y-auto border-l border-border px-5 pt-8 pb-12"
    >
      <TagsBlock projectId={projectId} note={note} />
      <LinksBlock projectId={projectId} note={note} />
      <UrlsBlock projectId={projectId} note={note} />
      <AttachmentsBlock projectId={projectId} note={note} />
      {children}
    </aside>
  );
}
