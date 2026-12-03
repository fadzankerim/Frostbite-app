// Postavke naloga (/postavke/...): profil i avatar, lični podaci (F07), lozinka (F08), obavještenja,
// privatnost i moji podaci. Svaka kategorija je zasebna stranica s vlastitim URL-om.
import { useState, type FormEvent } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useSearchParams } from 'react-router';

import { ApiError } from '../api/client';
import { useChangePassword, useProfile, useUpdateProfile, type Profile } from '../api/hiker';
import { googleError, useGoogleLink, useGoogleUnlink, useMe, useSetPassword, type User } from '../api/auth';
import { useMyAbout, usePrivacy, useSaveAbout, useSetPrivacy, type ProfileAbout } from '../api/people';
import { useMyAvatar, useSetAvatar, type AvatarItem } from '../api/profile';
import { AvatarArt } from '../components/AvatarArt';
import { MyDataSection } from '../components/MyData';
import { NotificationSettings } from '../components/NotificationSettings';
import { Field, Notice, PasswordInput, SubmitButton } from '../components/forms';
import { Loading } from '../components/guards';
import { LevelBar } from '../components/LevelBar';
import { PROFILE_NETWORKS } from '../lib/social';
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
  { to: 'profil', label: 'Profil i avatar', hint: 'O meni, mreže, avatar' },
  { to: 'licni-podaci', label: 'Lični podaci', hint: 'Ime, kontakt, zdravlje' },
  { to: 'sigurnost', label: 'Lozinka i sigurnost', hint: 'Lozinka i Google nalog' },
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

function AboutForm({ initial }: { initial: ProfileAbout }) {
  const [f, setF] = useState<ProfileAbout>(initial);
  const save = useSaveAbout();
  const errors = save.error instanceof ApiError ? save.error.fieldErrors : {};
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(f); };
  return (
    <form className="card-form settings-card form" onSubmit={submit} noValidate aria-labelledby="about-title">
      <h2 id="about-title">O meni</h2>
      <p className="muted">Prikazuje se na tvom javnom profilu. Ne upisuj kontakt ni lične podatke koje ne želiš dijeliti.</p>
      {save.isSuccess && <Notice kind="ok">{save.data.detail}</Notice>}
      <Field label="Kratko o sebi" hint={`${f.bio.length}/500 · npr. koje planine voliš, koliko dugo planinariš`} errors={errors.bio}>
        {(p) => <textarea {...p} className="input textarea" rows={4} maxLength={500} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} />}
      </Field>
      <Field label="Grad" errors={errors.city}>
        {(p) => <input {...p} className="input" maxLength={80} value={f.city} autoComplete="address-level2" onChange={(e) => setF({ ...f, city: e.target.value })} />}
      </Field>
      <fieldset className="about-social">
        <legend className="field-label">Mreže (opciono)</legend>
        {PROFILE_NETWORKS.map((n) => (
          <Field key={n.key} label={n.label} errors={errors[`social.${n.key}`]}>
            {(p) => <input {...p} className="input" type="url" inputMode="url" maxLength={200} placeholder={n.placeholder}
              value={f.social[n.key] ?? ''} onChange={(e) => setF({ ...f, social: { ...f.social, [n.key]: e.target.value } })} />}
          </Field>
        ))}
      </fieldset>
      <label className="switch-row">
        <span className="switch-text">
          <strong>Prikaži društva u kojima sam član</strong>
          <span className="muted">Društva u kojima si vodič ili admin prikazuju se uvijek.</span>
        </span>
        <input type="checkbox" role="switch" className="switch" checked={f.showClubs === true} onChange={(e) => setF({ ...f, showClubs: e.target.checked })} />
      </label>
      <SubmitButton pending={save.isPending}>Sačuvaj</SubmitButton>
    </form>
  );
}

