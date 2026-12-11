import { useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { ChevronDown, ChevronUp, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { memo, useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { NameDialog } from '@/modules/sheets/NameDialog';
import { useCategories, useCreateEntity } from '@/modules/sheets/queries';
import {
  commands,
  type Calendar,
  type Category,
  type DateParts,
  type Period,
  type RelatedEntity,
  type Timeline,
  type TimelineEvent,
  type TimelineWarning,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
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
import { Field, Input, Textarea } from '@/shared/ui/field';
import { PageSection } from '@/shared/ui/page';
import { quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { DateInput } from './DateInput';
import { formatDate } from './dates';
import { EntityLink } from './EventSection';
import { useCalendars, useTimeline, useTimelineMutation } from './queries';

/** Acontecimentos com o mesmo começo, juntos. */
function bySlot(events: TimelineEvent[]): TimelineEvent[][] {
  return events.reduce<TimelineEvent[][]>((groups, event) => {
    const last = groups.at(-1);
    if (last?.[0]?.slot === event.slot) last.push(event);
    else groups.push([event]);
    return groups;
  }, []);
}

function Toolbar({
  calendars,
  timeline,
  calendarId,
  onCalendar,
  entityFilter,
  onEntityFilter,
  periodFilter,
  onPeriodFilter,
}: {
  calendars: Calendar[];
  timeline: Timeline;
  calendarId: string;
  onCalendar: (id: string) => void;
  entityFilter: string;
  onEntityFilter: (id: string) => void;
  periodFilter: string;
  onPeriodFilter: (id: string) => void;
}) {
  const { t } = useTranslation();
  const people = new Map<string, RelatedEntity>();
  for (const event of [...timeline.events, ...timeline.undated]) {
    for (const participant of event.participants) people.set(participant.id, participant);
  }
  const sortedPeople = [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const label = 'text-[0.75rem] text-muted-foreground';
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-border py-2">
      {calendars.length > 1 ? (
        <label className="flex items-center gap-1">
          <span className={label}>{t('timeline.showIn')}</span>
          <select
            className={cn(quietSelect, 'mx-0 w-auto text-[0.8125rem]')}
            value={calendarId}
            onChange={(event) => {
              onCalendar(event.target.value);
            }}
          >
            {calendars.map((calendar) => (
              <option key={calendar.id} value={calendar.id}>
                {calendar.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <select
        aria-label={t('timeline.filterEntity')}
        className={cn(quietSelect, 'mx-0 w-auto max-w-[16rem] text-[0.8125rem]')}
        value={entityFilter}
        onChange={(event) => {
          onEntityFilter(event.target.value);
        }}
      >
        <option value="">{t('timeline.allEntities')}</option>
        {sortedPeople.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name}
          </option>
        ))}
      </select>
      {timeline.periods.length > 0 ? (
        <select
          aria-label={t('timeline.filterPeriod')}
          className={cn(quietSelect, 'mx-0 w-auto max-w-[16rem] text-[0.8125rem]')}
          value={periodFilter}
          onChange={(event) => {
            onPeriodFilter(event.target.value);
          }}
        >
          <option value="">{t('timeline.allPeriods')}</option>
          {timeline.periods.map((period) => (
            <option key={period.id} value={period.id}>
              {period.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}

const eventLinkClass =
  'rounded-sm font-serif text-foreground underline decoration-border underline-offset-4 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Link leve para a ficha do acontecimento. A cronologia pode ter milhares de
 * linhas: um `Link` do roteador em cada uma pesava na abertura da tela.
 */
function EventLink({ event, eventCategoryId }: { event: TimelineEvent; eventCategoryId: string }) {
  const router = useRouter();
  const location = {
    to: '/projects/$projectId/world',
    params: { projectId: useParams({ from: '/projects/$projectId' }).projectId },
    search: { category: eventCategoryId, entity: event.id },
  } as const;
  return (
    <a
      href={router.buildLocation(location).href}
      className={eventLinkClass}
      onClick={(click) => {
        if (click.button !== 0 || click.ctrlKey || click.metaKey || click.shiftKey) return;
        click.preventDefault();
        void router.navigate(location);
      }}
    >
      {event.name}
    </a>
  );
}

function EventEntry({
  event,
  calendars,
  eventCategoryId,
}: {
  event: TimelineEvent;
  calendars: Calendar[];
  eventCategoryId: string;
}) {
  const { t } = useTranslation();
  return (
    <article
      aria-label={event.name}
      data-event-id={event.id}
      className="flex max-w-[22rem] min-w-[12rem] flex-1 flex-col gap-0.5"
    >
      <h3 className="text-[1rem] leading-snug">
        <EventLink event={event} eventCategoryId={eventCategoryId} />
      </h3>
      {event.endShown ? (
        <p className="text-[0.75rem] text-muted-foreground">
          {t('timeline.until', { date: formatDate(event.endShown, calendars) })}
        </p>
      ) : null}
      {event.summary ? (
        <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">{event.summary}</p>
      ) : null}
      {event.participants.length > 0 ? (
        <p className="text-[0.75rem] text-foreground/80">
          {t('timeline.with', {
            names: event.participants.map((participant) => participant.name).join(', '),
          })}
        </p>
      ) : null}
    </article>
  );
}

/**
 * Momentos desenhados de saída; os demais entram logo depois do primeiro
 * quadro pintado. Com milhares de acontecimentos, a primeira tela aparece sem
 * esperar a lista inteira (no WebView2, desenhar 2.000 de uma vez passava de
 * 300 ms).
 */
const FIRST_SLOTS = 100;

function useGrowingCount(total: number): number {
  const [shown, setShown] = useState(FIRST_SLOTS);
  useEffect(() => {
    if (shown >= total) return;
    let timer = 0;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        setShown(Number.POSITIVE_INFINITY);
      }, 0);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [shown, total]);
  return Math.min(shown, total);
}

interface Slot {
  key: string;
  events: TimelineEvent[];
  /** Períodos em que algum acontecimento deste momento está. */
  periodIds: Set<string>;
  /** Períodos que começam neste momento (a primeira vez que aparecem). */
  starting: Period[];
}

function slotsOf(events: TimelineEvent[], used: Period[]): Slot[] {
  const started = new Set<string>();
  return bySlot(events).flatMap((group) => {
    const first = group[0];
    if (!first) return [];
    const periodIds = new Set(group.flatMap((event) => event.periodIds));
    const starting = used.filter((period) => periodIds.has(period.id) && !started.has(period.id));
    for (const period of starting) started.add(period.id);
    return [{ key: String(first.slot), events: group, periodIds, starting }];
  });
}

/**
 * A linha do tempo: à esquerda as faixas dos períodos, depois a data no
 * calendário escolhido, e os acontecimentos daquele momento lado a lado.
 */
function DatedList({
  events,
  periods,
  calendars,
  eventCategoryId,
}: {
  events: TimelineEvent[];
  periods: Period[];
  calendars: Calendar[];
  eventCategoryId: string;
}) {
  const { t } = useTranslation();
  const used = useMemo(
    () => periods.filter((period) => events.some((event) => event.periodIds.includes(period.id))),
    [periods, events],
  );
  const slots = useMemo(() => slotsOf(events, used), [events, used]);
  const shown = useGrowingCount(slots.length);
  return (
    <ol aria-label={t('timeline.listLabel')} className="flex flex-col">
      {slots.slice(0, shown).map((slot) => (
        <SlotRow
          key={slot.key}
          slot={slot}
          used={used}
          calendars={calendars}
          eventCategoryId={eventCategoryId}
        />
      ))}
    </ol>
  );
}

/** Um momento da linha do tempo; memorizado para os lotes seguintes não redesenharem os já mostrados. */
const SlotRow = memo(function SlotRow({
  slot,
  used,
  calendars,
  eventCategoryId,
}: {
  slot: Slot;
  used: Period[];
  calendars: Calendar[];
  eventCategoryId: string;
}) {
  const { t } = useTranslation();
  const first = slot.events[0];
  if (!first) return null;
  return (
    <li
      className="grid grid-cols-[auto_9.5rem_1fr] gap-x-5 [contain-intrinsic-size:auto_6rem] [content-visibility:auto]"
      data-slot-index={first.slot}
    >
      <div aria-hidden="true" className="flex gap-1">
        {used.map((period) => (
          <span
            key={period.id}
            title={t('timeline.periodBand', { name: period.name })}
            className={cn(
              'w-0.5',
              slot.periodIds.has(period.id) ? 'bg-primary/60' : 'bg-transparent',
            )}
          />
        ))}
      </div>
      <div className="flex flex-col items-end pt-4 pb-3 text-right">
        <p className="font-serif text-[0.9375rem] leading-snug text-foreground tabular-nums">
          {first.startShown ? formatDate(first.startShown, calendars) : ''}
        </p>
        {first.startWeekDay ? (
          <p className="text-[0.75rem] text-muted-foreground">{first.startWeekDay}</p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 border-l border-foreground/25 pt-4 pb-3 pl-5">
        {slot.starting.map((period) => (
          <p
            key={period.id}
            className="text-[0.6875rem] font-semibold tracking-[0.14em] text-primary uppercase"
          >
            {t('timeline.periodStarts', { name: period.name })}
          </p>
        ))}
        {slot.events.length > 1 ? (
          <p className="text-[0.6875rem] tracking-[0.14em] text-muted-foreground uppercase">
            {t('timeline.simultaneous')}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {slot.events.map((event, index) => (
            <div key={event.id} className={cn('flex', index > 0 && 'border-l border-border pl-6')}>
              <EventEntry event={event} calendars={calendars} eventCategoryId={eventCategoryId} />
            </div>
          ))}
        </div>
      </div>
    </li>
  );
});

function Warnings({ warnings }: { warnings: TimelineWarning[] }) {
  const { t } = useTranslation();
  if (warnings.length === 0) return null;
  const text = (warning: TimelineWarning): string => {
    const event = warning.event?.name ?? '';
    const period = warning.periodName ?? '';
    const entity = warning.entity?.name ?? '';
    const other = warning.otherEvent?.name ?? '';
    switch (warning.kind) {
      case 'endBeforeStart':
        return warning.periodId
          ? t('timeline.warning.periodEndBeforeStart', { period })
          : t('timeline.warning.endBeforeStart', { event });
      case 'outsideCalendar':
        return warning.periodId
          ? t('timeline.warning.periodOutsideCalendar', { period })
          : t('timeline.warning.outsideCalendar', { event });
      case 'twoPlacesAtOnce':
        return t('timeline.warning.twoPlacesAtOnce', { entity, event, other });
      case 'beforeBirth':
        return t('timeline.warning.beforeBirth', { entity, event });
      case 'afterDeath':
        return t('timeline.warning.afterDeath', { entity, event });
    }
  };
  return (
    <PageSection
      id="avisos"
      title={t('timeline.warnings')}
      description={t('timeline.warningsDescription')}
    >
      <ul aria-label={t('timeline.warnings')} className="flex flex-col gap-2">
        {warnings.map((warning, index) => (
          <li
            key={`${warning.kind}-${String(index)}`}
            data-warning={warning.kind}
            className="border-l-2 border-primary py-0.5 pl-3 text-[0.875rem] text-foreground"
          >
            {text(warning)}
          </li>
        ))}
      </ul>
    </PageSection>
  );
}

function Undated({
  projectId,
  events,
  categories,
  eventCategoryId,
}: {
  projectId: string;
  events: TimelineEvent[];
  categories: Category[];
  eventCategoryId: string;
}) {
  const { t } = useTranslation();
  const move = useTimelineMutation(projectId, ({ id, index }: { id: string; index: number }) =>
    commands.eventMoveUndated(projectId, id, index),
  );
  if (events.length === 0) return null;
  return (
    <PageSection
      id="sem-data"
      title={t('timeline.undated')}
      description={t('timeline.undatedDescription')}
    >
      {move.error ? <ErrorState error={move.error} title={t('timeline.actionError')} /> : null}
      <ol aria-label={t('timeline.undated')} className="-mt-4 flex flex-col">
        {events.map((event, index) => (
          <li
            key={event.id}
            data-event-id={event.id}
            className="flex items-center gap-3 border-b border-border py-1.5 pl-1"
          >
            <span className="w-6 text-right text-[0.75rem] text-muted-foreground tabular-nums">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">
              <EntityLink
                entity={{ id: event.id, name: event.name, categoryId: eventCategoryId }}
                categories={categories}
              />
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground"
              aria-label={t('timeline.moveUp', { name: event.name })}
              disabled={move.isPending || index === 0}
              onClick={() => {
                move.mutate({ id: event.id, index: index - 1 });
              }}
            >
              <ChevronUp aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground"
              aria-label={t('timeline.moveDown', { name: event.name })}
              disabled={move.isPending || index === events.length - 1}
              onClick={() => {
                move.mutate({ id: event.id, index: index + 1 });
              }}
            >
              <ChevronDown aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ol>
    </PageSection>
  );
}

interface PeriodDraft {
  name: string;
  description: string;
  start: DateParts | null;
  end: DateParts | null;
}

function PeriodForm({
  initial,
  calendars,
  editing,
  pending,
  error,
  onSubmit,
}: {
  initial: PeriodDraft;
  calendars: Calendar[];
  editing: boolean;
  pending: boolean;
  error: unknown;
  onSubmit: (draft: PeriodDraft) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);
  const [dateError, setDateError] = useState<string | null>(null);
  const set = (patch: Partial<PeriodDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (pending || draft.name.trim() === '') return;
    if (!draft.start) {
      setDateError(t('timeline.periodNeedsStart'));
      return;
    }
    onSubmit(draft);
  };
  const invalid = () => {
    setDateError(t('sheets.invalidDate'));
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label={t('timeline.periodName')}>
        {(control) => (
          <Input
            {...control}
            name="name"
            autoComplete="off"
            autoFocus
            value={draft.name}
            onChange={(event) => {
              set({ name: event.target.value });
            }}
          />
        )}
      </Field>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium text-foreground">{t('timeline.periodStart')}</p>
        <DateInput
          label={t('timeline.periodStart')}
          value={draft.start}
          calendars={calendars}
          invalid={Boolean(dateError)}
          onInvalid={invalid}
          onCommit={(start) => {
            setDateError(null);
            set({ start });
          }}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium text-foreground">{t('timeline.periodEnd')}</p>
        <DateInput
          label={t('timeline.periodEnd')}
          value={draft.end}
          calendars={calendars}
          invalid={Boolean(dateError)}
          onInvalid={invalid}
          onCommit={(end) => {
            setDateError(null);
            set({ end });
          }}
        />
        <p className="text-[0.8125rem] text-muted-foreground">{t('timeline.periodEndHint')}</p>
      </div>
      {dateError ? (
        <p role="alert" className="text-[0.8125rem] text-destructive">
          {dateError}
        </p>
      ) : null}
      <Field label={t('timeline.periodDescription')} optionalLabel={t('states.optional')}>
        {(control) => (
          <Textarea
            {...control}
            name="description"
            className="min-h-20"
            value={draft.description}
            onChange={(event) => {
              set({ description: event.target.value });
            }}
          />
        )}
      </Field>
      {error ? <ErrorState error={error} title={t('timeline.actionError')} /> : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={pending || draft.name.trim() === ''}>
          {pending ? t('timeline.saving') : editing ? t('timeline.save') : t('timeline.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}

type PeriodDialog =
  { kind: 'create' } | { kind: 'edit'; period: Period } | { kind: 'delete'; period: Period };

function Periods({
  projectId,
  periods,
  calendars,
}: {
  projectId: string;
  periods: Period[];
  calendars: Calendar[];
}) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<PeriodDialog | null>(null);
  const toInput = (draft: PeriodDraft) => ({
    name: draft.name,
    description: draft.description,
    start: draft.start ?? { year: 0 },
    end: draft.end,
  });
  const create = useTimelineMutation(projectId, (draft: PeriodDraft) =>
    commands.periodCreate(projectId, toInput(draft)),
  );
  const update = useTimelineMutation(
    projectId,
    ({ id, draft }: { id: string; draft: PeriodDraft }) =>
      commands.periodUpdate(projectId, id, toInput(draft)),
  );
  const remove = useTimelineMutation(projectId, (id: string) =>
    commands.periodDelete(projectId, id),
  );
  const close = () => {
    setDialog(null);
  };

  return (
    <PageSection
      id="periodos"
      title={t('timeline.periods')}
      description={t('timeline.periodsDescription')}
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
          {t('timeline.newPeriod')}
        </Button>
      }
    >
      {periods.length === 0 ? (
        <p className="-mt-1 text-[0.8125rem] text-muted-foreground">{t('timeline.noPeriods')}</p>
      ) : (
        <ul aria-label={t('timeline.periods')} className="-mt-4 flex flex-col">
          {periods.map((period) => {
            const start = formatDate(period.startShown, calendars);
            return (
              <li
                key={period.id}
                data-period-id={period.id}
                className="flex items-start gap-3 border-b border-border py-2 pl-1"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="font-serif text-foreground">{period.name}</p>
                  <p className="text-[0.75rem] text-muted-foreground tabular-nums">
                    {period.endShown
                      ? t('timeline.periodRange', {
                          start,
                          end: formatDate(period.endShown, calendars),
                        })
                      : t('timeline.periodOpen', { start })}
                  </p>
                  {period.description ? (
                    <p className="max-w-prose text-[0.8125rem] text-muted-foreground">
                      {period.description}
                    </p>
                  ) : null}
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 text-muted-foreground"
                      aria-label={t('timeline.periodActions', { name: period.name })}
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem
                      onSelect={() => {
                        update.reset();
                        setDialog({ kind: 'edit', period });
                      }}
                    >
                      <Pencil aria-hidden="true" />
                      {t('timeline.editPeriod')}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => {
                        remove.reset();
                        setDialog({ kind: 'delete', period });
                      }}
                    >
                      <Trash2 aria-hidden="true" />
                      {t('timeline.deletePeriod')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={dialog?.kind === 'create' || dialog?.kind === 'edit'}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        {dialog?.kind === 'create' ? (
          <DialogContent title={t('timeline.periodCreateTitle')} className="max-w-xl">
            <PeriodForm
              initial={{ name: '', description: '', start: null, end: null }}
              calendars={calendars}
              editing={false}
              pending={create.isPending}
              error={create.error}
              onSubmit={(draft) => {
                create.mutate(draft, { onSuccess: close });
              }}
            />
          </DialogContent>
        ) : dialog?.kind === 'edit' ? (
          <DialogContent
            title={t('timeline.periodEditTitle', { name: dialog.period.name })}
            className="max-w-xl"
          >
            <PeriodForm
              initial={{
                name: dialog.period.name,
                description: dialog.period.description,
                start: dialog.period.start,
                end: dialog.period.end,
              }}
              calendars={calendars}
              editing
              pending={update.isPending}
              error={update.error}
              onSubmit={(draft) => {
                update.mutate({ id: dialog.period.id, draft }, { onSuccess: close });
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title={t('timeline.deletePeriodTitle', {
          name: dialog?.kind === 'delete' ? dialog.period.name : '',
        })}
        description={t('timeline.deletePeriodDescription')}
        confirmLabel={t('timeline.deletePeriodConfirm')}
        pendingLabel={t('timeline.deleting')}
        errorTitle={t('timeline.actionError')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (dialog?.kind !== 'delete') return;
          remove.mutate(dialog.period.id, { onSuccess: close });
        }}
        onClose={close}
      />
    </PageSection>
  );
}

/**
 * Cronologia do projeto: os acontecimentos datados em ordem, os sem data,
 * os períodos e os avisos de coisas que parecem não fechar.
 */
export function TimelinePage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId' });
  const navigate = useNavigate();
  const [calendarId, setCalendarId] = useState<string | null>(null);
  const [entityFilter, setEntityFilter] = useState('');
  const [periodFilter, setPeriodFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const categories = useCategories(projectId);
  const calendars = useCalendars(projectId);
  const timeline = useTimeline(projectId, calendarId);
  const createEntity = useCreateEntity(projectId);
  const eventCategories = categories.data?.find((category) => category.builtInKey === 'event');
  const eventCategory = eventCategories?.hidden ? undefined : eventCategories;
  const eventCategoryId = eventCategories?.id ?? '';

  const header = (
    <header className="flex items-end justify-between gap-6">
      <h1 className="font-serif text-[1.75rem] leading-tight font-semibold tracking-[-0.015em]">
        {t('timeline.title')}
      </h1>
      {eventCategory ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            createEntity.reset();
            setCreating(true);
          }}
        >
          <Plus aria-hidden="true" />
          {t('timeline.newEvent')}
        </Button>
      ) : null}
    </header>
  );

  let body: React.ReactNode;
  if (categories.isError || calendars.isError || timeline.isError) {
    body = (
      <ErrorState
        error={categories.error ?? calendars.error ?? timeline.error}
        title={t('timeline.loadError')}
        onRetry={() => {
          void categories.refetch();
          void calendars.refetch();
          void timeline.refetch();
        }}
      />
    );
  } else if (!categories.data || !calendars.data || !timeline.data) {
    body = <LoadingState label={t('timeline.loading')} />;
  } else {
    const data = timeline.data;
    const keep = (event: TimelineEvent) =>
      (entityFilter === '' || event.participants.some((p) => p.id === entityFilter)) &&
      (periodFilter === '' || event.periodIds.includes(periodFilter));
    const events = data.events.filter(keep);
    const undated = periodFilter === '' ? data.undated.filter(keep) : [];
    const nothing = data.events.length === 0 && data.undated.length === 0;
    body = (
      <>
        <Toolbar
          calendars={calendars.data}
          timeline={data}
          calendarId={data.calendarId}
          onCalendar={setCalendarId}
          entityFilter={entityFilter}
          onEntityFilter={setEntityFilter}
          periodFilter={periodFilter}
          onPeriodFilter={setPeriodFilter}
        />
        {nothing ? (
          <div className="flex flex-col gap-1.5">
            <p className="font-serif text-foreground">{t('timeline.empty')}</p>
            <p className="max-w-prose text-[0.8125rem] text-muted-foreground">
              {t('timeline.emptyHint')}
            </p>
            {!eventCategory ? (
              <p className="border-l-2 border-primary pl-3 text-[0.8125rem] text-foreground">
                {t('timeline.noEventCategory')}
              </p>
            ) : null}
          </div>
        ) : events.length === 0 && undated.length === 0 ? (
          <p className="text-[0.8125rem] text-muted-foreground">{t('timeline.noMatches')}</p>
        ) : (
          <DatedList
            events={events}
            periods={data.periods}
            calendars={calendars.data}
            eventCategoryId={eventCategoryId}
          />
        )}
        <Warnings warnings={data.warnings} />
        <Undated
          projectId={projectId}
          events={undated}
          categories={categories.data}
          eventCategoryId={eventCategoryId}
        />
        <Periods projectId={projectId} periods={data.periods} calendars={calendars.data} />
      </>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-10 pt-10 pb-16">
        {header}
        {body}
      </div>
      {eventCategory ? (
        <NameDialog
          open={creating}
          title={t('timeline.newEventTitle')}
          description={t('timeline.newEventDescription')}
          label={t('timeline.eventName')}
          submitLabel={t('timeline.create')}
          pendingLabel={t('timeline.creating')}
          pending={createEntity.isPending}
          error={createEntity.error}
          errorTitle={t('timeline.actionError')}
          onSubmit={(name) => {
            createEntity.mutate(
              { categoryId: eventCategory.id, name },
              {
                onSuccess: (sheet) => {
                  setCreating(false);
                  void navigate({
                    to: '/projects/$projectId/world',
                    params: { projectId },
                    search: { category: sheet.categoryId, entity: sheet.id },
                  });
                },
              },
            );
          }}
          onClose={() => {
            setCreating(false);
          }}
        />
      ) : null}
    </div>
  );
}
