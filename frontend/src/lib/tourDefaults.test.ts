import { describe, expect, it } from 'vitest';

import {
  deadlineOffset, mergeEquipment, nextOccurrence, parseLocal, season, suggestDeadline, suggestEquipment, toLocal,
} from './tourDefaults';

const NOW = new Date(2026, 10, 30, 12, 0);   // 30. 11. 2026. 12:00 lokalno

describe('zadane vrijednosti ture', () => {
  it('lokalno vrijeme tam-amo', () => {
    expect(toLocal(parseLocal('2026-12-05T07:30')!)).toBe('2026-12-05T07:30');
    for (const bad of ['', '2026-12-05', '2026-12-05 07:30', 'x']) expect(parseLocal(bad)).toBeNull();
  });

  it('rok prijave 2 dana prije polaska', () => {
    expect(suggestDeadline('2026-12-10T07:00', NOW)).toBe('2026-12-08T07:00');
  });

  it('blizak polazak: 2 sata prije; prošao polazak: bez prijedloga', () => {
    expect(suggestDeadline('2026-12-01T08:00', NOW)).toBe('2026-12-01T06:00');
    expect(suggestDeadline('2026-11-30T13:00', NOW)).toBeNull();
    expect(suggestDeadline('2026-11-29T08:00', NOW)).toBeNull();
    expect(suggestDeadline('', NOW)).toBeNull();
  });

  it('rok prijave s razmakom originalne ture', () => {
    const off = deadlineOffset('2026-06-06T07:00', '2026-06-03T20:00');
    expect(suggestDeadline('2026-12-12T07:00', NOW, off)).toBe('2026-12-09T20:00');
    expect(deadlineOffset('2026-06-06T07:00', '2026-06-07T07:00')).toBe(2 * 86_400_000);   // neispravan -> zadano
  });

  it('ponovljena tura: isti dan u sedmici i sat, najmanje 7 dana od danas', () => {
    const next = nextOccurrence('2026-06-06T07:00', NOW)!;        // subota
    expect(next).toBe('2026-12-12T07:00');
    expect(parseLocal(next)!.getDay()).toBe(6);
    expect(nextOccurrence('2027-03-01T08:00', NOW)).toBe('2027-03-01T08:00');   // već u budućnosti
    expect(nextOccurrence('2026-12-03T08:00', NOW)).toBe('2026-12-10T08:00');   // preblizu -> sedmicu kasnije
    expect(nextOccurrence('nije datum', NOW)).toBeNull();
  });

  it('sezone', () => {
    expect([1, 3, 4, 6, 9, 11, 12].map(season)).toEqual(['zima', 'zima', 'proljece', 'ljeto', 'jesen', 'zima', 'zima']);
  });

  it('oprema po težini, sezoni i trajanju', () => {
    const winterHard = suggestEquipment('VRLO_TESKA', '2027-01-16T06:00', 9);
    expect(winterHard).toEqual(expect.arrayContaining(['Dereze ili mikrodereze', 'Čeona lampa', 'Štapovi za hodanje', 'Gamašne']));
    const summerEasy = suggestEquipment('LAKA', '2027-07-10T08:00', 3);
    expect(summerEasy).toContain('Zaštita od sunca (kapa, krema, naočale)');
    expect(summerEasy).toContain('Voda (najmanje 2 l)');
    expect(summerEasy.join()).not.toMatch(/Dereze|Čeona|Štapovi|Gamašne/);
    expect(suggestEquipment('SREDNJA', '2027-04-10T08:00', '')).toContain('Topli sloj (flis ili lagana jakna)');
  });

  it('spajanje opreme: bez duplikata i u granici dužine', () => {
    expect(mergeEquipment('', ['A', 'B'])).toBe('A\nB');
    expect(mergeEquipment('ruksak, štapovi', ['Ruksak', 'Voda'])).toBe('ruksak, štapovi\nVoda');
    expect(mergeEquipment('x'.repeat(995), ['Ruksak', 'Voda'], 1000)).toBe('x'.repeat(995));
    expect(mergeEquipment('x'.repeat(990), ['Ruksak', 'Voda'], 1000)).toBe(`${'x'.repeat(990)}\nRuksak`);
  });
});
