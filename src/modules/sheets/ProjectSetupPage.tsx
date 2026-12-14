import { Link, useNavigate, useParams } from '@tanstack/react-router';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  LayoutList,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  commands,
  type Category,
  type CategoryGroup,
  type NewCategory,
  type TemplateSummary,
} from '@/shared/api';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Field, Select } from '@/shared/ui/field';
import { CalendarsSection } from '@/modules/timeline';
import { useCalendars } from '@/modules/timeline/queries';
import { Page, PageHeader, PageSection } from '@/shared/ui/page';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { NameDialog } from './NameDialog';
import { useCategories } from './queries';
import { useRelationshipTypes } from './relationship-queries';
import { RelationshipTypesSection } from './RelationshipTypesSection';
import { useSetupMutation, useTemplates } from './setup-queries';
import { TemplatePickDialog } from './TemplatePickDialog';

const GROUPS: CategoryGroup[] = ['characters', 'world'];

/** Subir e descer um item numa lista ordenada. */
function MoveButtons({
  name,
  index,
  last,
  disabled,
  onMove,
}: {
  name: string;
  index: number;
  last: number;
  disabled: boolean;
  onMove: (index: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center">
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground"
        aria-label={t('setup.moveUp', { name })}
        disabled={disabled || index === 0}
        onClick={() => {
          onMove(index - 1);
        }}
      >
        <ChevronUp aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground"
        aria-label={t('setup.moveDown', { name })}
        disabled={disabled || index === last}
        onClick={() => {
          onMove(index + 1);
        }}
      >
        <ChevronDown aria-hidden="true" />
      </Button>
    </div>
  );
}

type CategoryDialog =
  | { kind: 'create' }
  | { kind: 'rename'; category: Category }
  | { kind: 'template'; category: Category }
  | { kind: 'delete'; category: Category };

function CategoriesSection({
  projectId,
  categories,
  templates,
}: {
  projectId: string;
  categories: Category[];
  templates: TemplateSummary[];
}) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<CategoryDialog | null>(null);
  const [group, setGroup] = useState<CategoryGroup>('world');
  const [templateChoice, setTemplateChoice] = useState('');
  const navigate = useNavigate();
  const create = useSetupMutation(projectId, (category: NewCategory) =>
    commands.categoryCreate(projectId, category),
  );
  const rename = useSetupMutation(projectId, ({ id, name }: { id: string; name: string }) =>
    commands.categoryRename(projectId, id, name),
  );
  const setTemplate = useSetupMutation(
    projectId,
    ({ id, templateId }: { id: string; templateId: string }) =>
      commands.categorySetTemplate(projectId, id, templateId),
  );
  const setHidden = useSetupMutation(projectId, ({ id, hidden }: { id: string; hidden: boolean }) =>
    commands.categorySetHidden(projectId, id, hidden),
  );
  const move = useSetupMutation(projectId, ({ id, index }: { id: string; index: number }) =>
    commands.categoryMove(projectId, id, index),
  );
  const remove = useSetupMutation(projectId, (id: string) =>
    commands.categoryDelete(projectId, id),
  );
  const templateName = (id: string) => templates.find((template) => template.id === id)?.name ?? '';
  const close = () => {
    setDialog(null);
  };
  const actionError = setHidden.error ?? move.error;

  return (
    <PageSection
      id="categorias"
      title={t('setup.categories.title')}
      description={t('setup.categories.description')}
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            create.reset();
            setGroup('world');
            setTemplateChoice('');
            setDialog({ kind: 'create' });
          }}
        >
          <Plus aria-hidden="true" />
          {t('setup.categories.new')}
        </Button>
      }
    >
      {actionError ? <ErrorState error={actionError} title={t('setup.actionError')} /> : null}
      {GROUPS.map((key) => {
        const items = categories.filter((category) => category.group === key);
        return (
          <div key={key} className="flex flex-col gap-1">
            <h3 className="pt-1 text-[0.8125rem] font-medium text-muted-foreground">
              {t(`setup.groups.${key}`)}
            </h3>
            <ul
              aria-label={t(`setup.groups.${key}`)}
              className="flex flex-col border-t border-border"
            >
              {items.map((category, index) => (
                <li
                  key={category.id}
                  data-category-id={category.id}
                  className="flex items-center gap-3 border-b border-border py-2 pl-1"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <p className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          category.hidden
                            ? 'font-serif text-muted-foreground'
                            : 'font-serif text-foreground'
                        }
                      >
                        {category.name}
                      </span>
                      {category.hidden ? <Badge>{t('setup.hidden')}</Badge> : null}
                    </p>
                    <p className="text-[0.75rem] text-muted-foreground">
                      {t('setup.categories.meta', {
                        template: templateName(category.templateId),
                        sheets: t('setup.categories.count', { count: category.entityCount }),
                      })}
                    </p>
                  </div>
                  <MoveButtons
                    name={category.name}
                    index={index}
                    last={items.length - 1}
                    disabled={move.isPending}
                    onMove={(target) => {
                      move.mutate({ id: category.id, index: target });
                    }}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground"
                        aria-label={t('setup.actions', { name: category.name })}
                      >
                        <MoreHorizontal aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem
                        onSelect={() => {
                          rename.reset();
                          setDialog({ kind: 'rename', category });
                        }}
                      >
                        <Pencil aria-hidden="true" />
                        {t('setup.rename')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => {
                          setTemplate.reset();
                          setDialog({ kind: 'template', category });
                        }}
                      >
                        <LayoutList aria-hidden="true" />
                        {t('setup.categories.changeTemplate')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => {
                          setHidden.mutate({ id: category.id, hidden: !category.hidden });
                        }}
                      >
                        {category.hidden ? (
                          <Eye aria-hidden="true" />
                        ) : (
                          <EyeOff aria-hidden="true" />
                        )}
                        {category.hidden ? t('setup.categories.show') : t('setup.categories.hide')}
                      </DropdownMenuItem>
                      {category.builtInKey === null ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => {
                              remove.reset();
                              setDialog({ kind: 'delete', category });
                            }}
                          >
                            <Trash2 aria-hidden="true" />
                            {t('setup.categories.delete')}
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <NameDialog
        open={dialog?.kind === 'create'}
        title={t('setup.categories.createTitle')}
        label={t('setup.name')}
        submitLabel={t('setup.create')}
        pendingLabel={t('setup.creating')}
        pending={create.isPending}
        error={create.error}
        errorTitle={t('setup.actionError')}
        onSubmit={(name) => {
          const [mode, templateId] = templateChoice.split(':');
          create.mutate(
            { name, group, templateId: templateId ?? null, copyTemplate: mode === 'copy' },
            {
              onSuccess: (category) => {
                close();
                // Modelo próprio (novo ou cópia): abre o editor para acrescentar
                // as seções e os campos da categoria.
                if (mode !== 'use') {
                  void navigate({
                    to: '/projects/$projectId/setup/templates/$templateId',
                    params: { projectId, templateId: category.templateId },
                  });
                }
              },
            },
          );
        }}
        onClose={close}
      >
        <Field label={t('setup.categories.group')}>
          {(control) => (
            <Select
              {...control}
              name="group"
              value={group}
              onChange={(event) => {
                setGroup(event.target.value === 'characters' ? 'characters' : 'world');
              }}
            >
              {GROUPS.map((key) => (
                <option key={key} value={key}>
                  {t(`setup.groups.${key}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('setup.categories.template')}>
          {(control) => (
            <Select
              {...control}
              name="template"
              value={templateChoice}
              onChange={(event) => {
                setTemplateChoice(event.target.value);
              }}
            >
              <option value="">{t('setup.categories.templateNew')}</option>
              <optgroup label={t('setup.categories.templateCopy')}>
                {templates.map((template) => (
                  <option key={template.id} value={`copy:${template.id}`}>
                    {t('setup.categories.templateCopyOf', { name: template.name })}
                  </option>
                ))}
              </optgroup>
              <optgroup label={t('setup.categories.templateShare')}>
                {templates.map((template) => (
                  <option key={template.id} value={`use:${template.id}`}>
                    {t('setup.categories.templateShareOf', { name: template.name })}
                  </option>
                ))}
              </optgroup>
            </Select>
          )}
        </Field>
        <p className="text-[0.8125rem] text-muted-foreground">
          {templateChoice.startsWith('use:')
            ? t('setup.categories.templateShareHint')
            : t('setup.categories.templateOwnHint')}
        </p>
      </NameDialog>

      <NameDialog
        open={dialog?.kind === 'rename'}
        title={t('setup.categories.renameTitle')}
        label={t('setup.name')}
        initial={dialog?.kind === 'rename' ? dialog.category.name : ''}
        submitLabel={t('setup.save')}
        pendingLabel={t('setup.saving')}
        pending={rename.isPending}
        error={rename.error}
        errorTitle={t('setup.actionError')}
        onSubmit={(name) => {
          if (dialog?.kind !== 'rename') return;
          rename.mutate({ id: dialog.category.id, name }, { onSuccess: close });
        }}
        onClose={close}
      />

      <TemplatePickDialog
        open={dialog?.kind === 'template'}
        title={t('setup.categories.templateTitle', {
          name: dialog?.kind === 'template' ? dialog.category.name : '',
        })}
        description={t('setup.categories.templateDescription')}
        templates={templates}
        initial={dialog?.kind === 'template' ? dialog.category.templateId : ''}
        submitLabel={t('setup.save')}
        pending={setTemplate.isPending}
        error={setTemplate.error}
        onSubmit={(templateId) => {
          if (dialog?.kind !== 'template') return;
          setTemplate.mutate({ id: dialog.category.id, templateId }, { onSuccess: close });
        }}
        onClose={close}
      />

      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title={t('setup.categories.deleteTitle')}
        description={t('setup.categories.deleteDescription', {
          name: dialog?.kind === 'delete' ? dialog.category.name : '',
        })}
        confirmLabel={t('setup.categories.deleteConfirm')}
        pendingLabel={t('setup.categories.deleting')}
        errorTitle={t('setup.categories.deleteError')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (dialog?.kind !== 'delete') return;
          remove.mutate(dialog.category.id, { onSuccess: close });
        }}
        onClose={close}
      />
    </PageSection>
  );
}

type TemplateDialog = { kind: 'create' } | { kind: 'rename'; template: TemplateSummary };

function TemplatesSection({
  projectId,
  categories,
  templates,
}: {
  projectId: string;
  categories: Category[];
  templates: TemplateSummary[];
}) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<TemplateDialog | null>(null);
  const [copyFrom, setCopyFrom] = useState('');
  const create = useSetupMutation(
    projectId,
    ({ name, source }: { name: string; source: string | null }) =>
      commands.templateCreate(projectId, name, source),
  );
  const rename = useSetupMutation(projectId, ({ id, name }: { id: string; name: string }) =>
    commands.templateRename(projectId, id, name),
  );
  const close = () => {
    setDialog(null);
  };
  const usedBy = (id: string) =>
    categories.filter((category) => category.templateId === id).map((category) => category.name);

  return (
    <PageSection
      id="modelos"
      title={t('setup.templates.title')}
      description={t('setup.templates.description')}
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            create.reset();
            setCopyFrom('');
            setDialog({ kind: 'create' });
          }}
        >
          <Plus aria-hidden="true" />
          {t('setup.templates.new')}
        </Button>
      }
    >
      {create.error && dialog === null ? (
        <ErrorState error={create.error} title={t('setup.actionError')} />
      ) : null}
      <ul aria-label={t('setup.templates.title')} className="-mt-4 flex flex-col">
        {templates.map((template) => {
          const names = usedBy(template.id);
          return (
            <li
              key={template.id}
              data-template-id={template.id}
              className="relative flex items-center gap-3 border-b border-border py-2.5 pl-1 transition-colors focus-within:bg-accent/40 hover:bg-accent/40"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link
                  to="/projects/$projectId/setup/templates/$templateId"
                  params={{ projectId, templateId: template.id }}
                  className="self-start rounded-sm font-serif text-foreground outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring"
                >
                  {template.name}
                </Link>
                <p className="text-[0.75rem] text-muted-foreground">
                  {names.length > 0
                    ? t('setup.templates.usedBy', { names: names.join(', ') })
                    : t('setup.templates.unused')}
                  {' · '}
                  {t('setup.categories.count', { count: template.entityCount })}
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="relative z-10 size-8 text-muted-foreground"
                    aria-label={t('setup.actions', { name: template.name })}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem
                    onSelect={() => {
                      rename.reset();
                      setDialog({ kind: 'rename', template });
                    }}
                  >
                    <Pencil aria-hidden="true" />
                    {t('setup.rename')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      create.mutate({
                        name: t('setup.templates.copyName', { name: template.name }),
                        source: template.id,
                      });
                    }}
                  >
                    <Copy aria-hidden="true" />
                    {t('setup.templates.duplicate')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>

      <NameDialog
        open={dialog?.kind === 'create'}
        title={t('setup.templates.createTitle')}
        label={t('setup.name')}
        submitLabel={t('setup.create')}
        pendingLabel={t('setup.creating')}
        pending={create.isPending}
        error={create.error}
        errorTitle={t('setup.actionError')}
        onSubmit={(name) => {
          create.mutate({ name, source: copyFrom === '' ? null : copyFrom }, { onSuccess: close });
        }}
        onClose={close}
      >
        <Field label={t('setup.templates.start')}>
          {(control) => (
            <Select
              {...control}
              name="copyFrom"
              value={copyFrom}
              onChange={(event) => {
                setCopyFrom(event.target.value);
              }}
            >
              <option value="">{t('setup.templates.startEmpty')}</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {t('setup.templates.startCopy', { name: template.name })}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </NameDialog>

      <NameDialog
        open={dialog?.kind === 'rename'}
        title={t('setup.templates.renameTitle')}
        label={t('setup.name')}
        initial={dialog?.kind === 'rename' ? dialog.template.name : ''}
        submitLabel={t('setup.save')}
        pendingLabel={t('setup.saving')}
        pending={rename.isPending}
        error={rename.error}
        errorTitle={t('setup.actionError')}
        onSubmit={(name) => {
          if (dialog?.kind !== 'rename') return;
          rename.mutate({ id: dialog.template.id, name }, { onSuccess: close });
        }}
        onClose={close}
      />
    </PageSection>
  );
}

/** Ajustes do projeto: categorias, modelos, tipos de relação e calendários. */
export function ProjectSetupPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId' });
  const categories = useCategories(projectId);
  const templates = useTemplates(projectId);
  const relationshipTypes = useRelationshipTypes(projectId);
  const calendars = useCalendars(projectId);

  return (
    <Page>
      <PageHeader title={t('setup.title')} description={t('setup.description')} />
      {categories.isError || templates.isError || relationshipTypes.isError || calendars.isError ? (
        <ErrorState
          error={categories.error ?? templates.error ?? relationshipTypes.error ?? calendars.error}
          title={t('setup.loadError')}
          onRetry={() => {
            void categories.refetch();
            void templates.refetch();
            void relationshipTypes.refetch();
            void calendars.refetch();
          }}
        />
      ) : !categories.data || !templates.data || !relationshipTypes.data || !calendars.data ? (
        <LoadingState label={t('setup.loading')} />
      ) : (
        <>
          <CategoriesSection
            projectId={projectId}
            categories={categories.data}
            templates={templates.data}
          />
          <TemplatesSection
            projectId={projectId}
            categories={categories.data}
            templates={templates.data}
          />
          <RelationshipTypesSection projectId={projectId} types={relationshipTypes.data} />
          <CalendarsSection projectId={projectId} calendars={calendars.data} />
        </>
      )}
    </Page>
  );
}
