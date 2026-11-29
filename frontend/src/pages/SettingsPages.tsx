// Postavke naloga (/postavke/...): profil i avatar, lični podaci (F07), lozinka (F08), obavještenja,
// privatnost i moji podaci. Svaka kategorija je zasebna stranica s vlastitim URL-om.
import { useState, type FormEvent } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router';

import { ApiError } from '../api/client';
import { useChangePassword, useProfile, useUpdateProfile, type Profile } from '../api/hiker';
import { useMe } from '../api/auth';
import { usePrivacy, useSetPrivacy } from '../api/people';
import { levelProgress, useMyAvatar, useSetAvatar, type AvatarItem } from '../api/profile';
import { AvatarArt } from '../components/AvatarArt';
import { MyDataSection } from '../components/MyData';
import { NotificationSettings } from '../components/NotificationSettings';
import { Field, Notice, PasswordInput, SubmitButton } from '../components/forms';
import { Loading } from '../components/guards';
import { formatNumber } from '../lib/format';
import './pages.css';
import './settings.css';

type EditableProfile = Omit<Profile, 'email' | 'healthConsentAt'>;
type TextField = Exclude<keyof EditableProfile, 'healthConsent'>;

const editable = (p: Profile): EditableProfile => ({
  firstName: p.firstName, lastName: p.lastName, phone: p.phone, emergencyContactName: p.emergencyContactName,
  emergencyContactPhone: p.emergencyContactPhone, healthNotes: p.healthNotes, healthConsent: p.healthConsent,
});

function ProfileForm({ initial }: { initial: Profile }) {
  const update = useUpdateProfile();
  const { email } = initial;
  const [form, setForm] = useState<EditableProfile>(() => editable(initial));
  const set = (k: TextField) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const errors = update.error instanceof ApiError ? update.error.fieldErrors : {};
  const withdrawing = initial.healthConsent && !form.healthConsent;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // server briše napomene pri povlačenju saglasnosti; forma preuzima ono što je stvarno sačuvano
    // bez saglasnosti se napomene ne šalju (povlačenje saglasnosti ih briše)
    const data = form.healthConsent ? form : { ...form, healthNotes: '' };
    if (!update.isPending) update.mutate(data, { onSuccess: (p) => setForm(editable(p)) });
  }

  return (
    <form className="form card-form" onSubmit={onSubmit} noValidate>
      <h2>Lični podaci</h2>
      {update.isSuccess && <Notice kind="ok">{update.data.detail}</Notice>}
      {update.error instanceof ApiError && !Object.keys(errors).length && <Notice kind="error">{update.error.detail}</Notice>}
      <div className="form-row">
        <Field label="Ime" errors={errors.firstName}>
          {(p) => <input {...p} className="input" value={form.firstName} onChange={(e) => set('firstName')(e.target.value)} autoComplete="given-name" maxLength={60} required />}
        </Field>
        <Field label="Prezime" errors={errors.lastName}>
          {(p) => <input {...p} className="input" value={form.lastName} onChange={(e) => set('lastName')(e.target.value)} autoComplete="family-name" maxLength={60} required />}
        </Field>
      </div>
      <Field label="Email" hint="Email se ne može mijenjati.">
        {(p) => <input {...p} className="input" value={email} readOnly disabled />}
      </Field>
      <Field label="Telefon" errors={errors.phone}>
        {(p) => <input {...p} className="input" type="tel" value={form.phone} onChange={(e) => set('phone')(e.target.value)} autoComplete="tel" maxLength={30} />}
      </Field>
      <div className="form-row">
        <Field label="Hitni kontakt (ime)" errors={errors.emergencyContactName} hint="Osoba koju vodič kontaktira u slučaju nezgode.">
          {(p) => <input {...p} className="input" value={form.emergencyContactName} onChange={(e) => set('emergencyContactName')(e.target.value)} maxLength={120} />}
        </Field>
        <Field label="Hitni kontakt (telefon)" errors={errors.emergencyContactPhone}>
          {(p) => <input {...p} className="input" type="tel" value={form.emergencyContactPhone} onChange={(e) => set('emergencyContactPhone')(e.target.value)} maxLength={30} />}
        </Field>
      </div>
      <fieldset className="consent-box">
        <legend className="sr-only">Zdravstvene napomene i saglasnost</legend>
        <label className="check-row">
          <input type="checkbox" checked={form.healthConsent} aria-describedby="health-consent-hint"
            onChange={(e) => setForm((f) => ({ ...f, healthConsent: e.target.checked }))} />
          <span>
            Dajem izričitu saglasnost da Frostbite čuva moje zdravstvene napomene i da ih vidi samo vodič ture
            na koju sam prijavljen/a. Saglasnost mogu povući u svakom trenutku.
          </span>
        </label>
        <p className="field-hint" id="health-consent-hint">
          Zdravstveni podaci su posebno osjetljivi. Detalji su u <Link className="link" to="/privatnost">politici privatnosti</Link>.
        </p>
        {errors.healthConsent && <ul className="field-error">{errors.healthConsent.map((m) => <li key={m}>{m}</li>)}</ul>}
        {withdrawing && <Notice>Povlačenjem saglasnosti napomene će biti obrisane kada sačuvate profil.</Notice>}
        <Field label="Zdravstvene napomene" errors={errors.healthNotes}
          hint={form.healthConsent ? 'Npr. alergije, dijabetes, astma. Vidljivo samo vama i vodiču ture.' : 'Za unos napomena prvo označite saglasnost.'}>
          {(p) => <textarea {...p} className="input textarea" rows={4} value={form.healthConsent ? form.healthNotes : ''}
            onChange={(e) => set('healthNotes')(e.target.value)} maxLength={1000} disabled={!form.healthConsent} />}
        </Field>
      </fieldset>
      <SubmitButton pending={update.isPending}>Sačuvaj profil</SubmitButton>
    </form>
  );
}

