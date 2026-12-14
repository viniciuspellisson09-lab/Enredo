import { Eye, EyeOff, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { commands, type RelationshipType } from '@/shared/api';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Field, Input } from '@/shared/ui/field';
import { PageSection } from '@/shared/ui/page';
import { ErrorState } from '@/shared/ui/states';

import { useSetupMutation } from './setup-queries';

interface TypeDraft {
  name: string;
  directed: boolean;
  forwardLabel: string;
  reverseLabel: string;
}

function TypeForm({
  initial,
  editing,
  pending,
  error,
  onSubmit,
}: {
  initial: TypeDraft;
  editing: boolean;
  pending: boolean;
  error: unknown;
  onSubmit: (draft: TypeDraft) => void;
}) {
  const { t } = useTranslation();
  const directedId = useId();
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<TypeDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };
  const ready =
    draft.name.trim() !== '' &&
    draft.forwardLabel.trim() !== '' &&
    (!draft.directed || draft.reverseLabel.trim() !== '');
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!ready || pending) return;
    onSubmit(draft);
  };
  const forward = draft.forwardLabel.trim() || '…';
  const reverse = draft.reverseLabel.trim() || '…';

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label={t('setup.name')}>
        {(control) => (
          <Input
            {...control}
            name="name"
            autoFocus
            value={draft.name}
            onChange={(event) => {
              set({ name: event.target.value });
            }}
          />
        )}
      </Field>
      <div className="flex flex-col gap-1">
        <label htmlFor={directedId} className="flex items-center gap-2 text-sm text-foreground">
          <input
            id={directedId}
            type="checkbox"
            name="directed"
            className="size-4 accent-primary"
            checked={draft.directed}
            disabled={editing}
            onChange={(event) => {
              set({ directed: event.target.checked });
            }}
          />
          {t('setup.relationshipTypes.directed')}
        </label>
        <p className="pl-6 text-[0.8125rem] text-muted-foreground">
          {t('setup.relationshipTypes.directedHint')}
        </p>
      </div>
      <Field
        label={
          draft.directed
            ? t('setup.relationshipTypes.forward')
            : t('setup.relationshipTypes.forwardUndirected')
        }
      >
        {(control) => (
          <Input
            {...control}
            name="forwardLabel"
            value={draft.forwardLabel}
            onChange={(event) => {
              set({ forwardLabel: event.target.value });
            }}
          />
        )}
      </Field>
      {draft.directed ? (
        <Field label={t('setup.relationshipTypes.reverse')}>
          {(control) => (
            <Input
              {...control}
              name="reverseLabel"
              value={draft.reverseLabel}
              onChange={(event) => {
                set({ reverseLabel: event.target.value });
              }}
            />
          )}
        </Field>
      ) : null}
      <p className="border-l-2 border-border pl-3 text-[0.8125rem] text-muted-foreground">
        <span className="mr-1.5 text-foreground">{t('setup.relationshipTypes.exampleLabel')}:</span>
        {draft.directed
          ? t('setup.relationshipTypes.exampleBoth', { forward, reverse })
          : t('setup.relationshipTypes.example', { forward })}
      </p>
      {error ? <ErrorState error={error} title={t('setup.actionError')} /> : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={!ready || pending}>
          {pending ? t('setup.saving') : editing ? t('setup.save') : t('setup.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}

type TypeDialog =
  | { kind: 'create' }
  | { kind: 'edit'; type: RelationshipType }
  | { kind: 'delete'; type: RelationshipType };

const EMPTY: TypeDraft = { name: '', directed: false, forwardLabel: '', reverseLabel: '' };

/** Tipos de relação do projeto: prontos e do autor. */
export function RelationshipTypesSection({
  projectId,
  types,
}: {
  projectId: string;
  types: RelationshipType[];
}) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<TypeDialog | null>(null);
  const create = useSetupMutation(projectId, (draft: TypeDraft) =>
    commands.relationshipTypeCreate(projectId, {
      name: draft.name,
      directed: draft.directed,
      forwardLabel: draft.forwardLabel,
      reverseLabel: draft.directed ? draft.reverseLabel : null,
    }),
  );
  const update = useSetupMutation(projectId, ({ id, draft }: { id: string; draft: TypeDraft }) =>
    commands.relationshipTypeUpdate(projectId, id, {
      name: draft.name,
      forwardLabel: draft.forwardLabel,
      reverseLabel: draft.directed ? draft.reverseLabel : null,
    }),
  );
  const setHidden = useSetupMutation(projectId, ({ id, hidden }: { id: string; hidden: boolean }) =>
    commands.relationshipTypeSetHidden(projectId, id, hidden),
  );
  const remove = useSetupMutation(projectId, (id: string) =>
    commands.relationshipTypeDelete(projectId, id),
  );
  const close = () => {
    setDialog(null);
  };

  return (
    <PageSection
      id="tipos-de-relacao"
      title={t('setup.relationshipTypes.title')}
      description={t('setup.relationshipTypes.description')}
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            create.reset();
            setDialog({ kind: 'create' });
          }}
        >
          <Plus aria-hidden="true" />
          {t('setup.relationshipTypes.new')}
        </Button>
      }
    >
      {setHidden.error ? (
        <ErrorState error={setHidden.error} title={t('setup.actionError')} />
      ) : null}
      <ul aria-label={t('setup.relationshipTypes.title')} className="-mt-4 flex flex-col">
        {types.map((type) => (
          <li
            key={type.id}
            data-relationship-type-id={type.id}
            className="flex items-center gap-3 border-b border-border py-2 pl-1"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="flex flex-wrap items-center gap-2">
                <span
                  className={
                    type.hidden ? 'font-serif text-muted-foreground' : 'font-serif text-foreground'
                  }
                >
                  {type.name}
                </span>
                {type.hidden ? <Badge>{t('setup.hidden')}</Badge> : null}
              </p>
              <p className="text-[0.75rem] text-muted-foreground">
                {type.reverseLabel === null
                  ? `“${type.forwardLabel}”, ${t('setup.relationshipTypes.undirected')}`
                  : `“${type.forwardLabel}” · “${type.reverseLabel}”`}
                {' · '}
                {t('setup.relationshipTypes.count', { count: type.relationshipCount })}
              </p>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 text-muted-foreground"
                  aria-label={t('setup.actions', { name: type.name })}
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  onSelect={() => {
                    update.reset();
                    setDialog({ kind: 'edit', type });
                  }}
                >
                  <Pencil aria-hidden="true" />
                  {t('setup.relationshipTypes.edit')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    setHidden.mutate({ id: type.id, hidden: !type.hidden });
                  }}
                >
                  {type.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                  {type.hidden ? t('setup.categories.show') : t('setup.categories.hide')}
                </DropdownMenuItem>
                {type.builtInKey === null ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => {
                        remove.reset();
                        setDialog({ kind: 'delete', type });
                      }}
                    >
                      <Trash2 aria-hidden="true" />
                      {t('setup.relationshipTypes.delete')}
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>

      <Dialog
        open={dialog?.kind === 'create' || dialog?.kind === 'edit'}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        {dialog?.kind === 'create' ? (
          <DialogContent title={t('setup.relationshipTypes.createTitle')}>
            <TypeForm
              initial={EMPTY}
              editing={false}
              pending={create.isPending}
              error={create.error}
              onSubmit={(draft) => {
                create.mutate(draft, { onSuccess: close });
              }}
            />
          </DialogContent>
        ) : dialog?.kind === 'edit' ? (
          <DialogContent title={t('setup.relationshipTypes.editTitle', { name: dialog.type.name })}>
            <TypeForm
              initial={{
                name: dialog.type.name,
                directed: dialog.type.directed,
                forwardLabel: dialog.type.forwardLabel,
                reverseLabel: dialog.type.reverseLabel ?? '',
              }}
              editing
              pending={update.isPending}
              error={update.error}
              onSubmit={(draft) => {
                update.mutate({ id: dialog.type.id, draft }, { onSuccess: close });
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title={t('setup.relationshipTypes.deleteTitle', {
          name: dialog?.kind === 'delete' ? dialog.type.name : '',
        })}
        description={t('setup.relationshipTypes.deleteDescription')}
        confirmLabel={t('setup.relationshipTypes.deleteConfirm')}
        pendingLabel={t('setup.categories.deleting')}
        errorTitle={t('setup.categories.deleteError')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (dialog?.kind !== 'delete') return;
          remove.mutate(dialog.type.id, { onSuccess: close });
        }}
        onClose={close}
      />
    </PageSection>
  );
}
