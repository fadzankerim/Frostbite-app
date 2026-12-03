import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';

import { googleError, useLogin, usePasswordResetConfirm, usePasswordResetRequest, useRegister } from '../api/auth';
import { ApiError } from '../api/client';
import { BJELASNICA, ContourField } from '../components/ContourField';
import { Field, Notice, PasswordInput, SubmitButton } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { GoogleButton } from '../components/GoogleButton';
import './pages.css';

const DELETED_NOTICE = 'Nalog je obrisan. Hvala što ste planinarili s nama.';

function stateNotice(state: unknown): string | null {
  const n = (state as { notice?: unknown } | null)?.notice;
  return typeof n === 'string' ? n : null;
}

function AuthShell({ eyebrow, title, lead, children }: { eyebrow: string; title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <div className="auth">
      <section className="auth-form">
        <div className="auth-form-inner">
          <span className="label-mono">{eyebrow}</span>
          <h1 className="auth-title">{title}</h1>
          <p className="muted auth-lead">{lead}</p>
          {children}
        </div>
      </section>
      <aside className="auth-visual" aria-hidden="true">
        <div className="frame">
          <div className="frame-bar">
            <span className="label-mono"><span className="live-dot" /> Topo · 1:25 000</span>
            <span className="label-mono">{BJELASNICA.lat}° N · {BJELASNICA.lon}° E</span>
          </div>
          <div className="frame-map">
            <ContourField className="cf-panel" seed={11} center={[300, 300]} />
            <div className="peek-frosti"><Frosti mood="wave" size={110} /></div>
          </div>
          <div className="frame-bar">
            <span className="label-mono">Veza šifrovana · TLS</span>
            <span className="label-mono">Pomjerite kursor</span>
          </div>
        </div>
      </aside>
    </div>
  );
}

export function LoginPage() {
  const login = useLogin();
  const location = useLocation();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  // ?obrisan=1 nakon brisanja naloga: fiksna poruka (tekst ne dolazi iz URL-a)
  const notice = params.get('obrisan') === '1' ? DELETED_NOTICE : stateNotice(location.state);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (login.isPending) return;
    // Nakon uspjeha GuestOnly preusmjerava na provjereni ?next= (safeNext).
    login.mutate({ email: email.trim(), password, remember }, { onError: () => setPassword('') });
  }

  const error = login.error instanceof ApiError ? login.error.detail : login.error ? 'Prijava nije uspjela.'
    : googleError(params.get('greska'));

  return (
    <AuthShell
      eyebrow="Prijava · 01"
      title="Dobro došli nazad."
      lead={<>Nemate nalog? <Link className="link" to={`/registracija${params.toString() ? `?${params}` : ''}`}>Registrujte se</Link>.</>}
    >
      <form className="form" onSubmit={onSubmit} noValidate>
        {notice && !error && <Notice kind="ok">{notice}</Notice>}
        {error && <Notice kind="error">{error}</Notice>}
        <GoogleButton next={params.get('next')} remember={remember} />
        <Field label="Email">
          {(p) => (
            <input {...p} className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              autoComplete="email" inputMode="email" autoCapitalize="off" spellCheck={false}
              maxLength={254} required autoFocus />
          )}
        </Field>
        <Field label="Lozinka">
          {(p) => <PasswordInput {...p} value={password} onChange={setPassword} autoComplete="current-password" />}
        </Field>
        <label className="check-row remember-me">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Zapamti me na ovom uređaju <span className="muted">(14 dana; ne na tuđem računaru)</span></span>
        </label>
        <SubmitButton pending={login.isPending}>Prijavi se</SubmitButton>
        <p className="auth-aside"><Link className="link" to="/lozinka/zaboravljena">Zaboravili ste lozinku?</Link></p>
      </form>
    </AuthShell>
  );
}

type RegisterForm = { firstName: string; lastName: string; email: string; phone: string; password: string; passwordConfirm: string };
const EMPTY: RegisterForm = { firstName: '', lastName: '', email: '', phone: '', password: '', passwordConfirm: '' };