const EMPTY_PW = { oldPassword: '', newPassword: '', newPasswordConfirm: '' };

function PasswordForm({ email }: { email: string }) {
  const change = useChangePassword();
  const [pw, setPw] = useState(EMPTY_PW);
  const errors = change.error instanceof ApiError ? change.error.fieldErrors : {};
  const set = (k: keyof typeof EMPTY_PW) => (v: string) => setPw((p) => ({ ...p, [k]: v }));

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (change.isPending) return;
    // lozinke se brišu iz polja nakon svakog pokušaja (uspjeh ili greška)
    change.mutate(pw, { onSettled: () => setPw(EMPTY_PW) });
  }

  return (
    <form className="form card-form" onSubmit={onSubmit} noValidate>
      <h2>Promjena lozinke</h2>
      <p className="muted field-hint">Nakon promjene, sve ostale sesije (drugi uređaji) se odjavljuju.</p>
      {change.isSuccess && <Notice kind="ok">{change.data.detail}</Notice>}
      {/* skriveno korisničko ime pomaže upravljačima lozinki da sačuvaju novu lozinku uz pravi nalog */}
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      <Field label="Trenutna lozinka" errors={errors.oldPassword}>
        {(p) => <PasswordInput {...p} value={pw.oldPassword} onChange={set('oldPassword')} autoComplete="current-password" />}
      </Field>
      <Field label="Nova lozinka" errors={errors.newPassword} hint="Najmanje 10 znakova; ne smije biti česta niti slična imenu ili emailu.">
        {(p) => <PasswordInput {...p} value={pw.newPassword} onChange={set('newPassword')} autoComplete="new-password" showStrength />}
      </Field>
      <Field label="Ponovite novu lozinku" errors={errors.newPasswordConfirm}>
        {(p) => <PasswordInput {...p} value={pw.newPasswordConfirm} onChange={set('newPasswordConfirm')} autoComplete="new-password" />}
      </Field>
      <SubmitButton pending={change.isPending}>Promijeni lozinku</SubmitButton>
    </form>
  );
}

// --- raspored ---------------------------------------------------------------------------
const SECTIONS = [
  { to: 'profil', label: 'Profil i avatar', hint: 'Avatar, nivo i iskustvo' },
  { to: 'licni-podaci', label: 'Lični podaci', hint: 'Ime, kontakt, zdravlje' },
  { to: 'sigurnost', label: 'Lozinka i sigurnost', hint: 'Promjena lozinke' },
  { to: 'obavjestenja', label: 'Obavještenja', hint: 'Email i zvono' },
  { to: 'privatnost', label: 'Privatnost', hint: 'Ko vidi moj profil' },
  { to: 'podaci', label: 'Moji podaci', hint: 'Izvoz i brisanje naloga' },
] as const;

/** Stari linkovi (/profil#obavjestenja, /profil#moji-podaci) vode na odgovarajuću kategoriju. */
export const LEGACY_HASH: Record<string, string> = {
  '#obavjestenja': '/postavke/obavjestenja', '#moji-podaci': '/postavke/podaci', '#bedzevi': '/profil',
};

export function SettingsLayout() {
  const { pathname } = useLocation();
  const current = SECTIONS.find((s) => pathname.endsWith(`/${s.to}`));
  return (
    <section className="container page">
      <span className="label-mono">Nalog · Postavke{current ? ` · ${current.label}` : ''}</span>
      <h1 className="page-title">Postavke</h1>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Kategorije postavki">
          {SECTIONS.map((s) => (
            <NavLink key={s.to} to={s.to} className="settings-link">
              <span>{s.label}</span>
              <span className="settings-hint">{s.hint}</span>
            </NavLink>
          ))}
          <Link to="/profil" className="settings-link settings-back"><span>← Moj profil</span></Link>
        </nav>
        <div className="settings-body"><Outlet /></div>
      </div>
    </section>
  );
}

export const SettingsIndex = () => <Navigate to="profil" replace />;

// --- profil i avatar --------------------------------------------------------------------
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

