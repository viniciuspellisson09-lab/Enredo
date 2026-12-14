import { Link, useParams } from '@tanstack/react-router';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Eye,
  EyeOff,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useId, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import {
  commands,
  type Category,
  type FieldOptions,
  type FieldType,
  type NewField,
  type Template,
  type TemplateField,
  type TemplateSection,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Input, Select } from '@/shared/ui/field';
import { Page } from '@/shared/ui/page';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { quietControl } from './controls';
import { NameDialog } from './NameDialog';
import { useCategories } from './queries';
import { useSetupMutation, useTemplate, useTemplates } from './setup-queries';

const FIELD_TYPES: FieldType[] = [
  'shortText',
  'longText',
  'number',
  'boolean',
  'date',
  'choice',
  'multiChoice',
  'textList',
  'entityRef',
  'image',
];

type Mutate = ReturnType<typeof useTemplateMutations>;

/** Todas as alterações do modelo; cada uma devolve o modelo gravado. */
function useTemplateMutations(projectId: string) {
  return {
    renameSection: useSetupMutation(projectId, ({ id, title }: { id: string; title: string }) =>
      commands.sectionUpdate(projectId, id, { title }),
    ),
    hideSection: useSetupMutation(projectId, ({ id, hidden }: { id: string; hidden: boolean }) =>
      commands.sectionUpdate(projectId, id, { hidden }),
    ),
    moveSection: useSetupMutation(projectId, ({ id, index }: { id: string; index: number }) =>
      commands.sectionMove(projectId, id, index),
    ),
    addField: useSetupMutation(
      projectId,
      ({ sectionId, field }: { sectionId: string; field: NewField }) =>
        commands.fieldAdd(projectId, sectionId, field),
    ),
    updateField: useSetupMutation(
      projectId,
      ({ id, label, options }: { id: string; label: string; options: FieldOptions }) =>
        commands.fieldUpdate(projectId, id, label, options),
    ),
    moveField: useSetupMutation(
      projectId,
      ({ id, sectionId, index }: { id: string; sectionId: string; index: number }) =>
        commands.fieldMove(projectId, id, sectionId, index),
    ),
  };
}

function MoveButtons({
  name,
  index,
  last,
  onMove,
}: {
  name: string;
  index: number;
  last: number;
  onMove: (index: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground"
        aria-label={t('setup.moveUp', { name })}
        disabled={index === 0}
        onClick={() => {
          onMove(index - 1);
        }}
      >
        <ChevronUp aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground"
        aria-label={t('setup.moveDown', { name })}
        disabled={index === last}
        onClick={() => {
          onMove(index + 1);
        }}
      >
        <ChevronDown aria-hidden="true" />
      </Button>
    </>
  );
}

/** Texto que grava ao sair do campo ou com Enter, se mudou e não ficou vazio. */
function CommitInput({
  value,
  label,
  className,
  onCommit,
}: {
  value: string;
  label: string;
  className?: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    if (draft.trim() === '') {
      setDraft(value);
    } else if (draft !== value) {
      onCommit(draft);
    }
  };
  return (
    <input
      aria-label={label}
      className={cn(quietControl, className)}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setDraft(value);
      }}
    />
  );
}

