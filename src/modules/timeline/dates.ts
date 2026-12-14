/**
 * Datas pelas partes, como o núcleo guarda (`crates/author-core/src/domain/calendar.rs`).
 * A tela só escreve e lê as partes; quem confere se a data existe no
 * calendário e calcula a ordem é o núcleo.
 */
import type { Calendar, DateParts } from '@/shared/api';

export function isDateParts(value: unknown): value is DateParts {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { year?: unknown }).year === 'number'
  );
}

/** Calendário de uma data: o dela, ou o padrão. */
export function calendarOf(calendars: Calendar[], date: DateParts | null): Calendar | undefined {
  const id = date?.calendarId;
  return (
    (id ? calendars.find((calendar) => calendar.id === id) : undefined) ??
    calendars.find((calendar) => calendar.isDefault) ??
    calendars[0]
  );
}

/** "5 de março de 1890", "março de 1890", "30 a.C.", "5 de Geada de 12 EC, 14h05". */
export function formatDate(date: DateParts, calendars: Calendar[]): string {
  const calendar = calendarOf(calendars, date);
  const era = calendar?.eras.find((candidate) => candidate.id === date.era);
  const eraText = era ? ` ${era.abbreviation || era.name}` : '';
  const year = `${String(date.year)}${eraText}`;
  const monthName = (month: number) => {
    const name = calendar?.months[month - 1]?.name ?? String(month);
    // No gregoriano, os meses vão em minúsculas no meio da frase.
    return calendar?.builtInKey === 'gregorian' ? name.toLocaleLowerCase('pt-BR') : name;
  };
  let text = year;
  if (date.month !== undefined && date.month !== null) {
    text = `${monthName(date.month)} de ${year}`;
    if (date.day !== undefined && date.day !== null) text = `${String(date.day)} de ${text}`;
  }
  if (date.hour !== undefined && date.hour !== null) {
    const minute =
      date.minute !== undefined && date.minute !== null ? String(date.minute).padStart(2, '0') : '';
    text = `${text}, ${String(date.hour)}h${minute}`;
  }
  return text;
}

export interface DateDraft {
  calendarId: string;
  era: string;
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
}

export function draftOf(date: DateParts | null, calendar: Calendar | undefined): DateDraft {
  const text = (value: number | null | undefined) =>
    value === undefined || value === null ? '' : String(value);
  return {
    calendarId: date?.calendarId ?? calendar?.id ?? '',
    era: date?.era ?? '',
    year: text(date?.year),
    month: text(date?.month),
    day: text(date?.day),
    hour: text(date?.hour),
    minute: text(date?.minute),
  };
}

/**
 * Monta a data a partir do que foi escrito. `null` é data vazia; `undefined`,
 * algo que não forma uma data (falta o ano, dia sem mês, número inválido).
 */
export function buildDate(draft: DateDraft): DateParts | null | undefined {
  const toInteger = (text: string) => {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    return /^-?\d+$/.test(trimmed) ? Number(trimmed) : undefined;
  };
  const year = toInteger(draft.year);
  const month = toInteger(draft.month);
  const day = toInteger(draft.day);
  const hour = toInteger(draft.hour);
  const minute = toInteger(draft.minute);
  const parts = [year, month, day, hour, minute];
  if (parts.some((part) => part === undefined)) return undefined;
  if (year === null) return parts.every((part) => part === null) ? null : undefined;
  if (year === undefined) return undefined;
  if ((day !== null && month === null) || (hour !== null && day === null)) return undefined;
  if (minute !== null && hour === null) return undefined;
  if (
    (month !== null && month !== undefined && month < 1) ||
    (day !== null && day !== undefined && day < 1)
  ) {
    return undefined;
  }
  if (
    (hour !== null && hour !== undefined && hour < 0) ||
    (minute !== null && minute !== undefined && (minute < 0 || minute > 59))
  ) {
    return undefined;
  }
  const date: DateParts = { year };
  if (draft.calendarId) date.calendarId = draft.calendarId;
  if (draft.era) date.era = draft.era;
  if (month !== null && month !== undefined) date.month = month;
  if (day !== null && day !== undefined) date.day = day;
  if (hour !== null && hour !== undefined) date.hour = hour;
  if (minute !== null && minute !== undefined) date.minute = minute;
  return date;
}

/** Mesmas partes; uma data sem calendário é do calendário escolhido na outra. */
export function sameDate(a: DateParts | null, b: DateParts | null): boolean {
  if (a === null || b === null) return a === b;
  const parts = ['era', 'year', 'month', 'day', 'hour', 'minute'] as const;
  const same = parts.every((part) => (a[part] ?? null) === (b[part] ?? null));
  return same && (!a.calendarId || !b.calendarId || a.calendarId === b.calendarId);
}

export function sameDraft(a: DateDraft, b: DateDraft): boolean {
  return (Object.keys(a) as (keyof DateDraft)[]).every((key) => a[key] === b[key]);
}

/** Dias do ano de um calendário (sem contar o bissexto). */
export function yearLength(calendar: Calendar): number {
  return calendar.months.reduce((total, month) => total + month.days, 0);
}
