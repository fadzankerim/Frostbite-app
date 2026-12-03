import { describe, expect, it } from 'vitest';

import type { MyBadge } from '../api/badges';
import { groupByRole, progressRatio, tierPoints, unseen } from './badges';
import { cycle, keyToIndex } from './nav';
import { passwordStrength } from './passwordStrength';
import { safeNext } from './safeNext';
import { formatClock, secondsLeft } from './session';
import { calendarLink, charCount, hikerShareText, preferredCalendar, shareHref, tourShareLink } from './share';
import { wrapLines } from './shareCard';
import { safeExternalHref } from './social';

describe('safeNext (open redirect)', () => {
  it.each(['/profil', '/ture?x=1', '/a/b#c'])('dozvoljava %s', (p) => {
    expect(safeNext(p)).toBe(p);
  });

  it.each([
    // eslint-disable-next-line no-script-url, no-restricted-syntax -- test namjerno provjerava odbijanje
    'https://zlo.example/', '//zlo.example', '/\\zlo.example', '\\\\zlo.example', 'javascript:alert(1)',
    'zlo.example', '/\nzlo', '/\tx', '', null, undefined, ' /profil', 'http:/zlo.example', '/'.padEnd(3000, 'a'),
  ])('odbija %s', (p) => {
    expect(safeNext(p as string, '/fallback')).toBe('/fallback');
  });

  it('normalizuje putanju', () => {
    expect(safeNext('/a/../profil')).toBe('/profil');
  });
});

describe('passwordStrength', () => {
  it('kratka lozinka je 0', () => expect(passwordStrength('Kratka1!')).toBe(0));
  it('duga ali jednolična je slaba', () => expect(passwordStrength('aaaaaaaaaaaa')).toBe(1));
  it('raznolika i duga je odlična', () => expect(passwordStrength('Snijeg-Na-Bjelasnici-42')).toBe(4));
});

describe('session', () => {
  it('broji unazad od zadanih 2 sata', () => {
    expect(secondsLeft(1_000, 1_000)).toBe(7200);
    expect(secondsLeft(61_000, 1_000)).toBe(7140);
    expect(secondsLeft(10_000_000, 0)).toBe(0);
  });
  it('koristi trajanje koje javi server', () => {
    expect(secondsLeft(61_000, 1_000, 1800)).toBe(1740);
    expect(secondsLeft(1_000, 1_000, 14 * 86_400)).toBe(1_209_600);
  });
  it('formatira sat', () => {
    expect(formatClock(1800)).toBe('30:00');
    expect(formatClock(65)).toBe('01:05');
  });
});

describe('format', async () => {
  const { plural, toDms, countdown, mailtoHref, telHref, formatPrice } = await import('./format');
  it('množina', () => {
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => plural(n, ['tura', 'ture', 'tura!']))).toEqual(
      ['tura', 'ture', 'tura!', 'tura!', 'tura!', 'tura', 'ture', 'tura!', 'tura!']);
  });
  it('DMS', () => expect(toDms(43.7155, 'N', 'S')).toBe('43°42\'55.8"N'));
  it('odbrojavanje', () => {
    expect(countdown(new Date(1_000 + 90 * 60_000).toISOString(), 1_000)).toBe('1h 30min');
    expect(countdown(new Date(0).toISOString(), 1_000)).toBeNull();
  });
  it('mailto/tel samo za ispravne vrijednosti', () => {
    expect(mailtoHref('info@pd.ba')).toBe('mailto:info@pd.ba');
    expect(mailtoHref('x@y.ba?bcc=svi@zlo.example')).toBeNull();   // ubacivanje dodatnih primalaca
    // eslint-disable-next-line no-script-url, no-restricted-syntax -- test namjerno provjerava odbijanje
    expect(mailtoHref('javascript:alert(1)//@x.y')).toBeNull();
    expect(telHref('+387 61 123-456')).toBe('tel:+38761123456');
    expect(telHref('061; DROP')).toBeNull();
  });
  it('cijena', () => {
    expect(formatPrice(0)).toBe('Besplatno');
    expect(formatPrice(10)).toBe('10,00 KM');
  });
  it('datumi na bosanskom, u zoni Europe/Sarajevo', async () => {
    const { formatDateTime, formatLong, formatMonth, formatDay, formatNumber, formatTime, formatShortDay } = await import('./format');
    const iso = '2026-12-02T07:00:00Z';                       // 08:00 u Sarajevu (zimsko vrijeme)
    expect(formatDateTime(iso)).toBe('sri, 02.12. · 08:00');
    expect(formatLong(iso)).toBe('srijeda, 02.12.2026. u 08:00');
    expect(formatMonth(iso)).toBe('dec');
    expect(formatDay('2026-12-31T23:30:00Z')).toBe('01');      // već je 1. januar u Sarajevu
    expect(formatNumber(12.5)).toBe('12,5');
    expect(formatNumber(5600)).toBe('5\u00a0600');
    expect(formatTime(iso)).toBe('08:00');
    expect(formatShortDay(iso)).toBe('sri 02.12.');
    expect(formatNumber(-6.7)).toBe('−6,7');
  });
});

