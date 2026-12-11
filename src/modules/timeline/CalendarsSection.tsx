import { MoreHorizontal, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { useId, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import {
  commands,
  type Calendar,
  type CalendarDraft,
  type DateParts,
  type LeapRule,
} from '@/shared/api';
import { cn } from '@/shared/lib/utils';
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
import { Field, Input, Select, Textarea } from '@/shared/ui/field';
import { PageSection } from '@/shared/ui/page';
import { quietControl } from '@/shared/ui/quiet-controls';
import { ErrorState } from '@/shared/ui/states';

import { DateInput } from './DateInput';
import { formatDate, yearLength } from './dates';
import { useTimelineMutation } from './queries';

/** O que o formulário edita; números ficam como texto até gravar. */
interface Draft {
  name: string;
  months: { name: string; days: string }[];
  eras: { id: string; name: string; abbreviation: string; backward: boolean; length: string }[];
  weekDays: string;
  weekOffset: string;
  hoursPerDay: string;
  leap: 'none' | 'every';
  leapYears: string;
  leapMonth: string;
  leapDays: string;
  startsOn: DateParts | null;
}

function draftOf(calendar: Calendar | null, gregorianId: string): Draft {
  if (!calendar) {
    return {
      name: '',
      months: [{ name: '', days: '30' }],
      eras: [],
      weekDays: '',
      weekOffset: '0',
      hoursPerDay: '24',
      leap: 'none',
      leapYears: '4',
      leapMonth: '0',
      leapDays: '1',
      startsOn: { calendarId: gregorianId, year: 1, month: 1, day: 1 },
    };
  }
  const leap = calendar.leap;
  return {
    name: calendar.name,
    months: calendar.months.map((month) => ({ name: month.name, days: String(month.days) })),
    eras: calendar.eras.map((era) => ({
      id: era.id,
      name: era.name,
      abbreviation: era.abbreviation,
      backward: era.backward,
      length: era.lengthYears === null ? '' : String(era.lengthYears),
    })),
    weekDays: calendar.weekDays.join('\n'),
    weekOffset: String(calendar.weekOffset),
    hoursPerDay: String(calendar.hoursPerDay),
    leap: leap.kind === 'every' ? 'every' : 'none',
    leapYears: leap.kind === 'every' ? String(leap.years) : '4',
    leapMonth: leap.kind === 'every' ? String(leap.month) : '0',
    leapDays: leap.kind === 'every' ? String(leap.days) : '1',
    startsOn: calendar.startsOn,
  };
}

/** Números inválidos viram NaN e o núcleo recusa com a mensagem dele. */
const toNumber = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);

function toCalendarDraft(draft: Draft): CalendarDraft {
  const weekDays = draft.weekDays
    .split('\n')
    .map((day) => day.trim())
    .filter((day) => day !== '');
  const leap: LeapRule =
    draft.leap === 'every'
      ? {
          kind: 'every',
          years: toNumber(draft.leapYears),
          month: toNumber(draft.leapMonth),
          days: toNumber(draft.leapDays),
        }
      : { kind: 'none' };
  return {
    name: draft.name,
    months: draft.months.map((month) => ({ name: month.name, days: toNumber(month.days) })),
    eras: draft.eras.map((era, index) => ({
      id: era.id,
      name: era.name,
      abbreviation: era.abbreviation,
      backward: index === 0 && era.backward,
      lengthYears: era.length.trim() === '' ? null : toNumber(era.length),
    })),
    weekDays,
    weekOffset: weekDays.length === 0 ? 0 : toNumber(draft.weekOffset),
    hoursPerDay: toNumber(draft.hoursPerDay),
    leap,
    startsOn: draft.startsOn ?? { year: 1 },
  };
}

/** Rótulo pequeno de um grupo do formulário. */
function GroupLabel({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} className="text-sm font-medium text-foreground">
      {children}
    </p>
  );
}

