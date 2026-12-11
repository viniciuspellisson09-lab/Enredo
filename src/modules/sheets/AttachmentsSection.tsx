import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Paperclip, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AssetPickerDialog, AssetThumb, useFilesMutation } from '@/modules/files';
import { useNoteMutation, useNotes } from '@/modules/notes';
import { commands, queryKeys, type EntitySheet } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState } from '@/shared/ui/states';

import { NameDialog } from './NameDialog';

const linkClass =
  'min-w-0 flex-1 rounded-sm font-serif break-words text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring';

function Subheading({ children }: { children: string }) {
  return <h4 className="pt-3 text-[0.75rem] font-medium text-muted-foreground">{children}</h4>;
}

/**
 * Notas e arquivos ligados à ficha: dá para criar uma nota já ligada, ligar
 * uma nota que existe e anexar arquivos do acervo.
 */
export function AttachmentsSection({
  sheet,
  projectId,
}: {
  sheet: EntitySheet;
  projectId: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const attachments = useQuery({
    queryKey: queryKeys.entityAttachments(projectId, sheet.id),
    queryFn: () => commands.entityAttachments(projectId, sheet.id),
  });
  const notes = useNotes(projectId);
  const [noteToLink, setNoteToLink] = useState('');
  const [dialog, setDialog] = useState<'note' | 'file' | null>(null);
  const target = { entityId: sheet.id, nodeId: null };
  const createNote = useNoteMutation(projectId, (title: string) =>
    commands.noteCreate(projectId, { title, category: '' }, target),
  );
  const linkNote = useNoteMutation(projectId, (noteId: string) =>
    commands.noteLinkAdd(projectId, noteId, target),
  );
  const unlinkNote = useNoteMutation(projectId, (noteId: string) =>
    commands.noteLinkRemove(projectId, noteId, target),
  );
  const linkFile = useFilesMutation(projectId, (assetId: string) =>
    commands.entityAssetLink(projectId, sheet.id, assetId),
  );
  const unlinkFile = useFilesMutation(projectId, (assetId: string) =>
    commands.entityAssetUnlink(projectId, sheet.id, assetId),
  );
  const linkedNotes = attachments.data?.notes ?? [];
  const linkedFiles = attachments.data?.assets ?? [];
  const linkedNoteIds = new Set(linkedNotes.map((note) => note.id));
  const otherNotes = (notes.data ?? []).filter((note) => !linkedNoteIds.has(note.id));
  const error =
    attachments.error ?? linkNote.error ?? unlinkNote.error ?? linkFile.error ?? unlinkFile.error;

  return (
    <section aria-labelledby={`notas-arquivos-${sheet.id}`} className="flex flex-col">
      <div className="flex items-center justify-between gap-4 border-b border-foreground/80 pb-1.5">
        <h3
          id={`notas-arquivos-${sheet.id}`}
          className="text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
        >
          {t('sheets.attachments.title')}
        </h3>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              createNote.reset();
              setDialog('note');
            }}
          >
            <Plus aria-hidden="true" />
            {t('sheets.attachments.newNote')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              linkFile.reset();
              setDialog('file');
            }}
          >
            <Paperclip aria-hidden="true" />
            {t('sheets.attachments.attach')}
          </Button>
        </div>
      </div>

      <Subheading>{t('sheets.attachments.notes')}</Subheading>
      {linkedNotes.length === 0 ? (
        <p className="py-1.5 text-[0.8125rem] text-muted-foreground">
          {t('sheets.attachments.noNotes')}
        </p>
      ) : (
        <ul aria-label={t('sheets.attachments.notesOf', { name: sheet.name })}>
          {linkedNotes.map((note) => (
            <li
              key={note.id}
              className="flex items-baseline gap-3 border-b border-border/70 py-1.5"
            >
              <Link
                from="/projects/$projectId"
                to="./notes"
                search={{ note: note.id }}
                className={linkClass}
              >
                {note.title}
              </Link>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 self-center text-muted-foreground"
                aria-label={t('sheets.attachments.unlinkNote', { title: note.title })}
                onClick={() => {
                  unlinkNote.mutate(note.id);
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {otherNotes.length > 0 ? (
        <form
          className="flex items-center gap-2 pt-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!noteToLink) return;
            linkNote.mutate(noteToLink, {
              onSuccess: () => {
                setNoteToLink('');
              },
            });
          }}
        >
          <select
            aria-label={t('sheets.attachments.pickNote')}
            className={cn(quietSelect, 'mx-0 max-w-[22rem] text-[0.8125rem]')}
            value={noteToLink}
            onChange={(event) => {
              setNoteToLink(event.target.value);
            }}
          >
            <option value="">{t('sheets.attachments.pickNote')}</option>
            {otherNotes.map((note) => (
              <option key={note.id} value={note.id}>
                {note.title}
              </option>
            ))}
          </select>
          <Button
            type="submit"
            variant="ghost"
            size="sm"
            disabled={!noteToLink || linkNote.isPending}
          >
            <Plus aria-hidden="true" />
            {t('sheets.attachments.linkNote')}
          </Button>
        </form>
      ) : null}

      <Subheading>{t('sheets.attachments.files')}</Subheading>
      {linkedFiles.length === 0 ? (
        <p className="py-1.5 text-[0.8125rem] text-muted-foreground">
          {t('sheets.attachments.noFiles')}
        </p>
      ) : (
        <ul aria-label={t('sheets.attachments.filesOf', { name: sheet.name })}>
          {linkedFiles.map((asset) => (
            <li key={asset.id} className="flex items-center gap-3 border-b border-border/70 py-1.5">
              <AssetThumb projectId={projectId} asset={asset} className="size-8" />
              <Link
                from="/projects/$projectId"
                to="./files"
                search={{ asset: asset.id }}
                className={linkClass}
              >
                {asset.name}
              </Link>
              <span className="text-[0.75rem] text-muted-foreground">
                {t(`files.groupOne.${asset.group}`)}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground"
                aria-label={t('sheets.attachments.unlinkFile', { name: asset.name })}
                onClick={() => {
                  unlinkFile.mutate(asset.id);
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error ? <ErrorState error={error} title={t('sheets.saveError')} /> : null}

      <NameDialog
        open={dialog === 'note'}
        title={t('sheets.attachments.newNoteTitle', { name: sheet.name })}
        label={t('notes.fields.title')}
        initial={sheet.name}
        submitLabel={t('notes.create')}
        pendingLabel={t('notes.creating')}
        pending={createNote.isPending}
        error={createNote.error}
        errorTitle={t('notes.saveError')}
        onSubmit={(title) => {
          createNote.mutate(title, {
            onSuccess: (note) => {
              setDialog(null);
              void navigate({
                to: '/projects/$projectId/notes',
                params: { projectId },
                search: { note: note.id },
              });
            },
          });
        }}
        onClose={() => {
          setDialog(null);
        }}
      />
      <AssetPickerDialog
        open={dialog === 'file'}
        projectId={projectId}
        title={t('files.picker.title')}
        exclude={linkedFiles.map((asset) => asset.id)}
        onPick={(asset) => {
          linkFile.mutate(asset.id, {
            onSuccess: () => {
              setDialog(null);
            },
          });
        }}
        onClose={() => {
          setDialog(null);
        }}
      />
    </section>
  );
}