describe('filteri iz URL-a', async () => {
  const { cleanFilters } = await import('../api/public');
  it('propušta samo ispravne vrijednosti', () => {
    const p = new URLSearchParams({ q: '  Bjelašnica ', difficulty: 'LAKA', club: '3', date_from: '2026-12-01', status: 'NACRT' });
    expect(cleanFilters(p)).toEqual({ q: 'Bjelašnica', difficulty: 'LAKA', club: '3', date_from: '2026-12-01' });
    const bad = new URLSearchParams({ difficulty: '<script>', club: '1 OR 1=1', date_to: '01.12.2026' });
    expect(cleanFilters(bad)).toEqual({});
  });
});

describe('sličica rute', async () => {
  const { routeTracePath } = await import('../components/TourCard');
  it('ostaje unutar okvira', () => {
    const r = routeTracePath([[43.7, 18.2], [43.75, 18.3], [43.72, 18.25]]);
    expect(r).not.toBeNull();
    const nums = r!.d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...nums)).toBeLessThanOrEqual(120);
  });
  it('bez rute', () => expect(routeTracePath([])).toBeNull());
});

describe('ID iz URL-a', async () => {
  const { parseId } = await import('../api/public');
  it.each([['1', 1], ['42', 42], ['abc', null], ['0', null], ['-1', null], ['1.5', null], ['1e3', null], ['', null], [undefined, null], ['9999999999', null]])(
    '%s -> %s', (raw, out) => expect(parseId(raw as string | undefined)).toBe(out));
});

describe('panel admina: ruta i grafikon', async () => {
  const { reducePoints, MAX_POINTS } = await import('./route');
  const { niceScale } = await import('../components/ColumnChart');
  it('ruta se svodi na najviše 500 tačaka i zadržava krajeve', () => {
    const pts = Array.from({ length: 5000 }, (_, i) => [43 + i * 0.0001, 18 + Math.sin(i / 50) * 0.01] as [number, number]);
    const out = reducePoints(pts);
    expect(out.length).toBeLessThanOrEqual(MAX_POINTS);
    expect(out[0]).toEqual(pts[0]);
  });
  it('kratka ruta ostaje ista', () => {
    const pts: [number, number][] = [[43, 18], [43.1, 18.1], [43.2, 18]];
    expect(reducePoints(pts)).toEqual(pts);
  });
  it.each([[0, 4, 1], [7, 8, 2], [23, 30, 10], [180, 200, 50], [1234, 1500, 500]])('skala za %i -> max %i, korak %i', (v, max, step) => {
    expect(niceScale(v)).toEqual({ max, step });
  });
});

