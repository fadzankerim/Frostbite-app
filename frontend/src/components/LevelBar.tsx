// Traka nivoa i iskustva (P18): moj profil, javni profil planinara, društvo i panel društva.
import { levelProgress } from '../api/profile';
import { formatNumber } from '../lib/format';
import './level.css';

export function LevelBar({ xp, floor, next, level, name }: { xp: number; floor: number; next: number | null; level: number; name: string }) {
  const pct = Math.round(levelProgress({ xp, floor, next, level, name }) * 100);
  return (
    <div className="level-bar">
      <div className="level-bar-head">
        <span className="level-badge mono" aria-hidden="true">{level}</span>
        <div>
          <strong>Nivo {level} · {name}</strong>
          <span className="muted mono level-xp">
            {formatNumber(xp)} XP{next !== null ? ` · još ${formatNumber(next - xp)} do nivoa ${level + 1}` : ' · najviši nivo'}
          </span>
        </div>
      </div>
      <div className="level-track" role="progressbar" aria-label={`Napredak do nivoa ${level + 1}`}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
    </div>
  );
}
