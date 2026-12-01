import { describe, expect, it } from 'vitest';

import {
  addDays, dayLabel, layoutDay, monthGrid, monthKey, monthLabel, monthWeeks, parseDay, parseMonth, parseView, rangeLabel,
  shiftAnchor, shiftMonth, visibleMonths, weekDays, weekStart,
} from './calendar';
import { dayKey } from './format';

describe('kalendar vodiča', () => {
  it('mjesec iz URL-a', () => {
    expect(parseMonth('2026-12')).toEqual({ year: 2026, month: 12 });
    for (const bad of ['2026-13', '2026-1', '1999-01', 'x', '', null, undefined]) expect(parseMonth(bad)).toBeNull();
    expect(monthKey({ year: 2027, month: 3 })).toBe('2027-03');
    expect(monthLabel({ year: 2026, month: 6 })).toBe('juni 2026.');
  });

  it('pomjeranje preko godine', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth({ year: 2026, month: 5 }, 14)).toEqual({ year: 2027, month: 7 });
  });

  it('sedmice počinju ponedjeljkom', () => {
    const dec = monthGrid({ year: 2026, month: 12 });          // 1.12.2026. je utorak
    expect(dec[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(dec.at(-1)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null]);
    expect(monthGrid({ year: 2027, month: 2 })).toHaveLength(4);   // februar 2027: od ponedjeljka, 28 dana
    expect(monthGrid({ year: 2028, month: 2 }).flat().filter(Boolean)).toHaveLength(29);
  });

  it('dan ture u Sarajevu', () => {
    expect(dayKey('2026-12-31T23:30:00Z')).toBe('2027-01-01');
    expect(dayKey('2026-06-30T21:59:00Z')).toBe('2026-06-30');   // ljetno vrijeme: 23:59
    expect(dayLabel('2026-12-05')).toBe('subota, 5. decembra');
  });
});

describe('prikazi kalendara', () => {
  it('dan i prikaz iz URL-a', () => {
    expect(parseDay('2026-12-05')).toBe('2026-12-05');
    for (const bad of ['2026-02-30', '2026-13-01', '1999-01-01', '2026-1-1', 'x', null]) expect(parseDay(bad)).toBeNull();
    expect(parseView('sedmica')).toBe('sedmica');
    expect(parseView('week')).toBeNull();
  });

  it('sedmice i pomjeranje', () => {
    expect(weekStart('2026-12-06')).toBe('2026-11-30');             // nedjelja -> ponedjeljak prije
    expect(weekDays('2026-12-01').at(-1)).toBe('2026-12-06');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftAnchor('sedmica', '2026-12-29', 1)).toBe('2027-01-05');
    expect(shiftAnchor('mjesec', '2026-01-31', 1)).toBe('2026-02-01');
    expect(visibleMonths('sedmica', '2026-12-01')).toEqual(['2026-11', '2026-12']);
    expect(visibleMonths('mjesec', '2026-12-15')).toEqual(['2026-12']);
    const weeks = monthWeeks({ year: 2026, month: 12 });
    expect(weeks[0]?.[0]).toBe('2026-11-30');
    expect(weeks.at(-1)?.at(-1)).toBe('2027-01-03');
  });

  it('naslovi', () => {
    expect(rangeLabel('mjesec', '2026-12-05')).toBe('decembar 2026.');
    expect(rangeLabel('sedmica', '2026-12-09')).toBe('7. – 13. decembra 2026.');
    expect(rangeLabel('sedmica', '2026-12-01')).toBe('30. nov – 6. dec 2026.');
    expect(rangeLabel('sedmica', '2026-12-30')).toBe('28. dec 2026. – 3. jan 2027.');
    expect(rangeLabel('dan', '2026-12-05')).toBe('subota, 5. decembra 2026.');
  });

  it('preklapanja u danu', () => {
    const r = layoutDay([{ id: 1, start: 480, end: 900 }, { id: 2, start: 540, end: 600 }, { id: 3, start: 610, end: 700 }, { id: 4, start: 1000, end: 1100 }]);
    const by = Object.fromEntries(r.map((x) => [x.id, [x.lane, x.lanes]]));
    expect(by).toEqual({ 1: [0, 2], 2: [1, 2], 3: [1, 2], 4: [0, 1] });
  });
});