describe('početna stranica po ulozi', async () => {
  const { landingFor } = await import('../components/guards');
  it.each([
    [{ systemAdmin: true, clubAdmin: false, guide: false, organizer: false }, '/sistem'],
    [{ systemAdmin: false, clubAdmin: true, guide: true, organizer: false }, '/upravljanje'],
    [{ systemAdmin: false, clubAdmin: false, guide: true, organizer: false }, '/vodic'],
    [{ systemAdmin: false, clubAdmin: false, guide: false, organizer: false }, '/'],
  ])('%o -> %s', (roles, path) => expect(landingFor(roles)).toBe(path));
});

describe('bedževi', () => {
  const b = (code: string, role: MyBadge['role'], earned = false, seen = true): MyBadge => ({
    code, name: code, description: '', role, tier: 1, icon: 'peak', earned, seen, awardedAt: null, progress: 0, goal: 1,
  });

  it('grupiše po ulozi stalnim redoslijedom i izostavlja prazne', () => {
    const g = groupByRole([b('s', 'SISTEM'), b('p', 'PLANINAR'), b('p2', 'PLANINAR')]);
    expect(g.map((x) => [x.role, x.badges.length])).toEqual([['PLANINAR', 2], ['SISTEM', 1]]);
  });

  it('novi su samo osvojeni a neviđeni', () => {
    expect(unseen([b('a', 'PLANINAR', true, false), b('b', 'PLANINAR', true, true), b('c', 'PLANINAR', false, false)])
      .map((x) => x.code)).toEqual(['a']);
    expect(unseen(undefined)).toEqual([]);
  });

  it('napredak je u opsegu 0..1', () => {
    expect(progressRatio(3, 5)).toBe(0.6);
    expect(progressRatio(9, 5)).toBe(1);
    expect(progressRatio(-1, 5)).toBe(0);
    expect(progressRatio(1, 0)).toBe(0);
  });

  it('obris po nivou', () => {
    expect(tierPoints(1, 0, 0, 10)).toBeNull();
    expect(tierPoints(2, 0, 0, 10)?.split(' ')).toHaveLength(6);
    expect(tierPoints(3, 0, 0, 10)?.split(' ')).toHaveLength(24);
  });
});

