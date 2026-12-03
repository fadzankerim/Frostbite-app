// Panel admina društva: pregled (analitika), ture (kreiranje, izmjena, status, vodiči), vodiči društva,
// članstva i profil društva (F18, F21-F28). Prava provjerava server; ovdje je samo prikaz.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import { Copy, ExternalLink, Lock, Pencil, Plus, Send, Share2, X } from 'lucide-react';

import { ApiError } from '../api/client';
import {
  useAddGuide, useAssignGuide, useClubGuides, useClubProfile, useCreateTour, useDashboard, useDecideGuide,
  useDecideMember, useManagedClubs, useManageTour, useManageTours, useMembers, useRemoveGuide, useSaveClubProfile,
  useClubAvatar, useRouteStats, useSetClubAvatar, useTransition, useUpdateTour, type ClubProfile, type ManagedClub, type SourceCount, type TourFeedbackSummary,
  type RouteStats, type TourFormData, type TourRow, type Payment, apiBase, ORGANIZER, useMarkPayment,
} from '../api/manage';
import { parseId, type DifficultyCode } from '../api/public';
import { ClubEmblem } from '../components/ClubEmblem';
import { ColumnChart } from '../components/ColumnChart';
import { Field, Notice, SubmitButton } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { Loading } from '../components/guards';
import { PersonLink } from '../components/PersonLink';
import { RouteEditor } from '../components/RouteEditor';
import { RouteStatsPanel } from '../components/RouteStats';
import { TrailPicker } from '../components/TrailPicker';
import { SceneArt } from '../components/SceneArt';
import { SocialIcon } from '../components/SocialLinks';
import { DifficultyBadge } from '../components/TourCard';
import { PerceivedSummary, RatingStars } from '../components/TourFeedback';
import { TourWeather } from '../components/TourWeather';
import { formatDate, formatDateTime, formatLong, formatNumber, formatPrice, plural } from '../lib/format';
import { SOCIAL_NETWORKS, type SocialNetwork } from '../lib/social';
import {
  deadlineOffset, DEFAULT_DEADLINE_MS, mergeEquipment, nextOccurrence, suggestDeadline, suggestEquipment,
} from '../lib/tourDefaults';
import { LevelBar } from '../components/LevelBar';
import { NotFoundPage } from './StatusPages';
import './pages.css';
import './organizer.css';
import './settings.css';
import './share.css';

/** club: društvo ili pseudo-društvo samostalnog vodiča (id ORGANIZER); base: URL panela u frontendu. */
export type Ctx = { club: ManagedClub; base: string };
export const useClub = () => useOutletContext<Ctx>().club;
export const usePanelBase = () => useOutletContext<Ctx>().base;
export const isOrganizer = (club: ManagedClub) => club.id === ORGANIZER;

function ErrorNotice({ error }: { error: unknown }) {
  return error instanceof ApiError ? <Notice kind="error">{error.detail}</Notice> : null;
}

