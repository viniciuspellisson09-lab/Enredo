import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { MoreHorizontal, Pencil, Plus, Save, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ThreadMark } from '@/modules/plot/ThreadMark';
import { useThreads } from '@/modules/plot/queries';
import { NameDialog } from '@/modules/sheets/NameDialog';
import { useAllEntities, useCategories } from '@/modules/sheets/queries';
import {
  commands,
  type Calendar,
  type LaneKind,
  type Period,
  type RulerMark,
  type TimelineEvent,
  type TimelineView,
  type TimelineViewInput,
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
import { quietSelect } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { formatDate } from './dates';
import { EventLink } from './EventLink';
import { LanePicker, type LaneCandidate } from './LanePicker';
import {
  useCalendars,
  useTimeline,
  useTimelineChecks,
  useTimelineViews,
  useViewMutation,
} from './queries';
import {
  canZoomIn,
  fitScale,
  labelWidth,
  pack,
  spanOf,
  trackWidth,
  visibleMarks,
  type Span,
} from './ruler';
import { TimelineNav } from './TimelineNav';

const PLACE_KEYS = ['place', 'city', 'country', 'continent', 'planet'];
const KINDS: LaneKind[] = ['character', 'place', 'thread'];
/** Coluna dos nomes das faixas (w-40) e altura de cada linha de acontecimentos. */
const LABEL = 160;
const ROW = 28;

interface Lane {
  id: string;
  name: string;
  tone: number | null;
  events: TimelineEvent[];
}

function dateText(event: TimelineEvent, calendars: Calendar[]): string {
  const start = event.startShown ? formatDate(event.startShown, calendars) : '';
  return event.endShown ? `${start} – ${formatDate(event.endShown, calendars)}` : start;
}

function periodText(period: Period, calendars: Calendar[]): string {
  const start = formatDate(period.startShown, calendars);
  return period.endShown ? `${start} – ${formatDate(period.endShown, calendars)}` : start;
}

const LaneEvents = memo(function LaneEvents({
  lane,
  span,
  scale,
  width,
  calendars,
  eventCategoryId,
}: {
  lane: Lane;
  span: Span;
  scale: number;
  width: number;
  calendars: Calendar[];
  eventCategoryId: string;
}) {
  const { t } = useTranslation();
  // O zoom e o ajuste à janela mudam as posições, mas preservam os nomes.
  const widths = useMemo(
    () => new Map(lane.events.map((event) => [event.id, labelWidth(event.name) + 12])),
    [lane.events],
  );
  const { placed, rows } = useMemo(
    () =>
      pack(
        lane.events,
        (event) => (event.startDay - span.start) * scale,
        (event) => Math.max((event.endDay - event.startDay + 1) * scale, widths.get(event.id) ?? 0),
      ),
    [lane.events, span.start, scale, widths],
  );
  const headingId = `lane-${lane.id}`;
  return (
    <section aria-labelledby={headingId} className="flex border-b border-border">
      <div className="sticky left-0 z-10 flex w-40 shrink-0 flex-col gap-0.5 border-r border-border bg-background px-3 py-1.5">
        <h3 id={headingId} className="text-[0.8125rem] leading-snug text-foreground">
          {lane.tone === null ? (
            <span className="break-words">{lane.name}</span>
          ) : (
            <ThreadMark thread={{ id: lane.id, name: lane.name, kind: 'main', tone: lane.tone }} />
          )}
        </h3>
        <p className="text-[0.6875rem] text-muted-foreground tabular-nums">
          {t('timeline.ruler.eventCount', { count: lane.events.length })}
        </p>
      </div>
      <ul
        aria-label={lane.name}
        className="relative shrink-0"
        style={{ width, height: rows * ROW + 8 }}
      >
        {placed.map(({ item: event, x, row, width: eventWidth }) => {
          const duration = (event.endDay - event.startDay + 1) * scale;
          return (
            <li
              key={event.id}
              data-event-id={event.id}
              className="absolute h-6"
              // A largura já vem da distribuição. Mantemos todos os links na ordem
              // de teclado e o navegador só pinta os que se aproximam da janela.
              style={{
                left: x,
                top: row * ROW + 4,
                width: eventWidth,
                contain: 'layout style',
                contentVisibility: 'auto',
                overflowClipMargin: '4px',
              }}
            >
              {duration > 4 ? (
                <span
                  aria-hidden="true"
                  className="absolute top-5 left-0 h-[3px] bg-primary/45"
                  style={{ width: duration }}
                />
              ) : null}
              <EventLink
                eventId={event.id}
                eventCategoryId={eventCategoryId}
                label={`${event.name}, ${dateText(event, calendars)}`}
                className="relative block h-5 w-fit rounded-none border-l-2 border-foreground/70 bg-background pr-1 pl-1.5 text-[0.8125rem] leading-5 whitespace-nowrap no-underline hover:underline"
              >
                {event.name}
              </EventLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
});

function PeriodBands({
  periods,
  span,
  scale,
  width,
  calendars,
}: {
  periods: Period[];
  span: Span;
  scale: number;
  width: number;
  calendars: Calendar[];
}) {
  const { t } = useTranslation();
  const endOf = (period: Period) => period.endDay ?? span.end;
  const { placed, rows } = useMemo(
    () =>
      pack(
        periods,
        (period) => (period.startDay - span.start) * scale,
        (period) =>
          Math.max((endOf(period) - period.startDay + 1) * scale, labelWidth(period.name) + 16),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `endOf` só depende de `span.end`
    [periods, span.start, span.end, scale],
  );
  if (periods.length === 0) return null;
  return (
    <section aria-labelledby="lane-periods" className="flex border-b border-border">
      <div className="sticky left-0 z-10 w-40 shrink-0 border-r border-border bg-background px-3 py-1.5">
        <h3
          id="lane-periods"
          className="text-[0.6875rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase"
        >
          {t('timeline.periods')}
        </h3>
      </div>
      <ul
        aria-label={t('timeline.periods')}
        className="relative shrink-0"
        style={{ width, height: rows * 24 + 8 }}
      >
        {placed.map(({ item: period, x, row }) => (
          <li
            key={period.id}
            data-period-id={period.id}
            className="absolute h-[18px]"
            style={{ left: x, top: row * 24 + 5 }}
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 border-l-2 border-primary/70 bg-primary/10"
              style={{ width: Math.max((endOf(period) - period.startDay + 1) * scale, 2) }}
            />
            <span className="relative px-1.5 text-[0.75rem] leading-[18px] whitespace-nowrap text-foreground">
              {period.name}
              <span className="sr-only">, {periodText(period, calendars)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A régua: eixo no topo, períodos, e uma faixa por personagem, lugar ou linha. */
function Ruler({
  span,
  scale,
  marks,
  periods,
  lanes,
  calendars,
  eventCategoryId,
  onArea,
}: {
  span: Span;
  scale: number;
  marks: RulerMark[];
  periods: Period[];
  lanes: Lane[];
  calendars: Calendar[];
  eventCategoryId: string;
  onArea: (width: number) => void;
}) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLDivElement>(null);
  const width = trackWidth(span, scale);
  const shown = useMemo(
    () => visibleMarks(marks, (day) => (day - span.start) * scale),
    [marks, span.start, scale],
  );

  useEffect(() => {
    const element = scroller.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) onArea(Math.max(Math.round(entry.contentRect.width) - LABEL - 2, 120));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [onArea]);

  // Ao ampliar ou afastar, o meio do que se via continua no meio.
  const last = useRef({ width, center: 0.5 });
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (last.current.width !== width) {
      const visible = element.clientWidth - LABEL;
      element.scrollLeft = Math.max(0, last.current.center * width - visible / 2);
    }
    last.current.width = width;
  }, [width]);

  return (
    <div
      ref={scroller}
      className="min-h-0 flex-1 scroll-pt-10 scroll-pl-44 overflow-auto"
      onScroll={(event) => {
        const element = event.currentTarget;
        const visible = element.clientWidth - LABEL;
        last.current.center = (element.scrollLeft + visible / 2) / Math.max(width, 1);
      }}
    >
      <div className="relative" style={{ width: LABEL + width }}>
        <div className="sticky top-0 z-20 flex h-9 border-b border-foreground/70 bg-background">
          <div className="sticky left-0 z-30 w-40 shrink-0 border-r border-border bg-background" />
          <div aria-hidden="true" className="relative shrink-0" style={{ width }}>
            {/* O nome da última marca não passa da ponta (criaria rolagem à toa). */}
            {shown
              .filter((mark) => mark.x <= width - labelWidth(mark.label) - 8)
              .map((mark) => (
                <span
                  key={mark.day}
                  className={cn(
                    'absolute bottom-1.5 pl-1 text-[0.6875rem] whitespace-nowrap tabular-nums',
                    mark.level === 'year' ? 'text-foreground' : 'text-muted-foreground',
                  )}
                  style={{ left: mark.x }}
                >
                  {mark.label}
                </span>
              ))}
          </div>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0"
          style={{ left: LABEL, width }}
        >
          {shown.map((mark) => (
            <span
              key={mark.day}
              className={cn(
                'absolute top-0 bottom-0 w-px',
                mark.level === 'year' ? 'bg-border' : 'bg-border/50',
              )}
              style={{ left: mark.x }}
            />
          ))}
        </div>
        <h2 className="sr-only">{t('timeline.ruler.lanesHeading')}</h2>
        <PeriodBands
          periods={periods}
          span={span}
          scale={scale}
          width={width}
          calendars={calendars}
        />
        {lanes.map((lane) => (
          <LaneEvents
            key={lane.id}
            lane={lane}
            span={span}
            scale={scale}
            width={width}
            calendars={calendars}
            eventCategoryId={eventCategoryId}
          />
        ))}
      </div>
    </div>
  );
}

type ViewDialog = 'create' | 'rename' | 'delete' | null;

/** Vistas salvas: escolher, salvar, gravar mudanças, renomear e excluir. */
function ViewControls({
  projectId,
  views,
  current,
  kind,
  laneIds,
  onPick,
}: {
  projectId: string;
  views: TimelineView[];
  current: TimelineView | null;
  kind: LaneKind;
  laneIds: string[];
  onPick: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<ViewDialog>(null);
  const create = useViewMutation(projectId, (name: string) =>
    commands.timelineViewCreate(projectId, { name, laneKind: kind, laneIds }),
  );
  const update = useViewMutation(
    projectId,
    ({ id, view }: { id: string; view: TimelineViewInput }) =>
      commands.timelineViewUpdate(projectId, id, view),
  );
  const remove = useViewMutation(projectId, (id: string) =>
    commands.timelineViewDelete(projectId, id),
  );
  const dirty =
    current !== null &&
    (current.laneKind !== kind || current.laneIds.join('\n') !== laneIds.join('\n'));
  const close = () => {
    setDialog(null);
  };
  return (
    <div className="flex items-center gap-2">
      <select
        aria-label={t('timeline.ruler.view')}
        className={cn(quietSelect, 'mx-0 w-auto max-w-[14rem] text-[0.8125rem]')}
        value={current?.id ?? ''}
        onChange={(event) => {
          onPick(event.target.value === '' ? null : event.target.value);
        }}
      >
        <option value="">{t('timeline.ruler.noView')}</option>
        {views.map((view) => (
          <option key={view.id} value={view.id}>
            {view.name}
          </option>
        ))}
      </select>
      {current === null ? (
        laneIds.length > 0 ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              create.reset();
              setDialog('create');
            }}
          >
            <Plus aria-hidden="true" />
            {t('timeline.ruler.saveView')}
          </Button>
        ) : null
      ) : (
        <>
          {dirty ? (
            <Button
              size="sm"
              variant="outline"
              disabled={update.isPending}
              onClick={() => {
                update.mutate({
                  id: current.id,
                  view: { name: current.name, laneKind: kind, laneIds },
                });
              }}
            >
              <Save aria-hidden="true" />
              {update.isPending ? t('timeline.saving') : t('timeline.ruler.updateView')}
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground"
                aria-label={t('timeline.ruler.viewActions', { name: current.name })}
              >
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem
                onSelect={() => {
                  update.reset();
                  setDialog('rename');
                }}
              >
                <Pencil aria-hidden="true" />
                {t('timeline.ruler.renameView')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  create.reset();
                  setDialog('create');
                }}
              >
                <Plus aria-hidden="true" />
                {t('timeline.ruler.saveAsNew')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  remove.reset();
                  setDialog('delete');
                }}
              >
                <Trash2 aria-hidden="true" />
                {t('timeline.ruler.deleteView')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      {update.error && dialog === null ? (
        <span role="alert" className="text-[0.75rem] text-destructive">
          {t('timeline.actionError')}
        </span>
      ) : null}
      <NameDialog
        open={dialog === 'create'}
        title={t('timeline.ruler.saveViewTitle')}
        description={t('timeline.ruler.saveViewDescription')}
        label={t('timeline.ruler.viewName')}
        submitLabel={t('timeline.ruler.saveViewConfirm')}
        pendingLabel={t('timeline.saving')}
        pending={create.isPending}
        error={create.error}
        errorTitle={t('timeline.actionError')}
        onSubmit={(name) => {
          create.mutate(name, {
            onSuccess: (view) => {
              close();
              onPick(view.id);
            },
          });
        }}
        onClose={close}
      />
      <NameDialog
        open={dialog === 'rename' && current !== null}
        title={t('timeline.ruler.renameViewTitle')}
        label={t('timeline.ruler.viewName')}
        initial={current?.name ?? ''}
        submitLabel={t('timeline.save')}
        pendingLabel={t('timeline.saving')}
        pending={update.isPending}
        error={update.error}
        errorTitle={t('timeline.actionError')}
        onSubmit={(name) => {
          if (!current) return;
          // Renomear não grava as faixas mudadas: isso é o "Gravar na vista".
          const view = { name, laneKind: current.laneKind, laneIds: current.laneIds };
          update.mutate({ id: current.id, view }, { onSuccess: close });
        }}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === 'delete' && current !== null}
        title={t('timeline.ruler.deleteViewTitle', { name: current?.name ?? '' })}
        description={t('timeline.ruler.deleteViewDescription')}
        confirmLabel={t('timeline.ruler.deleteViewConfirm')}
        pendingLabel={t('timeline.deleting')}
        errorTitle={t('timeline.actionError')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (!current) return;
          remove.mutate(current.id, {
            onSuccess: () => {
              close();
              onPick(null);
            },
          });
        }}
        onClose={close}
      />
    </div>
  );
}

/**
 * Régua proporcional da Cronologia: o tempo em escala real, com os períodos
 * e uma faixa por personagem, lugar ou linha de enredo. A lista continua
 * como a vista principal; esta é para ver distâncias e sobreposições.
 */
export function RulerPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId' });
  const search = useSearch({ from: '/projects/$projectId/timeline/ruler' });
  const navigate = useNavigate();
  const [calendarId, setCalendarId] = useState<string | null>(null);
  const timeline = useTimeline(projectId, calendarId);
  const calendars = useCalendars(projectId);
  const categories = useCategories(projectId);
  const entities = useAllEntities(projectId);
  const threads = useThreads(projectId);
  const views = useTimelineViews(projectId);
  const checks = useTimelineChecks(projectId);
  const [kind, setKind] = useState<LaneKind>('character');
  const [laneIds, setLaneIds] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [area, setArea] = useState(800);
  const viewId = search.view ?? null;
  const current = views.data?.find((view) => view.id === viewId) ?? null;

  // Abrir uma vista traz as faixas dela; voltar a "sem vista" mantém as atuais.
  const [applied, setApplied] = useState<string | null>(null);
  if (views.data && applied !== viewId) {
    setApplied(viewId);
    if (current) {
      setKind(current.laneKind);
      setLaneIds(current.laneIds);
    }
  }

  const candidates = useMemo((): Record<LaneKind, (LaneCandidate & { tone: number | null })[]> => {
    const byId = new Map((categories.data ?? []).map((category) => [category.id, category]));
    const all = entities.data ?? [];
    const sorted = (items: { id: string; name: string; tone: number | null }[]) =>
      [...items].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    return {
      character: sorted(
        all
          .filter((entity) => byId.get(entity.categoryId)?.group === 'characters')
          .map((entity) => ({ id: entity.id, name: entity.name, tone: null })),
      ),
      place: sorted(
        all
          .filter((entity) => PLACE_KEYS.includes(byId.get(entity.categoryId)?.builtInKey ?? ''))
          .map((entity) => ({ id: entity.id, name: entity.name, tone: null })),
      ),
      thread: (threads.data ?? []).map((thread) => ({
        id: thread.id,
        name: thread.name,
        tone: thread.tone,
      })),
    };
  }, [categories.data, entities.data, threads.data]);

  const data = timeline.data;
  const lanes = useMemo((): Lane[] => {
    if (!data) return [];
    if (laneIds.length === 0) {
      return [{ id: 'all', name: t('timeline.ruler.allEvents'), tone: null, events: data.events }];
    }
    const has = (event: TimelineEvent, id: string) =>
      kind === 'character'
        ? event.participants.some((participant) => participant.id === id)
        : kind === 'place'
          ? event.placeIds.includes(id)
          : event.threadIds.includes(id);
    return laneIds.flatMap((id) => {
      const candidate = candidates[kind].find((item) => item.id === id);
      if (!candidate) return [];
      return [{ ...candidate, events: data.events.filter((event) => has(event, id)) }];
    });
  }, [data, laneIds, kind, candidates, t]);

  const span = useMemo(() => (data ? spanOf(data.events, data.periods) : null), [data]);
  const fit = span ? fitScale(span, area) : 1;
  const scale = zoom ?? fit;
  const eventCategoryId =
    categories.data?.find((category) => category.builtInKey === 'event')?.id ?? '';

  const toolbar = (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border px-8 py-2">
      {views.data ? (
        <ViewControls
          projectId={projectId}
          views={views.data}
          current={current}
          kind={kind}
          laneIds={laneIds}
          onPick={(id) => {
            void navigate({
              to: '/projects/$projectId/timeline/ruler',
              params: { projectId },
              search: id === null ? {} : { view: id },
            });
          }}
        />
      ) : null}
      <div className="flex items-center gap-2">
        <select
          aria-label={t('timeline.ruler.laneKind')}
          className={cn(quietSelect, 'mx-0 w-auto text-[0.8125rem]')}
          value={kind}
          onChange={(event) => {
            setKind(event.target.value as LaneKind);
            setLaneIds([]);
          }}
        >
          {KINDS.map((option) => (
            <option key={option} value={option}>
              {t(`timeline.ruler.kinds.${option}`)}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setPicking(true);
          }}
        >
          {laneIds.length === 0
            ? t('timeline.ruler.pickLanes')
            : t('timeline.ruler.pickedLanes', { count: laneIds.length })}
        </Button>
      </div>
      <div className="ml-auto flex items-center gap-2">
        {calendars.data && calendars.data.length > 1 && data ? (
          <select
            aria-label={t('timeline.showIn')}
            className={cn(quietSelect, 'mx-0 w-auto text-[0.8125rem]')}
            value={data.calendarId}
            onChange={(event) => {
              setCalendarId(event.target.value);
            }}
          >
            {calendars.data.map((calendar) => (
              <option key={calendar.id} value={calendar.id}>
                {calendar.name}
              </option>
            ))}
          </select>
        ) : null}
        <div className="flex items-center" role="group" aria-label={t('timeline.ruler.zoom')}>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground"
            aria-label={t('timeline.ruler.zoomOut')}
            disabled={zoom === null}
            onClick={() => {
              setZoom(scale / 2 <= fit * 1.01 ? null : scale / 2);
            }}
          >
            <ZoomOut aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground"
            aria-label={t('timeline.ruler.zoomIn')}
            disabled={!span || !canZoomIn(span, scale)}
            onClick={() => {
              setZoom(scale * 2);
            }}
          >
            <ZoomIn aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            disabled={zoom === null}
            onClick={() => {
              setZoom(null);
            }}
          >
            {t('timeline.ruler.fit')}
          </Button>
        </div>
      </div>
    </div>
  );

  let body: React.ReactNode;
  const failed = [timeline, calendars, categories, entities, threads, views].find(
    (query) => query.isError,
  );
  if (failed) {
    body = (
      <div className="p-10">
        <ErrorState
          error={failed.error}
          title={t('timeline.loadError')}
          onRetry={() => {
            void failed.refetch();
          }}
        />
      </div>
    );
  } else if (!data || !calendars.data || !categories.data || !entities.data || !threads.data) {
    body = (
      <div className="p-10">
        <LoadingState label={t('timeline.loading')} />
      </div>
    );
  } else if (!span) {
    body = (
      <div className="flex max-w-prose flex-col gap-1.5 px-10 pt-8">
        <p className="font-serif text-foreground">{t('timeline.ruler.empty')}</p>
        <p className="text-[0.8125rem] text-muted-foreground">{t('timeline.ruler.emptyHint')}</p>
      </div>
    );
  } else {
    body = (
      <>
        <p className="px-8 pt-2 pb-2 text-[0.75rem] text-muted-foreground">
          {t(`timeline.ruler.hint.${laneIds.length === 0 ? 'all' : kind}`)}
          {data.undated.length > 0
            ? ` ${t('timeline.ruler.undated', { count: data.undated.length })}`
            : ''}
        </p>
        <Ruler
          span={span}
          scale={scale}
          marks={data.marks}
          periods={data.periods}
          lanes={lanes}
          calendars={calendars.data}
          eventCategoryId={eventCategoryId}
          onArea={setArea}
        />
      </>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <TimelineNav projectId={projectId} openConflicts={checks.data?.openConflicts ?? 0} />
      {toolbar}
      {body}
      <LanePicker
        open={picking}
        kind={kind}
        candidates={candidates[kind]}
        chosen={laneIds}
        onApply={(ids) => {
          setLaneIds(ids);
          setPicking(false);
        }}
        onClose={() => {
          setPicking(false);
        }}
      />
    </div>
  );
}