function AvatarChoice({ a, current, pending, onPick }: { a: AvatarItem; current: boolean; pending: boolean; onPick: () => void }) {
  return (
    <li>
      <button type="button" className={`avatar-choice${current ? ' is-current' : ''}`} disabled={!a.unlocked || pending}
        aria-pressed={current} onClick={onPick}
        aria-label={a.unlocked ? `${a.name}${current ? ' (trenutni avatar)' : ''}` : `${a.name}: otključava se na nivou ${a.level}`}>
        <AvatarArt code={a.code} size={72} locked={!a.unlocked} />
        <span className="avatar-name">{a.name}</span>
        {!a.unlocked && <span className="avatar-lock label-mono" aria-hidden="true">🔒 Nivo {a.level}</span>}
      </button>
    </li>
  );
}

export function SettingsProfileTab() {
  const q = useMyAvatar();
  const set = useSetAvatar();
  if (q.isPending) return <Loading label="Učitavanje profila" />;
  if (q.isError) return <Notice kind="error">Profil nije moguće učitati.</Notice>;
  const { avatar, level, catalog } = q.data;
  const unlocked = catalog.filter((a) => a.unlocked).length;
  return (
    <div className="settings-section">
      <div className="card-form settings-card">
        <div className="settings-avatar-head">
          <AvatarArt code={avatar} size={96} className="avatar-pop" />
          <div className="settings-avatar-text">
            <h2>Avatar</h2>
            <p className="muted">Avatar te predstavlja u aplikaciji i na turama. Nove avatare otključavaš iskustvom.</p>
          </div>
        </div>
        <LevelBar {...level} />
        <p className="field-hint">
          Iskustvo donose ture na kojima je vodič potvrdio prisustvo (više za teže ture, duže staze i veći uspon), osvojeni
          bedževi i održane ture koje vodiš.
        </p>
      </div>
      {set.isSuccess && <Notice kind="ok">{set.data.detail}</Notice>}
      {set.error instanceof ApiError && <Notice kind="error">{set.error.detail}</Notice>}
      <div className="badges-head">
        <h2>Kolekcija avatara</h2>
        <span className="label-mono">Otključano {unlocked} / {catalog.length}</span>
      </div>
      <ul className="avatar-grid" aria-label="Avatari">
        {catalog.map((a) => (
          <AvatarChoice key={a.code} a={a} current={a.code === avatar} pending={set.isPending}
            onPick={() => { if (a.code !== avatar) set.mutate(a.code); }} />
        ))}
      </ul>
    </div>
  );
}

export function SettingsPersonalTab() {
  const profile = useProfile();
  if (profile.isPending) return <Loading label="Učitavanje podataka" />;
  if (profile.isError) return <Notice kind="error">Podatke nije moguće učitati.</Notice>;
  return <ProfileForm initial={profile.data} />;
}

export function SettingsSecurityTab() {
  const profile = useProfile();
  if (profile.isPending) return <Loading label="Učitavanje" />;
  if (profile.isError) return <Notice kind="error">Podatke nije moguće učitati.</Notice>;
  return <PasswordForm email={profile.data.email} />;
}

export const SettingsNotificationsTab = () => <NotificationSettings />;

export function SettingsPrivacyTab() {
  const q = usePrivacy();
  const set = useSetPrivacy();
  const { data: me } = useMe();
  if (q.isPending) return <Loading label="Učitavanje" />;
  if (q.isError) return <Notice kind="error">Postavke privatnosti nije moguće učitati.</Notice>;
  const on = q.data.profilePublic;
  return (
    <div className="settings-section">
      <div className="card-form settings-card">
        <h2>Ko vidi moj profil</h2>
        <label className="switch-row">
          <span className="switch-text">
            <strong>Profil vidljiv suučesnicima</strong>
            <span className="muted">Planinari prijavljeni na istu turu vide tvoje ime s inicijalom prezimena, avatar, nivo,
              bedževe i održane ture (naziv, regija, mjesec, polazna tačka).</span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={on} disabled={set.isPending}
            onChange={(e) => set.mutate(e.target.checked)} />
        </label>
        {set.isSuccess && <Notice kind="ok">{set.data.detail}</Notice>}
        {set.error instanceof ApiError && <Notice kind="error">{set.error.detail}</Notice>}
        <ul className="privacy-facts">
          <li><strong>Nikad se ne prikazuju:</strong> email, telefon, hitni kontakt, zdravstvene napomene, članstva i buduće prijave.</li>
          <li><strong>Skriven profil:</strong> na spisku učesnika si anonimni „Planinar“, bez linka na profil.</li>
          <li><strong>Ostali posjetioci</strong> ture vide samo broj prijavljenih, ne i ko je to.</li>
        </ul>
        {me?.authenticated && !me.user.roles.systemAdmin && (
          <p><Link className="link" to={`/planinari/${me.user.id}`}>Pogledaj kako te drugi vide →</Link></p>
        )}
        <p className="field-hint">Detalji su u <Link className="link" to="/privatnost">politici privatnosti</Link>.</p>
      </div>
    </div>
  );
}
export const SettingsDataTab = () => <MyDataSection />;
