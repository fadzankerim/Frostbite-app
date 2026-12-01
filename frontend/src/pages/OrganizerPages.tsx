// Samostalni vodič (P33): zahtjev s licencom i iskustvom (/vodic/samostalno) i odluke sistemskog
// admina (/sistem/vodici). Tek odobren vodič organizuje vlastite ture; plaćanje je van aplikacije.
import { useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet } from 'react-router';

import { useMe } from '../api/auth';
import { ApiError } from '../api/client';
import { ORGANIZER, useEarnings } from '../api/manage';
import {
  useDecideOrganizer, useEditOrganizer, useMyOrganizer, useOrganizerRequests, useSubmitOrganizer,
  type OrganizerAction, type OrganizerInput, type OrganizerProfile, type OrganizerRow,
} from '../api/organizer';
import { AvatarArt } from '../components/AvatarArt';
import { ColumnChart } from '../components/ColumnChart';
import { Field, Notice, SubmitButton } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { Loading } from '../components/guards';
import { PersonLink } from '../components/PersonLink';
import { formatDateTime, formatLong, formatNumber, formatPrice } from '../lib/format';
import { StatTile, type Ctx } from './ManagePages';
import './pages.css';
import './organizer.css';

const EMPTY: OrganizerInput = { licenseNumber: '', licenseIssuer: '', experienceYears: '', regions: '', aboutGuiding: '', paymentInfo: '' };

const fromProfile = (p: OrganizerProfile): OrganizerInput => ({
  licenseNumber: p.licenseNumber, licenseIssuer: p.licenseIssuer, experienceYears: p.experienceYears,
  regions: p.regions, aboutGuiding: p.aboutGuiding, paymentInfo: p.paymentInfo,
});

function OrganizerForm({ initial, approved }: { initial: OrganizerInput; approved: boolean }) {
  const [f, setF] = useState(initial);
  const submit = useSubmitOrganizer();
  const edit = useEditOrganizer();
  const m = approved ? edit : submit;
  const errors = m.error instanceof ApiError ? m.error.fieldErrors : {};
  const set = <K extends keyof OrganizerInput>(k: K, v: OrganizerInput[K]) => setF((s) => ({ ...s, [k]: v }));
  const onSubmit = (e: FormEvent) => { e.preventDefault(); if (!m.isPending) m.mutate(f); };
  return (
    <form className="card-form form" onSubmit={onSubmit} noValidate aria-label={approved ? 'Podaci samostalnog vodiča' : 'Zahtjev za samostalnog vodiča'}>
      {m.error instanceof ApiError && !Object.keys(errors).length && <Notice kind="error">{m.error.detail}</Notice>}
      {approved && edit.isSuccess && <Notice kind="ok">{edit.data.detail}</Notice>}
      <div className="form-row">
        <Field label="Broj licence vodiča" errors={errors.licenseNumber} {...(approved ? { hint: 'Promjena licence traži novi zahtjev (podrška).' } : {})}>
          {(p) => <input {...p} className="input" value={f.licenseNumber} maxLength={40} required disabled={approved}
            onChange={(e) => set('licenseNumber', e.target.value)} />}
        </Field>
        <Field label="Izdavalac licence" errors={errors.licenseIssuer} hint="npr. Planinarski savez BiH, GSS">
          {(p) => <input {...p} className="input" value={f.licenseIssuer} maxLength={120} required disabled={approved}
            onChange={(e) => set('licenseIssuer', e.target.value)} />}
        </Field>
      </div>
      <div className="form-row">
        <Field label="Godine iskustva u vođenju" errors={errors.experienceYears}>
          {(p) => <input {...p} className="input" type="number" inputMode="numeric" min={0} max={70} value={f.experienceYears} required
            onChange={(e) => set('experienceYears', e.target.value === '' ? '' : Number(e.target.value))} />}
        </Field>
        <Field label="Regije (opciono)" errors={errors.regions} hint="Gdje najčešće vodiš ture">
          {(p) => <input {...p} className="input" value={f.regions} maxLength={200} onChange={(e) => set('regions', e.target.value)} />}
        </Field>
      </div>
      <Field label="O vođenju (opciono)" errors={errors.aboutGuiding} hint={`${f.aboutGuiding.length}/1000 · vrste tura, specijalnosti, jezici`}>
        {(p) => <textarea {...p} className="input textarea" rows={4} value={f.aboutGuiding} maxLength={1000} onChange={(e) => set('aboutGuiding', e.target.value)} />}
      </Field>
      <Field label="Način plaćanja (opciono)" errors={errors.paymentInfo}
        hint="Vide ga samo planinari prijavljeni na tvoju turu, npr. „gotovina na polasku“ ili „uplata na račun do dan prije“.">
        {(p) => <input {...p} className="input" value={f.paymentInfo} maxLength={300} onChange={(e) => set('paymentInfo', e.target.value)} />}
      </Field>
      <SubmitButton pending={m.isPending}>{approved ? 'Sačuvaj' : 'Pošalji zahtjev'}</SubmitButton>
    </form>
  );
}

