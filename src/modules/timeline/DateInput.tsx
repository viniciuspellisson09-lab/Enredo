import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Calendar, DateParts } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { quietControl, quietSelect } from '@/shared/ui/quiet-controls';

import { buildDate, calendarOf, draftOf, sameDate, sameDraft, type DateDraft } from './dates';

/**
 * Data pelas partes, no calendário escolhido: dia, mês (pelos nomes do
 * calendário), ano, era e, se quiser, hora. Grava quando o foco sai do
 * grupo inteiro. `onCommit` recebe `null` quando tudo foi apagado.
 */
export function DateInput({
  label,
  value,
  calendars,
  onCommit,
  onInvalid,
  invalid = false,
}: {
  label: string;
  value: DateParts | null;
  calendars: Calendar[];
  onCommit: (date: DateParts | null) => void;
  onInvalid: () => void;
  invalid?: boolean;
}) {
  const { t } = useTranslation();
  const baseId = useId();
  const initial = draftOf(value, calendarOf(calendars, value));
  const [draft, setDraft] = useState<DateDraft>(initial);
  const calendar = calendarOf(calendars, { year: 0, calendarId: draft.calendarId });
  const set = (key: keyof DateDraft, text: string) => {
    setDraft((current) => ({ ...current, [key]: text }));
  };
  const partLabel = (part: string) => t('dates.partLabel', { label, part });

  const save = (event: React.FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    if (sameDraft(draft, initial)) return;
    // Os calendários podem chegar depois do primeiro desenho: vale o mostrado.
    const shown = draft.calendarId === '' ? (calendar?.id ?? '') : draft.calendarId;
    const date = buildDate({ ...draft, calendarId: shown });
    if (date === undefined) {
      onInvalid();
      return;
    }
    if (sameDate(date, value)) return;
    onCommit(date);
  };
  const blurOnEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Enter grava a data e não envia o formulário em volta (ainda com a data velha).
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };
  const number = (key: 'day' | 'year' | 'hour' | 'minute', width: string) => (
    <input
      id={`${baseId}-${key}`}
      inputMode="numeric"
      aria-label={partLabel(t(`dates.${key}`))}
      placeholder={t(`dates.${key}Short`)}
      className={cn(quietControl, 'mx-0 px-1.5 text-center tabular-nums', width)}
      value={draft[key]}
      aria-invalid={invalid}
      onChange={(event) => {
        set(key, event.target.value);
      }}
      onKeyDown={blurOnEnter}
    />
  );

  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-wrap items-center gap-x-1 gap-y-1"
      onBlur={save}
    >
      {number('day', 'w-10')}
      <select
        aria-label={partLabel(t('dates.month'))}
        className={cn(quietSelect, 'mx-0 w-auto pl-1.5')}
        value={draft.month}
        aria-invalid={invalid}
        onChange={(event) => {
          set('month', event.target.value);
        }}
      >
        <option value="">{t('dates.noMonth')}</option>
        {calendar?.months.map((month, index) => (
          <option key={`${String(index)}-${month.name}`} value={String(index + 1)}>
            {month.name}
          </option>
        ))}
      </select>
      {number('year', 'w-16')}
      {calendar && calendar.eras.length > 0 ? (
        <select
          aria-label={partLabel(t('dates.era'))}
          className={cn(quietSelect, 'mx-0 w-auto pl-1.5')}
          value={draft.era}
          onChange={(event) => {
            set('era', event.target.value);
          }}
        >
          <option value="">{t('dates.noEra')}</option>
          {calendar.eras.map((era) => (
            <option key={era.id} value={era.id}>
              {era.abbreviation || era.name}
            </option>
          ))}
        </select>
      ) : null}
      {/* A hora quebra de linha junto, nunca pela metade. */}
      <span className="flex items-center">
        <span aria-hidden="true" className="px-1 text-[0.8125rem] text-muted-foreground">
          {t('dates.at')}
        </span>
        {number('hour', 'w-11')}
        <span aria-hidden="true" className="text-muted-foreground">
          :
        </span>
        {number('minute', 'w-11')}
      </span>
      {calendars.length > 1 ? (
        <select
          aria-label={partLabel(t('dates.calendar'))}
          className={cn(
            quietSelect,
            'mx-0 ml-2 w-auto pl-1.5 text-[0.8125rem] text-muted-foreground',
          )}
          value={draft.calendarId}
          onChange={(event) => {
            // Outro calendário tem outras eras: a era escolhida não vale lá.
            setDraft((current) => ({ ...current, calendarId: event.target.value, era: '' }));
          }}
        >
          {calendars.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}
