import { describe, expect, it } from 'vitest';

import { dayLabel, monthGrid, monthKey, monthLabel, parseMonth, shiftMonth } from './calendar';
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
