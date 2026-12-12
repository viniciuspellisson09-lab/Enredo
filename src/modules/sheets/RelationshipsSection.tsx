import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import {
  commands,
  type Category,
  type EntityRelationship,
  type EntitySheet,
  type EntitySummary,
  type PointDetails,
  type RelationshipAnchor,
  type RelationshipPoint,
  type RelationshipType,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Input, Select } from '@/shared/ui/field';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { quietControl, quietSelect } from './controls';
import {
  phraseOf,
  useEntityRelationships,
  useRelationshipAnchors,
  useRelationshipMutation,
  useRelationshipTypes,
} from './relationship-queries';

const INTENSITIES = [1, 2, 3, 4, 5] as const;

function intensityFrom(text: string): number | null {
  const value = Number(text);
  return Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}

/** Cinco marcas, as cheias contando a intensidade. */
function IntensityMarks({ value }: { value: number | null }) {
  const { t } = useTranslation();
  if (value === null) return null;
  return (
    <span
      role="img"
      aria-label={t('relationships.intensityValue', { value })}
      className="inline-flex shrink-0 gap-0.5"
    >
      {INTENSITIES.map((step) => (
        <span
          key={step}
          aria-hidden="true"
          className={cn('h-2.5 w-1 rounded-[1px]', step <= value ? 'bg-primary' : 'bg-border')}
        />
      ))}
    </span>
  );
}

function IntensitySelect({
  value,
  label,
  onChange,
  className,
}: {
  value: number | null;
  label: string;
  onChange: (value: number | null) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <select
      aria-label={label}
      className={cn(quietSelect, className)}
      value={value === null ? '' : String(value)}
      onChange={(event) => {
        onChange(intensityFrom(event.target.value));
      }}
    >
      <option value="">{t('relationships.intensityNone')}</option>
      {INTENSITIES.map((step) => (
        <option key={step} value={step}>
          {t('relationships.intensityValue', { value: step })}
        </option>
      ))}
    </select>
  );
}

/** Texto que grava ao sair do campo; Esc desfaz. */
function CommitText({
  value,
  label,
  multiline = false,
  rows = 2,
  placeholder,
  className,
  onCommit,
}: {
  value: string;
  label: string;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  className?: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  const shared = {
    'aria-label': label,
    placeholder,
    value: draft,
    onBlur: commit,
  };
  if (multiline) {
    return (
      <textarea
        {...shared}
        rows={rows}
        className={cn(quietControl, 'resize-y leading-relaxed', className)}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setDraft(value);
        }}
      />
    );
  }
  return (
    <input
      {...shared}
      className={cn(quietControl, className)}
      onChange={(event) => {
        setDraft(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setDraft(value);
      }}
    />
  );
}

/** Link para a ficha do outro lado, em Personagens ou no Mundo. */
function OtherLink({
  relationship,
  categories,
}: {
  relationship: EntityRelationship;
  categories: Category[];
}) {
  const { t } = useTranslation();
  const { other } = relationship;
  const category = categories.find((candidate) => candidate.id === other.categoryId);
  const className =
    'rounded-sm font-serif text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring';
  const label = t('relationships.open', { name: other.name });
  if (category?.group === 'characters') {
    return (
      <Link
        from="/projects/$projectId"
        to="./characters"
        search={{ entity: other.id }}
        title={label}
        className={className}
      >
        {other.name}
      </Link>
    );
  }
  return (
    <Link
      from="/projects/$projectId"
      to="./world"
      search={{ category: other.categoryId, entity: other.id }}
      title={label}
      className={className}
    >
      {other.name}
    </Link>
  );
}

function anchorValue(anchor: RelationshipAnchor | null): string {
  return anchor === null ? '' : `${anchor.kind}:${anchor.id}`;
}

function useAnchorText() {
  const { t } = useTranslation();
  return (anchor: RelationshipAnchor) => {
    const title = anchor.label || t('relationships.untitled');
    if (anchor.kind === 'event') return title;
    const kind =
      anchor.nodeKind === 'scene' ? t('relationships.scene') : t('relationships.chapter');
    return `${kind}: ${title}`;
  };
}

