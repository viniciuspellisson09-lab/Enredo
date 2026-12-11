import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FieldRow } from '@/modules/sheets/SheetField';
import {
  AppError,
  commands,
  queryKeys,
  type Calendar,
  type Category,
  type DateParts,
  type EntitySheet,
  type EntitySummary,
  type RelatedEntity,
  type RelationshipAnchor,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { quietControl, quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { DateInput } from './DateInput';
import { useEventDetails, useEventMutation } from './queries';

/** Cabeça de seção da ficha: versal sobre fio, como as outras seções. */
function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h3
      id={id}
      className="border-b border-foreground/80 pb-1.5 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
    >
      {children}
    </h3>
  );
}

const linkClass =
  'rounded-sm font-serif text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring';

/** Link para uma ficha, em Personagens ou no Mundo. */
export function EntityLink({
  entity,
  categories,
}: {
  entity: RelatedEntity;
  categories: Category[];
}) {
  const category = categories.find((candidate) => candidate.id === entity.categoryId);
  if (category?.group === 'characters') {
    return (
      <Link
        from="/projects/$projectId"
        to="./characters"
        search={{ entity: entity.id }}
        className={linkClass}
      >
        {entity.name}
      </Link>
    );
  }
  return (
    <Link
      from="/projects/$projectId"
      to="./world"
      search={{ category: entity.categoryId, entity: entity.id }}
      className={linkClass}
    >
      {entity.name}
    </Link>
  );
}

function RoleInput({
  value,
  label,
  onCommit,
}: {
  value: string;
  label: string;
  onCommit: (role: string) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  return (
    <input
      aria-label={label}
      placeholder={t('events.rolePlaceholder')}
      className={cn(quietControl, 'mx-0 text-[0.8125rem]')}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
      }}
      onBlur={() => {
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setDraft(value);
      }}
    />
  );
}

function nodeText(
  anchor: RelationshipAnchor,
  words: { scene: string; chapter: string; untitled: string },
): string {
  const kind = anchor.nodeKind === 'scene' ? words.scene : words.chapter;
  return `${kind}: ${anchor.label || words.untitled}`;
}

/**
 * O que a ficha de um acontecimento tem a mais: quando aconteceu, quem e o
 * que participou, e em que capítulos e cenas aparece.
 */
