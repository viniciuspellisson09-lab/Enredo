import { Link, useNavigate } from '@tanstack/react-router';
import { Copy, EyeOff, History, ImageMinus, ImagePlus, MoreHorizontal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AssetImage, AssetPickerDialog, useTags } from '@/modules/files';
import { EntityArcsSection } from '@/modules/plot/EntityArcsSection';
import { EventSection } from '@/modules/timeline/EventSection';
import { useCalendars } from '@/modules/timeline/queries';
import type { Category, EntitySheet, EntitySummary, TemplateSection } from '@/shared/api';
import { AppError, commands } from '@/shared/api';
import { useAfterFirstFrame } from '@/shared/lib/after-first-frame';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { ErrorState } from '@/shared/ui/states';
import { TagInput } from '@/shared/ui/tag-input';

import { CanonDialog } from './CanonDialog';
import { EntityHistoryDialog } from './EntityHistoryDialog';
import { NameDialog } from './NameDialog';
import {
  useChangeTemplate,
  useDeleteEntity,
  useDuplicateEntity,
  useRenameEntity,
  useSetAliases,
  useSetImage,
  useSetSectionHidden,
  useSetSummary,
  useSetTags,
  useSetValue,
} from './queries';
import { AppearancesSection } from './AppearancesSection';
import { AttachmentsSection } from './AttachmentsSection';
import { quietControl } from './controls';
import { RelationshipsSection } from './RelationshipsSection';
import { useSetupMutation, useTemplates } from './setup-queries';
import { SheetField, type SheetContext } from './SheetField';
import { TemplatePickDialog } from './TemplatePickDialog';
import { useValueText } from './value-text';
import { valueOf } from './values';

/** Lê a mensagem de erro de uma gravação. */

/** Seções desenhadas junto com o topo da ficha; as demais vêm no quadro seguinte. */
const FIRST_SECTIONS = 2;

function useErrorText() {
  const { t } = useTranslation();
  return (cause: unknown) =>
    `${t('sheets.saveError')}: ${t(`errors.${cause instanceof AppError ? cause.code : 'INTERNAL'}`)}`;
}

function NameInput({ sheet, projectId }: { sheet: EntitySheet; projectId: string }) {
  const { t } = useTranslation();
  const rename = useRenameEntity(projectId);
  const errorText = useErrorText();
  const [draft, setDraft] = useState(sheet.name);
  return (
    <div className="flex flex-col">
      <input
        aria-label={t('sheets.name')}
        className={cn(
          quietControl,
          'py-0 font-serif text-[1.875rem] leading-tight font-semibold tracking-[-0.01em]',
        )}
        value={draft}
        aria-invalid={rename.isError}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setDraft(sheet.name);
        }}
        onBlur={() => {
          if (draft.trim() === '') {
            setDraft(sheet.name);
          } else if (draft.trim() !== sheet.name) {
            rename.mutate({ id: sheet.id, name: draft });
          }
        }}
      />
      {rename.isError ? (
        <p role="alert" className="text-[0.8125rem] text-destructive">
          {errorText(rename.error)}
        </p>
      ) : null}
    </div>
  );
}