export function RegisterPage() {
  const register = useRegister();
  const navigate = useNavigate();
  const [params] = useSearchParams();      // ?next= s prijave se prenosi nazad na prijavu
  const [form, setForm] = useState<RegisterForm>(EMPTY);
  const [localErrors, setLocalErrors] = useState<Record<string, string[]>>({});

  const set = (k: keyof RegisterForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const serverErrors = register.error instanceof ApiError ? register.error.fieldErrors : {};
  const errors = { ...serverErrors, ...localErrors };
  const general = register.error instanceof ApiError
    ? (errors.__all__?.[0] ?? (Object.keys(serverErrors).length ? null : register.error.detail))
    : null;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (register.isPending) return;
    const local: Record<string, string[]> = {};
    if (form.password !== form.passwordConfirm) local.passwordConfirm = ['Lozinke se ne podudaraju.'];
    setLocalErrors(local);
    if (Object.keys(local).length) return;
    register.mutate(
      { ...form, email: form.email.trim(), firstName: form.firstName.trim(), lastName: form.lastName.trim() },
      {
        onSuccess: (res) => navigate(`/prijava${params.toString() ? `?${params}` : ''}`, { state: { notice: res.detail } }),
        onError: () => setForm((f) => ({ ...f, password: '', passwordConfirm: '' })),
      },
    );
  }

  return (
    <AuthShell
      eyebrow="Registracija · 02"
      title="Krenite na prvu turu."
      lead={<>Već imate nalog? <Link className="link" to={`/prijava${params.toString() ? `?${params}` : ''}`}>Prijavite se</Link>.</>}
    >
      <form className="form" onSubmit={onSubmit} noValidate>
        {general && <Notice kind="error">{general}</Notice>}
        <GoogleButton next={params.get('next')} />
        <div className="form-row">
          <Field label="Ime" errors={errors.firstName}>
            {(p) => <input {...p} className="input" value={form.firstName} onChange={(e) => set('firstName')(e.target.value)}
              autoComplete="given-name" maxLength={60} required />}
          </Field>
          <Field label="Prezime" errors={errors.lastName}>
            {(p) => <input {...p} className="input" value={form.lastName} onChange={(e) => set('lastName')(e.target.value)}
              autoComplete="family-name" maxLength={60} required />}
          </Field>
        </div>
        <Field label="Email" errors={errors.email}>
          {(p) => <input {...p} className="input" type="email" value={form.email} onChange={(e) => set('email')(e.target.value)}
            autoComplete="email" inputMode="email" autoCapitalize="off" spellCheck={false} maxLength={254} required />}
        </Field>
        <Field label="Telefon (opciono)" errors={errors.phone}>
          {(p) => <input {...p} className="input" type="tel" value={form.phone} onChange={(e) => set('phone')(e.target.value)}
            autoComplete="tel" inputMode="tel" maxLength={30} />}
        </Field>
        <Field label="Lozinka" errors={errors.password}
          hint="Najmanje 10 znakova; ne smije biti česta lozinka niti slična imenu ili emailu.">
          {(p) => <PasswordInput {...p} value={form.password} onChange={set('password')} autoComplete="new-password" showStrength />}
        </Field>
        <Field label="Ponovite lozinku" errors={errors.passwordConfirm}>
          {(p) => <PasswordInput {...p} value={form.passwordConfirm} onChange={set('passwordConfirm')} autoComplete="new-password" />}
        </Field>
        <p className="auth-aside">
          Registracijom potvrđujete da ste pročitali <Link className="link" to="/privatnost">politiku privatnosti</Link>.
          Zdravstvene napomene unosite tek na profilu, uz posebnu saglasnost.
        </p>
        <SubmitButton pending={register.isPending}>Kreiraj nalog</SubmitButton>
      </form>
    </AuthShell>
  );
}

/** Obnavljanje lozinke: 1) email -> kod na email, 2) kod + nova lozinka. Kod se upisuje u formu
 *  (nema tokena u URL-u); server ne otkriva da li nalog postoji. */
