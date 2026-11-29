// Pametne zadane vrijednosti za formu ture (P23): rok prijave, termin ponovljene ture i prijedlog
// opreme. Čiste funkcije bez Reacta; vrijeme je lokalno, u formatu polja datetime-local
// (YYYY-MM-DDTHH:MM). Sve su samo prijedlozi: admin ih vidi i mijenja, a provjerava ih server.
import type { DifficultyCode } from '../api/public';

const DAY = 86_400_000;
export const DEFAULT_DEADLINE_MS = 2 * DAY;

const pad = (n: number) => String(n).padStart(2, '0');

export function parseLocal(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const d = new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toLocal(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Rok prijave: polazak minus `offsetMs` (zadano 2 dana). Ako bi to bilo u prošlosti, 2 sata prije
 *  polaska; ako je i polazak preblizu ili prošao, nema prijedloga. */
export function suggestDeadline(startAt: string, now: Date, offsetMs = DEFAULT_DEADLINE_MS): string | null {
  const start = parseLocal(startAt);
  if (!start || start <= now) return null;
  const d = new Date(start.getTime() - offsetMs);
  if (d > now) return toLocal(d);
  const late = new Date(start.getTime() - 2 * 3_600_000);
  return late > now ? toLocal(late) : null;
}

/** Termin ponovljene ture: isti dan u sedmici i isto vrijeme, prvi put najmanje 7 dana od danas.
 *  Pomjera se po kalendarskim danima, pa prelaz na ljetno vrijeme ne mijenja sat polaska. */
export function nextOccurrence(originalStart: string, now: Date): string | null {
  const start = parseLocal(originalStart);
  if (!start) return null;
  const min = now.getTime() + 7 * DAY;
  const weeks = Math.max(0, Math.ceil((min - start.getTime()) / (7 * DAY)));
  const d = new Date(start);
  d.setDate(d.getDate() + weeks * 7);
  while (d.getTime() < min) d.setDate(d.getDate() + 7);
  return toLocal(d);
}

/** Razmak polazak - rok prijave originalne ture (za kopiju); zadano 2 dana ako nije ispravan. */
export function deadlineOffset(startAt: string, deadline: string): number {
  const s = parseLocal(startAt);
  const d = parseLocal(deadline);
  return s && d && d <= s ? s.getTime() - d.getTime() : DEFAULT_DEADLINE_MS;
}

type Season = 'zima' | 'proljece' | 'ljeto' | 'jesen';

export function season(month: number): Season {          // 1-12
  if (month === 12 || month <= 3) return 'zima';
  if (month <= 5) return 'proljece';
  if (month <= 8) return 'ljeto';
  return month === 11 ? 'zima' : 'jesen';                  // novembar u planini je već zimski
}

const HARD: DifficultyCode[] = ['TESKA', 'VRLO_TESKA'];

/** Prijedlog opreme po težini, sezoni (mjesec polaska) i trajanju. */
export function suggestEquipment(difficulty: DifficultyCode, startAt: string, durationH: number | string): string[] {
  const start = parseLocal(startAt);
  const s = season(start ? start.getMonth() + 1 : new Date().getMonth() + 1);
  const hours = Number(durationH) || 0;
  const hard = HARD.includes(difficulty);
  const out = [
    'Planinarske cipele s dubokim profilom',
    'Ruksak',
    s === 'ljeto' || hard ? 'Voda (najmanje 2 l)' : 'Voda (najmanje 1,5 l)',
    'Hrana za put',
    'Jakna za kišu i vjetar',
  ];
  if (s === 'zima') out.push('Topla slojevita odjeća, kapa i rukavice', 'Gamašne', 'Termos s toplim napitkom');
  else if (s === 'ljeto') out.push('Zaštita od sunca (kapa, krema, naočale)');
  else out.push('Topli sloj (flis ili lagana jakna)');
  if (hard) out.push('Štapovi za hodanje');
  if (hard && s === 'zima') out.push('Dereze ili mikrodereze');
  if (hours >= 7 || (s === 'zima' && hours >= 5)) out.push('Čeona lampa');
  out.push('Lični lijekovi i mala prva pomoć', 'Lična karta');
  return out;
}

/** Dodaje predložene stavke koje već nisu u tekstu (jedna po redu), u granici dužine polja. */
export function mergeEquipment(current: string, items: string[], maxLength = 1000): string {
  const have = current.toLowerCase();
  const missing = items.filter((i) => !have.includes(i.toLowerCase()));
  let out = current.trimEnd();
  for (const i of missing) {
    const next = out ? `${out}\n${i}` : i;
    if (next.length > maxLength) break;
    out = next;
  }
  return out;
}