function AboutSection() {
  const q = useMyAbout();
  if (q.isPending) return <Loading label="Učitavanje" />;
  if (q.isError) return <Notice kind="error">Podatke „O meni“ nije moguće učitati.</Notice>;
  return <AboutForm initial={q.data} />;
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
      <AboutSection />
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

const EMPTY_SET = { code: '', password: '', passwordConfirm: '' };

/** Nalog registrovan Googleom nema lozinku: kod na email naloga, pa nova lozinka. */
function SetPasswordForm({ email }: { email: string }) {
  const setPw = useSetPassword();
  const [codeSent, setCodeSent] = useState(false);
  const [form, setForm] = useState(EMPTY_SET);
  const errors = setPw.error instanceof ApiError ? setPw.error.fieldErrors : {};
  const set = (k: keyof typeof EMPTY_SET) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  function sendCode() {
    if (setPw.isPending) return;
    setPw.mutate(null, { onSuccess: () => setCodeSent(true) });
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (setPw.isPending) return;
    setPw.mutate(form, { onSettled: () => setForm((f) => ({ ...f, password: '', passwordConfirm: '' })) });
  }

  return (
    <form className="form card-form" onSubmit={onSubmit} noValidate>
      <h2>Postavi lozinku</h2>
      <p className="muted field-hint">
        Nalog je kreiran preko Googlea i još nema lozinku. Lozinka je potrebna za izvoz podataka, brisanje naloga
        i prijavu bez Googlea. Kod za potvrdu stiže na {email}.
      </p>
      {setPw.isSuccess && <Notice kind="ok">{setPw.data.detail}</Notice>}
      {setPw.error instanceof ApiError && !Object.keys(errors).length && <Notice kind="error">{setPw.error.detail}</Notice>}
      {!codeSent ? (
        <button type="button" className="btn btn-accent btn-block" onClick={sendCode} disabled={setPw.isPending}
          aria-busy={setPw.isPending}>Pošalji kod na email</button>
      ) : (
        <>
          <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
          <Field label="Kod iz emaila" errors={errors.code}>
            {(p) => <input {...p} className="input" value={form.code} onChange={(e) => set('code')(e.target.value)}
              autoComplete="one-time-code" inputMode="numeric" maxLength={12} required />}
          </Field>
          <Field label="Nova lozinka" errors={errors.password} hint="Najmanje 10 znakova; ne smije biti česta niti slična imenu ili emailu.">
            {(p) => <PasswordInput {...p} value={form.password} onChange={set('password')} autoComplete="new-password" showStrength />}
          </Field>
          <Field label="Ponovite novu lozinku" errors={errors.passwordConfirm}>
            {(p) => <PasswordInput {...p} value={form.passwordConfirm} onChange={set('passwordConfirm')} autoComplete="new-password" />}
          </Field>
          <SubmitButton pending={setPw.isPending}>Postavi lozinku</SubmitButton>
          <button type="button" className="btn btn-ghost btn-sm" onClick={sendCode} disabled={setPw.isPending}>Pošalji novi kod</button>
        </>
      )}
    </form>
  );
}

/** Povezani Google nalog: povezivanje i odvezivanje uz potvrdu lozinkom. */
function GoogleSection({ user, enabled }: { user: User; enabled: boolean }) {
  const link = useGoogleLink();
  const unlink = useGoogleUnlink();
  const [params] = useSearchParams();
  const [password, setPassword] = useState('');
  const linked = user.googleEmail !== null;
  const action = linked ? unlink : link;
  const errors = action.error instanceof ApiError ? action.error.fieldErrors : {};
  const returnError = googleError(params.get('greska'));
  const justLinked = params.get('google') === 'povezan' && linked;

  if (user.roles.systemAdmin || (!linked && !enabled)) return null;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.isPending) return;
    action.mutate(password, { onSettled: () => setPassword('') });
  }

  return (
    <form className="form card-form" onSubmit={onSubmit} noValidate>
      <h2>Google nalog</h2>
      {justLinked && <Notice kind="ok">Google nalog je povezan. Odsad se možete prijaviti i dugmetom „Nastavi s Googleom“.</Notice>}
      {returnError && !linked && <Notice kind="error">{returnError}</Notice>}
      {unlink.isSuccess && <Notice kind="ok">{unlink.data.detail}</Notice>}
      {action.error instanceof ApiError && !Object.keys(errors).length && <Notice kind="error">{action.error.detail}</Notice>}
      {linked ? (
        <p className="muted field-hint">Povezan: <strong>{user.googleEmail}</strong>.
          {user.hasPassword ? ' Odvezivanje traži lozinku; nakon toga se prijavljujete samo emailom i lozinkom.'
            : ' Da biste odvezali Google, prvo postavite lozinku.'}</p>
      ) : (
        <p className="muted field-hint">Povežite Google nalog da biste se prijavljivali jednim klikom. Potvrdite lozinkom,
          pa izaberite Google nalog. Email na Googleu ne mora biti isti kao ovdje.</p>
      )}
      {(!linked || user.hasPassword) && (
        <>
          <input type="text" name="username" autoComplete="username" value={user.email} readOnly hidden />
          <Field label="Lozinka (potvrda)" errors={errors.password}>
            {(p) => <PasswordInput {...p} value={password} onChange={setPassword} autoComplete="current-password" />}
          </Field>
          <SubmitButton pending={action.isPending}>{linked ? 'Odveži Google' : 'Poveži Google'}</SubmitButton>
        </>
      )}
    </form>
  );
}