const STEPS = [
  ['Zahtjev', 'Licenca, iskustvo i regije.'],
  ['Provjera', 'Sistemski admin provjerava podatke.'],
  ['Vlastite ture', 'Objavljuješ ture, primaš prijave i evidentiraš uplate.'],
];

export function OrganizerRequestPage() {
  const q = useMyOrganizer();
  if (q.isPending) return <Loading />;
  if (q.isError) return <div className="container page"><Notice kind="error">Podatke nije moguće učitati.</Notice></div>;
  const p = q.data;
  const code = p?.status.code;
  return (
    <section className="container page">
      <Link to="/vodic" className="back label-mono">← Vođenje</Link>
      <span className="label-mono">Vodič · Samostalno</span>
      <h1 className="page-title">Samostalni vodič</h1>
      <p className="muted page-lead">
        Organizuj vlastite ture bez društva i honorarno zarađuj. Planinari se prijavljuju kroz aplikaciju, a plaćanje
        dogovaraš direktno s njima (gotovina ili uplata). Aplikacija ti pomaže da evidentiraš ko je platio.
      </p>
      <ol className="org-steps" aria-label="Kako postati samostalni vodič">
        {STEPS.map(([t, d], i) => (
          <li key={t} className={code === 'ODOBREN' || (code === 'ZAHTJEV' && i === 0) ? 'is-done' : code === 'ZAHTJEV' && i === 1 ? 'is-now' : undefined}>
            <span className="org-step-num mono">{i + 1}</span><strong>{t}</strong><span className="muted">{d}</span>
          </li>
        ))}
      </ol>

      {code === 'ZAHTJEV' ? (
        <div className="register-done" role="status">
          <Frosti mood="happy" size={96} />
          <strong>Zahtjev je poslan {formatLong(p!.createdAt)}.</strong>
          <span className="muted">Čeka odluku sistemskog admina. Odluku ćeš dobiti kao obavještenje.</span>
        </div>
      ) : code === 'SUSPENDOVAN' ? (
        <Notice kind="error">Status samostalnog vodiča je suspendovan.{p!.reason && <> Razlog: {p!.reason}</>}</Notice>
      ) : (
        <>
          {code === 'ODBIJEN' && <Notice kind="error">Prethodni zahtjev nije odobren.{p!.reason && <> Razlog: {p!.reason}</>} Možeš poslati novi.</Notice>}
          {code === 'ODOBREN' && (
            <Notice kind="ok">Ti si samostalni vodič. <Link className="link" to="/organizator">Otvori panel organizatora →</Link></Notice>
          )}
          <OrganizerForm key={code ?? 'novi'} initial={p && code === 'ODOBREN' ? fromProfile(p) : p ? { ...fromProfile(p), licenseNumber: '' } : EMPTY}
            approved={code === 'ODOBREN'} />
        </>
      )}
    </section>
  );
}

// --- sistemski admin -------------------------------------------------------------------
const ACTION_LABEL: Record<OrganizerAction, string> = { approve: 'Odobri', reject: 'Odbij', suspend: 'Suspenduj', reinstate: 'Vrati' };
const NEEDS_REASON: OrganizerAction[] = ['reject', 'suspend'];