/** Opções de um campo de escolha: renomear, acrescentar, tirar. */
function ChoicesEditor({ field, mutate }: { field: TemplateField; mutate: Mutate }) {
  const { t } = useTranslation();
  const save = (choices: FieldOptions['choices']) => {
    mutate.updateField.mutate({
      id: field.id,
      label: field.label,
      options: { ...field.options, choices },
    });
  };
  const choices = field.options.choices;
  return (
    <div
      role="group"
      aria-label={t('setup.editor.choicesOf', { label: field.label })}
      className="flex flex-col gap-0.5 pt-1 pl-4"
    >
      {choices.map((choice, index) => (
        <div key={`${choice.id}:${choice.label}`} className="flex items-center gap-1">
          <CornerDownRight
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground/60"
          />
          <CommitInput
            value={choice.label}
            label={t('setup.editor.choiceLabel', { index: index + 1, label: field.label })}
            className="h-7 py-0 text-[0.8125rem]"
            onCommit={(label) => {
              save(choices.map((other) => (other.id === choice.id ? { ...other, label } : other)));
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            className="size-7 shrink-0 text-muted-foreground"
            aria-label={t('setup.editor.removeChoice', { label: choice.label })}
            onClick={() => {
              save(choices.filter((other) => other.id !== choice.id));
            }}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ))}
      <Button
        variant="ghost"
        size="sm"
        className="self-start text-muted-foreground"
        onClick={() => {
          save([...choices, { id: '', label: t('setup.editor.newChoice') }]);
        }}
      >
        <Plus aria-hidden="true" />
        {t('setup.editor.addChoice')}
      </Button>
    </div>
  );
}

/** Categorias aceitas por uma referência a outra ficha. */
function CategoriesEditor({
  field,
  categories,
  mutate,
}: {
  field: TemplateField;
  categories: Category[];
  mutate: Mutate;
}) {
  const { t } = useTranslation();
  const accepted = field.options.categories;
  const save = (next: string[]) => {
    mutate.updateField.mutate({
      id: field.id,
      label: field.label,
      options: { ...field.options, categories: next },
    });
  };
  return (
    <div
      role="group"
      aria-label={t('setup.editor.categoriesOf', { label: field.label })}
      className="flex flex-wrap items-center gap-1.5 pt-1.5 pl-4"
    >
      <button
        type="button"
        aria-pressed={accepted.length === 0}
        className="rounded-sm border border-border px-2 py-0.5 text-[0.75rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:text-foreground"
        onClick={() => {
          save([]);
        }}
      >
        {t('setup.editor.anyCategory')}
      </button>
      {categories.map((category) => {
        const on = accepted.includes(category.id);
        return (
          <button
            key={category.id}
            type="button"
            aria-pressed={on}
            className="rounded-sm border border-border px-2 py-0.5 text-[0.75rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:text-foreground"
            onClick={() => {
              save(on ? accepted.filter((id) => id !== category.id) : [...accepted, category.id]);
            }}
          >
            {category.name}
          </button>
        );
      })}
    </div>
  );
}

function FieldRow({
  field,
  section,
  sections,
  index,
  categories,
  mutate,
  onRemove,
}: {
  field: TemplateField;
  section: TemplateSection;
  sections: TemplateSection[];
  index: number;
  categories: Category[];
  mutate: Mutate;
  onRemove: (field: TemplateField) => void;
}) {
  const { t } = useTranslation();
  const others = sections.filter((other) => other.id !== section.id);
  return (
    <li data-field-id={field.id} className="flex flex-col border-b border-border/70 py-1.5">
      <div className="grid grid-cols-[1fr_11rem_auto] items-center gap-3">
        <CommitInput
          key={field.label}
          value={field.label}
          label={t('setup.editor.fieldLabel', { label: field.label })}
          onCommit={(label) => {
            mutate.updateField.mutate({ id: field.id, label, options: field.options });
          }}
        />
        <span
          className="text-[0.8125rem] text-muted-foreground"
          title={t('setup.editor.typeFixed')}
        >
          {t(`setup.fieldTypes.${field.fieldType}`)}
        </span>
        <div className="flex items-center">
          <MoveButtons
            name={field.label}
            index={index}
            last={section.fields.length - 1}
            onMove={(target) => {
              mutate.moveField.mutate({ id: field.id, sectionId: section.id, index: target });
            }}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground"
                aria-label={t('setup.editor.fieldActions', { label: field.label })}
              >
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {others.map((other) => (
                <DropdownMenuItem
                  key={other.id}
                  onSelect={() => {
                    mutate.moveField.mutate({
                      id: field.id,
                      sectionId: other.id,
                      index: other.fields.length,
                    });
                  }}
                >
                  <CornerDownRight aria-hidden="true" />
                  {t('setup.editor.moveToSection', { title: other.title })}
                </DropdownMenuItem>
              ))}
              {others.length > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  onRemove(field);
                }}
              >
                <Trash2 aria-hidden="true" />
                {t('setup.editor.removeField')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {field.fieldType === 'choice' || field.fieldType === 'multiChoice' ? (
        <ChoicesEditor field={field} mutate={mutate} />
      ) : null}
      {field.fieldType === 'entityRef' ? (
        <CategoriesEditor field={field} categories={categories} mutate={mutate} />
      ) : null}
    </li>
  );
}

/** Formulário de um campo novo, no fim da seção. */
function AddFieldForm({ section, mutate }: { section: TemplateSection; mutate: Mutate }) {
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [fieldType, setFieldType] = useState<FieldType>('shortText');
  const pending = mutate.addField.isPending && mutate.addField.variables.sectionId === section.id;
  if (!open) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="mt-1 self-start text-muted-foreground"
        aria-label={t('setup.editor.addFieldTo', { title: section.title })}
        onClick={() => {
          setOpen(true);
        }}
      >
        <Plus aria-hidden="true" />
        {t('setup.editor.addField')}
      </Button>
    );
  }
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (pending || label.trim() === '') return;
    mutate.addField.mutate(
      {
        sectionId: section.id,
        field: { label, fieldType, options: { choices: [], categories: [] } },
      },
      {
        onSuccess: () => {
          setLabel('');
        },
      },
    );
  };
  return (
    <form
      onSubmit={submit}
      className="mt-2 flex flex-wrap items-center gap-2"
      aria-labelledby={`${id}-titulo`}
    >
      <span id={`${id}-titulo`} className="sr-only">
        {t('setup.editor.addFieldTo', { title: section.title })}
      </span>
      <Input
        autoFocus
        aria-label={t('setup.editor.newFieldLabel')}
        className="h-8 w-56"
        value={label}
        onChange={(event) => {
          setLabel(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
      />
      <Select
        aria-label={t('setup.editor.newFieldType')}
        className="h-8 w-52"
        value={fieldType}
        onChange={(event) => {
          setFieldType(FIELD_TYPES.find((type) => type === event.target.value) ?? 'shortText');
        }}
      >
        {FIELD_TYPES.map((type) => (
          <option key={type} value={type}>
            {t(`setup.fieldTypes.${type}`)}
          </option>
        ))}
      </Select>
      <Button type="submit" size="sm" disabled={pending || label.trim() === ''}>
        {t('setup.editor.addFieldSubmit')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          setOpen(false);
        }}
      >
        {t('states.cancel')}
      </Button>
    </form>
  );
}

function SectionEditor({
  section,
  template,
  index,
  categories,
  mutate,
  onRemoveSection,
  onRemoveField,
}: {
  section: TemplateSection;
  template: Template;
  index: number;
  categories: Category[];
  mutate: Mutate;
  onRemoveSection: (section: TemplateSection) => void;
  onRemoveField: (field: TemplateField) => void;
}) {
  const { t } = useTranslation();
  const headingId = `secao-${section.id}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <h2 id={headingId} className="sr-only">
        {section.title}
      </h2>
      <div className="flex items-center gap-2 border-b border-foreground/70 pb-1">
        <CommitInput
          key={section.title}
          value={section.title}
          label={t('setup.editor.sectionTitle', { title: section.title })}
          className={cn(
            'font-serif text-[1.125rem] font-semibold',
            section.hidden && 'text-muted-foreground',
          )}
          onCommit={(title) => {
            mutate.renameSection.mutate({ id: section.id, title });
          }}
        />
        {section.hidden ? (
          <span className="shrink-0 text-[0.75rem] text-muted-foreground italic">
            {t('setup.editor.hiddenNote')}
          </span>
        ) : null}
        <div className="flex shrink-0 items-center">
          <MoveButtons
            name={section.title}
            index={index}
            last={template.sections.length - 1}
            onMove={(target) => {
              mutate.moveSection.mutate({ id: section.id, index: target });
            }}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground"
                aria-label={t('setup.editor.sectionActions', { title: section.title })}
              >
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                onSelect={() => {
                  mutate.hideSection.mutate({ id: section.id, hidden: !section.hidden });
                }}
              >
                {section.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                {section.hidden ? t('setup.editor.showSection') : t('setup.editor.hideSection')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  onRemoveSection(section);
                }}
              >
                <Trash2 aria-hidden="true" />
                {t('setup.editor.removeSection')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {section.fields.length === 0 ? (
        <p className="py-3 text-[0.8125rem] text-muted-foreground">
          {t('setup.editor.emptySection')}
        </p>
      ) : (
        <ul className="flex flex-col">
          {section.fields.map((field, fieldIndex) => (
            <FieldRow
              key={field.id}
              field={field}
              section={section}
              sections={template.sections}
              index={fieldIndex}
              categories={categories}
              mutate={mutate}
              onRemove={onRemoveField}
            />
          ))}
        </ul>
      )}
      <AddFieldForm section={section} mutate={mutate} />
    </section>
  );
}

function AddSectionForm({ projectId, templateId }: { projectId: string; templateId: string }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const add = useSetupMutation(projectId, (value: string) =>
    commands.sectionAdd(projectId, templateId, value),
  );
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (add.isPending || title.trim() === '') return;
    add.mutate(title, {
      onSuccess: () => {
        setTitle('');
      },
    });
  };
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-2 border-t border-dashed border-border pt-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={t('setup.editor.newSectionTitle')}
          placeholder={t('setup.editor.addSection')}
          className="h-8 w-64"
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={add.isPending || title.trim() === ''}
        >
          <Plus aria-hidden="true" />
          {t('setup.editor.addSectionSubmit')}
        </Button>
      </div>
      {add.error ? <ErrorState error={add.error} title={t('setup.actionError')} /> : null}
    </form>
  );
}

type Removal =
  { kind: 'section'; section: TemplateSection } | { kind: 'field'; field: TemplateField };

/** Editor de um modelo: seções e campos, na ordem em que aparecem nas fichas. */
export function TemplateEditorPage() {
  const { t } = useTranslation();
  const { projectId, templateId } = useParams({
    from: '/projects/$projectId/setup/templates/$templateId',
  });
  const template = useTemplate(projectId, templateId);
  const templates = useTemplates(projectId);
  const categories = useCategories(projectId);
  const mutate = useTemplateMutations(projectId);
  const [renaming, setRenaming] = useState(false);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const rename = useSetupMutation(projectId, (name: string) =>
    commands.templateRename(projectId, templateId, name),
  );
  const removeSection = useSetupMutation(projectId, (id: string) =>
    commands.sectionRemove(projectId, id),
  );
  const removeField = useSetupMutation(projectId, (id: string) =>
    commands.fieldRemove(projectId, id),
  );
  const remove = removal?.kind === 'section' ? removeSection : removeField;
  const actionError =
    mutate.renameSection.error ??
    mutate.hideSection.error ??
    mutate.moveSection.error ??
    mutate.addField.error ??
    mutate.updateField.error ??
    mutate.moveField.error;

  const back = (
    <Link
      to="/projects/$projectId/setup"
      params={{ projectId }}
      className="inline-flex items-center gap-1.5 self-start rounded-sm text-[0.8125rem] text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft aria-hidden="true" className="size-3.5" />
      {t('setup.editor.back')}
    </Link>
  );

  if (template.isError) {
    return (
      <Page>
        {back}
        <ErrorState
          error={template.error}
          title={t('setup.loadError')}
          onRetry={() => {
            void template.refetch();
          }}
        />
      </Page>
    );
  }
  if (!template.data) {
    return (
      <Page>
        {back}
        <LoadingState label={t('setup.loading')} />
      </Page>
    );
  }

  const data = template.data;
  const usedBy = (categories.data ?? [])
    .filter((category) => category.templateId === data.id)
    .map((category) => category.name);
  const count = templates.data?.find((summary) => summary.id === data.id)?.entityCount ?? 0;

  return (
    <Page className="gap-10">
      {back}
      <header className="flex flex-col gap-2">
        <p className="text-[0.6875rem] font-semibold tracking-[0.14em] text-primary uppercase">
          {t('setup.editor.eyebrow')}
        </p>
        <div className="flex items-start justify-between gap-6">
          <h1 className="min-w-0 font-serif text-[1.75rem] leading-tight font-semibold tracking-[-0.015em] break-words text-foreground">
            {data.name}
          </h1>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => {
              rename.reset();
              setRenaming(true);
            }}
          >
            <Pencil aria-hidden="true" />
            {t('setup.editor.renameTemplate')}
          </Button>
        </div>
        <p className="text-[0.8125rem] text-muted-foreground">
          {usedBy.length > 0
            ? t('setup.editor.usedBy', {
                names: usedBy.join(', '),
                sheets: t('setup.categories.count', { count }),
              })
            : t('setup.editor.unused')}
        </p>
      </header>

      {actionError ? <ErrorState error={actionError} title={t('setup.actionError')} /> : null}

      {data.sections.length === 0 ? (
        <p className="font-serif text-muted-foreground italic">{t('setup.editor.emptyTemplate')}</p>
      ) : (
        <div
          aria-label={t('setup.editor.sectionsLabel')}
          role="group"
          className="flex flex-col gap-10"
        >
          {data.sections.map((section, index) => (
            <SectionEditor
              key={section.id}
              section={section}
              template={data}
              index={index}
              categories={categories.data ?? []}
              mutate={mutate}
              onRemoveSection={(target) => {
                removeSection.reset();
                setRemoval({ kind: 'section', section: target });
              }}
              onRemoveField={(target) => {
                removeField.reset();
                setRemoval({ kind: 'field', field: target });
              }}
            />
          ))}
        </div>
      )}

      <AddSectionForm projectId={projectId} templateId={data.id} />

      <NameDialog
        open={renaming}
        title={t('setup.templates.renameTitle')}
        label={t('setup.name')}
        initial={data.name}
        submitLabel={t('setup.save')}
        pendingLabel={t('setup.saving')}
        pending={rename.isPending}
        error={rename.error}
        errorTitle={t('setup.actionError')}
        onSubmit={(name) => {
          rename.mutate(name, {
            onSuccess: () => {
              setRenaming(false);
            },
          });
        }}
        onClose={() => {
          setRenaming(false);
        }}
      />

      <ConfirmDialog
        open={removal !== null}
        title={
          removal?.kind === 'section'
            ? t('setup.editor.removeSectionTitle', { title: removal.section.title })
            : t('setup.editor.removeFieldTitle', {
                label: removal?.kind === 'field' ? removal.field.label : '',
              })
        }
        description={
          removal?.kind === 'section'
            ? t('setup.editor.removeSectionDescription')
            : t('setup.editor.removeFieldDescription')
        }
        confirmLabel={t('setup.editor.removeConfirm')}
        pendingLabel={t('setup.editor.removing')}
        errorTitle={t('setup.editor.removeError')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (!removal) return;
          const done = {
            onSuccess: () => {
              setRemoval(null);
            },
          };
          if (removal.kind === 'section') removeSection.mutate(removal.section.id, done);
          else removeField.mutate(removal.field.id, done);
        }}
        onClose={() => {
          setRemoval(null);
        }}
      />
    </Page>
  );
}
