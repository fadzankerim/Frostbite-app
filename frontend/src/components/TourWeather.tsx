// Vremenska prognoza za dan i mjesto ture (polazna tačka rute). Podatke daje naš server iz keša
// (MET Norway); pregledač ne zove vanjski servis, pa CSP ostaje `default-src 'self'`.
import { useTourWeather, type TourWeather as Weather, type WeatherKind, type WeatherPoint } from '../api/weather';
import { formatDate, formatNumber, formatShortDay, formatTime } from '../lib/format';

import './weather.css';

const temp = (v: number) => `${formatNumber(Math.round(v))}°`;
const kmh = (ms: number) => Math.round(ms * 3.6);

/** Crtana ikonica vremena (ukrasna; opis je uvijek i tekstom). */
export function WeatherIcon({ kind, night = false, size = 40 }: { kind: WeatherKind; night?: boolean; size?: number }) {
  const sky = kind === 'clear' || kind === 'fair' || kind === 'partly';
  const cloud = kind !== 'clear';
  const small = kind === 'fair';
  return (
    <svg className={`wx wx-${kind}`} viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false">
      {sky && (night ? (
        <path className="wx-moon" d={kind === 'clear' ? 'M30 10a14 14 0 1 0 8 25 12 12 0 0 1-8-25z' : 'M22 6a10 10 0 1 0 6 18 8.5 8.5 0 0 1-6-18z'} />
      ) : (
        <g className={`wx-sun${kind === 'clear' ? '' : ' wx-sun-back'}`}>
          <g className="wx-rays">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <line key={a} x1="24" y1="5" x2="24" y2="9" transform={`rotate(${a} 24 24)`} />
            ))}
          </g>
          <circle cx="24" cy="24" r="9" />
        </g>
      ))}
      {cloud && kind !== 'fog' && (
        <path className="wx-cloud"
          d={small ? 'M20 38h18a6 6 0 0 0 0-12 8 8 0 0 0-15-2 6 6 0 0 0-3 14z' : 'M13 36h24a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0-3 18z'} />
      )}
      {kind === 'fog' && (
        <g className="wx-fog">
          <line x1="8" y1="16" x2="40" y2="16" /><line x1="4" y1="24" x2="34" y2="24" />
          <line x1="12" y1="32" x2="44" y2="32" /><line x1="8" y1="40" x2="36" y2="40" />
        </g>
      )}
      {(kind === 'rain' || kind === 'sleet' || kind === 'thunder') && (
        <g className="wx-drops">
          <line x1="17" y1="40" x2="15" y2="45" /><line x1="26" y1="40" x2="24" y2="45" />
          {kind !== 'thunder' && <line x1="35" y1="40" x2="33" y2="45" />}
        </g>
      )}
      {(kind === 'snow' || kind === 'sleet') && (
        <g className="wx-flakes">
          {(kind === 'snow' ? [16, 25, 34] : [30]).map((x) => <circle key={x} cx={x} cy="43" r="2" />)}
        </g>
      )}
      {kind === 'thunder' && <path className="wx-bolt" d="M30 33l-5 8h4l-3 7 8-10h-4l3-5z" />}
    </svg>
  );
}

/** Strelica smjera vjetra: MET daje smjer IZ kojeg vjetar puše, strelica pokazuje KAMO puše. */
function WindArrow({ from }: { from: number }) {
  return (
    <svg className="wx-arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" style={{ transform: `rotate(${from + 180}deg)` }}>
      <path d="M6 1l4 7H7v3H5V8H2z" />
    </svg>
  );
}

function Hour({ p, showDay }: { p: WeatherPoint; showDay: boolean }) {
  return (
    <li className="wx-hour">
      <span className="label-mono">{showDay ? formatShortDay(p.time) : ' '}</span>
      <span className="mono">{formatTime(p.time)}{p.hours > 1 && <span className="muted">+{p.hours}h</span>}</span>
      <WeatherIcon kind={p.kind} night={p.night} size={34} />
      <span className="sr-only">{p.label}</span>
      <strong className="mono">{temp(p.temp)}</strong>
      {p.wind !== null && (
        <span className="mono muted wx-wind">
          {p.windFrom !== null && <WindArrow from={p.windFrom} />}{kmh(p.wind)}<span className="sr-only"> km/h</span>
        </span>
      )}
      {p.precip > 0 && <span className="mono wx-precip">{formatNumber(p.precip)} mm</span>}
    </li>
  );
}

