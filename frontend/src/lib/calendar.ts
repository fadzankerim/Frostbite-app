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
