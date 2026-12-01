// Kalendar tura u stilu Teamsa: prikazi Dan / Sedmica / Mjesec / Lista, vremenska mreža po satima,
// mini kalendar i filteri sa strane, detalji ture u bočnom panelu. Zajednički za vodiča i društvo:
// stranica daje ture (items), kako se prikazuju (toEvent) i šta piše u detaljima (renderDetail).
// Prikaz i dan su u URL-u (?prikaz=sedmica&dan=2026-12-05), pa se mogu sačuvati i podijeliti.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import type { DifficultyCode } from '../api/public';
import {
  dayLabel, dayNum, layoutDay, monthKey, monthLabel, monthOf, monthWeeks, parseDay, parseMonth, parseView,
  MONTHS_SHORT, rangeLabel, shiftAnchor, shiftMonth, VIEWS, visibleDays, WEEKDAYS, weekdayIndex, weekDays, type CalView, type Month,
} from '../lib/calendar';
import { dayKey, formatNumber, formatTime, plural } from '../lib/format';
import { Frosti } from './Frosti';
import { SceneArt } from './SceneArt';
import { DifficultyBadge } from './TourCard';
import './tour-calendar.css';

export type CalTone = 'green' | 'amber' | 'blue' | 'lilac' | 'coral' | 'gray';
export type CalCategory = { key: string; label: string; tone: CalTone };
export type CalEvent = {
  id: number; title: string; startAt: string; durationH: number; category: string;
  difficulty: { code: DifficultyCode; label: string };
  /** mjesto ili regija (druga linija događaja) */
  place?: string;
  /** kratki podaci za dan i listu, npr. "12 km · 900 m ↑ · 8/15" */
  meta?: string;
  /** upozorenje na događaju, npr. "Bez vodiča" */
  flag?: string;
  cancelled?: boolean;
};