const REASONS: Record<'no_location' | 'past' | 'later' | 'unavailable', string> = {
  no_location: 'Ruta ture nije ucrtana, pa prognoza za mjesto ture nije dostupna.',
  past: 'Tura je završena.',
  later: 'Prognoza se prikazuje 9 dana prije polaska.',
  unavailable: 'Prognoza trenutno nije dostupna. Pokušajte ponovo kasnije.',
};

function Body({ w }: { w: Weather }) {
  if (!w.available) {
    const text = w.reason === 'later' && w.availableFrom ? `Prognoza će biti dostupna od ${formatDate(w.availableFrom)}.` : REASONS[w.reason];
    return <p className="muted wx-empty">{text}</p>;
  }
  const s = w.summary;
  const points = w.points;
  return (
    <>
      <div className="wx-summary">
        <WeatherIcon kind={s.kind} size={64} />
        <div className="wx-summary-main">
          <strong className="wx-label">{s.label}</strong>
          <span className="mono wx-range">{formatNumber(Math.round(s.tempMin))} … {formatNumber(Math.round(s.tempMax))}<span className="altitude-unit"> °C</span></span>
        </div>
        <dl className="wx-facts">
          {s.windMax !== null && <div><dt className="label-mono">Vjetar do</dt><dd className="mono">{kmh(s.windMax)} km/h</dd></div>}
          <div><dt className="label-mono">Padavine</dt><dd className="mono">{formatNumber(s.precip)} mm</dd></div>
        </dl>
      </div>
      {s.warnings.length > 0 && (
        <ul className="wx-warnings" aria-label="Upozorenja za turu">
          {s.warnings.map((x) => <li key={x.code} className={`wx-warn wx-warn-${x.code}`}><span aria-hidden="true">!</span>{x.text}</li>)}
        </ul>
      )}
      <ol className="wx-hours" aria-label="Prognoza po satima u terminu ture">
        {points.map((p, i) => (
          <Hour key={p.time} p={p} showDay={i === 0 || formatShortDay(p.time) !== formatShortDay(points[i - 1]?.time ?? '')} />
        ))}
      </ol>
      <p className="field-hint wx-source">
        Prognoza za polaznu tačku ({formatNumber(w.location.lat, 2)}° N, {formatNumber(w.location.lng, 2)}° E); u planinama se vrijeme brzo
        mijenja, a na vrhovima je hladnije i vjetrovitije.
        {' '}Podaci: <a className="link" href={w.source.url} target="_blank" rel="noopener noreferrer">{w.source.name}</a> ({w.source.license})
        {w.updatedAt && <> · ažurirano {formatShortDay(w.updatedAt)} u {formatTime(w.updatedAt)}</>}
      </p>
    </>
  );
}

/**
 * path: endpoint prognoze za ulogu (javna tura, vodič, admin društva).
 * hideWhenMissing: na javnoj stranici se sekcija ne prikazuje kad ture nema rutu ili je prošla.
 */
export function TourWeather({ path, hideWhenMissing = false }: { path: string; hideWhenMissing?: boolean }) {
  const q = useTourWeather(path);
  if (hideWhenMissing && q.data && !q.data.available && (q.data.reason === 'no_location' || q.data.reason === 'past')) return null;
  return (
    <section className="wx-card" aria-label="Vremenska prognoza za turu" aria-busy={q.isPending}>
      <div className="wx-head">
        <h2>Vremenska prognoza</h2>
        <span className="label-mono">Termin ture</span>
      </div>
      {q.isPending ? <p className="muted wx-empty"><span className="spinner" aria-hidden="true" /> Učitavanje prognoze…</p>
        : q.isError ? <p className="muted wx-empty">{REASONS.unavailable}</p>
          : <Body w={q.data} />}
    </section>
  );
}

/** Prognoza sačuvana u offline paketu ture (P28): isti prikaz, uz napomenu kad je sačuvana. */
export function SavedWeather({ w, savedAt }: { w: Weather; savedAt: string }) {
  return (
    <section className="wx-card" aria-label="Vremenska prognoza za turu (sačuvana)">
      <div className="wx-head">
        <h2>Vremenska prognoza</h2>
        <span className="label-mono">Sačuvano {formatShortDay(savedAt)} u {formatTime(savedAt)}</span>
      </div>
      <Body w={w} />
    </section>
  );
}