export function PasswordResetPage() {
  const ask = usePasswordResetRequest();
  const confirm = usePasswordResetConfirm();
  const navigate = useNavigate();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [localErrors, setLocalErrors] = useState<Record<string, string[]>>({});

  const askErrors = ask.error instanceof ApiError ? ask.error.fieldErrors : {};
  const askError = ask.error instanceof ApiError ? (askErrors.email ? null : ask.error.detail) : ask.error ? 'Zahtjev nije uspio.' : null;
  const serverErrors = confirm.error instanceof ApiError ? confirm.error.fieldErrors : {};
  const errors = { ...serverErrors, ...localErrors };
  const confirmError = confirm.error instanceof ApiError ? confirm.error.detail : confirm.error ? 'Promjena lozinke nije uspjela.' : null;

  function requestCode(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    if (ask.isPending) return;
    ask.mutate(email.trim(), { onSuccess: () => { setStep('code'); confirm.reset(); } });
  }

  function onConfirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (confirm.isPending) return;
    const local: Record<string, string[]> = {};
    if (password !== passwordConfirm) local.passwordConfirm = ['Lozinke se ne podudaraju.'];
    setLocalErrors(local);
    if (Object.keys(local).length) return;
    confirm.mutate(
      { email: email.trim(), code: code.trim(), password, passwordConfirm },
      {
        onSuccess: (res) => navigate('/prijava', { state: { notice: res.detail } }),
        onError: () => { setPassword(''); setPasswordConfirm(''); },
      },
    );
  }

  if (step === 'email') {
    return (
      <AuthShell
        eyebrow="Lozinka · 03"
        title="Zaboravljena lozinka?"
        lead={<>Poslaćemo vam kod na email. Sjetili ste se? <Link className="link" to="/prijava">Prijavite se</Link>.</>}
      >
        <form className="form" onSubmit={requestCode} noValidate>
          {askError && <Notice kind="error">{askError}</Notice>}
          <Field label="Email naloga" errors={askErrors.email}>
            {(p) => (
              <input {...p} className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                autoComplete="email" inputMode="email" autoCapitalize="off" spellCheck={false} maxLength={254} required autoFocus />
            )}
          </Field>
          <SubmitButton pending={ask.isPending}>Pošalji kod</SubmitButton>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Lozinka · 03"
      title="Upišite kod iz emaila."
      lead={<>Kod je poslan na <strong>{email.trim()}</strong> (ako nalog postoji).{' '}
        <button type="button" className="link-btn" onClick={() => { setStep('email'); setCode(''); }}>Promijeni email</button></>}
    >
      <form className="form" onSubmit={onConfirm} noValidate>
        {ask.isSuccess && !confirmError && <Notice kind="ok">{ask.data.detail}</Notice>}
        {confirmError && !Object.keys(serverErrors).length && <Notice kind="error">{confirmError}</Notice>}
        <Field label="Kod iz emaila" hint="8 cifara, npr. 1234 5678. Kod važi 15 minuta.">
          {(p) => (
            <input {...p} className="input mono reset-code" value={code} onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code" inputMode="numeric" autoCapitalize="off" spellCheck={false}
              maxLength={12} required autoFocus />
          )}
        </Field>
        <Field label="Nova lozinka" errors={errors.password}
          hint="Najmanje 10 znakova; ne smije biti česta lozinka niti slična imenu ili emailu.">
          {(p) => <PasswordInput {...p} value={password} onChange={setPassword} autoComplete="new-password" showStrength />}
        </Field>
        <Field label="Ponovite novu lozinku" errors={errors.passwordConfirm}>
          {(p) => <PasswordInput {...p} value={passwordConfirm} onChange={setPasswordConfirm} autoComplete="new-password" />}
        </Field>
        <SubmitButton pending={confirm.isPending}>Postavi novu lozinku</SubmitButton>
        <p className="auth-aside">
          Kod nije stigao? Provjerite neželjenu poštu ili{' '}
          <button type="button" className="link-btn" disabled={ask.isPending} onClick={() => requestCode()}>pošaljite novi kod</button>.
        </p>
      </form>
    </AuthShell>
  );
}