export function EventSection({
  sheet,
  projectId,
  categories,
  entities,
  calendars,
}: {
  sheet: EntitySheet;
  projectId: string;
  categories: Category[];
  entities: EntitySummary[];
  calendars: Calendar[];
}) {
  const { t } = useTranslation();
  const details = useEventDetails(projectId, sheet.id, true);
  const anchors = useQuery({
    queryKey: queryKeys.relationshipAnchors(projectId),
    queryFn: () => commands.relationshipAnchors(projectId),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const [dateError, setDateError] = useState<string | null>(null);
  const words = {
    scene: t('relationships.scene'),
    chapter: t('relationships.chapter'),
    untitled: t('relationships.untitled'),
  };
  const [newParticipant, setNewParticipant] = useState('');
  const [newNode, setNewNode] = useState('');
  const setDates = useEventMutation(
    projectId,
    sheet.id,
    (dates: { start: DateParts | null; end: DateParts | null }) =>
      commands.eventSetDates(projectId, sheet.id, dates),
  );
  const addParticipant = useEventMutation(projectId, sheet.id, (id: string) =>
    commands.eventParticipantAdd(projectId, sheet.id, id, ''),
  );
  const updateRole = useEventMutation(
    projectId,
    sheet.id,
    ({ id, role }: { id: string; role: string }) =>
      commands.eventParticipantUpdate(projectId, sheet.id, id, role),
  );
  const removeParticipant = useEventMutation(projectId, sheet.id, (id: string) =>
    commands.eventParticipantRemove(projectId, sheet.id, id),
  );
  const link = useEventMutation(projectId, sheet.id, (id: string) =>
    commands.eventNodeLink(projectId, sheet.id, id),
  );
  const unlink = useEventMutation(projectId, sheet.id, (id: string) =>
    commands.eventNodeUnlink(projectId, sheet.id, id),
  );
  const listError =
    addParticipant.error ??
    updateRole.error ??
    removeParticipant.error ??
    link.error ??
    unlink.error;

  if (details.isError) {
    return (
      <ErrorState
        error={details.error}
        title={t('events.loadError')}
        onRetry={() => {
          void details.refetch();
        }}
      />
    );
  }
  if (!details.data) return <LoadingState label={t('sheets.loading')} />;
  const event = details.data;
  const saveDates = (start: DateParts | null, end: DateParts | null) => {
    setDateError(null);
    setDates.mutate(
      { start, end: start === null ? null : end },
      {
        onError: (cause) => {
          const code = cause instanceof AppError ? cause.code : 'INTERNAL';
          setDateError(`${t('sheets.saveError')}: ${t(`errors.${code}`)}`);
        },
      },
    );
  };
  const taken = new Set([sheet.id, ...event.participants.map((p) => p.entity.id)]);
  const candidates = categories
    .map((category) => ({
      category,
      items: entities.filter(
        (entity) => entity.categoryId === category.id && !taken.has(entity.id),
      ),
    }))
    .filter((group) => group.items.length > 0);
  const linked = new Set(event.nodes.map((node) => node.id));
  const nodeOptions = (anchors.data ?? []).filter(
    (anchor) => anchor.kind === 'node' && !linked.has(anchor.id),
  );
  const books = nodeOptions.reduce<{ group: string; items: RelationshipAnchor[] }[]>(
    (result, anchor) => {
      const last = result.at(-1);
      if (last?.group === anchor.group) last.items.push(anchor);
      else result.push({ group: anchor.group, items: [anchor] });
      return result;
    },
    [],
  );
  const invalidDate = () => {
    setDateError(t('sheets.invalidDate'));
  };

  return (
    <>
      <section aria-labelledby={`quando-${sheet.id}`} className="flex flex-col">
        <Heading id={`quando-${sheet.id}`}>{t('events.when')}</Heading>
        <FieldRow label={t('events.start')} error={null}>
          <DateInput
            key={`start:${JSON.stringify(event.start)}`}
            label={t('events.start')}
            value={event.start}
            calendars={calendars}
            invalid={Boolean(dateError)}
            onInvalid={invalidDate}
            onCommit={(start) => {
              saveDates(start, event.end);
            }}
          />
        </FieldRow>
        <FieldRow label={t('events.end')} error={null}>
          {event.start ? (
            <DateInput
              key={`end:${JSON.stringify(event.end)}`}
              label={t('events.end')}
              value={event.end}
              calendars={calendars}
              invalid={Boolean(dateError)}
              onInvalid={invalidDate}
              onCommit={(end) => {
                saveDates(event.start, end);
              }}
            />
          ) : (
            <p className="py-1 text-[0.8125rem] text-muted-foreground">
              {t('events.endNeedsStart')}
            </p>
          )}
        </FieldRow>
        {dateError ? (
          <p role="alert" className="pt-2 text-[0.8125rem] text-destructive">
            {dateError}
          </p>
        ) : null}
        <p className="pt-2 text-[0.8125rem] text-muted-foreground">
          {event.start ? null : `${t('events.undatedHint')} `}
          <Link
            from="/projects/$projectId"
            to="./timeline"
            className="rounded-sm text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('events.openTimeline')}
          </Link>
        </p>
      </section>

      <section aria-labelledby={`participantes-${sheet.id}`} className="flex flex-col">
        <Heading id={`participantes-${sheet.id}`}>{t('events.participants')}</Heading>
        {event.participants.length === 0 ? (
          <p className="py-3 text-[0.8125rem] text-muted-foreground">
            {t('events.noParticipants')}
          </p>
        ) : (
          <ul aria-label={t('events.participantsOf', { name: sheet.name })}>
            {event.participants.map((participant) => (
              <li
                key={participant.entity.id}
                className="grid grid-cols-[minmax(8rem,11rem)_1fr_auto] items-baseline gap-x-6 border-b border-border/70 py-1.5"
              >
                <EntityLink entity={participant.entity} categories={categories} />
                <RoleInput
                  key={`role:${participant.role}`}
                  value={participant.role}
                  label={t('events.roleOf', { name: participant.entity.name })}
                  onCommit={(role) => {
                    updateRole.mutate({ id: participant.entity.id, role });
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 self-center text-muted-foreground"
                  aria-label={t('events.removeParticipant', { name: participant.entity.name })}
                  onClick={() => {
                    removeParticipant.mutate(participant.entity.id);
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {candidates.length > 0 ? (
          <form
            className="flex items-center gap-2 pt-2"
            onSubmit={(formEvent) => {
              formEvent.preventDefault();
              if (!newParticipant) return;
              addParticipant.mutate(newParticipant, {
                onSuccess: () => {
                  setNewParticipant('');
                },
              });
            }}
          >
            <select
              aria-label={t('events.newParticipant')}
              className={cn(quietSelect, 'mx-0 max-w-[18rem] text-[0.8125rem]')}
              value={newParticipant}
              onChange={(changeEvent) => {
                setNewParticipant(changeEvent.target.value);
              }}
            >
              <option value="">{t('events.chooseParticipant')}</option>
              {candidates.map(({ category, items }) => (
                <optgroup key={category.id} label={category.name}>
                  {items.map((entity) => (
                    <option key={entity.id} value={entity.id}>
                      {entity.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              disabled={!newParticipant || addParticipant.isPending}
            >
              <Plus aria-hidden="true" />
              {t('events.addParticipant')}
            </Button>
          </form>
        ) : null}
      </section>

      <section aria-labelledby={`manuscrito-${sheet.id}`} className="flex flex-col">
        <Heading id={`manuscrito-${sheet.id}`}>{t('events.inManuscript')}</Heading>
        {event.nodes.length === 0 ? (
          <p className="py-3 text-[0.8125rem] text-muted-foreground">{t('events.noNodes')}</p>
        ) : (
          <ul aria-label={t('events.nodesOf', { name: sheet.name })}>
            {event.nodes.map((node) => (
              <li
                key={node.id}
                className="flex items-baseline gap-3 border-b border-border/70 py-1.5"
              >
                <span className="min-w-0 flex-1">{nodeText(node, words)}</span>
                <span className="text-[0.75rem] text-muted-foreground">{node.group}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 self-center text-muted-foreground"
                  aria-label={t('events.unlinkNode', { name: nodeText(node, words) })}
                  onClick={() => {
                    unlink.mutate(node.id);
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {nodeOptions.length > 0 ? (
          <form
            className="flex items-center gap-2 pt-2"
            onSubmit={(formEvent) => {
              formEvent.preventDefault();
              if (!newNode) return;
              link.mutate(newNode, {
                onSuccess: () => {
                  setNewNode('');
                },
              });
            }}
          >
            <select
              aria-label={t('events.newNode')}
              className={cn(quietSelect, 'mx-0 max-w-[22rem] text-[0.8125rem]')}
              value={newNode}
              onChange={(changeEvent) => {
                setNewNode(changeEvent.target.value);
              }}
            >
              <option value="">{t('events.chooseNode')}</option>
              {books.map(({ group, items }) => (
                <optgroup key={group} label={group}>
                  {items.map((anchor) => (
                    <option key={anchor.id} value={anchor.id}>
                      {nodeText(anchor, words)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <Button type="submit" variant="ghost" size="sm" disabled={!newNode || link.isPending}>
              <Plus aria-hidden="true" />
              {t('events.linkNode')}
            </Button>
          </form>
        ) : null}
        {listError ? <ErrorState error={listError} title={t('sheets.saveError')} /> : null}
      </section>
    </>
  );
}