export function SettingsSecurityTab() {
  const profile = useProfile();
  const { data: me } = useMe();
  if (profile.isPending || !me) return <Loading label="Učitavanje" />;
  if (profile.isError || !me.authenticated) return <Notice kind="error">Podatke nije moguće učitati.</Notice>;
  return (
    <div className="settings-section">
      {me.user.hasPassword ? <PasswordForm email={profile.data.email} /> : <SetPasswordForm email={profile.data.email} />}
      <GoogleSection user={me.user} enabled={Boolean(me.googleLogin)} />
    </div>
  );
}

export const SettingsNotificationsTab = () => <NotificationSettings />;

export function SettingsPrivacyTab() {
  const q = usePrivacy();
  const set = useSetPrivacy();
  const { data: me } = useMe();
  if (q.isPending) return <Loading label="Učitavanje" />;
  if (q.isError) return <Notice kind="error">Postavke privatnosti nije moguće učitati.</Notice>;
  const on = q.data.profilePublic || q.data.locked === true;
  return (
    <div className="settings-section">
      <div className="card-form settings-card">
        <h2>Ko vidi moj profil</h2>
        <label className="switch-row">
          <span className="switch-text">
            <strong>Javni profil</strong>
            <span className="muted">Svi prijavljeni korisnici, kad kliknu na tvoje ime bilo gdje u aplikaciji, vide ime s
              inicijalom prezimena, avatar, nivo, bedževe i održane ture (naziv, regija, mjesec, polazna tačka).</span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={on} disabled={set.isPending || q.data.locked}
            onChange={(e) => set.mutate(e.target.checked)} />
        </label>
        {q.data.locked && <Notice>Kao vodič nudiš uslugu planinarima, pa je tvoj profil uvijek javan.</Notice>}
        {set.isSuccess && <Notice kind="ok">{set.data.detail}</Notice>}
        {set.error instanceof ApiError && <Notice kind="error">{set.error.detail}</Notice>}
        <ul className="privacy-facts">
          <li><strong>Nikad se ne prikazuju:</strong> email, telefon, hitni kontakt, zdravstvene napomene, članstva i buduće prijave.</li>
          <li><strong>Skriven profil:</strong> na spisku učesnika si anonimni „Planinar“, bez linka na profil.</li>
          <li><strong>Spisak učesnika ture</strong> vide samo planinari prijavljeni na istu turu i vodič; ostali vide samo broj.</li>
          <li><strong>Neprijavljeni posjetioci</strong> ne vide profile.</li>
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