function OrganizerRequestRow({ r }: { r: OrganizerRow }) {
  const decide = useDecideOrganizer();
  const [asking, setAsking] = useState<OrganizerAction | null>(null);
  const [reason, setReason] = useState('');
  const run = (action: OrganizerAction) => decide.mutate({ id: r.id, action, reason }, { onSuccess: () => { setAsking(null); setReason(''); } });
  return (
    <li className="org-row">
      <div className="org-row-head">
        <PersonLink person={r.user.person} label={r.user.name} size={36} />
        <span className="muted">{r.user.email}</span>
        <span className={`status-chip ${r.status.code === 'ODOBREN' ? 'status-ok' : r.status.code === 'ZAHTJEV' ? 'status-wait' : 'status-off'}`}>{r.status.label}</span>
      </div>
      <dl className="org-facts">
        <div><dt className="label-mono">Licenca</dt><dd className="mono">{r.licenseNumber}</dd></div>
        <div><dt className="label-mono">Izdavalac</dt><dd>{r.licenseIssuer}</dd></div>
        <div><dt className="label-mono">Iskustvo</dt><dd>{r.experienceYears} god.</dd></div>
        <div><dt className="label-mono">Regije</dt><dd>{r.regions || '—'}</dd></div>
      </dl>
      {r.aboutGuiding && <p className="org-about">{r.aboutGuiding}</p>}
      {r.reason && <p className="muted">Razlog: {r.reason}</p>}
      {decide.error instanceof ApiError && <Notice kind="error">{decide.error.detail}</Notice>}
      {asking ? (
        <form className="org-reason" onSubmit={(e) => { e.preventDefault(); run(asking); }}>
          <Field label="Razlog (vidi ga podnosilac)">
            {(p) => <input {...p} className="input" value={reason} maxLength={300} required autoFocus onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <button type="submit" className="btn btn-sm btn-danger" disabled={!reason.trim() || decide.isPending}>{ACTION_LABEL[asking]}</button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(null)}>Odustani</button>
        </form>
      ) : r.actions.length > 0 && (
        <div className="row-actions">
          {r.actions.map((a) => (
            <button key={a} type="button" className={`btn btn-sm ${a === 'approve' || a === 'reinstate' ? 'btn-accent' : 'btn-ghost'}`}
              disabled={decide.isPending} onClick={() => (NEEDS_REASON.includes(a) ? setAsking(a) : run(a))}>{ACTION_LABEL[a]}</button>
          ))}
        </div>
      )}
    </li>
  );
}

export function SystemOrganizersTab() {
  const q = useOrganizerRequests();
  if (q.isPending) return <Loading label="Učitavanje zahtjeva" />;
  if (q.isError) return <Notice kind="error">Zahtjeve nije moguće učitati.</Notice>;
  return (
    <div className="manage-body">
      <h2 className="section-title">Na čekanju <span className="mono muted">({q.data.pending.length})</span></h2>
      {q.data.pending.length ? <ul className="org-list">{q.data.pending.map((r) => <OrganizerRequestRow key={r.id} r={r} />)}</ul>
        : <div className="empty"><Frosti mood="happy" size={72} /><p className="muted">Nema zahtjeva za samostalne vodiče.</p></div>}
      <p className="field-hint">Provjerite broj licence kod izdavaoca prije odobravanja. Odobren vodič može objavljivati ture koje vide svi.</p>
      {q.data.other.length > 0 && (
        <>
          <h2 className="section-title">Odlučeno</h2>
          <ul className="org-list">{q.data.other.map((r) => <OrganizerRequestRow key={r.id} r={r} />)}</ul>
        </>
      )}
    </div>
  );
}

// --- panel organizatora (P34): isti ekrani kao panel društva, opseg je samostalni vodič ---------
const ORG_TABS: { to: string; label: string; end?: boolean }[] = [
  { to: 'zarada', label: 'Zarada' },
  { to: 'ture', label: 'Ture' },
  { to: 'kalendar', label: 'Kalendar' },
];

