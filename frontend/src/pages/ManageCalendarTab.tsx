// Kalendar društva (panel admina): sve ture društva po danima, sedmicama i mjesecima, obojene po
// statusu, sa popunjenošću i vodičima. Upozorava na ture bez vodiča. Prava provjerava server.
import { Link } from 'react-router';
import { Pencil, Plus, Share2 } from 'lucide-react';

import { useClubCalendar, type ClubCalendarTour } from '../api/manage';
import { Notice } from '../components/forms';
import { PeopleList } from '../components/PersonLink';
import {
  CalFacts, CalFill, mergeMonths, TourCalendar, useCalendarParams, type CalCategory, type CalEvent,
} from '../components/TourCalendar';
import { visibleMonths } from '../lib/calendar';
import { formatNumber, formatPrice, plural } from '../lib/format';
import { useClub, usePanelBase } from './ManagePages';
import './pages.css';

const CATEGORIES: CalCategory[] = [
  { key: 'OBJAVLJENA', label: 'Objavljena', tone: 'blue' },
  { key: 'PRIJAVE_ZATVORENE', label: 'Prijave zatvorene', tone: 'amber' },
  { key: 'ODRZANA', label: 'Održana', tone: 'green' },
  { key: 'NACRT', label: 'Nacrt', tone: 'lilac' },
  { key: 'OTKAZANA', label: 'Otkazana', tone: 'gray' },
];

const needsGuide = (t: ClubCalendarTour) => !t.guides.length && !['ODRZANA', 'OTKAZANA'].includes(t.status.code);

const toEvent = (t: ClubCalendarTour): CalEvent => ({
  id: t.id, title: t.name, startAt: t.startAt, durationH: t.durationH, category: t.status.code, difficulty: t.difficulty,
  place: t.region || t.meetingPoint,
  meta: `${formatNumber(t.lengthKm)} km · ${t.elevationGainM} m ↑ · ${t.taken}/${t.maxParticipants}${t.guides.length ? ` · ${t.guides.join(', ')}` : ''}`,
  ...(needsGuide(t) ? { flag: t.guideApps ? `${t.guideApps} ${plural(t.guideApps, ['prijava vodiča', 'prijave vodiča', 'prijava vodiča'])}` : 'Bez vodiča' } : {}),
  cancelled: t.status.code === 'OTKAZANA',
});

function Detail({ t, base }: { t: ClubCalendarTour; base: string }) {
  return (
    <>
      <CalFacts items={[
        ['Polazak', t.meetingPoint || '—'],
        ['Regija', t.region || '—'],
        ['Vodiči', t.guidePeople.length ? <PeopleList people={t.guidePeople} labels={t.guides} /> : <span className="muted">Nije dodijeljen</span>],
        ['Cijena', formatPrice(t.price)],
        ['Dužina', <span className="mono">{formatNumber(t.lengthKm)} km</span>],
        ['Uspon', <span className="mono">{t.elevationGainM} m</span>],
      ]} />
      {t.status.code !== 'NACRT' && <CalFill taken={t.taken} max={t.maxParticipants} waiting={t.waiting} />}
      <div className="tcal-actions">
        <Link className="btn btn-sm btn-accent" to={`${base}/ture/${t.id}`}>
          {needsGuide(t) && t.guideApps ? 'Odluči o vodičima' : 'Upravljaj turom'} <span className="arrow" aria-hidden="true">→</span>
        </Link>
        {t.status.code === 'NACRT' && <Link className="btn btn-sm btn-ghost" to={`${base}/ture/${t.id}/uredi`}><Pencil />Uredi</Link>}
        {['OBJAVLJENA', 'PRIJAVE_ZATVORENE'].includes(t.status.code) && (
          <Link className="btn btn-sm btn-ghost" to={`${base}/ture/${t.id}/podijeli`}><Share2 />Podijeli</Link>
        )}
      </div>
    </>
  );
}

function Summary({ tours }: { tours: ClubCalendarTour[] }) {
  const active = tours.filter((t) => !['NACRT', 'OTKAZANA'].includes(t.status.code));
  const taken = active.reduce((s, t) => s + t.taken, 0);
  const capacity = active.reduce((s, t) => s + t.maxParticipants, 0);
  return (
    <dl className="tcal-stats">
      <div><dd>{active.length}</dd><dt>{plural(active.length, ['tura', 'ture', 'tura'])}</dt></div>
      <div><dd>{capacity ? Math.round((taken / capacity) * 100) : 0}%</dd><dt>popunjenost</dt></div>
      <div><dd>{taken}</dd><dt>prijavljenih</dt></div>
      <div><dd>{tours.filter(needsGuide).length}</dd><dt>bez vodiča</dt></div>
    </dl>
  );
}

export function ManageCalendarTab() {
  const club = useClub();
  const base = usePanelBase();
  const { view, day, go } = useCalendarParams();
  const months = visibleMonths(view, day);
  const a = useClubCalendar(club.id, months[0] ?? day.slice(0, 7));
  const b = useClubCalendar(club.id, months[1] ?? months[0] ?? day.slice(0, 7));
  const data = mergeMonths([a, b], months);

  return (
    <div className="manage-body">
      <TourCalendar
        items={data.tours} toEvent={toEvent} categories={CATEGORIES} view={view} day={day} onChange={go}
        loading={data.loading} refreshing={data.refreshing}
        error={data.error ? <Notice kind="error">Kalendar nije moguće učitati.</Notice> : null}
        summary={(tours) => <Summary tours={tours} />}
        renderDetail={(t) => <Detail t={t} base={base} />}
        empty="U ovom mjesecu društvo nema tura."
        action={<Link className="btn btn-sm btn-accent" to={`${base}/ture/nova`}><Plus />Nova tura</Link>}
      />
    </div>
  );
}
