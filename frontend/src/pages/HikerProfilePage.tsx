// Profil planinara (/planinari/:id): avatar, nivo, iskustvo, bedževi, osvojene ture i mapa gdje je bio.
// Vidi ga samo suučesnik na turi (ili vlasnik); server inače vraća 404 (app/profiles/people.py).
// Bez kontakta, zdravstvenih podataka i tačnih datuma.
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { ApiError } from '../api/client';
import { useHikerProfile, type HikerProfile } from '../api/people';
import { parseId } from '../api/public';
import { AvatarArt } from '../components/AvatarArt';
import { BadgeArt } from '../components/BadgeArt';
import { Notice } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { Loading } from '../components/guards';
import { MapView } from '../components/Map';
import type { Pin } from '../lib/mapPins';
import { DifficultyBadge } from '../components/TourCard';
import { TIER_LABELS } from '../lib/badges';
import { MONTHS } from '../lib/calendar';
import { formatNumber } from '../lib/format';
import { LevelBar } from '../components/LevelBar';
import { NotFoundPage } from './StatusPages';
import './pages.css';
import './settings.css';
import './hiker-profile.css';

const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[(m ?? 1) - 1] ?? ''} ${y}.`;
};

function historyPins(h: HikerProfile['history']): Pin[] {
  return h.filter((t) => t.start).map((t) => ({
    id: t.id, lat: t.start![0], lng: t.start![1], title: t.name, club: t.region, when: monthLabel(t.month),
    difficulty: t.difficulty.code, difficultyLabel: t.difficulty.label, spots: '',
  }));
}

/** Sadržaj profila (statistika, mapa, regije, historija; bedževi po izboru). Dijele ga javni i moj profil. */
export function HikerProfileBody({ p, showBadges = true }: { p: HikerProfile; showBadges?: boolean }) {
  const pins = historyPins(p.history);
  return (
    <>
      <ul className="stat-tiles hp-stats">
        <li className="stat-tile stat-coral"><span className="mono altitude">{p.stats.tours}</span><span className="label-mono">Osvojene ture</span></li>
        <li className="stat-tile stat-sky"><span className="mono altitude">{formatNumber(p.stats.km)}<span className="altitude-unit"> km</span></span><span className="label-mono">Pređeno</span></li>
        <li className="stat-tile stat-mint"><span className="mono altitude">{formatNumber(p.stats.elevation)}<span className="altitude-unit"> m</span></span><span className="label-mono">Uspon</span></li>
        <li className="stat-tile stat-lilac"><span className="mono altitude">{p.stats.regions}</span><span className="label-mono">Regije</span></li>
      </ul>

      {showBadges && (
        <section className="hp-section" aria-labelledby="hp-badges">
          <h2 className="section-title" id="hp-badges">Bedževi <span className="mono muted">{p.badges.length}</span></h2>
          {p.badges.length ? (
            <ul className="hp-badges">
              {p.badges.map((b) => (
                <li key={b.code} title={b.description}>
                  <BadgeArt icon={b.icon} tier={b.tier} role={b.role} size={64} />
                  <strong>{b.name}</strong>
                  <span className="label-mono">{TIER_LABELS[b.tier] ?? ''}</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">Još nema osvojenih bedževa.</p>}
        </section>
      )}

      <section className="hp-section" aria-labelledby="hp-where">
        <h2 className="section-title" id="hp-where">Gdje je sve bio/la</h2>
        {p.history.length ? (
          <>
            {p.regions.length > 0 && (
              <ul className="chips hp-regions" aria-label="Regije">
                {p.regions.map((r) => <li key={r.name} className="chip">{r.name} <span className="mono muted">×{r.count}</span></li>)}
              </ul>
            )}
            {pins.length > 0 && (
              <div className="frame hp-map"><div className="frame-map"><MapView label={`Mapa osvojenih tura: ${p.name}`} pins={pins} /></div></div>
            )}
            <ol className="hp-history">
              {p.history.map((t) => (
                <li key={t.id}>
                  <span className="label-mono hp-month">{monthLabel(t.month)}</span>
                  <strong>{t.name}</strong>
                  <span className="muted">{t.region}</span>
                  <DifficultyBadge code={t.difficulty.code} label={t.difficulty.label} />
                </li>
              ))}
            </ol>
          </>
        ) : (
          <div className="empty"><Frosti mood="think" size={80} /><p className="muted">Još nema održanih tura s potvrđenim prisustvom.</p></div>
        )}
      </section>
    </>
  );
}

export function HikerHero({ p, children }: { p: HikerProfile; children?: ReactNode }) {
  return (
    <div className="profile-hero">
      <AvatarArt code={p.avatar} size={112} label={`Avatar: ${p.name}`} className="avatar-pop" />
      <div className="profile-hero-main">
        <span className="label-mono">Planinar · od {p.memberSince}.</span>
        <h1 className="page-title">{p.name}</h1>
        <LevelBar {...p.level} />
      </div>
      {children}
    </div>
  );
}

export function HikerProfilePage() {
  const { id } = useParams();
  const pk = parseId(id);
  const q = useHikerProfile(pk);
  if (pk === null) return <NotFoundPage />;
  if (q.isPending) return <Loading label="Učitavanje profila" />;
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 404) return <NotFoundPage />;
    return <div className="container page"><Notice kind="error">Profil nije moguće učitati.</Notice></div>;
  }
  const p = q.data;
  return (
    <section className="container page">
      <HikerHero p={p}>
        {p.me && <Link className="btn btn-ghost btn-sm profile-hero-settings" to="/profil">Moj profil</Link>}
      </HikerHero>
      {p.me && (
        <Notice>
          Ovako tvoj profil vide planinari prijavljeni na iste ture.
          {p.hidden && <> Trenutno je <strong>skriven</strong>: na spiskovima si anonimni „Planinar“. </>}
          {' '}<Link className="link" to="/postavke/privatnost">Postavke privatnosti</Link>
        </Notice>
      )}
      <HikerProfileBody p={p} />
    </section>
  );
}
