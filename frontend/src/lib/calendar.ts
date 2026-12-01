// Mreža mjeseca za kalendar vodiča. Dani su ključevi "YYYY-MM-DD" u vremenskoj zoni aplikacije
// (dayKey iz format.ts), pa tura u 23:30 po Sarajevu pada na pravi dan i u drugim zonama.

export const MONTHS = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'avgust', 'septembar',
  'oktobar', 'novembar', 'decembar'];
const MONTHS_GEN = ['januara', 'februara', 'marta', 'aprila', 'maja', 'juna', 'jula', 'avgusta', 'septembra',
  'oktobra', 'novembra', 'decembra'];
export const WEEKDAYS = ['pon', 'uto', 'sri', 'čet', 'pet', 'sub', 'ned'];

export type Month = { year: number; month: number };       // month: 1-12

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12" -> {2026, 12}; sve ostalo (i van 2000-2100) -> null. */
export function parseMonth(raw: string | null | undefined): Month | null {
  const m = /^(\d{4})-(\d{2})$/.exec(raw ?? '');
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  return year >= 2000 && year <= 2100 && month >= 1 && month <= 12 ? { year, month } : null;
}

export const monthKey = ({ year, month }: Month) => `${year}-${pad(month)}`;
export const monthLabel = ({ year, month }: Month) => `${MONTHS[month - 1]} ${year}.`;

export function shiftMonth({ year, month }: Month, delta: number): Month {
  const i = year * 12 + (month - 1) + delta;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

/** Sedmice mjeseca (ponedjeljak prvi). Dan van mjeseca je null. */
export function monthGrid({ year, month }: Month): (string | null)[][] {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;      // 0 = ponedjeljak
  const cells: (string | null)[] = [...Array<null>(lead).fill(null),
    ...Array.from({ length: days }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** "2026-12-05" -> "subota, 5. decembra" */
export function dayLabel(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const wd = (new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1)).getUTCDay() + 6) % 7;
  const full = ['ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota', 'nedjelja'][wd];
  return `${full}, ${d}. ${MONTHS_GEN[(m ?? 1) - 1]}`;
}

// --- prikazi mjesec / sedmica / dan / lista (TourCalendar) -----------------------------
export type CalView = 'mjesec' | 'sedmica' | 'dan' | 'lista';
export const VIEWS: { key: CalView; label: string; short: string }[] = [
  { key: 'dan', label: 'Dan', short: 'D' }, { key: 'sedmica', label: 'Sedmica', short: 'S' },
  { key: 'mjesec', label: 'Mjesec', short: 'M' }, { key: 'lista', label: 'Lista', short: 'L' },
];
export const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'avg', 'sep', 'okt', 'nov', 'dec'];

export const parseView = (raw: string | null | undefined): CalView | null =>
  VIEWS.find((v) => v.key === raw)?.key ?? null;

const toUtc = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1));
};
const fromUtc = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** "2026-12-05" iz URL-a; nepostojeći dan (31.2.) i van 2000-2100 -> null. */
export function parseDay(raw: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw ?? '');
  if (!m || !parseMonth(`${m[1]}-${m[2]}`)) return null;
  return fromUtc(toUtc(m[0])) === m[0] ? m[0] : null;
}

export const addDays = (key: string, n: number) => {
  const d = toUtc(key);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
};
/** 0 = ponedjeljak ... 6 = nedjelja */
export const weekdayIndex = (key: string) => (toUtc(key).getUTCDay() + 6) % 7;
export const weekStart = (key: string) => addDays(key, -weekdayIndex(key));
export const weekDays = (key: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(key), i));
export const monthOf = (key: string): Month => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) });
export const dayNum = (key: string) => Number(key.slice(8));

/** Sedmice mjeseca sa danima susjednih mjeseci (prikaz kao u Teamsu, uvijek pune sedmice). */
export function monthWeeks(month: Month): string[][] {
  const first = `${monthKey(month)}-01`;
  const last = addDays(`${monthKey(shiftMonth(month, 1))}-01`, -1);
  const weeks: string[][] = [];
  for (let d = weekStart(first); d <= last; d = addDays(d, 7)) weeks.push(weekDays(d));
  return weeks;
}

/** Mjeseci čije ture treba učitati za prikaz (sedmica može preći u sljedeći mjesec). */
export function visibleMonths(view: CalView, key: string): string[] {
  const keys = view === 'sedmica' ? [weekStart(key), addDays(weekStart(key), 6)] : [key];
  return [...new Set(keys.map((k) => k.slice(0, 7)))];
}

/** Dani koje prikaz pokriva (za filtriranje i sažetak). */
export function visibleDays(view: CalView, key: string): string[] {
  if (view === 'dan') return [key];
  if (view === 'sedmica') return weekDays(key);
  return monthGrid(monthOf(key)).flat().filter((d): d is string => d !== null);
}

/** Pomjeranje strelicama: dan, sedmica ili mjesec (lista ide po mjesecima). */
export function shiftAnchor(view: CalView, key: string, dir: number): string {
  if (view === 'dan') return addDays(key, dir);
  if (view === 'sedmica') return addDays(key, 7 * dir);
  return `${monthKey(shiftMonth(monthOf(key), dir))}-01`;
}

/** Naslov prikaza: "decembar 2026.", "30. nov – 6. dec 2026.", "subota, 5. decembra 2026." */
export function rangeLabel(view: CalView, key: string): string {
  if (view === 'dan') return `${dayLabel(key)} ${key.slice(0, 4)}.`;
  if (view !== 'sedmica') return monthLabel(monthOf(key));
  const [a, b] = [weekStart(key), addDays(weekStart(key), 6)];
  const [ma, mb] = [monthOf(a), monthOf(b)];
  if (ma.month === mb.month) return `${dayNum(a)}. – ${dayNum(b)}. ${MONTHS_GEN[mb.month - 1]} ${mb.year}.`;
  const left = `${dayNum(a)}. ${MONTHS_SHORT[ma.month - 1]}${ma.year !== mb.year ? ` ${ma.year}.` : ''}`;
  return `${left} – ${dayNum(b)}. ${MONTHS_SHORT[mb.month - 1]} ${mb.year}.`;
}

/** Raspored preklapanja u danu (kao u Teamsu): svaka tura dobija kolonu i broj kolona svoje grupe. */
export function layoutDay<T extends { start: number; end: number }>(items: T[]): (T & { lane: number; lanes: number })[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: (T & { lane: number; lanes: number })[] = [];
  let group: (T & { lane: number; lanes: number })[] = [];
  let groupEnd = -Infinity;
  const flush = () => {
    const lanes = Math.max(1, ...group.map((g) => g.lane + 1));
    for (const g of group) g.lanes = lanes;
    out.push(...group);
    group = [];
  };
  for (const it of sorted) {
    if (it.start >= groupEnd && group.length) flush();
    const taken = new Set(group.filter((g) => g.end > it.start).map((g) => g.lane));
    let lane = 0;
    while (taken.has(lane)) lane++;
    group.push({ ...it, lane, lanes: 1 });
    groupEnd = Math.max(groupEnd, it.end);
  }
  if (group.length) flush();
  return out;
}
