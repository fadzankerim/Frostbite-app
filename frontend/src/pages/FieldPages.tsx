// „Na terenu“ (P28): sačuvane ture za rad bez signala. Podaci dolaze iz keša pregledača
// (src/lib/offline.ts), ne s mreže, pa stranica radi i u avionskom režimu.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { parseId } from '../api/public';
import { CopyButton } from '../components/CopyButton';
import { ElevationProfile } from '../components/ElevationProfile';
import { Notice } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { Loading } from '../components/guards';
import { RouteSketch } from '../components/RouteSketch';
import { SavedWeather } from '../components/TourWeather';
import { formatDateTime, formatLong, formatNumber, toDms } from '../lib/format';
import { getTour, listTours, offlineSupported, removeTour, type OfflineTour } from '../lib/offline';
import './pages.css';
import './field.css';

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

function Intro() {
  return (
    <p className="muted field-intro">
      Sačuvane ture rade i bez signala: ruta, mjesto polaska s koordinatama, oprema, profil visine i prognoza u trenutku čuvanja.
      Na uređaju su samo podaci o turi; brišu se pri odjavi i dan nakon ture. QR kod za prisustvo sačuvajte kao sliku u Mojim prijavama.
    </p>
  );
}

export function FieldListPage() {
  const online = useOnline();
  const [tours, setTours] = useState<OfflineTour[] | null>(null);
  useEffect(() => { void listTours().then(setTours).catch(() => setTours([])); }, []);

  return (
    <section className="container page field-page">
      <span className="label-mono">Na terenu{online ? '' : ' · bez signala'}</span>
      <h1 className="page-title">Ture sačuvane za teren</h1>
      <Intro />
      {!offlineSupported() ? <Notice kind="error">Ovaj pregledač ne podržava čuvanje tura za rad bez signala.</Notice>
        : tours === null ? <Loading label="Učitavanje sačuvanih tura" />
          : tours.length === 0 ? (
            <div className="empty">
              <Frosti mood="think" size={88} />
              <p className="muted">Još nema sačuvanih tura. U <Link className="link" to="/moje-prijave">Mojim prijavama</Link> izaberite „Sačuvaj za teren“ dok imate signal.</p>
            </div>
          ) : (
            <ul className="field-list">
              {tours.map((t) => (
                <li key={t.id}>
                  <Link className="field-item" to={`/teren/${t.id}`}>
                    <strong>{t.name}</strong>
                    <span className="muted">{formatDateTime(t.startAt)} · {t.club}</span>
                    <span className="mono field-item-stats">{formatNumber(t.lengthKm)} km · ↑ {formatNumber(t.elevationGainM)} m · {t.difficulty.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
    </section>
  );
}

export function FieldTourPage() {
  const { id } = useParams();
  const tourId = parseId(id);
  const navigate = useNavigate();
  const online = useOnline();
  const [t, setT] = useState<OfflineTour | null | undefined>(undefined);
  useEffect(() => {
    if (tourId === null || !offlineSupported()) return;
    void getTour(tourId).then(setT).catch(() => setT(null));
  }, [tourId]);

  if (tourId === null || !offlineSupported() || t === null) {
    return (
      <section className="container page field-page">
        <Notice>Ova tura nije sačuvana na ovom uređaju (ili je istekla).</Notice>
        <p><Link className="link" to="/teren">← Sačuvane ture</Link></p>
      </section>
    );
  }
  if (t === undefined) return <Loading label="Učitavanje sačuvane ture" />;
  const coords = t.start ? `${t.start[0].toFixed(6)}, ${t.start[1].toFixed(6)}` : null;

  return (
    <section className="container page field-page">
      <Link to="/teren" className="back label-mono">← Sačuvane ture</Link>
      <span className="label-mono">Na terenu · sačuvano {formatDateTime(t.savedAt)}{online ? '' : ' · bez signala'}</span>
      <h1 className="page-title">{t.name}</h1>
      <p className="muted">{formatLong(t.startAt)} · {t.club}{t.region ? ` · ${t.region}` : ''} · {t.difficulty.label}</p>

      <section className="field-card" aria-label="Polazak">
        <span className="label-mono">Mjesto polaska</span>
        <strong className="field-meeting">{t.meetingPoint}</strong>
        {coords && t.start && (
          <>
            <p className="mono field-coords">{toDms(t.start[0], 'N', 'S')} {toDms(t.start[1], 'E', 'W')}</p>
            <p className="mono muted">{coords}</p>
            <CopyButton text={coords} />
          </>
        )}
        {t.guides.length > 0 && <p><span className="label-mono">Vodič</span> {t.guides.join(', ')}</p>}
      </section>

      <ul className="stat-grid field-stats">
        <li><span className="mono altitude">{formatNumber(t.lengthKm)}<span className="altitude-unit"> km</span></span><span className="label-mono">Dužina</span></li>
        <li><span className="mono altitude">{formatNumber(t.elevationGainM)}<span className="altitude-unit"> m</span></span><span className="label-mono">Uspon</span></li>
        <li><span className="mono altitude">{formatNumber(t.durationH)}<span className="altitude-unit"> h</span></span><span className="label-mono">Trajanje</span></li>
        {t.elevation && <li><span className="mono altitude">{formatNumber(t.elevation.maxM)}<span className="altitude-unit"> m</span></span><span className="label-mono">Najviša tačka</span></li>}
      </ul>

      {t.route.length >= 2 && (
        <section className="field-card" aria-label="Skica rute">
          <span className="label-mono">Skica rute · bez podloge mape</span>
          <RouteSketch route={t.route} label={`Skica rute ture ${t.name}`} />
        </section>
      )}
      {t.elevation && <ElevationProfile data={t.elevation} />}
      {t.requiredEquipment && (
        <section className="prose-block"><h2>Potrebna oprema</h2><p className="prose">{t.requiredEquipment}</p></section>
      )}
      {t.weather.available && <SavedWeather w={t.weather} savedAt={t.savedAt} />}

      <button type="button" className="btn btn-ghost btn-sm field-remove"
        onClick={() => void removeTour(t.id).then(() => navigate('/teren'))}>Ukloni s ovog uređaja</button>
    </section>
  );
}
