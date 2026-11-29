// Kalendar vodiča: pregled sezone po mjesecima. Ture koje vodi, prijave za vođenje i ture
// vlastitih društava bez vodiča. Mjesec je u URL-u (?mjesec=2026-12), pa se može sačuvati i podijeliti.
// Prava provjerava server; učesnike otvara samo za ture koje vodič vodi (do 7 dana nakon ture).
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { ApiError } from '../api/client';
import { useGuideApply, useGuideCalendar, type CalendarRole, type CalendarTour } from '../api/guide';
import { Notice } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { Loading } from '../components/guards';
import { DifficultyBadge } from '../components/TourCard';
import { dayLabel, monthGrid, monthKey, monthLabel, parseMonth, shiftMonth, WEEKDAYS, type Month } from '../lib/calendar';
import { dayKey, formatNumber, formatTime, plural } from '../lib/format';
import './calendar.css';
import './pages.css';

const ROLE: Record<CalendarRole, string> = { led: 'Vodim', applied: 'Prijavljen za vođenje', open: 'Bez vodiča' };

function todayMonth(): Month {
  const [y, m] = dayKey(new Date().toISOString()).split('-').map(Number);
  return { year: y ?? 2000, month: m ?? 1 };
}

const isCancelled = (t: CalendarTour) => t.status.code === 'OTKAZANA';
const chipClass = (t: CalendarTour) => `cal-chip cal-${isCancelled(t) ? 'cancelled' : t.role}`;

function ApplyFromCalendar({ t }: { t: CalendarTour }) {
  const apply = useGuideApply(t.id);
  if (apply.isSuccess) return <span className="status-chip status-wait">Prijava poslana</span>;
  return (
    <>
      {apply.error instanceof ApiError && <span className="field-error">{apply.error.detail}</span>}
      <button type="button" className="btn btn-sm btn-ghost" disabled={apply.isPending} onClick={() => apply.mutate(undefined)}>
        Prijavi se za vođenje
      </button>
    </>
  );
}

function DayTour({ t }: { t: CalendarTour }) {
  return (
    <li className={`cal-row ${chipClass(t)}`}>
      <span className="cal-time mono">{formatTime(t.startAt)}</span>
      <div className="cal-row-main">
        <DifficultyBadge code={t.difficulty.code} label={t.difficulty.label} />
        <strong className="row-title">{t.name}</strong>
        <span className="muted reg-meta">
          {t.club.name} · {formatNumber(t.lengthKm)} km · {t.elevationGainM} m · {formatNumber(t.durationH)} h
        </span>
      </div>
      <div className="reg-side">
        <span className="cal-role label-mono">{isCancelled(t) ? 'Otkazana' : ROLE[t.role]}</span>
        {t.canOpen && <Link className="btn btn-sm btn-accent" to={`/vodic/ture/${t.id}`}>Učesnici <span className="arrow" aria-hidden="true">→</span></Link>}
        {t.canApply && <ApplyFromCalendar t={t} />}
      </div>
    </li>
  );
}

export function GuideCalendarPage() {
  const [params, setParams] = useSearchParams();
  const month = parseMonth(params.get('mjesec')) ?? todayMonth();
  const key = monthKey(month);
  const cal = useGuideCalendar(key);
  const [picked, setPicked] = useState<{ month: string; day: string } | null>(null);
  const today = dayKey(new Date().toISOString());

  const byDay = new Map<string, CalendarTour[]>();
  for (const t of cal.data?.month === key ? cal.data.tours : []) {
    const d = dayKey(t.startAt);
    byDay.set(d, [...(byDay.get(d) ?? []), t]);
  }
  // odabrani dan: klik, inače današnji (ako je u mjesecu), inače prvi dan s turama
  const firstDay = [...byDay.keys()].sort()[0] ?? null;
  const selected = picked?.month === key ? picked.day : today.startsWith(key) ? today : firstDay;
  const go = (m: Month) => setParams(monthKey(m) === monthKey(todayMonth()) ? {} : { mjesec: monthKey(m) });

  return (
    <section className="container page">
      <Link to="/vodic" className="back label-mono">← Panel vodiča</Link>
      <span className="label-mono">Vodič · Kalendar</span>
      <h1 className="page-title">Kalendar tura</h1>

      <div className="cal-toolbar">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(shiftMonth(month, -1))} aria-label="Prethodni mjesec">←</button>
        <h2 className="cal-month" aria-live="polite">{monthLabel(month)}</h2>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(shiftMonth(month, 1))} aria-label="Sljedeći mjesec">→</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(todayMonth())}>Danas</button>
        {cal.data && cal.data.month === key && (
          <span className="cal-summary mono">
            {cal.data.summary.led} {plural(cal.data.summary.led, ['tura', 'ture', 'tura'])} · {formatNumber(cal.data.summary.km)} km · {formatNumber(cal.data.summary.elevation)} m ↑
          </span>
        )}
      </div>
      <ul className="cal-legend" aria-label="Legenda">
        <li className="cal-chip cal-led">Vodim</li>
        <li className="cal-chip cal-applied">Prijavljen za vođenje</li>
        <li className="cal-chip cal-open">Bez vodiča</li>
        <li className="cal-chip cal-cancelled">Otkazana</li>
      </ul>

      {cal.isError ? <Notice kind="error">Kalendar nije moguće učitati.</Notice>
        : cal.isPending ? <Loading label="Učitavanje kalendara" />
          : (
            <>
              <table className={`cal-grid${cal.isPlaceholderData ? ' is-loading' : ''}`} aria-label={`Ture, ${monthLabel(month)}`}>
                <thead><tr>{WEEKDAYS.map((d) => <th key={d} scope="col" className="label-mono">{d}</th>)}</tr></thead>
                <tbody>
                  {monthGrid(month).map((week) => (
                    <tr key={week.find(Boolean) ?? ''}>
                      {week.map((day, i) => {
                        if (!day) return <td key={`x${i}`} className="cal-empty" />;
                        const tours = byDay.get(day) ?? [];
                        const label = `${dayLabel(day)}: ${tours.length ? `${tours.length} ${plural(tours.length, ['tura', 'ture', 'tura'])}` : 'nema tura'}`;
                        return (
                          <td key={day} className={day === today ? 'is-today' : undefined}>
                            <button type="button" className="cal-day" aria-label={label} aria-pressed={day === selected}
                              onClick={() => setPicked({ month: key, day })}>
                              <span className="cal-num mono">{Number(day.slice(8))}</span>
                              {tours.length > 0 && (
                                <span className="cal-chips" aria-hidden="true">
                                  {tours.slice(0, 3).map((t) => <span key={t.id} className={chipClass(t)}>{formatTime(t.startAt)} {t.name}</span>)}
                                  {tours.length > 3 && <span className="cal-more">+{tours.length - 3}</span>}
                                </span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>

              <section className="cal-day-panel" aria-label="Ture odabranog dana">
                {selected ? (
                  <>
                    <h3 className="section-title">{dayLabel(selected)}</h3>
                    {(byDay.get(selected) ?? []).length ? (
                      <ul className="reg-list">{(byDay.get(selected) ?? []).map((t) => <DayTour key={t.id} t={t} />)}</ul>
                    ) : <p className="muted">Nema tura ovog dana.</p>}
                  </>
                ) : (
                  <div className="empty"><Frosti mood="think" size={88} /><p className="muted">U ovom mjesecu nema tura vaših društava.</p></div>
                )}
              </section>
            </>
          )}
    </section>
  );
}
