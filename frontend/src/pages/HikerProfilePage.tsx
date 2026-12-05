// Profil korisnika (/planinari/:id): avatar, nivo, „O meni“, društva, statistika godine, najviši vrhovi,
// zajedničke ture, nedavna aktivnost, historija s mapom i bedževi. Vidi ga svaki prijavljeni korisnik,
// a skriven profil samo vlasnik (server: app/profiles/people.py). Bez kontakta, zdravstvenih podataka
// i tačnih datuma.
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { ApiError } from '../api/client';
import { useHikerProfile, useReportReview, type GuideSection, type HikerProfile } from '../api/people';
import { parseId } from '../api/public';
import { AnonAvatar, AvatarArt } from '../components/AvatarArt';
import { BadgeArt } from '../components/BadgeArt';
import { ClubEmblem } from '../components/ClubEmblem';
import { ColumnChart } from '../components/ColumnChart';
import { Notice } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { Loading } from '../components/guards';
import { LevelBar } from '../components/LevelBar';
import { MapView } from '../components/Map';
import { PersonLink } from '../components/PersonLink';
import { SocialIcon } from '../components/SocialLinks';
import { DifficultyBadge } from '../components/TourCard';
import { RatingStars } from '../components/TourFeedback';
import { TIER_LABELS } from '../lib/badges';
import { MONTHS } from '../lib/calendar';
import { formatDay, formatMonth, formatNumber, formatPrice } from '../lib/format';
import type { Pin } from '../lib/mapPins';
import { PROFILE_NETWORKS, safeExternalHref } from '../lib/social';
import { NotFoundPage } from './StatusPages';
import './pages.css';
import './settings.css';
import './hiker-profile.css';
import { usePageTitle } from '../lib/pageTitle';

const SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'avg', 'sep', 'okt', 'nov', 'dec'];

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

function StatTiles({ p }: { p: HikerProfile }) {
  return (
    <ul className="stat-tiles hp-stats">
      <li className="stat-tile stat-coral"><span className="mono altitude">{p.stats.tours}</span><span className="label-mono">Osvojene ture</span></li>
      <li className="stat-tile stat-sky"><span className="mono altitude">{formatNumber(p.stats.km)}<span className="altitude-unit"> km</span></span><span className="label-mono">Pređeno</span></li>
      <li className="stat-tile stat-mint"><span className="mono altitude">{formatNumber(p.stats.elevation)}<span className="altitude-unit"> m</span></span><span className="label-mono">Uspon</span></li>
      <li className="stat-tile stat-lilac"><span className="mono altitude">{p.stats.regions}</span><span className="label-mono">Regije</span></li>
    </ul>
  );
}