function AliasesInput({ sheet, projectId }: { sheet: EntitySheet; projectId: string }) {
  const { t } = useTranslation();
  const setAliases = useSetAliases(projectId);
  const errorText = useErrorText();
  const stored = sheet.aliases.join(', ');
  const [draft, setDraft] = useState(stored);
  return (
    <div className="flex items-baseline gap-2 text-[0.875rem]">
      <span className="shrink-0 text-[0.6875rem] font-medium tracking-[0.12em] text-muted-foreground uppercase">
        {t('sheets.alsoKnownAs')}
      </span>
      <div className="min-w-0 flex-1">
        <input
          aria-label={t('sheets.aliases')}
          title={t('sheets.aliasesHint')}
          className={cn(quietControl, 'italic')}
          value={draft}
          placeholder={t('sheets.aliasesHint')}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          onBlur={() => {
            if (draft.trim() === stored) return;
            const aliases = draft
              .split(',')
              .map((alias) => alias.trim())
              .filter((alias) => alias !== '');
            setAliases.mutate({ id: sheet.id, aliases });
          }}
        />
        {setAliases.isError ? (
          <p role="alert" className="text-[0.8125rem] text-destructive">
            {errorText(setAliases.error)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function SummaryInput({ sheet, projectId }: { sheet: EntitySheet; projectId: string }) {
  const { t } = useTranslation();
  const setSummary = useSetSummary(projectId);
  const errorText = useErrorText();
  const [draft, setDraft] = useState(sheet.summary);
  return (
    <div>
      <textarea
        aria-label={t('sheets.summary')}
        rows={Math.max(1, Math.ceil(draft.length / 90))}
        className={cn(
          quietControl,
          'resize-none font-serif text-[1.0625rem] leading-relaxed text-foreground/90',
        )}
        value={draft}
        placeholder={t('sheets.summaryPlaceholder')}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={() => {
          if (draft.trim() !== sheet.summary) {
            setSummary.mutate({ id: sheet.id, summary: draft });
          }
        }}
      />
      {setSummary.isError ? (
        <p role="alert" className="text-[0.8125rem] text-destructive">
          {errorText(setSummary.error)}
        </p>
      ) : null}
    </div>
  );
}

/** Imagem principal da ficha (retrato, mapa, brasão), escolhida no acervo. */
function SheetImage({ sheet, projectId }: { sheet: EntitySheet; projectId: string }) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const setImage = useSetImage(projectId);
  const errorText = useErrorText();
  return (
    <figure className="flex w-32 shrink-0 flex-col items-center gap-1">
      {sheet.imageAssetId !== null ? (
        <AssetImage
          projectId={projectId}
          assetId={sheet.imageAssetId}
          mime="image/*"
          alt={t('sheets.image.alt', { name: sheet.name })}
          className="aspect-[3/4] w-32"
        />
      ) : (
        <button
          type="button"
          className="flex aspect-[3/4] w-32 flex-col items-center justify-center gap-1 rounded-sm border border-dashed border-border text-[0.75rem] text-muted-foreground outline-none hover:border-foreground/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            setPicking(true);
          }}
        >
          <ImagePlus aria-hidden="true" className="size-4" />
          {t('sheets.image.choose')}
        </button>
      )}
      {sheet.imageAssetId !== null ? (
        <figcaption className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground"
            aria-label={t('sheets.image.change')}
            title={t('sheets.image.change')}
            onClick={() => {
              setPicking(true);
            }}
          >
            <ImagePlus aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground"
            aria-label={t('sheets.image.remove')}
            title={t('sheets.image.remove')}
            onClick={() => {
              setImage.mutate({ id: sheet.id, assetId: null });
            }}
          >
            <ImageMinus aria-hidden="true" />
          </Button>
        </figcaption>
      ) : null}
      {setImage.isError ? (
        <p role="alert" className="text-[0.75rem] text-destructive">
          {errorText(setImage.error)}
        </p>
      ) : null}
      <AssetPickerDialog
        open={picking}
        projectId={projectId}
        title={t('files.picker.imageTitle')}
        only="image"
        onPick={(asset) => {
          setPicking(false);
          setImage.mutate({ id: sheet.id, assetId: asset.id });
        }}
        onClose={() => {
          setPicking(false);
        }}
      />
    </figure>
  );
}

function SheetTags({ sheet, projectId }: { sheet: EntitySheet; projectId: string }) {
  const { t } = useTranslation();
  const suggestions = useTags(projectId).data ?? [];
  const setTags = useSetTags(projectId);
  const errorText = useErrorText();
  return (
    <div className="flex items-baseline gap-2">
      <span className="shrink-0 text-[0.6875rem] font-medium tracking-[0.12em] text-muted-foreground uppercase">
        {t('tags.label')}
      </span>
      <div className="min-w-0 flex-1">
        <TagInput
          label={t('sheets.tagsOf', { name: sheet.name })}
          tags={sheet.tags}
          suggestions={suggestions}
          disabled={setTags.isPending}
          onChange={(tags) => {
            setTags.mutate({ id: sheet.id, tags });
          }}
        />
        {setTags.isError ? (
          <p role="alert" className="text-[0.8125rem] text-destructive">
            {errorText(setTags.error)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function SectionBlock({
  section,
  sheet,
  projectId,
  context,
}: {
  section: TemplateSection;
  sheet: EntitySheet;
  projectId: string;
  context: SheetContext;
}) {
  const { t } = useTranslation();
  const setValue = useSetValue(projectId);
  const setHidden = useSetSectionHidden(projectId);
  const headingId = `secao-${section.id}`;
  return (
    <section aria-labelledby={headingId} className="flex scroll-mt-6 flex-col">
      <div className="flex items-center justify-between gap-4 border-b border-foreground/80 pb-1.5">
        <h3
          id={headingId}
          className="text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
        >
          {section.title}
        </h3>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-sm text-[0.75rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            setHidden.mutate({ id: sheet.id, sectionId: section.id, hidden: true });
          }}
        >
          <EyeOff aria-hidden="true" className="size-3.5" />
          {t('sheets.hideSection')}
        </button>
      </div>
      <div>
        {section.fields.map((field) => {
          const value = valueOf(sheet, field.id);
          return (
            <SheetField
              // Um valor novo vindo do núcleo (por exemplo, do histórico)
              // recomeça o controle com o que está gravado.
              key={`${field.id}:${JSON.stringify(value)}`}
              field={field}
              value={value}
              context={context}
              commit={(next) =>
                setValue.mutateAsync({ id: sheet.id, fieldId: field.id, value: next })
              }
            />
          );
        })}
      </div>
    </section>
  );
}

/**
 * A ficha inteira, como um dossiê: nome, apelidos e resumo no alto; seções
 * em sequência, cada campo numa linha. Tudo se edita no lugar e é gravado ao
 * sair do campo.
 */
export function EntitySheetView({
  sheet,
  projectId,
  categories,
  entities,
  onDeleted,
  onDuplicated,
}: {
  sheet: EntitySheet;
  projectId: string;
  categories: Category[];
  entities: EntitySummary[];
  onDeleted: (sheet: EntitySheet) => void;
  onDuplicated: (sheet: EntitySheet) => void;
}) {
  const { t } = useTranslation();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [dialog, setDialog] = useState<'change' | 'saveAs' | null>(null);
  const navigate = useNavigate();
  const templates = useTemplates(projectId);
  const changeTemplate = useChangeTemplate(projectId);
  const saveAsTemplate = useSetupMutation(projectId, (name: string) =>
    commands.templateCreate(projectId, name, sheet.template.id),
  );
  const duplicate = useDuplicateEntity(projectId);
  const remove = useDeleteEntity(projectId);
  const setHidden = useSetSectionHidden(projectId);
  const setValue = useSetValue(projectId);
  const calendars = useCalendars(projectId).data ?? [];
  const valueText = useValueText(calendars);
  const category = categories.find((candidate) => candidate.id === sheet.categoryId);
  const context: SheetContext = {
    projectId,
    selfId: sheet.id,
    entities,
    categories,
    calendars,
  };
  // O topo da ficha aparece de saída; as outras seções, logo depois.
  const rest = useAfterFirstFrame();
  const visible = sheet.template.sections.filter(
    (section) => !section.hidden && !sheet.hiddenSections.includes(section.id),
  );
  const hiddenHere = sheet.template.sections.filter((section) =>
    sheet.hiddenSections.includes(section.id),
  );
  const actionError = duplicate.error ?? remove.error;

  return (
    <article
      aria-label={sheet.name}
      className="mx-auto flex w-full max-w-[46rem] flex-col gap-10 px-10 pt-8 pb-16"
    >
      <header className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <p className="text-[0.6875rem] font-semibold tracking-[0.14em] text-primary uppercase">
            {category?.name}
          </p>
          <div className="flex items-center gap-1">
            <CanonDialog
              event={category?.builtInKey === 'event'}
              key={sheet.id}
              projectId={projectId}
              sheet={sheet}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setHistoryOpen(true);
              }}
            >
              <History aria-hidden="true" />
              {t('sheets.history')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={t('sheets.actions')}
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  onSelect={() => {
                    duplicate.mutate(sheet.id, { onSuccess: onDuplicated });
                  }}
                >
                  <Copy aria-hidden="true" />
                  {t('sheets.duplicate')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link
                    to="/projects/$projectId/setup/templates/$templateId"
                    params={{ projectId, templateId: sheet.template.id }}
                  >
                    {t('sheets.editTemplate')}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    changeTemplate.reset();
                    setDialog('change');
                  }}
                >
                  {t('sheets.changeTemplate')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    saveAsTemplate.reset();
                    setDialog('saveAs');
                  }}
                >
                  {t('sheets.saveAsTemplate')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    remove.mutate(sheet.id, {
                      onSuccess: () => {
                        onDeleted(sheet);
                      },
                    });
                  }}
                >
                  <Trash2 aria-hidden="true" />
                  {t('sheets.delete')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="flex items-start gap-6">
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <NameInput key={`name:${sheet.name}`} sheet={sheet} projectId={projectId} />
            <AliasesInput
              key={`aliases:${sheet.aliases.join('|')}`}
              sheet={sheet}
              projectId={projectId}
            />
            <SheetTags sheet={sheet} projectId={projectId} />
            <SummaryInput key={`summary:${sheet.summary}`} sheet={sheet} projectId={projectId} />
          </div>
          <SheetImage sheet={sheet} projectId={projectId} />
        </div>
        {actionError ? <ErrorState error={actionError} title={t('sheets.saveError')} /> : null}
      </header>

      {category?.builtInKey === 'event' ? (
        <EventSection
          sheet={sheet}
          projectId={projectId}
          categories={categories}
          entities={entities}
          calendars={calendars}
        />
      ) : null}

      {(rest ? visible : visible.slice(0, FIRST_SECTIONS)).map((section) => (
        <SectionBlock
          key={section.id}
          section={section}
          sheet={sheet}
          projectId={projectId}
          context={context}
        />
      ))}

      {rest && hiddenHere.length > 0 ? (
        <section
          aria-label={t('sheets.hiddenSections')}
          className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[0.8125rem]"
        >
          <span className="text-muted-foreground">{t('sheets.hiddenSections')}:</span>
          {hiddenHere.map((section) => (
            <button
              key={section.id}
              type="button"
              className="rounded-sm text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={t('sheets.showSection', { title: section.title })}
              onClick={() => {
                setHidden.mutate({ id: sheet.id, sectionId: section.id, hidden: false });
              }}
            >
              {section.title}
            </button>
          ))}
        </section>
      ) : null}

      {rest ? (
        <RelationshipsSection
          sheet={sheet}
          projectId={projectId}
          categories={categories}
          entities={entities}
        />
      ) : null}

      {!rest || category?.builtInKey === 'event' ? null : (
        <AppearancesSection sheet={sheet} projectId={projectId} />
      )}

      {!rest || category?.builtInKey === 'event' ? null : (
        <EntityArcsSection sheet={sheet} projectId={projectId} />
      )}

      {rest ? <AttachmentsSection sheet={sheet} projectId={projectId} /> : null}

      {rest && sheet.outsideValues.length > 0 ? (
        <section aria-labelledby="fora-do-modelo" className="flex flex-col gap-2">
          <div className="border-b border-foreground/80 pb-1.5">
            <h3
              id="fora-do-modelo"
              className="text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
            >
              {t('sheets.outside')}
            </h3>
          </div>
          <p className="text-[0.8125rem] text-muted-foreground">{t('sheets.outsideHint')}</p>
          <dl>
            {sheet.outsideValues.map((outside) => (
              <div
                key={outside.fieldId}
                className="grid grid-cols-[minmax(8rem,11rem)_1fr_auto] items-baseline gap-x-6 border-b border-border/70 py-2"
              >
                <dt className="text-[0.8125rem] text-muted-foreground">{outside.label}</dt>
                <dd className="min-w-0 break-words whitespace-pre-line">
                  {valueText(
                    { fieldType: outside.fieldType, options: { choices: [], categories: [] } },
                    outside.value,
                    entities,
                  )}
                </dd>
                <dd>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('sheets.clearOutside', { label: outside.label })}
                    onClick={() => {
                      setValue.mutate({ id: sheet.id, fieldId: outside.fieldId, value: null });
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <EntityHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        sheet={sheet}
        projectId={projectId}
        entities={entities}
      />
      <TemplatePickDialog
        open={dialog === 'change'}
        title={t('setup.changeTemplate.title', { name: sheet.name })}
        description={t('setup.changeTemplate.description')}
        templates={templates.data ?? []}
        initial={sheet.template.id}
        submitLabel={t('setup.changeTemplate.submit')}
        pending={changeTemplate.isPending}
        error={changeTemplate.error}
        onSubmit={(templateId) => {
          changeTemplate.mutate(
            { id: sheet.id, templateId },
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
      <NameDialog
        open={dialog === 'saveAs'}
        title={t('setup.templates.fromSheetTitle', { name: sheet.name })}
        description={t('setup.templates.fromSheetDescription')}
        label={t('setup.name')}
        initial={sheet.name}
        submitLabel={t('setup.create')}
        pendingLabel={t('setup.creating')}
        pending={saveAsTemplate.isPending}
        error={saveAsTemplate.error}
        errorTitle={t('setup.actionError')}
        onSubmit={(name) => {
          saveAsTemplate.mutate(name, {
            onSuccess: (template) => {
              setDialog(null);
              void navigate({
                to: '/projects/$projectId/setup/templates/$templateId',
                params: { projectId, templateId: template.id },
              });
            },
          });
        }}
        onClose={() => {
          setDialog(null);
        }}
      />
    </article>
  );
}
