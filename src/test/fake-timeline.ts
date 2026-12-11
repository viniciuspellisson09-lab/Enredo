/**
 * Cronologia simulada para os testes de interface: calendários (com o
 * gregoriano pronto), datas e participantes de acontecimentos, períodos e
 * uma linha do tempo simples. A ordem usa as partes da data direto, sem a
 * conversão entre calendários que o núcleo faz.
 */
import type {
  Calendar,
  CalendarDraft,
  CommandError,
  DateParts,
  EventDetails,
  Period,
  PeriodInput,
  RelatedEntity,
  RelationshipAnchor,
  Timeline,
  TimelineEvent,
  TimelineWarning,
} from '@/shared/api';

function fail(code: CommandError['code'], message: string): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
  throw { code, message } satisfies CommandError;
}

const MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export const GREGORIAN: Calendar = {
  id: 'calendar-gregorian',
  name: 'Gregoriano',
  builtInKey: 'gregorian',
  isDefault: true,
  months: MONTHS.map((name, index) => ({ name, days: DAYS[index] ?? 30 })),
  eras: [
    {
      id: 'era-gregorian-bc',
      name: 'Antes de Cristo',
      abbreviation: 'a.C.',
      backward: true,
      lengthYears: null,
    },
    {
      id: 'era-gregorian-ad',
      name: 'Depois de Cristo',
      abbreviation: 'd.C.',
      backward: false,
      lengthYears: null,
    },
  ],
  weekDays: [
    'Domingo',
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado',
  ],
  weekOffset: 1,
  hoursPerDay: 24,
  leap: { kind: 'gregorian' },
  epochDay: 0,
  startsOn: {
    calendarId: 'calendar-gregorian',
    era: 'era-gregorian-ad',
    year: 1,
    month: 1,
    day: 1,
  },
  position: 0,
  dateCount: 0,
};

/** Ponto de ordem simples: ano com sinal pela era, depois mês, dia, hora e minuto. */
function key(date: DateParts): number {
  const year = date.era === 'era-gregorian-bc' ? 1 - date.year : date.year;
  return (
    year * 1e8 +
    (date.month ?? 0) * 1e6 +
    (date.day ?? 0) * 1e4 +
    (date.hour ?? 0) * 100 +
    (date.minute ?? 0)
  );
}

interface StoredEvent {
  start: DateParts | null;
  end: DateParts | null;
  sequence: number;
  participants: { id: string; role: string }[];
  nodes: string[];
}

interface StoredPeriod {
  id: string;
  name: string;
  description: string;
  start: DateParts;
  end: DateParts | null;
}

/** O que a cronologia precisa saber das fichas. */
export interface TimelineHost {
  related(id: string): RelatedEntity | null;
  summaryOf(id: string): string;
  liveEventIds(): string[];
  nodeAnchors(): RelationshipAnchor[];
}

export class FakeTimeline {
  calendars: Calendar[] = [structuredClone(GREGORIAN)];
  events = new Map<string, StoredEvent>();
  periods: StoredPeriod[] = [];
  private created = 0;

  private readonly host: TimelineHost;

  constructor(host: TimelineHost) {
    this.host = host;
  }

  private nextId(prefix: string): string {
    this.created += 1;
    return `${prefix}-${String(this.created)}`;
  }

  private defaultId(): string {
    return this.calendars.find((calendar) => calendar.isDefault)?.id ?? GREGORIAN.id;
  }

  /** Data como o núcleo grava: com o calendário (o padrão, se faltar). */
  normalized(date: DateParts | null): DateParts | null {
    if (date === null) return null;
    const calendarId = date.calendarId ?? this.defaultId();
    if (!this.calendars.some((calendar) => calendar.id === calendarId)) {
      fail('VALIDATION', 'calendarId: the calendar does not exist');
    }
    return { ...date, calendarId };
  }

  private stored(id: string): StoredEvent {
    if (!this.host.liveEventIds().includes(id)) fail('NOT_FOUND', `event \`${id}\` was not found`);
    let event = this.events.get(id);
    if (!event) {
      event = { start: null, end: null, sequence: this.events.size, participants: [], nodes: [] };
      this.events.set(id, event);
    }
    return event;
  }

  private details(id: string): EventDetails {
    const event = this.stored(id);
    return {
      entityId: id,
      start: event.start,
      end: event.end,
      participants: event.participants.flatMap((participant) => {
        const entity = this.host.related(participant.id);
        return entity ? [{ entity, role: participant.role }] : [];
      }),
      nodes: event.nodes.flatMap(
        (nodeId) => this.host.nodeAnchors().find((anchor) => anchor.id === nodeId) ?? [],
      ),
    };
  }