function PointRow({
  point,
  index,
  total,
  anchors,
  onSave,
  onMove,
  onRemove,
}: {
  point: RelationshipPoint;
  index: number;
  total: number;
  anchors: RelationshipAnchor[];
  onSave: (details: PointDetails) => void;
  onMove: (index: number) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const anchorText = useAnchorText();
  const number = index + 1;
  const details: PointDetails = {
    eventId: point.anchor?.kind === 'event' ? point.anchor.id : null,
    nodeId: point.anchor?.kind === 'node' ? point.anchor.id : null,
    state: point.state,
    intensity: point.intensity,
    note: point.note,
  };
  // O marco atual continua na lista mesmo se saiu das opções (por exemplo, na lixeira).
  const options =
    point.anchor && !anchors.some((anchor) => anchorValue(anchor) === anchorValue(point.anchor))
      ? [...anchors, point.anchor]
      : anchors;
  const groups = options.reduce<{ group: string; items: RelationshipAnchor[] }[]>(
    (result, anchor) => {
      const last = result.at(-1);
      if (last?.group === anchor.group) last.items.push(anchor);
      else result.push({ group: anchor.group, items: [anchor] });
      return result;
    },
    [],
  );

  return (
    <li
      aria-label={t('relationships.pointLabel', { index: number })}
      className="grid grid-cols-[1.5rem_1fr_auto] gap-x-2 border-b border-border/70 py-2 last:border-b-0"
    >
      <span className="pt-1 text-[0.75rem] text-muted-foreground tabular-nums">{number}.</span>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.9fr)] gap-x-3">
          <select
            aria-label={t('relationships.anchor', { index: number })}
            className={cn(quietSelect, 'mx-0 text-[0.8125rem]')}
            value={anchorValue(point.anchor)}
            onChange={(event) => {
              const [kind, ...rest] = event.target.value.split(':');
              const id = rest.join(':');
              onSave({
                ...details,
                eventId: kind === 'event' ? id : null,
                nodeId: kind === 'node' ? id : null,
              });
            }}
          >
            <option value="">{t('relationships.anchorNone')}</option>
            {groups.map(({ group, items }) => (
              <optgroup key={group} label={group}>
                {items.map((anchor) => (
                  <option key={anchorValue(anchor)} value={anchorValue(anchor)}>
                    {anchorText(anchor)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <CommitText
            key={`state:${point.state}`}
            value={point.state}
            label={t('relationships.pointState', { index: number })}
            placeholder={t('relationships.pointStatePlaceholder')}
            className="mx-0 text-[0.8125rem]"
            onCommit={(state) => {
              onSave({ ...details, state });
            }}
          />
          <IntensitySelect
            value={point.intensity}
            label={t('relationships.pointIntensity', { index: number })}
            className="mx-0 text-[0.8125rem]"
            onChange={(intensity) => {
              onSave({ ...details, intensity });
            }}
          />
        </div>
        <CommitText
          key={`note:${point.note}`}
          value={point.note}
          label={t('relationships.pointNote', { index: number })}
          placeholder={t('relationships.pointNotePlaceholder')}
          multiline
          rows={1}
          className="mx-0 text-[0.8125rem]"
          onCommit={(note) => {
            onSave({ ...details, note });
          }}
        />
      </div>
      <div className="flex items-start gap-0.5 pt-0.5">
        <Button
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground"
          aria-label={t('relationships.pointUp', { index: number })}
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
          aria-label={t('relationships.pointDown', { index: number })}
          disabled={index === total - 1}
          onClick={() => {
            onMove(index + 1);
          }}
        >
          <ChevronDown aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground"
          aria-label={t('relationships.pointRemove', { index: number })}
          onClick={onRemove}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

/** Detalhes de uma relação aberta: estado, intensidade, textos e evolução. */
function RelationshipDetailsPanel({
  id,
  relationship,
  projectId,
  entityId,
}: {
  id: string;
  relationship: EntityRelationship;
  projectId: string;
  entityId: string;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const anchors = useRelationshipAnchors(projectId, true);
  const save = useRelationshipMutation(
    projectId,
    entityId,
    (patch: Partial<Pick<EntityRelationship, 'description' | 'history' | 'intensity' | 'state'>>) =>
      commands.relationshipUpdate(projectId, entityId, relationship.id, {
        description: relationship.description,
        history: relationship.history,
        intensity: relationship.intensity,
        state: relationship.state,
        ...patch,
      }),
  );
  const addPoint = useRelationshipMutation(projectId, entityId, () =>
    commands.relationshipPointAdd(projectId, entityId, relationship.id, {
      eventId: null,
      nodeId: null,
      state: '',
      intensity: null,
      note: '',
    }),
  );
  const savePoint = useRelationshipMutation(
    projectId,
    entityId,
    ({ pointId, details }: { pointId: string; details: PointDetails }) =>
      commands.relationshipPointUpdate(projectId, entityId, pointId, details),
  );
  const movePoint = useRelationshipMutation(
    projectId,
    entityId,
    ({ pointId, index }: { pointId: string; index: number }) =>
      commands.relationshipPointMove(projectId, entityId, pointId, index),
  );
  const removePoint = useRelationshipMutation(projectId, entityId, (pointId: string) =>
    commands.relationshipPointRemove(projectId, entityId, pointId),
  );
  const remove = useRelationshipMutation(projectId, entityId, () =>
    commands.relationshipDelete(projectId, entityId, relationship.id),
  );
  const error =
    save.error ?? addPoint.error ?? savePoint.error ?? movePoint.error ?? removePoint.error;
  const row = 'grid grid-cols-[minmax(8rem,11rem)_1fr] items-baseline gap-x-6 py-1.5';
  const label = 'text-[0.8125rem] text-muted-foreground';

  return (
    <div id={id} className="flex flex-col gap-3 pt-1 pb-4 pl-4">
      <div className="border-l-2 border-border pl-4">
        <div className={row}>
          <span className={label}>{t('relationships.state')}</span>
          <CommitText
            key={`state:${relationship.state}`}
            value={relationship.state}
            label={t('relationships.state')}
            placeholder={t('relationships.statePlaceholder')}
            onCommit={(state) => {
              save.mutate({ state });
            }}
          />
        </div>
        <div className={row}>
          <span className={label}>{t('relationships.intensity')}</span>
          <IntensitySelect
            value={relationship.intensity}
            label={t('relationships.intensity')}
            onChange={(intensity) => {
              save.mutate({ intensity });
            }}
          />
        </div>
        <div className={row}>
          <span className={label}>{t('relationships.description')}</span>
          <CommitText
            key={`description:${relationship.description}`}
            value={relationship.description}
            label={t('relationships.description')}
            multiline
            onCommit={(description) => {
              save.mutate({ description });
            }}
          />
        </div>
        <div className={row}>
          <span className={label}>{t('relationships.history')}</span>
          <CommitText
            key={`history:${relationship.history}`}
            value={relationship.history}
            label={t('relationships.history')}
            multiline
            rows={4}
            onCommit={(history) => {
              save.mutate({ history });
            }}
          />
        </div>

        <div className="mt-3 flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 border-b border-border pb-1">
            <h4 className="text-[0.8125rem] font-medium text-foreground">
              {t('relationships.evolution')}
            </h4>
            <Button
              variant="ghost"
              size="sm"
              disabled={addPoint.isPending}
              onClick={() => {
                addPoint.mutate(undefined);
              }}
            >
              <Plus aria-hidden="true" />
              {t('relationships.addPoint')}
            </Button>
          </div>
          {relationship.points.length === 0 ? (
            <p className="py-1 text-[0.8125rem] text-muted-foreground">
              {t('relationships.evolutionEmpty')} {t('relationships.evolutionHint')}
            </p>
          ) : (
            <ol aria-label={t('relationships.evolution')}>
              {relationship.points.map((point, index) => (
                <PointRow
                  key={point.id}
                  point={point}
                  index={index}
                  total={relationship.points.length}
                  anchors={anchors.data ?? []}
                  onSave={(details) => {
                    savePoint.mutate({ pointId: point.id, details });
                  }}
                  onMove={(target) => {
                    movePoint.mutate({ pointId: point.id, index: target });
                  }}
                  onRemove={() => {
                    removePoint.mutate(point.id);
                  }}
                />
              ))}
            </ol>
          )}
        </div>
        {error ? <ErrorState error={error} title={t('relationships.saveError')} /> : null}
        <div className="mt-2">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => {
              remove.reset();
              setConfirming(true);
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('relationships.delete')}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        title={t('relationships.deleteTitle', { name: relationship.other.name })}
        description={t('relationships.deleteDescription')}
        confirmLabel={t('relationships.delete')}
        pendingLabel={t('relationships.deleting')}
        errorTitle={t('relationships.saveError')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          remove.mutate(undefined, {
            onSuccess: () => {
              setConfirming(false);
            },
          });
        }}
        onClose={() => {
          setConfirming(false);
        }}
      />
    </div>
  );
}

function RelationshipRow({
  relationship,
  type,
  categories,
  projectId,
  entityId,
}: {
  relationship: EntityRelationship;
  type: RelationshipType | undefined;
  categories: Category[];
  projectId: string;
  entityId: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = `relacao-${relationship.id}`;
  return (
    <li className="border-b border-border/70 last:border-b-0">
      <div className="flex items-baseline gap-3 py-2">
        <p className="min-w-0 flex-1 break-words">
          <span className="text-muted-foreground">{phraseOf(type, relationship.direction)}</span>{' '}
          <OtherLink relationship={relationship} categories={categories} />
        </p>
        {relationship.state ? (
          <span className="max-w-[12rem] truncate text-[0.8125rem] text-muted-foreground italic">
            {relationship.state}
          </span>
        ) : null}
        <IntensityMarks value={relationship.intensity} />
        <Button
          variant="ghost"
          size="icon"
          className="size-7 self-center text-muted-foreground"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={t('relationships.details', { name: relationship.other.name })}
          onClick={() => {
            setOpen((value) => !value);
          }}
        >
          <ChevronDown aria-hidden="true" className={cn(open && 'rotate-180')} />
        </Button>
      </div>
      {open ? (
        <RelationshipDetailsPanel
          id={panelId}
          relationship={relationship}
          projectId={projectId}
          entityId={entityId}
        />
      ) : null}
    </li>
  );
}

function NewRelationshipForm({
  sheet,
  projectId,
  types,
  categories,
  entities,
  onDone,
}: {
  sheet: EntitySheet;
  projectId: string;
  types: RelationshipType[];
  categories: Category[];
  entities: EntitySummary[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const kinds = types
    .filter((type) => !type.hidden)
    .flatMap((type) => [
      { value: `${type.id}|outgoing`, type, phrase: type.forwardLabel },
      ...(type.reverseLabel === null
        ? []
        : [{ value: `${type.id}|incoming`, type, phrase: type.reverseLabel }]),
    ]);
  const others = entities.filter((entity) => entity.id !== sheet.id);
  const groups = categories
    .map((category) => ({
      category,
      items: others.filter((entity) => entity.categoryId === category.id),
    }))
    .filter((group) => group.items.length > 0);
  const [kind, setKind] = useState(kinds[0]?.value ?? '');
  const [otherId, setOtherId] = useState('');
  const [state, setState] = useState('');
  const [intensity, setIntensity] = useState<number | null>(null);
  const create = useRelationshipMutation(
    projectId,
    sheet.id,
    ({ typeId, outgoing }: { typeId: string; outgoing: boolean }) =>
      commands.relationshipCreate(projectId, sheet.id, {
        typeId,
        sourceId: outgoing ? sheet.id : otherId,
        targetId: outgoing ? otherId : sheet.id,
        state,
        intensity,
      }),
  );
  const chosen = kinds.find((candidate) => candidate.value === kind);
  const other = others.find((entity) => entity.id === otherId);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!chosen || !other || create.isPending) return;
    create.mutate(
      { typeId: chosen.type.id, outgoing: kind.endsWith('|outgoing') },
      { onSuccess: onDone },
    );
  };

  if (others.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t('relationships.noOthers')}</p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t('states.cancel')}</Button>
          </DialogClose>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label={t('relationships.kind')}>
        {(control) => (
          <Select
            {...control}
            name="kind"
            value={kind}
            autoFocus
            onChange={(event) => {
              setKind(event.target.value);
            }}
          >
            {kinds.map((candidate) => (
              <option key={candidate.value} value={candidate.value}>
                {t('relationships.kindOption', {
                  type: candidate.type.name,
                  phrase: candidate.phrase,
                })}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('relationships.other')}>
        {(control) => (
          <Select
            {...control}
            name="other"
            value={otherId}
            onChange={(event) => {
              setOtherId(event.target.value);
            }}
          >
            <option value="" disabled>
              {t('relationships.otherPlaceholder')}
            </option>
            {groups.map(({ category, items }) => (
              <optgroup key={category.id} label={category.name}>
                {items.map((entity) => (
                  <option key={entity.id} value={entity.id}>
                    {entity.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Field label={t('relationships.state')} optionalLabel={t('states.optional')}>
          {(control) => (
            <Input
              {...control}
              name="state"
              value={state}
              placeholder={t('relationships.statePlaceholder')}
              onChange={(event) => {
                setState(event.target.value);
              }}
            />
          )}
        </Field>
        <Field label={t('relationships.intensity')} optionalLabel={t('states.optional')}>
          {(control) => (
            <Select
              {...control}
              name="intensity"
              value={intensity === null ? '' : String(intensity)}
              onChange={(event) => {
                setIntensity(intensityFrom(event.target.value));
              }}
            >
              <option value="">{t('relationships.intensityNone')}</option>
              {INTENSITIES.map((step) => (
                <option key={step} value={step}>
                  {step}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {chosen && other ? (
        <p aria-live="polite" className="border-l-2 border-primary/60 pl-3 font-serif">
          {sheet.name} {chosen.phrase} {other.name}.
        </p>
      ) : null}
      {create.error ? (
        <ErrorState error={create.error} title={t('relationships.saveError')} />
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={!chosen || !other || create.isPending}>
          {create.isPending ? t('relationships.creating') : t('relationships.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Relações da ficha nos dois sentidos, cada uma lida a partir desta ficha
 * ("aprende com Inês"), com filtro por tipo e detalhes que abrem no lugar.
 */
export function RelationshipsSection({
  sheet,
  projectId,
  categories,
  entities,
}: {
  sheet: EntitySheet;
  projectId: string;
  categories: Category[];
  entities: EntitySummary[];
}) {
  const { t } = useTranslation();
  const types = useRelationshipTypes(projectId);
  const list = useEntityRelationships(projectId, sheet.id);
  const [filter, setFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const headingId = `relacoes-${sheet.id}`;
  const relationships = list.data ?? [];
  const typeOf = (id: string) => types.data?.find((type) => type.id === id);
  const usedTypes = (types.data ?? []).filter((type) =>
    relationships.some((relationship) => relationship.typeId === type.id),
  );
  const activeFilter = usedTypes.some((type) => type.id === filter) ? filter : '';
  const shown = relationships.filter(
    (relationship) => activeFilter === '' || relationship.typeId === activeFilter,
  );

  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <div className="flex items-center justify-between gap-4 border-b border-foreground/80 pb-1.5">
        <h3
          id={headingId}
          className="text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
        >
          {t('relationships.title')}
          {relationships.length > 0 ? (
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">
              {relationships.length}
            </span>
          ) : null}
        </h3>
        <div className="flex items-center gap-2">
          {usedTypes.length > 1 ? (
            <select
              aria-label={t('relationships.filterLabel')}
              className={cn(quietSelect, 'mx-0 w-auto py-0.5 text-[0.75rem]')}
              value={activeFilter}
              onChange={(event) => {
                setFilter(event.target.value);
              }}
            >
              <option value="">{t('relationships.filterAll')}</option>
              {usedTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          ) : null}
          {relationships.length > 0 ? (
            <Link
              to="/projects/$projectId/world/map"
              params={{ projectId }}
              search={{ center: sheet.id }}
              className="rounded-sm text-[0.75rem] text-muted-foreground underline decoration-border underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('relationshipMap.openFromSheet')}
            </Link>
          ) : null}
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-sm text-[0.75rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              setCreating(true);
            }}
          >
            <Plus aria-hidden="true" className="size-3.5" />
            {t('relationships.new')}
          </button>
        </div>
      </div>
      {list.isError || types.isError ? (
        <div className="pt-3">
          <ErrorState
            error={list.error ?? types.error}
            title={t('relationships.loadError')}
            onRetry={() => {
              void list.refetch();
              void types.refetch();
            }}
          />
        </div>
      ) : !list.data || !types.data ? (
        <LoadingState className="py-3" label={t('sheets.loading')} />
      ) : relationships.length === 0 ? (
        <p className="py-3 text-[0.8125rem] text-muted-foreground">
          {t('relationships.empty')} {t('relationships.emptyHint')}
        </p>
      ) : shown.length === 0 ? (
        <p className="py-3 text-[0.8125rem] text-muted-foreground">
          {t('relationships.noMatches')}
        </p>
      ) : (
        <ul aria-label={t('relationships.listLabel', { name: sheet.name })}>
          {shown.map((relationship) => (
            <RelationshipRow
              key={relationship.id}
              relationship={relationship}
              type={typeOf(relationship.typeId)}
              categories={categories}
              projectId={projectId}
              entityId={sheet.id}
            />
          ))}
        </ul>
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        {creating && types.data ? (
          <DialogContent
            title={t('relationships.createTitle')}
            description={t('relationships.createDescription', { name: sheet.name })}
          >
            <NewRelationshipForm
              sheet={sheet}
              projectId={projectId}
              types={types.data}
              categories={categories}
              entities={entities}
              onDone={() => {
                setCreating(false);
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </section>
  );
}
