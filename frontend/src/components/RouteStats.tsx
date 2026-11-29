// Podaci izračunati iz rute (dužina, uspon, spust, najviša tačka, najstrmiji dio) uz mali profil
// visine. Vrijednosti su prijedlog za formu ture; admin ih može primijeniti ili zadržati svoje.
import type { RouteStats } from '../api/manage';
import type { DifficultyCode } from '../api/public';
import { formatNumber } from '../lib/format';
import { DifficultyBadge } from './TourCard';
import './route-stats.css';

const W = 320;
const H = 72;

/** Linija i površina profila visine kao SVG putanje (bez gradijenata). */
function profilePaths(profile: [number, number][]) {
  const maxKm = profile[profile.length - 1]?.[0] || 1;
  const hs = profile.map((p) => p[1]);
  const lo = Math.min(...hs);
  const span = Math.max(Math.max(...hs) - lo, 50);
  const pts = profile.map(([km, m]) => [(km / maxKm) * W, H - 4 - ((m - lo) / span) * (H - 12)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return { line, area: `${line} L${W} ${H} L0 ${H} Z` };
}

export function ElevationSpark({ profile, label }: { profile: [number, number][]; label: string }) {
  if (profile.length < 2) return null;
  const { line, area } = profilePaths(profile);
  return (
    <svg className="elev-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <path className="elev-spark-area" d={area} />
      <path className="elev-spark-line" d={line} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const DIFFICULTY_LABEL: Record<DifficultyCode, string> = { LAKA: 'Laka', SREDNJA: 'Srednja', TESKA: 'Teška', VRLO_TESKA: 'Vrlo teška' };

export function RouteStatsPanel({ stats, pending, error, differs, onApply, difficulty, onDifficulty }: {
  stats: RouteStats | undefined; pending: boolean; error: boolean; differs: boolean; onApply: () => void;
  /** trenutno izabrana težina u formi i postavljanje predložene (P24: samo prijedlog, admin odlučuje) */
  difficulty: DifficultyCode; onDifficulty: (d: DifficultyCode) => void;
}) {
  if (error) return <p className="muted field-hint">Podatke o ruti trenutno nije moguće izračunati.</p>;
  if (!stats) return pending ? <p className="muted field-hint" aria-live="polite">Računam podatke o ruti…</p> : null;
  const e = stats.elevation;
  const s = stats.suggested;
  return (
    <section className="route-stats" aria-label="Izračunato iz rute" aria-busy={pending}>
      <div className="route-stats-head">
        <span className="label-mono">Izračunato iz rute</span>
        {differs && <button type="button" className="btn btn-ghost btn-sm" onClick={onApply}>Primijeni na parametre</button>}
      </div>
      <ul className="route-stats-grid">
        <li><strong className="mono">{formatNumber(stats.lengthKm)} km</strong><span className="label-mono">Dužina</span></li>
        {e && (
          <>
            <li><strong className="mono">↑ {formatNumber(e.gainM)} m</strong><span className="label-mono">Uspon</span></li>
            <li><strong className="mono">↓ {formatNumber(e.lossM)} m</strong><span className="label-mono">Spust</span></li>
            <li><strong className="mono">{formatNumber(e.maxM)} m</strong><span className="label-mono">Najviša tačka</span></li>
            <li><strong className="mono">{formatNumber(Math.abs(e.steepestPct))} %</strong>
              <span className="label-mono">Najstrmije ({e.steepestPct < 0 ? 'spust' : 'uspon'})</span></li>
          </>
        )}
        <li><strong className="mono">{formatNumber(s.durationH)} h</strong><span className="label-mono">Hodanje bez pauza</span></li>
      </ul>
      <div className="route-difficulty">
        <span>
          Prijedlog težine: <DifficultyBadge code={s.difficulty} label={DIFFICULTY_LABEL[s.difficulty]} />
          <span className="muted"> · {s.difficultyReasons.join(' · ')}</span>
        </span>
        {s.difficulty !== difficulty && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDifficulty(s.difficulty)}>
            Postavi težinu: {DIFFICULTY_LABEL[s.difficulty]}
          </button>
        )}
      </div>
      {e && <ElevationSpark profile={e.profile} label={`Profil visine: od ${formatNumber(e.minM)} do ${formatNumber(e.maxM)} m`} />}
      <p className="muted route-stats-note">
        {e ? `Trajanje po normi DIN 33466 (4 km/h, 300 m/h uspona, 500 m/h spusta), bez pauza. ${e.attribution}.`
          : 'Za ovo područje nema podataka o visini, pa su izračunati samo dužina i trajanje po ravnom.'}
      </p>
    </section>
  );
}