  private calendarViews(): Calendar[] {
    return this.calendars.map((calendar) => ({
      ...structuredClone(calendar),
      dateCount:
        [...this.events.values()].filter(
          (event) =>
            event.start?.calendarId === calendar.id || event.end?.calendarId === calendar.id,
        ).length + this.periods.filter((period) => period.start.calendarId === calendar.id).length,
    }));
  }

  private calendarFrom(draft: CalendarDraft, base: Calendar): Calendar {
    const name = draft.name.trim();
    if (name === '') fail('VALIDATION', 'name: is empty');
    if (draft.months.length === 0) fail('VALIDATION', 'months: at least one month');
    if (draft.months.some((month) => !Number.isInteger(month.days) || month.days < 1)) {
      fail('VALIDATION', 'months: days must be between 1 and 1000');
    }
    return {
      ...base,
      name,
      months: draft.months.map((month) => ({ name: month.name.trim(), days: month.days })),
      eras: draft.eras.map((era) => ({ ...era, id: era.id === '' ? this.nextId('era') : era.id })),
      weekDays: [...draft.weekDays],
      weekOffset: draft.weekOffset,
      hoursPerDay: draft.hoursPerDay,
      leap: draft.leap,
      startsOn: structuredClone(draft.startsOn),
    };
  }

  private period(input: PeriodInput, id: string): StoredPeriod {
    const name = input.name.trim();
    if (name === '') fail('VALIDATION', 'name: is empty');
    const start = this.normalized(input.start);
    if (start === null) fail('VALIDATION', 'start: is empty');
    return {
      id,
      name,
      description: input.description.trim(),
      start,
      end: this.normalized(input.end),
    };
  }

  private periodView(period: StoredPeriod): Period {
    return {
      ...structuredClone(period),
      startShown: structuredClone(period.start),
      endShown: period.end ? structuredClone(period.end) : null,
    };
  }

  private timeline(calendarId: string | null): Timeline {
    const live = this.host.liveEventIds();
    const periods = [...this.periods].sort((a, b) => key(a.start) - key(b.start));
    const warnings: TimelineWarning[] = [];
    const view = (id: string, event: StoredEvent, slot: number): TimelineEvent => {
      const entity = this.host.related(id);
      const at = event.start ? key(event.start) : null;
      return {
        id,
        name: entity?.name ?? '',
        summary: this.host.summaryOf(id),
        start: event.start,
        end: event.end,
        startShown: event.start,
        endShown: event.end,
        startWeekDay: null,
        slot,
        participants: event.participants.flatMap((p) => this.host.related(p.id) ?? []),
        periodIds:
          at === null
            ? []
            : periods
                .filter(
                  (period) =>
                    key(period.start) <= at && (period.end === null || at <= key(period.end)),
                )
                .map((period) => period.id),
      };
    };
    const dated = live
      .flatMap((id) => {
        const event = this.events.get(id);
        return event?.start ? [{ id, event, at: key(event.start) }] : [];
      })
      .sort((a, b) => a.at - b.at);
    const slots = [...new Set(dated.map((item) => item.at))];
    const events = dated.map(({ id, event, at }) => {
      if (event.end && event.start && key(event.end) < key(event.start)) {
        warnings.push({
          kind: 'endBeforeStart',
          event: this.host.related(id),
          otherEvent: null,
          entity: null,
          periodId: null,
          periodName: null,
        });
      }
      return view(id, event, slots.indexOf(at));
    });
    const undated = live
      .map((id) => ({ id, event: this.stored(id) }))
      .filter(({ event }) => event.start === null)
      .sort((a, b) => a.event.sequence - b.event.sequence)
      .map(({ id, event }) => view(id, event, -1));
    return {
      calendarId: calendarId ?? this.defaultId(),
      events,
      undated,
      periods: periods.map((period) => this.periodView(period)),
      warnings,
    };
  }