const HOUR_PX = 48;
const todayKey = () => dayKey(new Date().toISOString());
const minuteOf = (iso: string) => {
  const [h, m] = formatTime(iso).split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const endMinute = (e: CalEvent) => minuteOf(e.startAt) + Math.round(e.durationH * 60);

/** "07:00 – 15:00", a za višednevnu turu "07:00 → (2 dana)" */
export function timeRange(e: Pick<CalEvent, 'startAt' | 'durationH'>): string {
  const start = minuteOf(e.startAt);
  const end = start + Math.round(e.durationH * 60);
  if (end <= 24 * 60) return `${hhmm(start)} – ${hhmm(end)}`;
  const days = Math.ceil(end / (24 * 60));
  return `${hhmm(start)} → ${days} ${plural(days, ['dan', 'dana', 'dana'])}`;
}

// --- URL stanje --------------------------------------------------------------------------
function narrowScreen() {
  return typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches;
}

/** Prikaz i dan iz URL-a. Stari link ?mjesec=2026-12 i dalje radi. Na telefonu je zadana lista. */
export function useCalendarParams() {
  const [params, setParams] = useSearchParams();
  const legacy = parseMonth(params.get('mjesec'));
  const today = todayKey();
  const view: CalView = parseView(params.get('prikaz')) ?? (narrowScreen() ? 'lista' : 'mjesec');
  const day = parseDay(params.get('dan')) ?? (legacy && !today.startsWith(monthKey(legacy)) ? `${monthKey(legacy)}-01` : today);
  const go = (v: CalView, d: string) => {
    const next: Record<string, string> = {};
    if (params.get('prikaz') || v !== view) next.prikaz = v;
    if (d !== todayKey()) next.dan = d;
    setParams(next);
  };
  return { view, day, go };
}

// --- dijelovi detalja (koriste stranice) ---------------------------------------------------
export function CalFacts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="tcal-facts">
      {items.map(([k, v]) => <div key={k}><dt className="label-mono">{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

export function CalFill({ taken, max, waiting }: { taken: number; max: number; waiting?: number | null }) {
  const pct = max > 0 ? Math.min(100, Math.round((taken / max) * 100)) : 0;
  return (
    <div className="tcal-fill">
      <div className="tcal-fill-head">
        <span className="label-mono">Popunjenost</span>
        <span className="mono">{taken}/{max}{waiting ? ` · ${waiting} čeka` : ''}</span>
      </div>
      <div className="tcal-fill-bar" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={taken}
        aria-label={`Prijavljeno ${taken} od ${max}`}>
        <span className={pct >= 100 ? 'is-full' : undefined} style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
    </div>
  );
}

// --- događaj -------------------------------------------------------------------------------
type Open = (id: number) => void;

function toneOf(e: CalEvent, cats: Map<string, CalCategory>): string {
  return `ev ev-${cats.get(e.category)?.tone ?? 'gray'}${e.cancelled ? ' is-cancelled' : ''}`;
}

function eventLabel(e: CalEvent, cats: Map<string, CalCategory>) {
  return [e.title, timeRange(e), cats.get(e.category)?.label, e.place, e.flag, e.cancelled ? 'otkazana' : null]
    .filter(Boolean).join(', ');
}

function Pill({ e, cats, onOpen }: { e: CalEvent; cats: Map<string, CalCategory>; onOpen: Open }) {
  return (
    <button type="button" className={`${toneOf(e, cats)} ev-pill`} onClick={() => onOpen(e.id)}
      aria-label={eventLabel(e, cats)} title={`${formatTime(e.startAt)} ${e.title}`}>
      {e.flag && <span className="ev-flag-dot" aria-hidden="true" />}
      <span className="mono ev-time">{formatTime(e.startAt)}</span> <span className="ev-title">{e.title}</span>
    </button>
  );
}

// --- vremenska mreža (sedmica i dan) ---------------------------------------------------------
function useNowMinute() {
  const [now, setNow] = useState(() => minuteOf(new Date().toISOString()));
  useEffect(() => {
    const t = window.setInterval(() => setNow(minuteOf(new Date().toISOString())), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

function TimeGrid({ days, byDay, cats, onOpen, onDay, wide }: {
  days: string[]; byDay: Map<string, CalEvent[]>; cats: Map<string, CalCategory>; onOpen: Open; onDay: (d: string) => void; wide: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const now = useNowMinute();
  const today = todayKey();
  const visible = days.flatMap((d) => byDay.get(d) ?? []);
  const first = Math.min(7 * 60, ...visible.map((e) => minuteOf(e.startAt)));
  const scrollKey = `${days[0]}|${first}`;

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = Math.max(0, (first / 60 - 0.5) * HOUR_PX);
  }, [scrollKey, first]);

  return (
    <div className={`tgrid${wide ? ' tgrid-day' : ''}`} style={{ '--cols': days.length } as CSSProperties}>
      <div className="tgrid-head" aria-hidden={wide ? 'true' : undefined}>
        <span className="tgrid-gutter" />
        {days.map((d) => (
          <button key={d} type="button" className={`tgrid-dayhead${d === today ? ' is-today' : ''}${weekdayIndex(d) >= 5 && !wide ? ' is-weekend' : ''}`}
            onClick={() => onDay(d)} aria-label={`${dayLabel(d)}: prikaz dana`} tabIndex={wide ? -1 : undefined}>
            <span className="label-mono">{WEEKDAYS[weekdayIndex(d)]}</span>
            <span className="tgrid-num">{dayNum(d)}</span>
          </button>
        ))}
      </div>
      <div className="tgrid-scroll" ref={scroller}>
        <div className="tgrid-body">
          <div className="tgrid-gutter tgrid-hours" aria-hidden="true">
            {Array.from({ length: 24 }, (_, h) => <span key={h} className="mono">{h ? `${String(h).padStart(2, '0')}:00` : ''}</span>)}
          </div>
          {days.map((d) => {
            const items = layoutDay((byDay.get(d) ?? []).map((e) => ({ e, start: minuteOf(e.startAt), end: Math.max(endMinute(e), minuteOf(e.startAt) + 30) })));
            return (
              <div key={d} className={`tgrid-col${weekdayIndex(d) >= 5 && !wide ? ' is-weekend' : ''}`} role="group" aria-label={dayLabel(d)}>
                {Array.from({ length: 24 }, (_, h) => <span key={h} className="tgrid-line" aria-hidden="true" />)}
                {d === today && (
                  <span className="tgrid-now" style={{ transform: `translateY(${(now / 60) * HOUR_PX}px)` }} aria-hidden="true" />
                )}
                {items.map(({ e, start, end, lane, lanes }) => {
                  const clipped = Math.min(end, 24 * 60);
                  const h = ((clipped - start) / 60) * HOUR_PX;
                  return (
                    <button key={e.id} type="button" className={`${toneOf(e, cats)} ev-block${h < 44 ? ' is-short' : ''}`}
                      aria-label={eventLabel(e, cats)} onClick={() => onOpen(e.id)}
                      style={{ top: (start / 60) * HOUR_PX, height: h - 2, left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }}>
                      <span className="ev-title">{e.title}</span>
                      <span className="mono ev-time">{timeRange(e)}</span>
                      {e.place && <span className="ev-place">{e.place}</span>}
                      {wide && (
                        <span className="ev-extra">
                          <DifficultyBadge code={e.difficulty.code} label={e.difficulty.label} />
                          {e.meta && <span className="mono">{e.meta}</span>}
                        </span>
                      )}
                      {e.flag && <span className="ev-flag">{e.flag}</span>}
                      {end > 24 * 60 && <span className="ev-cont" aria-hidden="true">↓</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// --- mjesec --------------------------------------------------------------------------------
function MonthGrid({ month, byDay, cats, onOpen, onDay }: {
  month: Month; byDay: Map<string, CalEvent[]>; cats: Map<string, CalCategory>; onOpen: Open; onDay: (d: string) => void;
}) {
  const today = todayKey();
  const key = monthKey(month);
  return (
    <div className="mgrid" role="grid" aria-label={monthLabel(month)}>
      <div className="mgrid-row mgrid-head" role="row">
        {WEEKDAYS.map((d, i) => <span key={d} role="columnheader" className={`label-mono${i >= 5 ? ' is-weekend' : ''}`}>{d}</span>)}
      </div>
      {monthWeeks(month).map((week) => (
        <div key={week[0]} className="mgrid-row" role="row">
          {week.map((d, i) => {
            const inMonth = d.startsWith(key);
            const events = inMonth ? byDay.get(d) ?? [] : [];
            const n = events.length;
            return (
              <div key={d} role="gridcell" className={`mgrid-cell${inMonth ? '' : ' is-out'}${d === today ? ' is-today' : ''}${i >= 5 ? ' is-weekend' : ''}`}>
                <button type="button" className="mgrid-day" onClick={() => onDay(d)}
                  aria-label={`${dayLabel(d)}: ${n ? `${n} ${plural(n, ['tura', 'ture', 'tura'])}` : 'nema tura'}`}>
                  <span className="mgrid-num mono">{dayNum(d)}{dayNum(d) === 1 && <span className="mgrid-mon">. {MONTHS_SHORT[monthOf(d).month - 1]}</span>}</span>
                </button>
                {n > 0 && (
                  <>
                    <span className="mgrid-dots" aria-hidden="true">
                      {events.slice(0, 4).map((e) => <span key={e.id} className={toneOf(e, cats)} />)}
                    </span>
                    <div className="mgrid-events">
                      {events.slice(0, 3).map((e) => <Pill key={e.id} e={e} cats={cats} onOpen={onOpen} />)}
                      {n > 3 && <button type="button" className="mgrid-more" onClick={() => onDay(d)}>+{n - 3} još</button>}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// --- lista (agenda) --------------------------------------------------------------------------
function Agenda({ days, byDay, cats, onOpen, empty }: {
  days: string[]; byDay: Map<string, CalEvent[]>; cats: Map<string, CalCategory>; onOpen: Open; empty: string;
}) {
  const today = todayKey();
  const withTours = days.filter((d) => byDay.get(d)?.length);
  if (!withTours.length) return <div className="tcal-empty"><Frosti mood="think" size={88} /><p className="muted">{empty}</p></div>;
  return (
    <ol className="agenda">
      {withTours.map((d) => (
        <li key={d} className={`agenda-day${d === today ? ' is-today' : ''}${d < today ? ' is-past' : ''}`}>
          <div className="agenda-date">
            <span className="agenda-num mono">{dayNum(d)}</span>
            <span className="label-mono">{WEEKDAYS[weekdayIndex(d)]}</span>
          </div>
          <ul className="agenda-list">
            {(byDay.get(d) ?? []).map((e) => (
              <li key={e.id}>
                <button type="button" className={`${toneOf(e, cats)} ev-row`} onClick={() => onOpen(e.id)} aria-label={eventLabel(e, cats)}>
                  <span className="mono ev-time">{timeRange(e)}</span>
                  <span className="ev-row-main">
                    <span className="ev-title">{e.title}</span>
                    <span className="ev-place">{[e.place, e.meta].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="ev-row-side">
                    <DifficultyBadge code={e.difficulty.code} label={e.difficulty.label} />
                    <span className="ev-cat">{e.cancelled ? 'Otkazana' : cats.get(e.category)?.label}</span>
                    {e.flag && <span className="ev-flag">{e.flag}</span>}
                  </span>
                  <span className="arrow" aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

// --- mini kalendar ---------------------------------------------------------------------------
function MiniMonth({ day, view, marked, onPick }: { day: string; view: CalView; marked: Set<string>; onPick: (d: string) => void }) {
  const anchor = monthOf(day);
  const [shown, setShown] = useState<{ anchor: string; month: Month }>({ anchor: monthKey(anchor), month: anchor });
  const month = shown.anchor === monthKey(anchor) ? shown.month : anchor;     // nova sedmica/mjesec -> prati prikaz
  const key = monthKey(month);
  const today = todayKey();
  const range = new Set(view === 'dan' ? [day] : view === 'sedmica' ? weekDays(day) : []);
  const move = (dir: number) => setShown({ anchor: monthKey(anchor), month: shiftMonth(month, dir) });
  return (
    <div className="mini">
      <div className="mini-head">
        <strong>{monthLabel(month)}</strong>
        <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label="Prethodni mjesec (mini kalendar)">‹</button>
        <button type="button" className="icon-btn" onClick={() => move(1)} aria-label="Sljedeći mjesec (mini kalendar)">›</button>
      </div>
      <div className="mini-grid" role="grid" aria-label={`Mini kalendar, ${monthLabel(month)}`}>
        {WEEKDAYS.map((w) => <span key={w} className="mini-wd" aria-hidden="true">{w.slice(0, 2)}</span>)}
        {monthWeeks(month).flat().map((d) => (
          <button key={d} type="button" onClick={() => onPick(d)} aria-label={dayLabel(d)} aria-current={d === today ? 'date' : undefined}
            className={`mini-day${d.startsWith(key) ? '' : ' is-out'}${d === today ? ' is-today' : ''}${range.has(d) ? ' is-range' : ''}${d === day ? ' is-picked' : ''}`}>
            <span className="mono">{dayNum(d)}</span>
            {marked.has(d) && <span className="mini-dot" aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}

// --- detalji -------------------------------------------------------------------------------
function Detail<T>({ item, e, cats, render, onClose }: {
  item: T; e: CalEvent; cats: Map<string, CalCategory>; render: (t: T) => ReactNode; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
  }, []);
  const cat = cats.get(e.category);
  return (
    <dialog ref={ref} className="tcal-sheet" aria-labelledby="tcal-sheet-title" onClose={onClose}
      onClick={(ev) => { if (ev.target === ref.current) ref.current?.close(); }}>
      <div className="tcal-sheet-body">
        <div className="tcal-sheet-art"><SceneArt seed={e.id} difficulty={e.difficulty.code} width={420} /></div>
        <button type="button" className="icon-btn tcal-sheet-close" onClick={() => ref.current?.close()} aria-label="Zatvori">×</button>
        <div className="tcal-sheet-head">
          <span className={`ev-tag ev-${cat?.tone ?? 'gray'}${e.cancelled ? ' is-cancelled' : ''}`}>{e.cancelled ? 'Otkazana' : cat?.label}</span>
          {e.flag && <span className="ev-flag">{e.flag}</span>}
          <h2 id="tcal-sheet-title">{e.title}</h2>
          <p className="tcal-when">
            <span>{dayLabel(dayKey(e.startAt))}</span>
            <span className="mono">{timeRange(e)} · {formatNumber(e.durationH)} h</span>
          </p>
        </div>
        {render(item)}
      </div>
    </dialog>
  );
}

// --- glavna komponenta ---------------------------------------------------------------------
type Props<T> = {
  items: T[];
  toEvent: (t: T) => CalEvent;
  categories: CalCategory[];
  view: CalView;
  day: string;
  onChange: (view: CalView, day: string) => void;
  /** prvo učitavanje (nema podataka) / osvježavanje (stari podaci ostaju vidljivi) */
  loading: boolean;
  refreshing: boolean;
  error: ReactNode | null;
  /** sažetak za ture u prikazu (bez sakrivenih kategorija) */
  summary: (visible: T[]) => ReactNode;
  renderDetail: (t: T) => ReactNode;
  empty: string;
  /** dugme u alatnoj traci (npr. "+ Nova tura") */
  action?: ReactNode;
};

export function TourCalendar<T>({ items, toEvent, categories, view, day, onChange, loading, refreshing, error, summary, renderDetail, empty, action }: Props<T>) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<number | null>(null);
  const cats = useMemo(() => new Map(categories.map((c) => [c.key, c])), [categories]);

  const all = items.map((t) => ({ t, e: toEvent(t) }));
  const days = visibleDays(view, day);
  const daySet = new Set(days);
  const inRange = all.filter(({ e }) => daySet.has(dayKey(e.startAt)));
  const shown = all.filter(({ e }) => !hidden.has(e.category));
  const byDay = new Map<string, CalEvent[]>();
  for (const { e } of [...shown].sort((a, b) => a.e.startAt.localeCompare(b.e.startAt))) {
    const k = dayKey(e.startAt);
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  const marked = new Set(all.map(({ e }) => dayKey(e.startAt)));
  const opened = openId === null ? null : all.find(({ e }) => e.id === openId) ?? null;

  const go = (v: CalView, d: string) => onChange(v, d);
  const toDay = (d: string) => go('dan', d);

  // prečice: T = danas, ←/→ = nazad/naprijed, D/S/M/L = prikaz (ne dok se piše ili je otvoren detalj)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey || document.querySelector('dialog[open]')) return;
      const el = ev.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const [v, d, g] = [view, day, onChange];
      const k = ev.key.toLowerCase();
      const pick = VIEWS.find((x) => x.short.toLowerCase() === k);
      if (k === 't') g(v, todayKey());
      else if (ev.key === 'ArrowLeft') g(v, shiftAnchor(v, d, -1));
      else if (ev.key === 'ArrowRight') g(v, shiftAnchor(v, d, 1));
      else if (pick) g(pick.key, d);
      else return;
      ev.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, day, onChange]);

  const toggle = (k: string) => setHidden((s) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k); else n.add(k);
    return n;
  });

  const counts = new Map<string, number>();
  for (const { e } of inRange) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  const rangeName = { dan: 'Ovaj dan', sedmica: 'Ova sedmica', mjesec: 'Ovaj mjesec', lista: 'Ovaj mjesec' }[view];

  return (
    <div className="tcal">
      <aside className="tcal-side" aria-label="Kalendar: navigacija i filteri">
        <MiniMonth day={day} view={view} marked={marked} onPick={(d) => go(view, d)} />

        <fieldset className="tcal-filters">
          <legend className="label-mono">Prikaži</legend>
          {categories.map((c) => (
            <label key={c.key} className={`tcal-filter ev-${c.tone}`}>
              <input type="checkbox" checked={!hidden.has(c.key)} onChange={() => toggle(c.key)} />
              <span className="tcal-check" aria-hidden="true" />
              <span>{c.label}</span>
              <span className="mono muted">{counts.get(c.key) ?? 0}</span>
            </label>
          ))}
        </fieldset>

        <div className="tcal-summary">
          <span className="label-mono">{rangeName}</span>
          {summary(inRange.filter(({ e }) => !hidden.has(e.category)).map(({ t }) => t))}
        </div>
        <p className="tcal-keys label-mono" aria-hidden="true">T danas · ← → · D S M L</p>
      </aside>

      <div className="tcal-main">
        <div className="tcal-bar">
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(view, todayKey())}>Danas</button>
          <div className="tcal-arrows">
            <button type="button" className="icon-btn" onClick={() => go(view, shiftAnchor(view, day, -1))} aria-label="Nazad">‹</button>
            <button type="button" className="icon-btn" onClick={() => go(view, shiftAnchor(view, day, 1))} aria-label="Naprijed">›</button>
          </div>
          <h2 className="tcal-range" aria-live="polite">{rangeLabel(view, day)}</h2>
          {refreshing && <span className="spinner tcal-spin" role="status" aria-label="Osvježavanje" />}
          <div className="tcal-views" role="group" aria-label="Prikaz">
            {VIEWS.map((v) => (
              <button key={v.key} type="button" aria-pressed={v.key === view} onClick={() => go(v.key, day)} title={`${v.label} (${v.short})`}>
                {v.label}
              </button>
            ))}
          </div>
          {action}
        </div>

        <div className={`tcal-canvas${refreshing ? ' is-loading' : ''}`}>
          {error ? <div className="tcal-empty">{error}</div>
            : loading ? (
              <div className="tcal-skeleton" role="status" aria-label="Učitavanje kalendara">
                {Array.from({ length: 35 }, (_, i) => <span key={i} />)}
              </div>
            )
              : view === 'mjesec' ? <MonthGrid month={monthOf(day)} byDay={byDay} cats={cats} onOpen={setOpenId} onDay={toDay} />
                : view === 'lista' ? <Agenda days={days} byDay={byDay} cats={cats} onOpen={setOpenId} empty={empty} />
                  : (
                    <>
                      <TimeGrid days={view === 'dan' ? [day] : weekDays(day)} byDay={byDay} cats={cats} onOpen={setOpenId} onDay={toDay} wide={view === 'dan'} />
                      {view === 'dan' && !(byDay.get(day)?.length) && (
                        <p className="tcal-dayempty muted">Nema tura ovog dana. <button type="button" className="link-btn" onClick={() => go('lista', day)}>Pogledaj listu mjeseca</button></p>
                      )}
                    </>
                  )}
        </div>
      </div>

      {opened && <Detail key={opened.e.id} item={opened.t} e={opened.e} cats={cats} render={renderDetail} onClose={() => setOpenId(null)} />}
    </div>
  );
}

// --- podaci za više mjeseci ----------------------------------------------------------------
type MonthQuery<T> = { data?: { month: string; tours: T[] } | undefined; isPending: boolean; isError: boolean; isFetching: boolean; isPlaceholderData: boolean };

/** Spaja ture mjeseci koje prikaz traži (sedmica preko granice mjeseca = dva upita). Podaci starog
 *  mjeseca (keepPreviousData) se ne prikazuju; dok stižu novi, mreža ostaje i vrti se indikator. */
export function mergeMonths<T extends { id: number }>(queries: MonthQuery<T>[], months: string[]) {
  const seen = new Set<number>();
  const tours: T[] = [];
  for (const q of queries) {
    if (!q.data || !months.includes(q.data.month)) continue;
    for (const t of q.data.tours) if (!seen.has(t.id)) { seen.add(t.id); tours.push(t); }
  }
  return {
    tours,
    loading: queries.some((q) => q.isPending),
    refreshing: queries.some((q) => q.isFetching || q.isPlaceholderData),
    error: queries.some((q) => q.isError),
  };
}