export function OrganizerLayout() {
  const { data: me } = useMe();
  const profile = useMyOrganizer();
  if (!me?.authenticated) return null;
  const name = `${me.user.firstName} ${me.user.lastName}`.trim();
  const club = { id: ORGANIZER, name, city: '' };
  return (
    <section className="container page manage">
      <div className="manage-head">
        <AvatarArt code={me.user.avatar} size={72} className="avatar-pop" />
        <div>
          <span className="label-mono">Samostalni vodič{profile.data?.regions ? ` · ${profile.data.regions}` : ''}</span>
          <h1 className="page-title">{name}</h1>
        </div>
        <Link className="btn btn-ghost btn-sm org-head-link" to={`/planinari/${me.user.id}`}>Moj javni profil</Link>
      </div>
      <nav className="tabs" aria-label="Panel samostalnog vodiča">
        {ORG_TABS.map((t) => <NavLink key={t.label} to={`/organizator${t.to ? `/${t.to}` : ''}`} end={t.end ?? false} className="tab">{t.label}</NavLink>)}
        <NavLink to="/vodic/samostalno" className="tab">Podaci i plaćanje</NavLink>
      </nav>
      <Outlet context={{ club, base: '/organizator' } satisfies Ctx} />
    </section>
  );
}

// --- zarada (P35) -------------------------------------------------------------------------
export function OrganizerEarningsTab() {
  const q = useEarnings();
  if (q.isPending) return <Loading label="Učitavanje zarade" />;
  if (q.isError) return <Notice kind="error">Pregled zarade nije moguće učitati.</Notice>;
  const e = q.data;
  const hasMoney = e.series.some((s) => s.value > 0);
  return (
    <div className="manage-body">
      <div className="stat-tiles">
        <StatTile value={formatNumber(e.collected, 2)} unit="KM" label="Naplaćeno" accent="mint" />
        <StatTile value={formatNumber(e.expected, 2)} unit="KM" label="Očekivano" accent="sky" />
        <StatTile value={formatNumber(e.outstanding, 2)} unit="KM" label="Nenaplaćeno" accent="coral" />
        <StatTile value={e.paidCount} label="Uplata" accent="lilac" />
      </div>
      <p className="field-hint earn-note">
        Očekivano: prijavljeni koji još nisu platili, na predstojećim turama. Nenaplaćeno: prisutni bez evidentirane uplate na
        održanim turama. Aplikacija ne obrađuje plaćanja; ovo je tvoja evidencija, a porezne i druge obaveze su na tebi.
      </p>

      <section aria-labelledby="earn-chart">
        <h2 className="section-title" id="earn-chart">Naplaćeno po mjesecu</h2>
        {hasMoney ? <ColumnChart title="Naplaćeno po mjesecu (KM)" unit=" KM" color="chart-2" items={e.series} />
          : <div className="empty"><Frosti mood="think" size={80} /><p className="muted">Još nema evidentiranih uplata. Označi ih na stranici ture, u listi prijava.</p></div>}
      </section>

      <section aria-labelledby="earn-tours">
        <h2 className="section-title" id="earn-tours">Po turama</h2>
        {e.tours.length ? (
          <div className="table-wrap">
            <table className="earn-table">
              <thead>
                <tr>
                  <th scope="col">Tura</th>
                  <th scope="col" className="hide-sm">Status</th>
                  <th scope="col" className="num hide-sm">Cijena</th>
                  <th scope="col">Plaćeno</th>
                  <th scope="col" className="num">Naplaćeno</th>
                </tr>
              </thead>
              <tbody>
                {e.tours.map((t) => (
                  <tr key={t.id}>
                    <td><Link className="link" to={`/organizator/ture/${t.id}`}>{t.name}</Link><br /><span className="muted mono">{formatDateTime(t.startAt)}</span></td>
                    <td className="hide-sm"><span className={`status-chip tour-status-${t.status.code.toLowerCase()}`}>{t.status.label}</span></td>
                    <td className="num hide-sm">{formatPrice(t.price)}</td>
                    <td>
                      <span className="earn-paid">
                        <span className="earn-paid-bar" aria-hidden="true"><span style={{ transform: `scaleX(${t.registered ? t.paid / t.registered : 0})` }} /></span>
                        <span className="mono">{t.paid}/{t.registered}</span>
                      </span>
                    </td>
                    <td className="num">{formatNumber(t.collected, 2)} KM</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">Još nema objavljenih tura.</p>}
      </section>
    </div>
  );
}
