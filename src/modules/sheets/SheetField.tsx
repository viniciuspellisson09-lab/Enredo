import { Link } from '@tanstack/react-router';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { ArrowUpRight } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { fieldExtensions, plainText } from '@/modules/writing';
import { AppError, type Category, type EntitySummary, type TemplateField } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

import { quietControl, quietSelect } from './controls';
import {
  buildDate,
  formatNumber,
  isDateParts,
  isEmptyDocument,
  parseLines,
  parseNumber,
} from './values';

export type Commit = (value: unknown) => Promise<unknown>;

/** Uma linha da ficha: rótulo à esquerda, valor à direita, erro embaixo. */
export function FieldRow({
  label,
  controlId,
  error,
  children,
}: {
  label: string;
  controlId?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(8rem,11rem)_1fr] items-baseline gap-x-6 border-b border-border/70 py-2 last:border-b-0">
      {controlId ? (
        <label htmlFor={controlId} className="pt-1 text-[0.8125rem] text-muted-foreground">
          {label}
        </label>
      ) : (
        <span className="pt-1 text-[0.8125rem] text-muted-foreground">{label}</span>
      )}
      <div className="min-w-0">
        {children}
        {error ? (
          <p role="alert" className="mt-1 text-[0.8125rem] text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Grava o valor e guarda a mensagem do erro, se houver. */
function useCommitter(commit: Commit) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const run = async (value: unknown) => {
    setError(null);
    try {
      await commit(value);
    } catch (cause) {
      const code = cause instanceof AppError ? cause.code : 'INTERNAL';
      setError(`${t('sheets.saveError')}: ${t(`errors.${code}`)}`);
    }
  };
  return { error, setError, run };
}

function blurOnEnter(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter') event.currentTarget.blur();
}

function ShortTextField({ field, value, commit }: FieldProps) {
  const id = useId();
  const stored = typeof value === 'string' ? value : '';
  const [draft, setDraft] = useState(stored);
  const { error, run } = useCommitter(commit);
  return (
    <FieldRow label={field.label} controlId={id} error={error}>
      <input
        id={id}
        className={quietControl}
        value={draft}
        placeholder={'—'}
        aria-invalid={Boolean(error)}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onKeyDown={blurOnEnter}
        onBlur={() => {
          if (draft.trim() !== stored) void run(draft.trim() === '' ? null : draft);
        }}
      />
    </FieldRow>
  );
}

function NumberField({ field, value, commit }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const stored = typeof value === 'number' ? formatNumber(value) : '';
  const [draft, setDraft] = useState(stored);
  const { error, setError, run } = useCommitter(commit);
  return (
    <FieldRow label={field.label} controlId={id} error={error}>
      <input
        id={id}
        inputMode="decimal"
        className={cn(quietControl, 'tabular-nums')}
        value={draft}
        placeholder={'—'}
        aria-invalid={Boolean(error)}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onKeyDown={blurOnEnter}
        onBlur={() => {
          if (draft === stored) return;
          const parsed = parseNumber(draft);
          if (parsed === undefined) {
            setError(t('sheets.invalidNumber'));
            return;
          }
          void run(parsed);
        }}
      />
    </FieldRow>
  );
}

function DateField({ field, value, commit }: FieldProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const stored = isDateParts(value) ? value : null;
  const initial = {
    year: stored ? String(stored.year) : '',
    month: stored?.month !== undefined ? String(stored.month) : '',
    day: stored?.day !== undefined ? String(stored.day) : '',
  };
  const [draft, setDraft] = useState(initial);
  const { error, setError, run } = useCommitter(commit);

  const save = (event: React.FocusEvent<HTMLDivElement>) => {
    // Só grava quando o foco sai do grupo inteiro (ano, mês e dia).
    if (event.currentTarget.contains(event.relatedTarget)) return;
    if (draft.year === initial.year && draft.month === initial.month && draft.day === initial.day) {
      return;
    }
    const date = buildDate(draft);
    if (date === undefined) {
      setError(t('sheets.invalidDate'));
      return;
    }
    // A parte do calendário (e era) entra na etapa da linha do tempo.
    void run(date);
  };

  const part = (key: 'day' | 'month' | 'year', width: string) => (
    <input
      id={`${baseId}-${key}`}
      inputMode="numeric"
      aria-label={t('sheets.date.label', { label: field.label, part: t(`sheets.date.${key}`) })}
      placeholder={t(`sheets.date.${key}`)}
      className={cn(quietControl, 'mx-0 text-center tabular-nums', width)}
      value={draft[key]}
      aria-invalid={Boolean(error)}
      onChange={(event) => {
        setDraft((current) => ({ ...current, [key]: event.target.value }));
      }}
      onKeyDown={blurOnEnter}
    />
  );

  return (
    <FieldRow label={field.label} error={error}>
      <div role="group" aria-label={field.label} className="flex items-center gap-1" onBlur={save}>
        {part('day', 'w-14')}
        <span aria-hidden="true" className="text-muted-foreground">
          /
        </span>
        {part('month', 'w-14')}
        <span aria-hidden="true" className="text-muted-foreground">
          /
        </span>
        {part('year', 'w-24')}
      </div>
    </FieldRow>
  );
}

function BooleanField({ field, value, commit }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const { error, run } = useCommitter(commit);
  const current = value === true ? 'yes' : value === false ? 'no' : '';
  return (
    <FieldRow label={field.label} controlId={id} error={error}>
      <select
        id={id}
        className={cn(quietSelect, 'w-auto min-w-32')}
        value={current}
        onChange={(event) => {
          const next = event.target.value;
          void run(next === 'yes' ? true : next === 'no' ? false : null);
        }}
      >
        <option value="">{t('sheets.none')}</option>
        <option value="yes">{t('sheets.yes')}</option>
        <option value="no">{t('sheets.no')}</option>
      </select>
    </FieldRow>
  );
}

function ChoiceField({ field, value, commit }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const { error, run } = useCommitter(commit);
  return (
    <FieldRow label={field.label} controlId={id} error={error}>
      <select
        id={id}
        className={cn(quietSelect, 'w-auto min-w-40')}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => {
          void run(event.target.value === '' ? null : event.target.value);
        }}
      >
        <option value="">{t('sheets.none')}</option>
        {field.options.choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </select>
    </FieldRow>
  );
}

function MultiChoiceField({ field, value, commit }: FieldProps) {
  const { error, run } = useCommitter(commit);
  const selected = Array.isArray(value) ? (value as string[]) : [];
  return (
    <FieldRow label={field.label} error={error}>
      <div role="group" aria-label={field.label} className="flex flex-wrap gap-1.5 py-0.5">
        {field.options.choices.map((choice) => {
          const on = selected.includes(choice.id);
          return (
            <button
              key={choice.id}
              type="button"
              aria-pressed={on}
              className={cn(
                'rounded-sm border px-2 py-0.5 text-[0.8125rem] transition-colors outline-none',
                'focus-visible:ring-2 focus-visible:ring-ring',
                on
                  ? 'border-primary/60 bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:text-foreground',
              )}
              onClick={() => {
                const next = on
                  ? selected.filter((id) => id !== choice.id)
                  : [...selected, choice.id];
                void run(next.length === 0 ? null : next);
              }}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </FieldRow>
  );
}

function TextListField({ field, value, commit }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const stored = Array.isArray(value) ? (value as string[]).join('\n') : '';
  const [draft, setDraft] = useState(stored);
  const { error, run } = useCommitter(commit);
  const rows = Math.max(2, draft.split('\n').length);
  return (
    <FieldRow label={field.label} controlId={id} error={error}>
      <textarea
        id={id}
        rows={rows}
        className={cn(quietControl, 'resize-none leading-relaxed')}
        value={draft}
        placeholder={t('sheets.textListHint')}
        aria-invalid={Boolean(error)}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={() => {
          const items = parseLines(draft);
          if (items.join('\n') !== stored) void run(items.length === 0 ? null : items);
        }}
      />
    </FieldRow>
  );
}

function EntityRefField({ field, value, commit, context }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const { error, run } = useCommitter(commit);
  const accepted = field.options.categories;
  const candidates = context.entities.filter(
    (entity) =>
      entity.id !== context.selfId &&
      (accepted.length === 0 || accepted.includes(entity.categoryId)),
  );
  const current = typeof value === 'string' ? value : '';
  const target = context.entities.find((entity) => entity.id === current);
  const byCategory = context.categories
    .map((category) => ({
      category,
      items: candidates.filter((entity) => entity.categoryId === category.id),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <FieldRow label={field.label} controlId={id} error={error}>
      <div className="flex items-center gap-2">
        <select
          id={id}
          className={cn(quietSelect, 'w-auto max-w-80 min-w-40')}
          value={current}
          onChange={(event) => {
            void run(event.target.value === '' ? null : event.target.value);
          }}
        >
          <option value="">{t('sheets.none')}</option>
          {current !== '' && !target ? (
            <option value={current}>{t('sheets.missingRef')}</option>
          ) : null}
          {byCategory.map(({ category, items }) => (
            <optgroup key={category.id} label={category.name}>
              {items.map((entity) => (
                <option key={entity.id} value={entity.id}>
                  {entity.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {target ? <EntityLink entity={target} categories={context.categories} /> : null}
      </div>
    </FieldRow>
  );
}

/** Link para a ficha de outra entidade, na tela certa (Personagens ou Mundo). */
export function EntityLink({
  entity,
  categories,
}: {
  entity: EntitySummary;
  categories: Category[];
}) {
  const { t } = useTranslation();
  const category = categories.find((candidate) => candidate.id === entity.categoryId);
  const label = t('sheets.open', { name: entity.name });
  const className =
    'inline-flex items-center rounded-sm p-1 text-muted-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring';
  if (category?.group === 'characters') {
    return (
      <Link
        from="/projects/$projectId"
        to="./characters"
        search={{ entity: entity.id }}
        aria-label={label}
        title={label}
        className={className}
      >
        <ArrowUpRight aria-hidden="true" className="size-4" />
      </Link>
    );
  }
  return (
    <Link
      from="/projects/$projectId"
      to="./world"
      search={{ category: entity.categoryId, entity: entity.id }}
      aria-label={label}
      title={label}
      className={className}
    >
      <ArrowUpRight aria-hidden="true" className="size-4" />
    </Link>
  );
}

function LongTextField({ field, value, commit }: FieldProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const { error, run } = useCommitter(commit);
  const text = value === null ? '' : plainText(value);

  return (
    <FieldRow label={field.label} error={error}>
      {editing ? (
        <LongTextEditor
          label={field.label}
          content={value === null ? undefined : value}
          onDone={(content) => {
            setEditing(false);
            if (content === undefined) return;
            void run(isEmptyDocument(content) ? null : content);
          }}
        />
      ) : (
        <button
          type="button"
          aria-label={t('sheets.longTextEdit', { label: field.label })}
          className={cn(
            quietControl,
            'block min-h-8 cursor-text text-left font-serif leading-relaxed whitespace-pre-line',
            text === '' && 'font-sans text-muted-foreground/70',
          )}
          onClick={() => {
            setEditing(true);
          }}
        >
          {text === '' ? '—' : text}
        </button>
      )}
    </FieldRow>
  );
}

/**
 * Editor de um campo de texto longo. Só um fica aberto por vez, e só
 * enquanto se escreve: uma ficha com dezenas de campos abre rápido.
 */
function LongTextEditor({
  label,
  content,
  onDone,
}: {
  label: string;
  content: JSONContent | undefined;
  /** `undefined` quando nada mudou. */
  onDone: (content: JSONContent | undefined) => void;
}) {
  const { t } = useTranslation();
  const [changed, setChanged] = useState(false);
  const editor = useEditor({
    extensions: fieldExtensions(t('sheets.longTextPlaceholder')),
    content: content ?? '',
    autofocus: 'end',
    editorProps: {
      attributes: {
        'aria-label': label,
        'aria-multiline': 'true',
        role: 'textbox',
        class: 'enredo-field-prose',
      },
    },
    onUpdate: () => {
      setChanged(true);
    },
  });
  const finish = () => {
    onDone(changed ? editor.getJSON() : undefined);
  };
  return (
    <div
      className="-mx-2 rounded-sm border border-ring/70 bg-background px-2 py-1"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) finish();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') finish();
      }}
    >
      <EditorContent editor={editor} />
      <div className="flex justify-end pt-1">
        <Button variant="ghost" size="sm" onClick={finish}>
          {t('sheets.longTextDone')}
        </Button>
      </div>
    </div>
  );
}

function ImageField({ field }: FieldProps) {
  const { t } = useTranslation();
  return (
    <FieldRow label={field.label}>
      <p className="py-1 text-[0.8125rem] text-muted-foreground">{t('sheets.imagePending')}</p>
    </FieldRow>
  );
}

export interface SheetContext {
  selfId: string;
  entities: EntitySummary[];
  categories: Category[];
}

interface FieldProps {
  field: TemplateField;
  value: unknown;
  commit: Commit;
  context: SheetContext;
}

/** O controle certo para o tipo do campo. */
export function SheetField(props: FieldProps) {
  switch (props.field.fieldType) {
    case 'shortText':
      return <ShortTextField {...props} />;
    case 'longText':
      return <LongTextField {...props} />;
    case 'number':
      return <NumberField {...props} />;
    case 'boolean':
      return <BooleanField {...props} />;
    case 'date':
      return <DateField {...props} />;
    case 'choice':
      return <ChoiceField {...props} />;
    case 'multiChoice':
      return <MultiChoiceField {...props} />;
    case 'textList':
      return <TextListField {...props} />;
    case 'entityRef':
      return <EntityRefField {...props} />;
    case 'image':
      return <ImageField {...props} />;
  }
}