// --- izbor društva i raspored -------------------------------------------------------
export function ManageIndexPage() {
  const clubs = useManagedClubs();
  if (clubs.isPending) return <Loading label="Učitavanje društava" />;
  if (clubs.isError) return <div className="container page"><Notice kind="error">Društva nije moguće učitati.</Notice></div>;
  if (clubs.data.length === 1) return <Navigate to={`/upravljanje/${clubs.data[0]!.id}`} replace />;
  return (
    <section className="container page">
      <span className="label-mono">Admin društva</span>
      <h1 className="page-title">Izaberite društvo</h1>
      {clubs.data.length === 0 ? (
        <div className="empty"><Frosti mood="think" size={96} /><p className="muted">Ne upravljate nijednim odobrenim društvom.</p></div>
      ) : (
        <ul className="club-grid">
          {clubs.data.map((c) => (
            <li key={c.id} className="club-card">
              <Link to={`/upravljanje/${c.id}`} className="club-card-link has-scene">
                <div className="club-card-art"><SceneArt seed={c.id} variant="club" /></div>
                <span className="label-mono">{c.city}</span>
                <h3>{c.name}</h3>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const TABS = [
  { to: '', label: 'Pregled', end: true },
  { to: 'ture', label: 'Ture' },
  { to: 'kalendar', label: 'Kalendar' },
  { to: 'vodici', label: 'Vodiči' },
  { to: 'clanovi', label: 'Članovi' },
  { to: 'profil', label: 'Profil' },
];

export function ManageLayout() {
  const { clubId } = useParams();
  const id = parseId(clubId);
  const clubs = useManagedClubs();
  if (id === null) return <NotFoundPage />;
  if (clubs.isPending) return <Loading label="Učitavanje panela" />;
  const club = clubs.data?.find((c) => c.id === id);
  if (!club) return <NotFoundPage />;
  return (
    <section className="container page manage">
      <div className="manage-head">
        <div className="manage-badge has-scene"><SceneArt seed={club.id} variant="club" /></div>
        <div>
          <span className="label-mono">Admin društva · {club.city}</span>
          <h1 className="page-title">{club.name}</h1>
        </div>
      </div>
      <nav className="tabs" aria-label="Panel društva">
        {TABS.map((t) => (
          <NavLink key={t.label} to={`/upravljanje/${club.id}${t.to ? `/${t.to}` : ''}`} end={t.end ?? false} className="tab">{t.label}</NavLink>
        ))}
      </nav>
      <Outlet context={{ club, base: `/upravljanje/${club.id}` } satisfies Ctx} />
    </section>
  );
}

// --- evidencija uplate (samostalni vodič, P35) -----------------------------------------------
function PaymentControl({ tourId, regId, price, payment, name }: { tourId: number; regId: number; price: number; payment: Payment | null; name: string }) {
  const mark = useMarkPayment(tourId);
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState(String(price));
  if (payment) {
    return (
      <span className="pay-ctl is-paid">
        <span className="status-chip status-ok" title={payment.note || undefined}>✓ Plaćeno {formatPrice(payment.amount)}</span>
        <button type="button" className="link-btn" disabled={mark.isPending} onClick={() => mark.mutate({ regId, paid: false })}
          aria-label={`Poništi uplatu: ${name}`}>Poništi</button>
      </span>
    );
  }
  if (custom) {
    return (
      <form className="pay-ctl" onSubmit={(e) => { e.preventDefault(); mark.mutate({ regId, paid: true, amount: Number(amount.replace(',', '.')) }, { onSuccess: () => setCustom(false) }); }}>
        <label className="sr-only" htmlFor={`amt-${regId}`}>Iznos za {name} (KM)</label>
        <input id={`amt-${regId}`} className="input pay-amount" inputMode="decimal" value={amount} maxLength={9} autoFocus onChange={(e) => setAmount(e.target.value)} />
        <button type="submit" className="btn btn-sm btn-accent" disabled={mark.isPending}>Sačuvaj</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCustom(false)}>Ne</button>
        {mark.error instanceof ApiError && <span className="field-error">{mark.error.detail}</span>}
      </form>
    );
  }
  return (
    <span className="pay-ctl">
      <button type="button" className="btn btn-sm btn-ghost" disabled={mark.isPending} onClick={() => mark.mutate({ regId, paid: true })}
        aria-label={`Označi da je platio/la: ${name}`}>Plaćeno{price > 0 ? ` ${formatPrice(price)}` : ''}</button>
      <button type="button" className="link-btn" onClick={() => setCustom(true)}>Drugi iznos</button>
    </span>
  );
}

// --- pregled --------------------------------------------------------------------------
export function StatTile({ value, label, unit, accent }: { value: string | number; label: string; unit?: string; accent: string }) {
  return (
    <div className={`stat-tile stat-${accent}`}>
      <span className="mono altitude">{value}{unit && <span className="altitude-unit"> {unit}</span>}</span>
      <span className="label-mono">{label}</span>
    </div>
  );
}

function TourMiniRow({ t, base }: { t: TourRow; base: string }) {
  return (
    <li>
      <Link className="mini-row" to={`${base}/ture/${t.id}`}>
        <span className="mini-art"><SceneArt seed={t.id} difficulty={t.difficulty.code} /></span>
        <span className="mini-main"><strong>{t.name}</strong><span className="muted">{formatDateTime(t.startAt)}</span></span>
        {t.taken !== null && <span className="mono muted">{t.taken}/{t.maxParticipants}</span>}
      </Link>
    </li>
  );
}

export function ManageDashboardTab() {
  const club = useClub();
  const d = useDashboard(club.id);
  if (d.isPending) return <Loading label="Učitavanje analitike" />;
  if (d.isError) return <Notice kind="error">Analitiku nije moguće učitati.</Notice>;
  const x = d.data;
  return (
    <div className="manage-body">
      {(x.pendingMembers > 0 || x.pendingGuides > 0 || x.unguided.length > 0) && (
        <div className="todo sticker">
          <Frosti mood="think" size={56} />
          <ul>
            {x.pendingMembers > 0 && <li><Link className="link" to={`/upravljanje/${club.id}/clanovi`}>{x.pendingMembers} zahtjeva za članstvo čeka odluku</Link></li>}
            {x.pendingGuides > 0 && <li><Link className="link" to={`/upravljanje/${club.id}/ture`}>{x.pendingGuides} prijava vodiča čeka odluku</Link></li>}
            {x.unguided.length > 0 && <li>{x.unguided.length} aktivnih tura nema vodiča</li>}
          </ul>
        </div>
      )}
      <div className="stat-tiles">
        <StatTile value={x.phases.active} label="Aktivne ture" accent="coral" />
        <StatTile value={x.phases.draft} label="Nacrti" accent="sun" />
        <StatTile value={x.phases.done} label="Održane" accent="mint" />
        <StatTile value={`${x.fill.pct}%`} label={`Popunjenost (${x.fill.taken}/${x.fill.capacity})`} accent="lilac" />
        <StatTile value={x.membersCount} label="Aktivni članovi" accent="sky" />
        <StatTile value={formatNumber(Math.round(x.money.earned))} unit="KM" label="Prihod (održane)" accent="peach" />
        <StatTile value={formatNumber(Math.round(x.money.expected))} unit="KM" label="Očekivano (aktivne)" accent="coral" />
        <StatTile value={x.guides.length} label="Vodiči" accent="mint" />
      </div>
      <p className="field-hint">Prihod je procjena (cijena × prisutni ili prijavljeni); plaćanje se ne odvija kroz aplikaciju.</p>
      <div className="chart-grid2">
        <ColumnChart title="Učesnici na održanim turama" items={x.months.map((m) => ({ label: m.label, value: m.people }))} color="chart-1" />
        <ColumnChart title="Prihod po mjesecu" unit=" KM" items={x.months.map((m) => ({ label: m.label, value: m.money }))} color="chart-2" />
      </div>
      <div className="two-col">
        <section>
          <h2 className="section-title">Predstojeće ture</h2>
          {x.upcoming.length ? <ul className="mini-list">{x.upcoming.map((t) => <TourMiniRow key={t.id} t={t} base={`/upravljanje/${club.id}`} />)}</ul>
            : <p className="muted">Nema aktivnih tura.</p>}
        </section>
        <section>
          <h2 className="section-title">Vodiči · održane ture</h2>
          {x.guides.length ? (
            <ul className="guide-bars">
              {x.guides.map((g) => {
                const max = Math.max(1, ...x.guides.map((y) => y.led));
                return (
                  <li key={g.name}>
                    <PersonLink person={g.person} label={g.name} size={24} />
                    <span className="guide-bar" aria-hidden="true"><span style={{ transform: `scaleX(${g.led / max})` }} /></span>
                    <span className="mono">{g.led}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="muted">Društvo još nema vodiča.</p>}
        </section>
      </div>
      <section className="source-section">
        <h2 className="section-title">Ocjene učesnika <span className="mono muted">· {x.rating.days} dana</span></h2>
        {x.rating.average !== null ? (
          <p className="feedback-club">
            <span className="mono altitude">{formatNumber(x.rating.average, 1)}</span><span className="muted"> / 5 </span>
            <RatingStars value={x.rating.average} />
            <span className="muted"> · {x.rating.count} {plural(x.rating.count, ['ocjena', 'ocjene', 'ocjena'])} na {x.rating.tours} {plural(x.rating.tours, ['turi', 'ture', 'tura'])}</span>
          </p>
        ) : <p className="muted">Još nema ocjena u ovom periodu.</p>}
        <PerceivedSummary counts={x.rating.difficulty} />
        <p className="field-hint">Ocjene daju samo prisutni učesnici, nakon povratka. Vidi ih samo društvo, uvijek bez imena.</p>
      </section>
      <section className="source-section">
        <h2 className="section-title">Odakle dolaze prijave <span className="mono muted">· 90 dana</span></h2>
        <SourceBars sources={x.sources} />
        <p className="field-hint">Brojimo linkove iz „Podijeli turu“ (oznaka ?izvor= u linku). Prijave bez oznake su „direktno“. Ništa se ne prati kolačićima.</p>
      </section>
    </div>
  );
}

/** Prijave po izvoru (link iz objave na mreži, ?izvor=). Samo brojevi, bez imena. */
function SourceBars({ sources }: { sources: SourceCount[] }) {
  const total = sources.reduce((n, s) => n + s.count, 0);
  if (!total) return <p className="muted">Još nema prijava u ovom periodu.</p>;
  const max = Math.max(1, ...sources.map((s) => s.count));
  return (
    <ul className="source-bars" aria-label={`Prijave po izvoru, ukupno ${total}`}>
      {sources.map((s) => (
        <li key={s.code} className={`social-${s.code === 'direktno' ? 'direct' : s.code}`}>
          <span className="social-badge">{s.code === 'direktno' ? <span aria-hidden="true">↗</span> : <SocialIcon network={s.code} />}</span>
          <span>{s.label}</span>
          <span className="source-bar" aria-hidden="true"><span style={{ transform: `scaleX(${s.count / max})` }} /></span>
          <span className="mono">{s.count}{s.count > 0 && <span className="muted"> · {Math.round((100 * s.count) / total)}%</span>}</span>
        </li>
      ))}
    </ul>
  );
}

// --- ture -----------------------------------------------------------------------------
function TourTable({ rows, base }: { rows: TourRow[]; base: string }) {
  return (
    <ul className="reg-list">
      {rows.map((t) => (
        <li key={t.id} className="reg-row">
          <div className="reg-art"><SceneArt seed={t.id} difficulty={t.difficulty.code} /></div>
          <div className="reg-main">
            <DifficultyBadge code={t.difficulty.code} label={t.difficulty.label} />
            <Link className="row-title" to={`${base}/ture/${t.id}`}>{t.name}</Link>
            <span className="muted reg-meta">{formatDateTime(t.startAt)} · {t.taken}/{t.maxParticipants} prijavljenih{t.waiting ? ` · ${t.waiting} čeka` : ''}</span>
          </div>
          <div className="reg-side">
            {!!t.guideApps && <span className="status-chip status-wait">{t.guideApps} prijava vodiča</span>}
            <span className={`status-chip tour-status-${t.status.code.toLowerCase()}`}>{t.status.label}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ManageToursTab() {
  const club = useClub();
  const base = usePanelBase();
  const tours = useManageTours(club.id);
  if (tours.isPending) return <Loading label="Učitavanje tura" />;
  if (tours.isError) return <Notice kind="error">Ture nije moguće učitati.</Notice>;
  return (
    <div className="manage-body">
      <div className="section-head">
        <h2 className="section-title">Predstojeće</h2>
        <Link className="btn btn-accent btn-sm" to={`${base}/ture/nova`}><Plus />Nova tura</Link>
      </div>
      {tours.data.upcoming.length ? <TourTable rows={tours.data.upcoming} base={base} />
        : <div className="empty"><Frosti mood="think" size={88} /><p className="muted">Nema predstojećih tura. Kreirajte prvu!</p></div>}
      {tours.data.past.length > 0 && (<><h2 className="section-title">Prošle</h2><TourTable rows={tours.data.past} base={base} /></>)}
    </div>
  );
}

const DIFFICULTIES: { code: DifficultyCode; label: string }[] = [
  { code: 'LAKA', label: 'Laka' }, { code: 'SREDNJA', label: 'Srednja' }, { code: 'TESKA', label: 'Teška' }, { code: 'VRLO_TESKA', label: 'Vrlo teška' },
];

const EMPTY_TOUR: TourFormData = {
  name: '', region: '', description: '', startAt: '', registrationDeadline: '', meetingPoint: '', difficulty: 'SREDNJA',
  lengthKm: '', elevationGainM: '', durationH: '', maxParticipants: 15, price: 0, membersOnly: false, requiredEquipment: '', route: [],
};

type Suggested = Pick<TourFormData, 'lengthKm' | 'elevationGainM' | 'durationH'>;
const SUGGESTED_KEYS = ['lengthKm', 'elevationGainM', 'durationH'] as const;

function suggestedValues(stats: RouteStats): Partial<Suggested> {
  const s = stats.suggested;
  return { lengthKm: s.lengthKm, durationH: s.durationH, ...(s.elevationGainM !== null ? { elevationGainM: s.elevationGainM } : {}) };
}

/** Proračun iz rute (P22): nakon kratke pauze u crtanju server izračuna dužinu, uspon i trajanje.
 *  Prazna polja i polja koja još imaju prethodni prijedlog se popune sama; ono što je admin ručno
 *  upisao ostaje, a za to postoji dugme „Primijeni na parametre“. */
function useRouteSuggestions(clubId: number, f: TourFormData, setF: (fn: (s: TourFormData) => TourFormData) => void) {
  const stats = useRouteStats(clubId);
  const { mutate, reset } = stats;
  const last = useRef<Partial<Suggested>>({});
  const routeKey = JSON.stringify(f.route);

  useEffect(() => {
    const route = JSON.parse(routeKey) as TourFormData['route'];
    if (route.length < 2) { reset(); return undefined; }
    const t = window.setTimeout(() => mutate(route, {
      onSuccess: (data) => {
        const next = suggestedValues(data);
        const prev = last.current;      // updater se izvršava tek pri renderu, nakon donje dodjele
        setF((cur) => {
          const out = { ...cur };
          for (const k of SUGGESTED_KEYS) {
            const v = next[k];
            const untouched = String(cur[k]) === '' || (prev[k] !== undefined && String(cur[k]) === String(prev[k]));
            if (v !== undefined && untouched) out[k] = v;
          }
          return out;
        });
        last.current = next;
      },
    }), 600);
    return () => window.clearTimeout(t);
  }, [routeKey, mutate, reset, setF]);

  const next = stats.data && f.route.length >= 2 ? suggestedValues(stats.data) : {};
  const differs = SUGGESTED_KEYS.some((k) => next[k] !== undefined && String(f[k]) !== String(next[k]));
  const apply = () => setF((cur) => ({ ...cur, ...next }));
  return { stats: f.route.length >= 2 ? stats.data : undefined, pending: stats.isPending, error: stats.isError, differs, apply };
}

function TourForm({ clubId, initial, onSubmit, pending, error, submitLabel, draftLabel, deadlineOffsetMs = DEFAULT_DEADLINE_MS, autoDeadline = false }: {
  clubId: number; initial: TourFormData; pending: boolean; error: unknown; submitLabel: string;
  /** drugo dugme (nova tura): čuva bez objave; onSubmit tada dobija draft = true */
  draftLabel?: string;
  onSubmit: (d: TourFormData, draft: boolean) => void;
  /** razmak polazak - rok prijave za prijedlog roka (kopija ture zadržava razmak originala) */
  deadlineOffsetMs?: number;
  /** početni rok prijave je prijedlog (kopija), pa ga promjena polaska smije pomjeriti */
  autoDeadline?: boolean;
}) {
  const [f, setF] = useState<TourFormData>(initial);
  const route = useRouteSuggestions(clubId, f, setF);
  // posljednji predloženi rok prijave: dok ga admin ne promijeni, prati polazak
  const [lastDeadline, setLastDeadline] = useState<string | null>(autoDeadline ? initial.registrationDeadline : null);
  const errors = error instanceof ApiError ? error.fieldErrors : {};
  const set = <K extends keyof TourFormData>(key: K) => (v: TourFormData[K]) => {
    if (key === 'startAt' && typeof v === 'string') {
      const cur = f.registrationDeadline;
      const d = cur === '' || cur === lastDeadline ? suggestDeadline(v, new Date(), deadlineOffsetMs) : null;
      if (d) setLastDeadline(d);
      setF((s) => ({ ...s, startAt: v, ...(d ? { registrationDeadline: d } : {}) }));
      return;
    }
    setF((s) => ({ ...s, [key]: v }));
  };
  const equipment = useMemo(() => suggestEquipment(f.difficulty, f.startAt, f.durationH), [f.difficulty, f.startAt, f.durationH]);
  const equipmentMissing = mergeEquipment(f.requiredEquipment, equipment) !== f.requiredEquipment.trimEnd();
  const text = (key: keyof TourFormData, label: string, opts: { type?: string; max?: number; hint?: string; step?: string; min?: number } = {}) => (
    <Field label={label} errors={errors[key]} {...(opts.hint ? { hint: opts.hint } : {})}>
      {(p) => <input {...p} className="input" type={opts.type ?? 'text'} value={String(f[key])} maxLength={opts.max}
        step={opts.step} min={opts.min} onChange={(e) => set(key)(e.target.value as never)} />}
    </Field>
  );

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    if (!pending) onSubmit(f, submitter?.dataset.intent === 'draft');
  }

  return (
    <form className="form tour-form" onSubmit={submit} noValidate>
      {error instanceof ApiError && !Object.keys(errors).length && <Notice kind="error">{error.detail}</Notice>}
      {Object.keys(errors).length > 0 && <Notice kind="error">Provjerite označena polja.</Notice>}
      <div className="card-form form">
        <h2>Osnovno</h2>
        {text('name', 'Naziv ture', { max: 150 })}
        <div className="form-row">
          {text('region', 'Regija', { max: 80 })}
          <Field label="Težina" errors={errors.difficulty}>
            {(p) => (
              <select {...p} className="input" value={f.difficulty} onChange={(e) => set('difficulty')(e.target.value as DifficultyCode)}>
                {DIFFICULTIES.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}
              </select>
            )}
          </Field>
        </div>
        <Field label="Opis" errors={errors.description}>
          {(p) => <textarea {...p} className="input textarea" rows={4} maxLength={4000} value={f.description} onChange={(e) => set('description')(e.target.value)} />}
        </Field>
      </div>

      <div className="card-form form">
        <h2>Termin i okupljanje</h2>
        <div className="form-row">
          {text('startAt', 'Polazak', { type: 'datetime-local' })}
          {text('registrationDeadline', 'Rok prijave', { type: 'datetime-local', hint: 'Mora biti prije polaska. Predlaže se sam kad izaberete polazak.' })}
        </div>
        {text('meetingPoint', 'Mjesto okupljanja', { max: 200 })}
      </div>

      <div className="card-form form">
        <h2>Ruta</h2>
        <TrailPicker clubId={clubId} route={f.route}
          onPick={(t) => setF((s) => ({ ...s, route: t.route, name: s.name.trim() ? s.name : t.name.slice(0, 150) }))}
          onUndo={(prev) => setF((s) => ({ ...s, route: prev }))} />
        <RouteEditor value={f.route} onChange={set('route')} error={errors.route} />
        <RouteStatsPanel stats={route.stats} pending={route.pending} error={route.error} differs={route.differs} onApply={route.apply}
          difficulty={f.difficulty} onDifficulty={set('difficulty')} />
      </div>

      <div className="card-form form">
        <h2>Parametri</h2>
        <div className="form-row form-row-3">
          {text('lengthKm', 'Dužina (km)', { type: 'number', step: '0.1', min: 0 })}
          {text('elevationGainM', 'Uspon (m)', { type: 'number', step: '1', min: 0 })}
          {text('durationH', 'Trajanje (h)', { type: 'number', step: '0.5', min: 0 })}
        </div>
        <div className="form-row form-row-3">
          {text('maxParticipants', 'Maks. učesnika', { type: 'number', step: '1', min: 1 })}
          {text('price', 'Cijena (KM)', { type: 'number', step: '0.5', min: 0 })}
          {clubId !== ORGANIZER && (
            <label className="check-field">
              <input type="checkbox" checked={f.membersOnly} onChange={(e) => set('membersOnly')(e.target.checked)} />
              <span>Samo za članove</span>
            </label>
          )}
        </div>
        <Field label="Potrebna oprema" errors={errors.requiredEquipment}>
          {(p) => <textarea {...p} className="input textarea" rows={f.requiredEquipment.includes('\n') ? 6 : 2} maxLength={1000} value={f.requiredEquipment} onChange={(e) => set('requiredEquipment')(e.target.value)} />}
        </Field>
        {equipmentMissing && (
          <div className="equipment-suggest">
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => setF((s) => ({ ...s, requiredEquipment: mergeEquipment(s.requiredEquipment, equipment) }))}>
              {f.requiredEquipment.trim() ? 'Dopuni prijedlogom opreme' : 'Predloži opremu'}
            </button>
            <span className="muted field-hint">Po težini, sezoni polaska i trajanju. Postojeći tekst ostaje.</span>
          </div>
        )}
      </div>

      <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
      {draftLabel && (
        <button type="submit" className="btn btn-ghost btn-block" data-intent="draft" disabled={pending}>{draftLabel}</button>
      )}
    </form>
  );
}

/** Kopija ture za „Ponovi turu“ (P23): svi podaci osim termina; polazak je isti dan u sedmici i
 *  sat, najmanje sedmicu od danas, a rok prijave zadržava razmak originala. Status, prijave,
 *  vodiči i izvještaj se ne kopiraju: nova tura je običan nacrt koji server provjerava pri čuvanju. */
function copyOf(form: TourFormData, now: Date): { initial: TourFormData; offset: number } {
  const offset = deadlineOffset(form.startAt, form.registrationDeadline);
  const startAt = nextOccurrence(form.startAt, now) ?? '';
  const registrationDeadline = (startAt && suggestDeadline(startAt, now, offset)) || '';
  return { initial: { ...form, startAt, registrationDeadline }, offset };
}

export function ManageTourCreate() {
  const club = useClub();
  const base = usePanelBase();
  const create = useCreateTour(club.id);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fromId = parseId(params.get('od') ?? undefined);
  const source = useManageTour(club.id, fromId);
  const copy = useMemo(() => (source.data ? copyOf(source.data.form, new Date()) : null), [source.data]);

  let body;
  if (fromId !== null && source.isPending) body = <Loading label="Učitavanje ture" />;
  else if (fromId !== null && source.isError) body = <Notice kind="error">Turu za kopiranje nije moguće učitati.</Notice>;
  else {
    body = (
      <>
        {copy && source.data && (
          <Notice>
            Kopirani su podaci ture „{source.data.name}“: ruta, parametri, cijena, opis i oprema. Prijave i vodiči se ne kopiraju.
            Provjerite polazak i rok prijave.
          </Notice>
        )}
        <TourForm key={copy ? `copy-${fromId}` : 'new'} clubId={club.id} initial={copy?.initial ?? EMPTY_TOUR}
          autoDeadline={!!copy} deadlineOffsetMs={copy?.offset ?? DEFAULT_DEADLINE_MS}
          pending={create.isPending} error={create.error} submitLabel="Objavi turu" draftLabel="Sačuvaj kao nacrt"
          onSubmit={(d, draft) => create.mutate({ ...d, publish: !draft }, {
            onSuccess: (r) => navigate(`${base}/ture/${r.id}`, { state: { notice: r.detail, published: r.published } }),
          })} />
      </>
    );
  }
  return (
    <div className="manage-body">
      <Link to={`${base}/ture`} className="back label-mono">← Ture</Link>
      <h2 className="section-title">{fromId !== null ? 'Ponovi turu' : 'Nova tura'}</h2>
      <p className="muted field-hint">„Objavi turu“ je odmah prikazuje planinarima. Ako još niste spremni, sačuvajte je kao nacrt i objavite kasnije.</p>
      {body}
    </div>
  );
}

export function ManageTourEdit() {
  const club = useClub();
  const base = usePanelBase();
  const { tourId } = useParams();
  const id = parseId(tourId);
  const tour = useManageTour(club.id, id);
  const update = useUpdateTour(club.id, id ?? 0);
  const navigate = useNavigate();
  if (id === null) return <NotFoundPage />;
  if (tour.isPending) return <Loading label="Učitavanje ture" />;
  if (tour.isError) return tour.error instanceof ApiError && tour.error.status === 404 ? <NotFoundPage /> : <Notice kind="error">Turu nije moguće učitati.</Notice>;
  if (!tour.data.editable) return <Notice>Održane i otkazane ture se ne mogu mijenjati.</Notice>;
  return (
    <div className="manage-body">
      <Link to={`${base}/ture/${id}`} className="back label-mono">← {tour.data.name}</Link>
      <h2 className="section-title">Uredi turu</h2>
      <TourForm clubId={club.id} initial={tour.data.form} pending={update.isPending} error={update.error} submitLabel="Sačuvaj izmjene"
        onSubmit={(d) => update.mutate(d, { onSuccess: (r) => navigate(`${base}/ture/${id}`, { state: { notice: r.detail } }) })} />
    </div>
  );
}

const TRANSITION_UI = {
  publish: { label: 'Objavi turu', cls: 'btn-accent', confirm: 'Objaviti turu? Postaće vidljiva svima.' },
  close: { label: 'Zatvori prijave', cls: 'btn-ghost', confirm: 'Zatvoriti prijave?' },
  cancel: { label: 'Otkaži turu', cls: 'btn-danger', confirm: 'Otkazati turu? Ovo se ne može poništiti.' },
} as const;
const TRANSITION_ICON = { publish: <Send />, close: <Lock />, cancel: <X /> } as const;

export function ManageTourDetail() {
  const club = useClub();
  const base = usePanelBase();
  const { tourId } = useParams();
  const id = parseId(tourId);
  const tour = useManageTour(club.id, id);
  const transition = useTransition(club.id, id ?? 0);
  const assign = useAssignGuide(club.id, id ?? 0);
  const decide = useDecideGuide(club.id, id ?? 0);
  const [confirm, setConfirm] = useState<keyof typeof TRANSITION_UI | null>(null);
  const [guide, setGuide] = useState('');
  const location = useLocation();
  const savedNotice = (location.state as { notice?: unknown } | null)?.notice;
  if (id === null) return <NotFoundPage />;
  if (tour.isPending) return <Loading label="Učitavanje ture" />;
  if (tour.isError) return tour.error instanceof ApiError && tour.error.status === 404 ? <NotFoundPage /> : <Notice kind="error">Turu nije moguće učitati.</Notice>;
  const t = tour.data;
  // poruka posljednje radnje (objava, dodjela vodiča, odluka o prijavi vodiča)
  const last = [transition, assign, decide].filter((m) => m.submittedAt).sort((a, b) => b.submittedAt - a.submittedAt)[0];
  const done = last?.isSuccess ? last.data?.detail : undefined;
  const err = last?.error;
  // nacrt koji se može objaviti: jasna traka umjesto dugmeta među ostalima
  const draft = t.status.code === 'NACRT' && t.transitions.includes('publish');

  return (
    <div className="manage-body">
      <Link to={`${base}/ture`} className="back label-mono">← Ture</Link>
      <div className="banner banner-sm has-scene"><SceneArt seed={t.id} difficulty={t.difficulty.code} width={800} /></div>
      <div className="detail-badges">
        <DifficultyBadge code={t.difficulty.code} label={t.difficulty.label} />
        <span className={`status-chip tour-status-${t.status.code.toLowerCase()}`}>{t.status.label}</span>
      </div>
      <h2 className="detail-title">{t.name}</h2>
      <p className="muted">{formatLong(t.startAt)} · {t.form.meetingPoint} · {formatPrice(Number(t.form.price))}</p>
      {done ? <Notice kind="ok">{done}</Notice>
        : typeof savedNotice === 'string' && <Notice kind={draft ? 'info' : 'ok'}>{savedNotice}</Notice>}
      <ErrorNotice error={err} />

      {draft && (
        <div className="draft-banner sticker" role="status">
          <Frosti mood="think" size={56} />
          <div className="draft-banner-text">
            <span className="label-mono">Nacrt · nije objavljena</span>
            <strong>Planinari još ne vide ovu turu i ne mogu se prijaviti.</strong>
            <span className="muted">Provjerite podatke i objavite je kada bude spremna.</span>
          </div>
          {confirm === 'publish' ? (
            <span className="confirm-inline">
              <span className="label-mono">{TRANSITION_UI.publish.confirm}</span>
              <button type="button" className="btn btn-sm btn-accent" disabled={transition.isPending}
                onClick={() => transition.mutate('publish', { onSettled: () => setConfirm(null) })}>Da</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirm(null)}>Ne</button>
            </span>
          ) : (
            <button type="button" className="btn btn-sm btn-accent" onClick={() => setConfirm('publish')}><Send />{TRANSITION_UI.publish.label}</button>
          )}
        </div>
      )}

      <div className="action-bar">
        {t.editable && <Link className="btn btn-ghost btn-sm" to={`${base}/ture/${t.id}/uredi`}><Pencil />Uredi</Link>}
        <Link className="btn btn-ghost btn-sm" to={`${base}/ture/nova?od=${t.id}`}><Copy />Ponovi turu</Link>
        {t.transitions.filter((a) => !(draft && a === 'publish')).map((a) => (
          confirm === a ? (
            <span key={a} className="confirm-inline">
              <span className="label-mono">{TRANSITION_UI[a].confirm}</span>
              <button type="button" className={`btn btn-sm ${TRANSITION_UI[a].cls}`} disabled={transition.isPending}
                onClick={() => transition.mutate(a, { onSettled: () => setConfirm(null) })}>Da</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirm(null)}>Ne</button>
            </span>
          ) : (
            <button key={a} type="button" className={`btn btn-sm ${TRANSITION_UI[a].cls}`} onClick={() => setConfirm(a)}>{TRANSITION_ICON[a]}{TRANSITION_UI[a].label}</button>
          )
        ))}
        {t.status.code === 'OBJAVLJENA' && <Link className="btn btn-ghost btn-sm" to={`/ture/${t.id}`}><ExternalLink />Javni prikaz</Link>}
        {t.status.code === 'OBJAVLJENA' && <Link className="btn btn-ghost btn-sm" to={`${base}/ture/${t.id}/podijeli`}><Share2 />Podijeli turu</Link>}
      </div>
      {t.status.code === 'OBJAVLJENA' && last === transition && transition.isSuccess && (
        <div className="share-nudge sticker">
          <span>Javite pratiocima društva da je nova tura spremna!</span>
          <Link className="btn btn-sm btn-accent" to={`${base}/ture/${t.id}/podijeli`}>Pripremi objavu za mreže</Link>
        </div>
      )}

      {['NACRT', 'OBJAVLJENA', 'PRIJAVE_ZATVORENE'].includes(t.status.code) && (
        <TourWeather path={`${apiBase(club.id)}/tours/${t.id}/weather/`} />
      )}

      <div className="two-col">
        {!isOrganizer(club) && (
          <section>
            <h2 className="section-title">Vodiči</h2>
            {t.guideApplications.length ? (
              <ul className="mini-list">
                {t.guideApplications.map((a) => (
                  <li key={a.id} className="mini-row">
                    <span className="mini-main"><strong><PersonLink person={a.person} label={a.name} /></strong></span>
                    {a.status.code === 'PRIJAVIO_SE' ? (
                      <span className="row-actions">
                        <button type="button" className="btn btn-sm btn-accent" disabled={decide.isPending} onClick={() => decide.mutate({ appId: a.id, decision: 'approve' })}>Odobri</button>
                        <button type="button" className="btn btn-sm btn-ghost" disabled={decide.isPending} onClick={() => decide.mutate({ appId: a.id, decision: 'reject' })}>Odbij</button>
                      </span>
                    ) : <span className={`status-chip ${a.status.code === 'ODOBREN' ? 'status-ok' : 'status-off'}`}>{a.status.label}</span>}
                  </li>
                ))}
              </ul>
            ) : <p className="muted">Nema prijava vodiča.</p>}
            {t.assignable.length > 0 && (
              <form className="assign-form" onSubmit={(e) => { e.preventDefault(); if (guide) assign.mutate(Number(guide)); }}>
                <label className="sr-only" htmlFor="assign">Dodijeli vodiča</label>
                <select id="assign" className="input" value={guide} onChange={(e) => setGuide(e.target.value)}>
                  <option value="">Dodijeli vodiča društva…</option>
                  {t.assignable.map((g) => <option key={g.id} value={String(g.id)}>{g.name}</option>)}
                </select>
                <button type="submit" className="btn btn-sm" disabled={!guide || assign.isPending}>Dodijeli</button>
              </form>
            )}
          </section>
        )}
        <section>
          <h2 className="section-title">Prijave <span className="mono muted">({t.taken ?? 0}/{t.maxParticipants})</span></h2>
          {isOrganizer(club) ? (
            <p className="field-hint">Kontakt i zdravstvene napomene (uz saglasnost) su u <Link className="link" to={`/vodic/ture/${t.id}`}>panelu vodiča</Link>, gdje bilježiš i prisustvo.</p>
          ) : <p className="field-hint">Admin vidi samo ime i status; kontakt i zdravstvene podatke vidi samo vodič ture.</p>}
          {t.sources.some((s) => s.count > 0) && (
            <p className="source-inline mono">
              {t.sources.filter((s) => s.count > 0).map((s) => `${s.code === 'direktno' ? 'direktno' : s.label} ${s.count}`).join(' · ')}
            </p>
          )}
          {t.registrations.length ? (
            <ul className="mini-list">
              {t.registrations.map((r) => (
                <li key={r.id} className="mini-row">
                  <span className="mini-main"><strong><PersonLink person={r.person} label={r.name} /></strong>{r.attendance && <span className="muted">{r.attendance}</span>}</span>
                  <span className={`status-chip ${r.status.code === 'PRIJAVLJEN' ? 'status-ok' : r.status.code === 'NA_LISTI_CEKANJA' ? 'status-wait' : 'status-off'}`}>{r.status.label}</span>
                  {isOrganizer(club) && r.status.code === 'PRIJAVLJEN' && <PaymentControl tourId={t.id} regId={r.id} price={Number(t.form.price) || 0} payment={r.payment} name={r.name} />}
                </li>
              ))}
            </ul>
          ) : <p className="muted">Još nema prijava.</p>}
        </section>
      </div>
      {(t.status.code === 'ODRZANA' || t.feedback.count > 0) && (
        <section className="source-section" aria-label="Ocjene učesnika ture">
          <h2 className="section-title">Ocjene učesnika</h2>
          <p className="field-hint">Samo prisutni učesnici, nakon povratka. Bez imena: ocjene nisu javne i ne vode do osobe.</p>
          <FeedbackSummary f={t.feedback} />
        </section>
      )}
    </div>
  );
}

/** Ocjene jedne ture: prosjek, raspodjela i komentari, bez imena (server ne šalje ko je ocijenio). */
function FeedbackSummary({ f }: { f: TourFeedbackSummary }) {
  if (!f.count || f.average === null) return <p className="muted">Još nema ocjena. Prisutni učesnici dobijaju poziv na ocjenu kad vodič preda izvještaj.</p>;
  const max = Math.max(1, ...f.distribution.map((d) => d.count));
  return (
    <>
      <div className="feedback-summary">
        <div className="feedback-score">
          <span className="mono altitude">{formatNumber(f.average, 1)}<span className="altitude-unit"> / 5</span></span>
          <RatingStars value={f.average} />
          <span className="label-mono">{f.count} {plural(f.count, ['ocjena', 'ocjene', 'ocjena'])}</span>
        </div>
        <ul className="feedback-dist" aria-label="Raspodjela ocjena">
          {[...f.distribution].reverse().map((d) => (
            <li key={d.rating}>
              <span className="mono">{d.rating}</span>
              <span className="feedback-dist-bar" aria-hidden="true"><span style={{ transform: `scaleX(${d.count / max})` }} /></span>
              <span className="mono muted">{d.count}</span>
            </li>
          ))}
        </ul>
      </div>
      <PerceivedSummary counts={f.difficulty} />
      {f.comments.length > 0 && (
        <ul className="feedback-comments" aria-label="Komentari učesnika">
          {f.comments.map((c, i) => (
            <li key={`${c.date}-${i}`}>
              <span className="feedback-comment-meta"><RatingStars value={c.rating} size={14} /><span className="label-mono">{formatDate(c.date)}</span></span>
              <p>{c.text}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// --- vodiči društva -------------------------------------------------------------------
export function ManageGuidesTab() {
  const club = useClub();
  const guides = useClubGuides(club.id);
  const add = useAddGuide(club.id);
  const remove = useRemoveGuide(club.id);
  const [email, setEmail] = useState('');
  const [license, setLicense] = useState('');
  const [confirm, setConfirm] = useState<number | null>(null);
  const errors = add.error instanceof ApiError ? add.error.fieldErrors : {};

  return (
    <div className="manage-body two-col">
      <section>
        <h2 className="section-title">Vodiči društva</h2>
        {remove.isSuccess && <Notice kind="ok">{remove.data.detail}</Notice>}
        {guides.isPending ? <Loading /> : guides.data?.length ? (
          <ul className="mini-list">
            {guides.data.map((g) => (
              <li key={g.id} className="mini-row">
                <span className="mini-main"><strong><PersonLink person={g.person} label={g.name} size={36} /></strong><span className="muted">{g.licenseNumber ? `Licenca ${g.licenseNumber}` : 'Bez broja licence'}</span></span>
                {confirm === g.id ? (
                  <span className="confirm-inline">
                    <button type="button" className="btn btn-sm btn-danger" disabled={remove.isPending} onClick={() => remove.mutate(g.id, { onSettled: () => setConfirm(null) })}>Ukloni</button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirm(null)}>Ne</button>
                  </span>
                ) : <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirm(g.id)}>Ukloni</button>}
              </li>
            ))}
          </ul>
        ) : <div className="empty"><Frosti mood="think" size={80} /><p className="muted">Društvo još nema vodiča.</p></div>}
      </section>
      <form className="card-form form" onSubmit={(e) => { e.preventDefault(); add.mutate({ email: email.trim(), licenseNumber: license.trim() }, { onSuccess: () => { setEmail(''); setLicense(''); } }); }} noValidate>
        <h2>Dodaj vodiča</h2>
        <p className="field-hint">Vodič mora imati nalog planinara. Iz sigurnosnih razloga poruka je ista bez obzira da li nalog postoji.</p>
        {add.isSuccess && <Notice>{add.data.detail}</Notice>}
        <Field label="Email planinara" errors={errors.email}>
          {(p) => <input {...p} className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" required />}
        </Field>
        <Field label="Broj licence (opciono)" errors={errors.licenseNumber}>
          {(p) => <input {...p} className="input" value={license} onChange={(e) => setLicense(e.target.value)} maxLength={40} />}
        </Field>
        <SubmitButton pending={add.isPending}>Dodaj vodiča</SubmitButton>
      </form>
    </div>
  );
}

// --- članovi --------------------------------------------------------------------------
export function ManageMembersTab() {
  const club = useClub();
  const members = useMembers(club.id);
  const decide = useDecideMember(club.id);
  if (members.isPending) return <Loading label="Učitavanje članova" />;
  if (members.isError) return <Notice kind="error">Članove nije moguće učitati.</Notice>;
  const { pending, active } = members.data;
  return (
    <div className="manage-body two-col">
      <section>
        <h2 className="section-title">Zahtjevi <span className="mono muted">({pending.length})</span></h2>
        {decide.isSuccess && <Notice kind="ok">{decide.data.detail}</Notice>}
        <ErrorNotice error={decide.error} />
        {pending.length ? (
          <ul className="mini-list">
            {pending.map((m) => (
              <li key={m.id} className="mini-row">
                <span className="mini-main"><strong><PersonLink person={m.person} label={m.name} /></strong><span className="muted">Zahtjev od {formatDateTime(m.createdAt)}</span></span>
                <span className="row-actions">
                  <button type="button" className="btn btn-sm btn-accent" disabled={decide.isPending} onClick={() => decide.mutate({ id: m.id, decision: 'approve' })}>Odobri</button>
                  <button type="button" className="btn btn-sm btn-ghost" disabled={decide.isPending} onClick={() => decide.mutate({ id: m.id, decision: 'reject' })}>Odbij</button>
                </span>
              </li>
            ))}
          </ul>
        ) : <div className="empty"><Frosti mood="happy" size={80} /><p className="muted">Nema zahtjeva na čekanju.</p></div>}
        <p className="field-hint">Odobreno članstvo važi do kraja tekuće godine.</p>
      </section>
      <section>
        <h2 className="section-title">Aktivni članovi <span className="mono muted">({active.length})</span></h2>
        {active.length ? (
          <ul className="mini-list">
            {active.map((m) => (
              <li key={m.id} className="mini-row">
                <span className="mini-main"><strong><PersonLink person={m.person} label={m.name} /></strong></span>
                {m.validUntil && <span className="mono muted">do {m.validUntil.split('-').reverse().join('.')}.</span>}
              </li>
            ))}
          </ul>
        ) : <p className="muted">Društvo još nema aktivnih članova.</p>}
      </section>
    </div>
  );
}

// --- profil društva -------------------------------------------------------------------
function ProfileForm({ initial }: { initial: ClubProfile }) {
  const club = useClub();
  const save = useSaveClubProfile(club.id);
  const { name, ...rest } = initial;
  const [f, setF] = useState(rest);
  const errors = save.error instanceof ApiError ? save.error.fieldErrors : {};
  const set = (k: Exclude<keyof typeof rest, 'social'>) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const setLink = (k: SocialNetwork) => (v: string) => setF((s) => ({ ...s, social: { ...s.social, [k]: v } }));
  return (
    <form className="card-form form profile-club-form" onSubmit={(e) => {
      e.preventDefault();
      // server normalizuje linkove (mala slova u domenu, bez fragmenta), pa forma preuzima sačuvane vrijednosti
      save.mutate(f, { onSuccess: ({ city, description, email, phone, social }) => setF({ city, description, email, phone, social }) });
    }} noValidate>
      {save.isSuccess && <Notice kind="ok">{save.data.detail}</Notice>}
      <Field label="Naziv" hint="Naziv mijenja samo sistemski admin.">{(p) => <input {...p} className="input" value={name} disabled readOnly />}</Field>
      <Field label="Grad" errors={errors.city}>{(p) => <input {...p} className="input" value={f.city} onChange={(e) => set('city')(e.target.value)} maxLength={80} />}</Field>
      <Field label="Opis" errors={errors.description}>{(p) => <textarea {...p} className="input textarea" rows={5} value={f.description} onChange={(e) => set('description')(e.target.value)} maxLength={2000} />}</Field>
      <div className="form-row">
        <Field label="Kontakt email" errors={errors.email}>{(p) => <input {...p} className="input" type="email" value={f.email} onChange={(e) => set('email')(e.target.value)} maxLength={254} />}</Field>
        <Field label="Kontakt telefon" errors={errors.phone}>{(p) => <input {...p} className="input" type="tel" value={f.phone} onChange={(e) => set('phone')(e.target.value)} maxLength={30} />}</Field>
      </div>
      <fieldset className="social-fields">
        <legend className="label-mono social-website">
          <span className="social-badge"><SocialIcon network="website" /></span>
          Društvene mreže
        </legend>
        <p className="field-hint">Linkovi se prikazuju na javnom profilu društva. Samo adrese koje počinju sa https://.</p>
        {SOCIAL_NETWORKS.map((n) => (
          <Field key={n.key} label={n.label} errors={errors[`social.${n.key}`]}>
            {(p) => (
              <input {...p} className="input" type="url" inputMode="url" autoComplete="url" spellCheck={false}
                placeholder={n.placeholder} value={f.social[n.key]} onChange={(e) => setLink(n.key)(e.target.value)} maxLength={200} />
            )}
          </Field>
        ))}
      </fieldset>
      <SubmitButton pending={save.isPending}>Sačuvaj profil društva</SubmitButton>
    </form>
  );
}

/** Grb društva: otključava se iskustvom društva (održane ture i prisutni učesnici). */
function ClubEmblemPicker({ clubId }: { clubId: number }) {
  const q = useClubAvatar(clubId);
  const set = useSetClubAvatar(clubId);
  if (q.isPending) return <Loading label="Učitavanje grba" />;
  if (q.isError) return <Notice kind="error">Grb nije moguće učitati.</Notice>;
  const { avatar, level, catalog } = q.data;
  return (
    <section className="settings-section" aria-labelledby="emblem-title">
      <div className="card-form settings-card">
        <div className="settings-avatar-head">
          <ClubEmblem code={avatar} size={88} className="avatar-pop" />
          <div className="settings-avatar-text">
            <h2 id="emblem-title">Grb društva</h2>
            <p className="muted">Grb se prikazuje na listi društava i profilu društva. Nove grbove otključava iskustvo
              društva: održane ture i prisutni učesnici.</p>
          </div>
        </div>
        <LevelBar {...level} />
      </div>
      {set.isSuccess && <Notice kind="ok">{set.data.detail}</Notice>}
      {set.error instanceof ApiError && <Notice kind="error">{set.error.detail}</Notice>}
      <ul className="avatar-grid" aria-label="Grbovi">
        {catalog.map((a) => {
          const current = a.code === avatar;
          return (
            <li key={a.code}>
              <button type="button" className={`avatar-choice${current ? ' is-current' : ''}`} disabled={!a.unlocked || set.isPending}
                aria-pressed={current} onClick={() => { if (!current) set.mutate(a.code); }}
                aria-label={a.unlocked ? `${a.name}${current ? ' (trenutni grb)' : ''}` : `${a.name}: otključava se na nivou društva ${a.level}`}>
                <ClubEmblem code={a.code} size={72} locked={!a.unlocked} />
                <span className="avatar-name">{a.name}</span>
                {!a.unlocked && <span className="avatar-lock label-mono" aria-hidden="true">🔒 Nivo {a.level}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ManageProfileTab() {
  const club = useClub();
  const profile = useClubProfile(club.id);
  if (profile.isPending) return <Loading />;
  if (profile.isError) return <Notice kind="error">Profil nije moguće učitati.</Notice>;
  return (
    <div className="manage-body">
      <ClubEmblemPicker clubId={club.id} />
      <ProfileForm initial={profile.data} />
    </div>
  );
}
