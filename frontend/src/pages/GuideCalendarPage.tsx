// Kalendar vodiča: ture koje vodi, prijave za vođenje i ture vlastitih društava bez vodiča.
// Prikazi Dan / Sedmica / Mjesec / Lista (TourCalendar); prikaz i dan su u URL-u.
// Prava provjerava server; učesnike otvara samo za ture koje vodič vodi (do 7 dana nakon ture).
import { Link } from 'react-router';

import { ApiError } from '../api/client';
import { useGuideApply, useGuideCalendar, type CalendarRole, type CalendarTour } from '../api/guide';
import { Notice } from '../components/forms';
import {
  CalFacts, CalFill, TourCalendar, useCalendarParams, mergeMonths, type CalCategory, type CalEvent,
} from '../components/TourCalendar';
import { visibleMonths } from '../lib/calendar';
import { formatNumber, plural } from '../lib/format';
import './pages.css';

const CATEGORIES: (CalCategory & { key: CalendarRole })[] = [
  { key: 'led', label: 'Vodim', tone: 'green' },
  { key: 'applied', label: 'Prijavljen za vođenje', tone: 'amber' },
  { key: 'open', label: 'Bez vodiča', tone: 'blue' },
];

const isCancelled = (t: CalendarTour) => t.status.code === 'OTKAZANA';

const toEvent = (t: CalendarTour): CalEvent => ({
  id: t.id, title: t.name, startAt: t.startAt, durationH: t.durationH, category: t.role, difficulty: t.difficulty,
  place: [t.region, t.club.name].filter(Boolean).join(' · '),
  meta: `${formatNumber(t.lengthKm)} km · ${t.elevationGainM} m ↑ · ${t.taken}/${t.maxParticipants}`,
  cancelled: isCancelled(t),
});

function ApplyButton({ t }: { t: CalendarTour }) {
  const apply = useGuideApply(t.id);
  if (apply.isSuccess) return <span className="tcal-done" role="status">✓ Prijava poslana adminu društva</span>;
  return (
    <>
      <button type="button" className="btn btn-sm btn-accent" disabled={apply.isPending} onClick={() => apply.mutate(undefined)}>
        {apply.isPending ? <span className="spinner" aria-hidden="true" /> : null} Prijavi se za vođenje
      </button>
      {apply.error instanceof ApiError && <span className="field-error" role="alert">{apply.error.detail}</span>}
    </>
  );
}

function Detail({ t }: { t: CalendarTour }) {
  return (
    <>
      <CalFacts items={[
        ['Društvo', t.club.name],
        ['Status', t.status.label],
        ['Polazak', t.meetingPoint || '—'],
        ['Regija', t.region || '—'],
        ['Dužina', <span className="mono">{formatNumber(t.lengthKm)} km</span>],
        ['Uspon', <span className="mono">{t.elevationGainM} m</span>],
      ]} />
      <CalFill taken={t.taken} max={t.maxParticipants} waiting={t.waiting} />
      <div className="tcal-actions">
        {t.canOpen && <Link className="btn btn-sm btn-accent" to={`/vodic/ture/${t.id}`}>Učesnici <span className="arrow" aria-hidden="true">→</span></Link>}
        {t.canApply && <ApplyButton t={t} />}
        {t.role === 'applied' && !isCancelled(t) && <span className="muted">Čeka se odluka admina društva.</span>}
        <Link className="btn btn-sm btn-ghost" to={`/ture/${t.id}`}>Javna stranica ture</Link>
      </div>
    </>
  );
}

function Summary({ tours }: { tours: CalendarTour[] }) {
  const led = tours.filter((t) => t.role === 'led' && !isCancelled(t));
  const open = tours.filter((t) => t.role === 'open' && !isCancelled(t)).length;
  return (
    <dl className="tcal-stats">
      <div><dd>{led.length}</dd><dt>{plural(led.length, ['tura vodim', 'ture vodim', 'tura vodim'])}</dt></div>
      <div><dd>{open}</dd><dt>bez vodiča</dt></div>
      <div><dd>{formatNumber(led.reduce((s, t) => s + t.lengthKm, 0))}</dd><dt>km</dt></div>
      <div><dd>{formatNumber(led.reduce((s, t) => s + t.elevationGainM, 0))}</dd><dt>m uspona</dt></div>
    </dl>
  );
}

export function GuideCalendarPage() {
  const { view, day, go } = useCalendarParams();
  const months = visibleMonths(view, day);
  const a = useGuideCalendar(months[0] ?? day.slice(0, 7));
  const b = useGuideCalendar(months[1] ?? months[0] ?? day.slice(0, 7));
  const data = mergeMonths([a, b], months);

  return (
    <section className="container page">
      <Link to="/vodic" className="back label-mono">← Panel vodiča</Link>
      <span className="label-mono">Vodič · Kalendar</span>
      <h1 className="page-title">Kalendar tura</h1>

      <TourCalendar
        items={data.tours} toEvent={toEvent} categories={CATEGORIES} view={view} day={day} onChange={go}
        loading={data.loading} refreshing={data.refreshing}
        error={data.error ? <Notice kind="error">Kalendar nije moguće učitati.</Notice> : null}
        summary={(tours) => <Summary tours={tours} />}
        renderDetail={(t) => <Detail t={t} />}
        empty="U ovom mjesecu nema tura vaših društava."
      />
    </section>
  );
}