function About({ p }: { p: HikerProfile }) {
  const links = PROFILE_NETWORKS.flatMap((n) => {
    const href = safeExternalHref(p.about.social[n.key]);
    return href ? [{ ...n, href }] : [];
  });
  const empty = !p.about.bio && !p.about.city && !links.length && !p.clubs.length;
  if (empty && !p.me) return null;
  return (
    <section className="hp-card hp-about" aria-labelledby="hp-about">
      <h2 className="hp-card-title" id="hp-about">O meni</h2>
      {p.about.bio ? <p className="hp-bio">{p.about.bio}</p>
        : p.me ? <p className="muted">Napiši nešto o sebi u <Link className="link" to="/postavke/profil">postavkama profila</Link>.</p> : null}
      {p.about.city && <p className="hp-city"><span className="label-mono">Grad</span> {p.about.city}</p>}
      {links.length > 0 && (
        <ul className="hp-social" aria-label={`${p.name} na mrežama`}>
          {links.map((n) => (
            <li key={n.key}>
              <a className="hp-social-link" href={n.href} target="_blank" rel="noopener noreferrer">
                <SocialIcon network={n.key} /><span>{n.label}</span><span className="sr-only"> (otvara se u novoj kartici)</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {p.clubs.length > 0 && (
        <ul className="hp-clubs" aria-label="Društva">
          {p.clubs.map((c) => (
            <li key={c.id}>
              <Link className="hp-club" to={`/drustva/${c.id}`}>
                <ClubEmblem code={c.avatar} size={32} />
                <span><strong>{c.name}</strong><span className="label-mono">{c.roles.join(' · ')}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Overview({ p }: { p: HikerProfile }) {
  const year = p.yearly.months;
  const hasYear = year.some((m) => m.tours > 0);
  return (
    <div className="hp-overview">
      <div className="hp-col">
        <About p={p} />
        {p.peaks.length > 0 && (
          <section className="hp-card" aria-labelledby="hp-peaks">
            <h2 className="hp-card-title" id="hp-peaks">Najviše tačke</h2>
            <ol className="hp-peaks">
              {p.peaks.map((x, i) => (
                <li key={x.tourId}>
                  <span className={`hp-peak-rank mono rank-${i}`}>{i + 1}</span>
                  <span className="hp-peak-main"><strong>{x.name}</strong><span className="muted">{[x.region, monthLabel(x.month)].filter(Boolean).join(' · ')}</span></span>
                  <span className="mono hp-peak-alt">{formatNumber(x.maxM)} m</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {p.together.length > 0 && (
          <section className="hp-card" aria-labelledby="hp-together">
            <h2 className="hp-card-title" id="hp-together">Zajedno smo bili <span className="mono muted">{p.together.length}</span></h2>
            <ul className="hp-together">
              {p.together.map((t) => <li key={t.id}><Link className="link" to={`/ture/${t.id}`}>{t.name}</Link> <span className="muted">{monthLabel(t.month)}</span></li>)}
            </ul>
          </section>
        )}
      </div>
      <div className="hp-col">
        <section className="hp-card" aria-labelledby="hp-year">
          <h2 className="hp-card-title" id="hp-year">Godina {p.yearly.year}.</h2>
          {hasYear ? (
            <ColumnChart title={`Pređeni kilometri po mjesecu, ${p.yearly.year}.`} unit=" km" color="chart-2"
              items={year.map((m) => ({ label: SHORT[m.month - 1] ?? '', value: m.km }))} />
          ) : <p className="muted">Ove godine još nema održanih tura.</p>}
          {hasYear && (
            <p className="mono hp-year-sum">
              {year.reduce((s, m) => s + m.tours, 0)} tura · {formatNumber(year.reduce((s, m) => s + m.km, 0))} km · {formatNumber(year.reduce((s, m) => s + m.elevation, 0))} m ↑
            </p>
          )}
        </section>
        {p.recent.length > 0 && (
          <section className="hp-card" aria-labelledby="hp-recent">
            <h2 className="hp-card-title" id="hp-recent">Nedavno</h2>
            <ol className="hp-recent">
              {p.recent.map((r) => (
                <li key={`${r.kind}-${r.id}`} className={`hp-recent-${r.kind}`}>
                  <span className="hp-recent-dot" aria-hidden="true" />
                  <span>{r.kind === 'badge' ? <>Osvojen bedž <strong>{r.label}</strong></> : <>Bio/la na turi <strong>{r.label}</strong></>}</span>
                  <span className="label-mono">{monthLabel(r.month)}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}

function History({ p }: { p: HikerProfile }) {
  const pins = historyPins(p.history);
  if (!p.history.length) {
    return <div className="empty"><Frosti mood="think" size={80} /><p className="muted">Još nema održanih tura s potvrđenim prisustvom.</p></div>;
  }
  return (
    <section className="hp-section" aria-label="Gdje je sve bio/la">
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
    </section>
  );
}

function Badges({ p }: { p: HikerProfile }) {
  if (!p.badges.length) return <p className="muted">Još nema osvojenih bedževa.</p>;
  return (
    <ul className="hp-badges">
      {p.badges.map((b) => (
        <li key={b.code} title={b.description}>
          <BadgeArt icon={b.icon} tier={b.tier} role={b.role} size={64} />
          <strong>{b.name}</strong>
          <span className="label-mono">{TIER_LABELS[b.tier] ?? ''}</span>
        </li>
      ))}
    </ul>
  );
}

function GuideCard({ g, name }: { g: GuideSection; name: string }) {
  return (
    <section className="hp-guide" aria-labelledby="hp-guide-title">
      <div className="hp-guide-head">
        <h2 id="hp-guide-title" className="hp-card-title">{g.solo ? 'Samostalni vodič' : 'Vodič'}</h2>
        {g.verified && <span className="status-chip status-ok" title={g.licenseIssuer ? `Izdavalac: ${g.licenseIssuer}` : undefined}>✓ Licenca provjerena</span>}
        {g.rating.average !== null ? (
          <span className="hp-guide-rating"><RatingStars value={g.rating.average} size={16} /><strong className="mono">{formatNumber(g.rating.average)}</strong><span className="muted">({g.rating.count})</span></span>
        ) : g.rating.count > 0 ? <span className="muted hp-guide-rating">Ocjena se prikazuje od {g.rating.min} ocjene</span> : null}
      </div>
      <dl className="hp-guide-facts">
        <div><dt className="label-mono">Vođene ture</dt><dd className="mono">{g.led}</dd></div>
        {g.experienceYears !== null && <div><dt className="label-mono">Iskustvo</dt><dd className="mono">{g.experienceYears} god.</dd></div>}
        {g.licenseIssuer && <div><dt className="label-mono">Licenca</dt><dd>{g.licenseIssuer}</dd></div>}
        {g.regions && <div><dt className="label-mono">Regije</dt><dd>{g.regions}</dd></div>}
        {g.clubs.length > 0 && <div><dt className="label-mono">Društva</dt><dd>{g.clubs.map((c, i) => <span key={c.id}>{i > 0 && ', '}<Link className="link" to={`/drustva/${c.id}`}>{c.name}</Link></span>)}</dd></div>}
      </dl>
      {g.about && <p className="hp-bio">{g.about}</p>}
      {g.upcoming.length > 0 && (
        <div className="hp-guide-upcoming">
          <span className="label-mono">Predstojeće ture · {name}</span>
          <ul>
            {g.upcoming.map((t) => (
              <li key={t.id}>
                <Link className="hp-up" to={`/ture/${t.id}`}>
                  <span className="hp-up-date mono"><strong>{formatDay(t.startAt)}</strong>{formatMonth(t.startAt)}</span>
                  <span className="hp-up-main"><strong>{t.name}</strong><span className="muted">{[t.region, `${formatNumber(t.lengthKm)} km`, formatPrice(t.price)].filter(Boolean).join(' · ')}</span></span>
                  <span className="hp-up-spots mono">{t.freeSpots > 0 ? `${t.freeSpots} slobodno` : 'lista čekanja'}</span>
                  <span className="btn btn-sm btn-accent" aria-hidden="true">Prijavi se</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Reviews({ g }: { g: GuideSection }) {
  const report = useReportReview();
  if (!g.reviews.length) {
    return <div className="empty"><Frosti mood="think" size={80} /><p className="muted">Još nema javnih recenzija. Učesnici ih mogu objaviti uz ocjenu ture.</p></div>;
  }
  return (
    <>
      {report.isSuccess && <Notice kind="ok">{report.data.detail}</Notice>}
      <ul className="hp-reviews">
        {g.reviews.map((r) => (
          <li key={r.id} className="hp-review">
            <div className="hp-review-head">
              {r.author.id !== null ? <PersonLink person={{ ...r.author, avatar: r.author.avatar ?? 'frosti' }} size={28} />
                : <span className="person is-private"><AnonAvatar size={28} /><span className="person-name">Planinar</span></span>}
              <RatingStars value={r.rating} size={15} />
              <span className="label-mono">{monthLabel(r.month)}</span>
            </div>
            <p className="hp-review-text">{r.comment}</p>
            <div className="hp-review-foot">
              <span className="muted">Tura: <Link className="link" to={`/ture/${r.tour.id}`}>{r.tour.name}</Link></span>
              {g.canReport && (r.reported ? <span className="label-mono">Prijavljeno adminu</span> : (
                <button type="button" className="link-btn" disabled={report.isPending} onClick={() => report.mutate(r.id)}>Prijavi recenziju</button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

type Tab = 'pregled' | 'recenzije' | 'historija' | 'bedzevi';

/** Sadržaj profila s tabovima. Dijele ga javni i moj profil (moj bez taba bedževa, ima ih posebno). */
export function HikerProfileBody({ p, showBadges = true }: { p: HikerProfile; showBadges?: boolean }) {
  const [tab, setTab] = useState<Tab>('pregled');
  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: 'pregled', label: 'Pregled' },
    ...(p.guide ? [{ key: 'recenzije' as const, label: 'Recenzije', count: p.guide.reviews.length }] : []),
    { key: 'historija', label: 'Historija', count: p.history.length },
    ...(showBadges ? [{ key: 'bedzevi' as const, label: 'Bedževi', count: p.badges.length }] : []),
  ];
  return (
    <>
      {p.guide && <GuideCard g={p.guide} name={p.name} />}
      <StatTiles p={p} />
      <div className="tabs hp-tabs" role="tablist" aria-label="Profil">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" id={`hp-tab-${t.key}`} aria-selected={tab === t.key}
            aria-controls={`hp-panel-${t.key}`} className={`tab${tab === t.key ? ' active' : ''}`} onClick={() => setTab(t.key)}>
            {t.label}{t.count !== undefined && <span className="mono muted"> {t.count}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`hp-panel-${tab}`} aria-labelledby={`hp-tab-${tab}`} className="hp-panel" key={tab}>
        {tab === 'pregled' ? <Overview p={p} /> : tab === 'recenzije' && p.guide ? <Reviews g={p.guide} />
          : tab === 'historija' ? <History p={p} /> : <Badges p={p} />}
      </div>
    </>
  );
}

export function HikerHero({ p, children }: { p: HikerProfile; children?: ReactNode }) {
  const guide = p.guide !== null || p.clubs.some((c) => c.roles.includes('Vodič'));
  return (
    <div className="profile-hero">
      <AvatarArt code={p.avatar} size={112} label={`Avatar: ${p.name}`} className="avatar-pop" />
      <div className="profile-hero-main">
        <span className="label-mono">{p.guide?.solo ? 'Samostalni vodič' : guide ? 'Vodič' : 'Planinar'} · od {p.memberSince}.{p.about.city ? ` · ${p.about.city}` : ''}</span>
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
  usePageTitle(q.data?.name);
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
        {p.me && <Link className="btn btn-ghost btn-sm profile-hero-settings" to="/postavke/profil">Uredi profil</Link>}
      </HikerHero>
      {p.me && (
        <Notice>
          Ovako tvoj profil vide drugi prijavljeni korisnici.
          {p.hidden && <> Trenutno je <strong>skriven</strong>: na spiskovima si anonimni „Planinar“. </>}
          {' '}<Link className="link" to="/postavke/privatnost">Postavke privatnosti</Link>
        </Notice>
      )}
      <HikerProfileBody p={p} />
    </section>
  );
}