describe('navigacija koraka', () => {
  it('kružno pomjeranje', () => {
    expect(cycle(3, 1, 4)).toBe(0);
    expect(cycle(0, -1, 4)).toBe(3);
    expect(cycle(1, 1, 0)).toBe(0);
  });
  it('tipke', () => {
    expect(keyToIndex('ArrowRight', 2, 3)).toBe(0);
    expect(keyToIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(keyToIndex('Home', 2, 3)).toBe(0);
    expect(keyToIndex('End', 0, 3)).toBe(2);
    expect(keyToIndex('a', 0, 3)).toBeNull();
  });
});

describe('safeExternalHref (linkovi na mreže)', () => {
  it.each(['https://www.facebook.com/pd', 'https://invite.viber.com/?g2=AQB123', 'https://pd.ba/'])('dozvoljava %s', (u) => {
    expect(safeExternalHref(u)).toBe(u);
  });

  it.each([
    // eslint-disable-next-line no-script-url, no-restricted-syntax -- test namjerno provjerava odbijanje
    'javascript:alert(1)', 'http://pd.ba/', '//pd.ba', 'data:text/html,x', 'https://user:pw@pd.ba/', ' https://pd.ba/',
    'https://', '', null, undefined, 42, `https://pd.ba/${'a'.repeat(200)}`,
  ])('odbija %s', (u) => {
    expect(safeExternalHref(u)).toBeNull();
  });
});

describe('shareHref (ručno dijeljenje ture)', () => {
  const link = 'https://frostbite.example/ture/7?izvor=x';
  const text = 'Tura & "Vlašić"\n📅 subota #1';

  it('Facebook dobija samo kodiran link', () => {
    expect(shareHref('facebook', text, link)).toBe(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`);
  });

  it('WhatsApp, Viber i email nose kodiran tekst', () => {
    expect(shareHref('whatsapp', text, link)).toBe(`https://wa.me/?text=${encodeURIComponent(text)}`);
    expect(shareHref('viber', text, link)).toBe(`viber://forward?text=${encodeURIComponent(text)}`);
    expect(shareHref('email', text, link, 'Naslov & više')).toBe(`mailto:?subject=Naslov%20%26%20vi%C5%A1e&body=${encodeURIComponent(text)}`);
  });

  it('Instagram nema link za dijeljenje', () => expect(shareHref('instagram', text, link)).toBeNull());

  // eslint-disable-next-line no-script-url, no-restricted-syntax -- test namjerno provjerava odbijanje
  it.each(['http://frostbite.example/ture/7', 'javascript:alert(1)', ''])('odbija link ture %s', (bad) => {
    expect(shareHref('whatsapp', text, bad)).toBeNull();
  });

  it('broji kodne tačke, ne UTF-16 jedinice', () => expect(charCount('⛰️a📅')).toBe(4));
});

describe('wrapLines (naslov na kartici)', () => {
  const measure = (s: string) => s.length;   // 1 znak = 1 jedinica

  it('prelama po riječima', () => {
    expect(wrapLines(measure, 'Vlašić preko Paljenika', 12, 3)).toEqual(['Vlašić preko', 'Paljenika']);
  });

  it('skraćuje višak redova i dodaje …', () => {
    const lines = wrapLines(measure, 'jedan dva tri četiri pet šest sedam', 9, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.endsWith('…')).toBe(true);
    expect(lines.every((l) => l.length <= 9)).toBe(true);
  });

  it('skraćuje predugu riječ', () => {
    expect(wrapLines(measure, 'Supermegadugarijec', 8, 2)).toEqual(['Superme…']);
  });
});

describe('dijeljenje ture (planinar)', () => {
  it('link s izvorom i bez njega', () => {
    expect(tourShareLink('https://frostbite.example', 7, 'viber')).toBe('https://frostbite.example/ture/7?izvor=viber');
    expect(tourShareLink('https://frostbite.example', 7)).toBe('https://frostbite.example/ture/7');
  });

  it('tekst: naziv, društvo, polazak i link', () => {
    expect(hikerShareText({ name: 'Igman', club: 'PD B', when: 'petak, 18.12.2026. u 08:00' }, 'https://x.ba/ture/3'))
      .toBe('⛰️ Igman (PD B)\n📅 petak, 18.12.2026. u 08:00\nhttps://x.ba/ture/3');
  });
});

describe('kalendar', () => {
  const links = {
    google: 'https://calendar.google.com/calendar/render?action=TEMPLATE',
    outlook: 'https://outlook.live.com/calendar/0/deeplink/compose?x=1',
    ics: '/api/tours/5/calendar.ics',
  };
  it('bira kalendar po uređaju', () => {
    expect(preferredCalendar('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('apple');
    expect(preferredCalendar('Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)')).toBe('apple');
    expect(preferredCalendar('Mozilla/5.0 (Linux; Android 15; Pixel 9)')).toBe('google');
    expect(preferredCalendar('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('google');
    expect(preferredCalendar('')).toBe('google');
  });
  it('propušta samo očekivane adrese', () => {
    expect(calendarLink(links, 'google')).toBe(links.google);
    expect(calendarLink(links, 'ics')).toBe(links.ics);
    expect(calendarLink({ ...links, google: 'https://zlo.example/calendar.google.com' }, 'google')).toBeNull();
    expect(calendarLink({ ...links, outlook: 'http://outlook.live.com/calendar/' }, 'outlook')).toBeNull();
    expect(calendarLink({ ...links, ics: '//zlo.example/api/tours/' }, 'ics')).toBeNull();
  });
});
