import { describe, expect, it } from 'vitest';

import type { Calendar } from '@/shared/api';

import { buildDate, draftOf, formatDate } from './dates';

const empty = draftOf(null, undefined);
const draft = (parts: Partial<typeof empty>) => ({ ...empty, calendarId: 'c', ...parts });

const gregorian: Calendar = {
  id: 'calendar-gregorian',
  name: 'Gregoriano',
  builtInKey: 'gregorian',
  isDefault: true,
  months: ['Janeiro', 'Fevereiro', 'Março'].map((name) => ({ name, days: 30 })),
  eras: [
    { id: 'bc', name: 'antes de Cristo', abbreviation: 'a.C.', backward: true, lengthYears: null },
  ],
  weekDays: [],
  weekOffset: 0,
  hoursPerDay: 24,
  leap: { kind: 'gregorian' },
  epochDay: 0,
  startsOn: { year: 1, month: 1, day: 1 },
  position: 0,
  dateCount: 0,
};
const aurora: Calendar = {
  ...gregorian,
  id: 'aurora',
  name: 'Aurora',
  builtInKey: null,
  isDefault: false,
  months: [{ name: 'Geada', days: 30 }],
  eras: [
    { id: 'ec', name: 'Era das Cinzas', abbreviation: '', backward: false, lengthYears: null },
  ],
};

describe('datas pelas partes', () => {
  it('monta a data e exige a parte anterior', () => {
    expect(buildDate(draft({ year: '302', month: '3', day: '5' }))).toEqual({
      calendarId: 'c',
      year: 302,
      month: 3,
      day: 5,
    });
    expect(buildDate(draft({ year: '-1200' }))).toEqual({ calendarId: 'c', year: -1200 });
    expect(
      buildDate(draft({ year: '12', era: 'ec', month: '1', day: '2', hour: '9', minute: '5' })),
    ).toEqual({
      calendarId: 'c',
      era: 'ec',
      year: 12,
      month: 1,
      day: 2,
      hour: 9,
      minute: 5,
    });
    expect(buildDate(draft({}))).toBeNull();
    expect(buildDate(draft({ year: '302', day: '5' }))).toBeUndefined();
    expect(buildDate(draft({ month: '3' }))).toBeUndefined();
    expect(buildDate(draft({ year: '302', month: '0' }))).toBeUndefined();
    expect(buildDate(draft({ year: 'ano' }))).toBeUndefined();
    expect(buildDate(draft({ year: '1', month: '1', hour: '3' }))).toBeUndefined();
    expect(
      buildDate(draft({ year: '1', month: '1', day: '1', hour: '3', minute: '60' })),
    ).toBeUndefined();
  });

  it('escreve a data com os nomes do calendário', () => {
    const calendars = [gregorian, aurora];
    expect(
      formatDate({ calendarId: 'calendar-gregorian', year: 1890, month: 3, day: 5 }, calendars),
    ).toBe('5 de março de 1890');
    expect(formatDate({ year: 30, era: 'bc' }, calendars)).toBe('30 a.C.');
    expect(
      formatDate(
        { calendarId: 'aurora', era: 'ec', year: 12, month: 1, day: 2, hour: 14, minute: 5 },
        calendars,
      ),
    ).toBe('2 de Geada de 12 Era das Cinzas, 14h05');
    expect(formatDate({ calendarId: 'aurora', year: 12, month: 1, hour: 9 }, calendars)).toBe(
      'Geada de 12, 9h',
    );
  });
});