  /** Comandos da cronologia; `undefined` quando o comando não é daqui. */
  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (name: string) => args[name] as string;
    switch (command) {
      case 'calendars_list':
        return this.calendarViews();
      case 'calendar_create': {
        const calendar = this.calendarFrom(args.calendar as CalendarDraft, {
          ...structuredClone(GREGORIAN),
          id: this.nextId('calendar'),
          builtInKey: null,
          isDefault: false,
          position: this.calendars.length,
        });
        this.calendars.push(calendar);
        return this.calendarViews().find((view) => view.id === calendar.id);
      }
      case 'calendar_update': {
        const index = this.calendars.findIndex((calendar) => calendar.id === text('id'));
        const current = this.calendars[index] ?? fail('NOT_FOUND', text('id'));
        if (current.builtInKey !== null) fail('VALIDATION', 'calendar: built-in');
        this.calendars[index] = this.calendarFrom(args.calendar as CalendarDraft, current);
        return this.calendarViews()[index];
      }
      case 'calendar_set_default':
        if (!this.calendars.some((calendar) => calendar.id === text('id'))) {
          fail('NOT_FOUND', text('id'));
        }
        for (const calendar of this.calendars) calendar.isDefault = calendar.id === text('id');
        return this.calendarViews();
      case 'calendar_delete': {
        const view = this.calendarViews().find((calendar) => calendar.id === text('id'));
        if (!view) fail('NOT_FOUND', text('id'));
        if (view.builtInKey !== null || view.isDefault || view.dateCount > 0) {
          fail('CONFLICT', 'calendar: in use');
        }
        this.calendars = this.calendars.filter((calendar) => calendar.id !== text('id'));
        return null;
      }
      case 'event_get':
        return this.details(text('entityId'));
      case 'event_set_dates': {
        const event = this.stored(text('entityId'));
        const dates = args.dates as { start: DateParts | null; end: DateParts | null };
        if (dates.start === null && dates.end !== null) fail('VALIDATION', 'end: needs a start');
        event.start = this.normalized(dates.start);
        event.end = this.normalized(dates.end);
        return this.details(text('entityId'));
      }
      case 'event_participant_add': {
        const event = this.stored(text('entityId'));
        if (text('participantId') === text('entityId')) fail('VALIDATION', 'participant: itself');
        if (!this.host.related(text('participantId'))) fail('NOT_FOUND', text('participantId'));
        if (event.participants.some((p) => p.id === text('participantId'))) {
          fail('CONFLICT', 'participant: already there');
        }
        event.participants.push({ id: text('participantId'), role: text('role').trim() });
        return this.details(text('entityId'));
      }
      case 'event_participant_update': {
        const event = this.stored(text('entityId'));
        const participant =
          event.participants.find((p) => p.id === text('participantId')) ??
          fail('NOT_FOUND', text('participantId'));
        participant.role = text('role').trim();
        return this.details(text('entityId'));
      }
      case 'event_participant_remove': {
        const event = this.stored(text('entityId'));
        event.participants = event.participants.filter((p) => p.id !== text('participantId'));
        return this.details(text('entityId'));
      }
      case 'event_node_link': {
        const event = this.stored(text('entityId'));
        if (!this.host.nodeAnchors().some((anchor) => anchor.id === text('nodeId'))) {
          fail('NOT_FOUND', text('nodeId'));
        }
        if (!event.nodes.includes(text('nodeId'))) event.nodes.push(text('nodeId'));
        return this.details(text('entityId'));
      }
      case 'event_node_unlink': {
        const event = this.stored(text('entityId'));
        event.nodes = event.nodes.filter((id) => id !== text('nodeId'));
        return this.details(text('entityId'));
      }
      case 'event_move_undated': {
        this.stored(text('entityId'));
        const order = this.timeline(null).undated.map((event) => event.id);
        const rest = order.filter((id) => id !== text('entityId'));
        rest.splice(Math.max(0, Math.min(args.index as number, rest.length)), 0, text('entityId'));
        rest.forEach((id, sequence) => {
          this.stored(id).sequence = sequence;
        });
        return null;
      }
      case 'timeline_get':
        return this.timeline((args.calendarId as string | null) ?? null);
      case 'period_create': {
        const period = this.period(args.period as PeriodInput, this.nextId('period'));
        this.periods.push(period);
        return this.periodView(period);
      }
      case 'period_update': {
        const index = this.periods.findIndex((period) => period.id === text('id'));
        if (index < 0) fail('NOT_FOUND', text('id'));
        const period = this.period(args.period as PeriodInput, text('id'));
        this.periods[index] = period;
        return this.periodView(period);
      }
      case 'period_delete':
        this.periods = this.periods.filter((period) => period.id !== text('id'));
        return null;
      default:
        return undefined;
    }
  }
}