function CalendarForm({
  initial,
  gregorian,
  editing,
  pending,
  error,
  onSubmit,
}: {
  initial: Draft;
  gregorian: Calendar[];
  editing: boolean;
  pending: boolean;
  error: unknown;
  onSubmit: (draft: CalendarDraft) => void;
}) {
  const { t } = useTranslation();
  const ids = useId();
  const [draft, setDraft] = useState(initial);
  const [startError, setStartError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };
  const setMonth = (index: number, patch: Partial<Draft['months'][number]>) => {
    set({
      months: draft.months.map((month, i) => (i === index ? { ...month, ...patch } : month)),
    });
  };
  const setEra = (index: number, patch: Partial<Draft['eras'][number]>) => {
    set({ eras: draft.eras.map((era, i) => (i === index ? { ...era, ...patch } : era)) });
  };
  const weekDays = draft.weekDays
    .split('\n')
    .map((day) => day.trim())
    .filter((day) => day !== '');
  const ready = draft.name.trim() !== '' && draft.months.length > 0;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!ready || pending) return;
    if (!draft.startsOn) {
      setStartError(t('calendars.invalidStart'));
      return;
    }
    onSubmit(toCalendarDraft(draft));
  };
  const small = cn(quietControl, 'mx-0 text-[0.8125rem]');

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field label={t('calendars.name')}>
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

      <div className="flex flex-col gap-1">
        <GroupLabel>{t('calendars.months')}</GroupLabel>
        <ol className="flex flex-col">
          {draft.months.map((month, index) => {
            const number = index + 1;
            return (
              <li
                key={index}
                className="grid grid-cols-[1.75rem_1fr_5rem_2rem] items-center gap-2 border-b border-border/70 py-1"
              >
                <span className="text-right text-[0.75rem] text-muted-foreground tabular-nums">
                  {number}
                </span>
                <input
                  aria-label={t('calendars.monthName', { index: number })}
                  className={small}
                  value={month.name}
                  onChange={(event) => {
                    setMonth(index, { name: event.target.value });
                  }}
                />
                <input
                  aria-label={t('calendars.monthDays', { index: number })}
                  inputMode="numeric"
                  className={cn(small, 'text-right tabular-nums')}
                  value={month.days}
                  onChange={(event) => {
                    setMonth(index, { days: event.target.value });
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground"
                  aria-label={t('calendars.removeMonth', { index: number })}
                  disabled={draft.months.length === 1}
                  onClick={() => {
                    set({ months: draft.months.filter((_, i) => i !== index) });
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ol>
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => {
            set({ months: [...draft.months, { name: '', days: '30' }] });
          }}
        >
          <Plus aria-hidden="true" />
          {t('calendars.addMonth')}
        </Button>
      </div>

      <div className="flex flex-col gap-1">
        <GroupLabel>{t('calendars.eras')}</GroupLabel>
        <p className="text-[0.8125rem] text-muted-foreground">{t('calendars.erasHint')}</p>
        {draft.eras.length > 0 ? (
          <ol className="flex flex-col">
            {draft.eras.map((era, index) => {
              const number = index + 1;
              return (
                <li
                  key={era.id || `nova-${String(index)}`}
                  className="grid grid-cols-[1fr_5rem_5rem_auto_2rem] items-center gap-2 border-b border-border/70 py-1"
                >
                  <input
                    aria-label={t('calendars.eraName', { index: number })}
                    className={small}
                    value={era.name}
                    onChange={(event) => {
                      setEra(index, { name: event.target.value });
                    }}
                  />
                  <input
                    aria-label={t('calendars.eraAbbreviation', { index: number })}
                    className={small}
                    value={era.abbreviation}
                    onChange={(event) => {
                      setEra(index, { abbreviation: event.target.value });
                    }}
                  />
                  <input
                    aria-label={t('calendars.eraLength', { index: number })}
                    placeholder={t('calendars.eraLengthPlaceholder')}
                    inputMode="numeric"
                    className={cn(small, 'text-right tabular-nums')}
                    value={era.length}
                    onChange={(event) => {
                      setEra(index, { length: event.target.value });
                    }}
                  />
                  {index === 0 ? (
                    <label className="flex items-center gap-1.5 text-[0.75rem] text-muted-foreground">
                      <input
                        type="checkbox"
                        className="size-3.5 accent-primary"
                        checked={era.backward}
                        onChange={(event) => {
                          setEra(index, { backward: event.target.checked });
                        }}
                      />
                      {t('calendars.eraBackward')}
                    </label>
                  ) : (
                    <span />
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 text-muted-foreground"
                    aria-label={t('calendars.removeEra', { index: number })}
                    onClick={() => {
                      set({ eras: draft.eras.filter((_, i) => i !== index) });
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ol>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => {
            set({
              eras: [
                ...draft.eras,
                { id: '', name: '', abbreviation: '', backward: false, length: '' },
              ],
            });
          }}
        >
          <Plus aria-hidden="true" />
          {t('calendars.addEra')}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Field label={t('calendars.weekDays')} hint={t('calendars.weekDaysHint')}>
          {(control) => (
            <Textarea
              {...control}
              name="weekDays"
              className="min-h-28"
              value={draft.weekDays}
              onChange={(event) => {
                set({ weekDays: event.target.value });
              }}
            />
          )}
        </Field>
        <div className="flex flex-col gap-4">
          {weekDays.length > 0 ? (
            <Field label={t('calendars.weekOffset')}>
              {(control) => (
                <Select
                  {...control}
                  name="weekOffset"
                  value={draft.weekOffset}
                  onChange={(event) => {
                    set({ weekOffset: event.target.value });
                  }}
                >
                  {weekDays.map((day, index) => (
                    <option key={`${String(index)}-${day}`} value={String(index)}>
                      {day}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          <Field label={t('calendars.hoursPerDay')}>
            {(control) => (
              <Input
                {...control}
                name="hoursPerDay"
                inputMode="numeric"
                className="w-24"
                value={draft.hoursPerDay}
                onChange={(event) => {
                  set({ hoursPerDay: event.target.value });
                }}
              />
            )}
          </Field>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Field label={t('calendars.leap')}>
          {(control) => (
            <Select
              {...control}
              name="leap"
              className="w-auto self-start"
              value={draft.leap}
              onChange={(event) => {
                set({ leap: event.target.value === 'every' ? 'every' : 'none' });
              }}
            >
              <option value="none">{t('calendars.leapNone')}</option>
              <option value="every">{t('calendars.leapEvery')}</option>
            </Select>
          )}
        </Field>
        {draft.leap === 'every' ? (
          <div className="grid grid-cols-[6rem_1fr_6rem] gap-3 border-l-2 border-border pl-3">
            <Field label={t('calendars.leapYears')}>
              {(control) => (
                <Input
                  {...control}
                  name="leapYears"
                  inputMode="numeric"
                  value={draft.leapYears}
                  onChange={(event) => {
                    set({ leapYears: event.target.value });
                  }}
                />
              )}
            </Field>
            <Field label={t('calendars.leapMonth')}>
              {(control) => (
                <Select
                  {...control}
                  name="leapMonth"
                  value={draft.leapMonth}
                  onChange={(event) => {
                    set({ leapMonth: event.target.value });
                  }}
                >
                  {draft.months.map((month, index) => (
                    <option key={index} value={String(index)}>
                      {month.name || String(index + 1)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t('calendars.leapDays')}>
              {(control) => (
                <Input
                  {...control}
                  name="leapDays"
                  inputMode="numeric"
                  value={draft.leapDays}
                  onChange={(event) => {
                    set({ leapDays: event.target.value });
                  }}
                />
              )}
            </Field>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <GroupLabel id={`${ids}-start`}>{t('calendars.startsOn')}</GroupLabel>
        <DateInput
          label={t('calendars.startsOn')}
          value={draft.startsOn}
          calendars={gregorian}
          invalid={Boolean(startError)}
          onInvalid={() => {
            setStartError(t('sheets.invalidDate'));
          }}
          onCommit={(startsOn) => {
            setStartError(null);
            set({ startsOn });
          }}
        />
        <p className="text-[0.8125rem] text-muted-foreground">{t('calendars.startsOnHint')}</p>
        {startError ? (
          <p role="alert" className="text-[0.8125rem] text-destructive">
            {startError}
          </p>
        ) : null}
      </div>

      {error ? <ErrorState error={error} title={t('calendars.error')} /> : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('states.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={!ready || pending}>
          {pending ? t('calendars.saving') : editing ? t('calendars.save') : t('calendars.create')}
        </Button>
      </DialogFooter>
    </form>
  );
}

type CalendarDialog =
  | { kind: 'create' }
  | { kind: 'edit'; calendar: Calendar }
  | { kind: 'delete'; calendar: Calendar };

/** Calendários do projeto, nos Ajustes: o gregoriano pronto e os do autor. */
export function CalendarsSection({
  projectId,
  calendars,
}: {
  projectId: string;
  calendars: Calendar[];
}) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<CalendarDialog | null>(null);
  const gregorian = calendars.filter((calendar) => calendar.builtInKey === 'gregorian');
  const gregorianId = gregorian[0]?.id ?? '';
  const create = useTimelineMutation(projectId, (draft: CalendarDraft) =>
    commands.calendarCreate(projectId, draft),
  );
  const update = useTimelineMutation(
    projectId,
    ({ id, draft }: { id: string; draft: CalendarDraft }) =>
      commands.calendarUpdate(projectId, id, draft),
  );
  const makeDefault = useTimelineMutation(projectId, (id: string) =>
    commands.calendarSetDefault(projectId, id),
  );
  const remove = useTimelineMutation(projectId, (id: string) =>
    commands.calendarDelete(projectId, id),
  );
  const close = () => {
    setDialog(null);
  };

  return (
    <PageSection
      id="calendarios"
      title={t('calendars.title')}
      description={t('calendars.description')}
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
          {t('calendars.new')}
        </Button>
      }
    >
      {makeDefault.error ? (
        <ErrorState error={makeDefault.error} title={t('calendars.error')} />
      ) : null}
      <ul aria-label={t('calendars.title')} className="-mt-4 flex flex-col">
        {calendars.map((calendar) => {
          const builtIn = calendar.builtInKey !== null;
          const deletable = !builtIn && !calendar.isDefault && calendar.dateCount === 0;
          return (
            <li
              key={calendar.id}
              data-calendar-id={calendar.id}
              className="flex items-center gap-3 border-b border-border py-2 pl-1"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-serif text-foreground">{calendar.name}</span>
                  {calendar.isDefault ? <Badge>{t('calendars.default')}</Badge> : null}
                  {builtIn ? <Badge>{t('calendars.builtIn')}</Badge> : null}
                </p>
                <p className="text-[0.75rem] text-muted-foreground">
                  {[
                    t('calendars.months', { count: calendar.months.length }),
                    t('calendars.days', { count: yearLength(calendar) }),
                    t('calendars.eras', { count: calendar.eras.length }),
                    t('calendars.dates', { count: calendar.dateCount }),
                  ].join(' · ')}
                  {builtIn
                    ? null
                    : ` · ${t('calendars.startsOnShort', { date: formatDate(calendar.startsOn, calendars) })}`}
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground"
                    aria-label={t('calendars.actions', { name: calendar.name })}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {builtIn ? null : (
                    <DropdownMenuItem
                      onSelect={() => {
                        update.reset();
                        setDialog({ kind: 'edit', calendar });
                      }}
                    >
                      <Pencil aria-hidden="true" />
                      {t('calendars.edit')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    disabled={calendar.isDefault}
                    onSelect={() => {
                      makeDefault.mutate(calendar.id);
                    }}
                  >
                    <Star aria-hidden="true" />
                    {t('calendars.makeDefault')}
                  </DropdownMenuItem>
                  {builtIn ? null : (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={!deletable}
                        title={deletable ? undefined : t('calendars.deleteBlocked')}
                        onSelect={() => {
                          remove.reset();
                          setDialog({ kind: 'delete', calendar });
                        }}
                      >
                        <Trash2 aria-hidden="true" />
                        {t('calendars.delete')}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>

      <Dialog
        open={dialog?.kind === 'create' || dialog?.kind === 'edit'}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        {dialog?.kind === 'create' ? (
          <DialogContent title={t('calendars.createTitle')} className="max-w-2xl">
            <CalendarForm
              initial={draftOf(null, gregorianId)}
              gregorian={gregorian}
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
            title={t('calendars.editTitle', { name: dialog.calendar.name })}
            className="max-w-2xl"
          >
            <CalendarForm
              initial={draftOf(dialog.calendar, gregorianId)}
              gregorian={gregorian}
              editing
              pending={update.isPending}
              error={update.error}
              onSubmit={(draft) => {
                update.mutate({ id: dialog.calendar.id, draft }, { onSuccess: close });
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title={t('calendars.deleteTitle', {
          name: dialog?.kind === 'delete' ? dialog.calendar.name : '',
        })}
        description={t('calendars.deleteDescription')}
        confirmLabel={t('calendars.deleteConfirm')}
        pendingLabel={t('timeline.deleting')}
        errorTitle={t('calendars.error')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (dialog?.kind !== 'delete') return;
          remove.mutate(dialog.calendar.id, { onSuccess: close });
        }}
        onClose={close}
      />
    </PageSection>
  );
}
