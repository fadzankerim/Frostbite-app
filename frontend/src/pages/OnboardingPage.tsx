// Onboarding „Prvi uspon“ (/dobrodosli, P39): novi korisnik se penje od baze do vrha Bjelašnice.
// Svaki kamp je jedan korak (ime i avatar, sigurnost, privatnost, o meni). Frosti se penje stazom,
// altimetar broji metre, a na vrhu se vijori zastavica i padaju konfete. Podaci se čuvaju kroz
// postojeće API-je (profil, avatar, privatnost, o meni); na kraju server bilježi da je uspon završen.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { useFinishOnboarding, useMe } from '../api/auth';
import { ApiError } from '../api/client';
import { useProfile, useUpdateProfile, type Profile } from '../api/hiker';
import { useMyAbout, usePrivacy, useSaveAbout, useSetPrivacy, type ProfileAbout } from '../api/people';
import { useMyAvatar, useSetAvatar, type AvatarItem } from '../api/profile';
import { AvatarArt } from '../components/AvatarArt';
import { Glyph } from '../components/BadgeArt';
import { Confetti } from '../components/Confetti';
import { Field, Notice } from '../components/forms';
import { Frosti, type FrostiMood } from '../components/Frosti';
import { Loading } from '../components/guards';
import { formatNumber } from '../lib/format';
import { safeNext } from '../lib/safeNext';
import './pages.css';
import './settings.css';
import './onboarding.css';

// --- staza i kampovi -------------------------------------------------------------------
type Camp = { name: string; altitude: number; x: number; y: number; mood: FrostiMood; tip: string };

/** Tačke na stazi (koordinate u SVG-u 0-400 × 0-300) i visine; zadnja je vrh Bjelašnice. */
const CAMPS: Camp[] = [
  { name: 'Baza', altitude: 520, x: 30, y: 270, mood: 'wave', tip: 'Ćao! Ja sam Frosti. Penjemo se zajedno do vrha, korak po korak.' },
  { name: 'Kamp 1', altitude: 1050, x: 120, y: 215, mood: 'happy', tip: 'Prvo da se upoznamo: kako se zoveš i koji avatar nosiš na stazi?' },
  { name: 'Kamp 2', altitude: 1420, x: 215, y: 175, mood: 'think', tip: 'Na planini je sigurnost na prvom mjestu. Koga da vodič zove ako zatreba?' },
  { name: 'Kamp 3', altitude: 1760, x: 290, y: 135, mood: 'think', tip: 'Ti biraš ko vidi tvoj profil. Uvijek to možeš promijeniti.' },
  { name: 'Kamp 4', altitude: 1930, x: 328, y: 102, mood: 'wave', tip: 'Još malo! Reci planinarima nešto o sebi.' },
  { name: 'Vrh', altitude: 2067, x: 362, y: 72, mood: 'happy', tip: 'Vrh! 2067 m. Sad si pravi Frostbite planinar.' },
];
const SUMMIT = CAMPS.length - 1;
const GUIDE_STEP = SUMMIT + 1;      // poslije vrha: kako aplikacija radi (mapa ostaje na vrhu)
const TRAIL = CAMPS.map((c, i) => `${i ? 'L' : 'M'}${c.x} ${c.y}`).join(' ');

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Altimetar: broji od prethodne do nove visine (kao sat na usponu). */
function useAltimeter(target: number): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    from.current = target;
    if (reducedMotion() || start === target) {
      const raf = requestAnimationFrame(() => setShown(target));
      return () => cancelAnimationFrame(raf);
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / 900);
      setShown(Math.round(start + (target - start) * (1 - (1 - t) ** 3)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

function AscentMap({ step }: { step: number }) {
  const camp = CAMPS[step]!;
  const altitude = useAltimeter(camp.altitude);
  // dio staze koji je pređen: dužina do trenutnog kampa
  const done = CAMPS.slice(0, step + 1).map((c, i) => `${i ? 'L' : 'M'}${c.x} ${c.y}`).join(' ');
  return (
    <div className="ascent" aria-hidden="true">
      <div className="ascent-bar">
        <span className="label-mono"><span className="live-dot" /> Altimetar</span>
        <span className="label-mono ascent-alt">{formatNumber(altitude, 0)} m</span>
      </div>
      <div className="ascent-stage">
        <svg viewBox="0 0 400 300" className="ascent-svg" preserveAspectRatio="xMidYMid meet">
          <g className="ascent-clouds">
            <path className="ascent-cloud c1" d="M40 60 q10 -14 24 -6 q12 -10 22 4 q12 0 10 10 h-60 q-6 -8 4 -8 z" />
            <path className="ascent-cloud c2" d="M230 40 q8 -12 20 -5 q10 -8 18 3 q10 0 8 9 h-50 q-5 -7 4 -7 z" />
          </g>
          <path className="ascent-peak back" d="M120 300 L250 120 L320 190 L400 110 L400 300 Z" />
          <path className="ascent-peak front" d="M0 300 L0 250 L150 160 L250 210 L362 72 L400 105 L400 300 Z" />
          <path className="ascent-snow" d="M362 72 L346 96 L356 92 L364 100 L372 90 L380 94 Z" />
          <path className="ascent-trail" d={TRAIL} />
          <path key={step} className="ascent-trail-done" d={done} pathLength={1} />
          {CAMPS.map((c, i) => (
            <g key={c.name} className={`ascent-camp${i <= step ? ' is-done' : ''}${i === step ? ' is-here' : ''}`}>
              {i === SUMMIT ? (
                <g className="ascent-flag" transform={`translate(${c.x} ${c.y})`}>
                  <path className="flag-pole" d="M0 0 V-26" />
                  <path className="flag-cloth" d="M0 -26 L18 -21 L0 -15 Z" />
                </g>
              ) : (
                <path className="ascent-tent" transform={`translate(${c.x} ${c.y})`} d="M-8 0 L0 -12 L8 0 Z" />
              )}
            </g>
          ))}
        </svg>
        {/* na vrhu Frosti stoji pored zastavice, ne ispred nje */}
        <div className="ascent-frosti" style={{ left: `${((camp.x - (step === SUMMIT ? 26 : 0)) / 400) * 100}%`, top: `${(camp.y / 300) * 100}%` }}>
          <Frosti mood={camp.mood} size={64} />
        </div>
      </div>
      <ol className="ascent-steps">
        {CAMPS.map((c, i) => (
          <li key={c.name} className={i < step ? 'is-done' : i === step ? 'is-here' : ''}>
            <span className="label-mono">{c.name}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// --- okvir koraka --------------------------------------------------------------------
function StepCard({ step, title, children, onSubmit, actions }: {
  step: number; title: string; children?: ReactNode; onSubmit: (e: FormEvent<HTMLFormElement>) => void; actions: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);
  const camp = CAMPS[step]!;
  return (
    <form className="form onb-card" onSubmit={onSubmit} noValidate key={step}>
      <div className="onb-bubble" role="note">
        <Frosti mood={camp.mood} size={44} />
        <p>{camp.tip}</p>
      </div>
      <span className="label-mono">{camp.name} · {formatNumber(camp.altitude, 0)} m</span>
      <h1 className="onb-title" tabIndex={-1} ref={heading}>{title}</h1>
      {children}
      <div className="onb-actions">{actions}</div>
    </form>
  );
}

function NextButton({ pending, children = 'Dalje, prema vrhu' }: { pending: boolean; children?: ReactNode }) {
  return (
    <button type="submit" className="btn btn-accent onb-next" disabled={pending} aria-busy={pending}>
      {children} <span className="arrow" aria-hidden="true">↗</span>
    </button>
  );
}

function SkipButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return <button type="button" className="btn btn-ghost" onClick={onClick} disabled={disabled}>Preskoči ovaj kamp</button>;
}

function errorOf(e: unknown): { general: string | null; fields: Record<string, string[]> } {
  if (!(e instanceof ApiError)) return { general: e ? 'Čuvanje nije uspjelo. Pokušajte ponovo.' : null, fields: {} };
  return { general: Object.keys(e.fieldErrors).length ? null : e.detail, fields: e.fieldErrors };
}

const editable = (p: Profile) => ({
  firstName: p.firstName, lastName: p.lastName, phone: p.phone, emergencyContactName: p.emergencyContactName,
  emergencyContactPhone: p.emergencyContactPhone, healthNotes: p.healthNotes, healthConsent: p.healthConsent,
});

// --- kamp 1: ime i avatar ----------------------------------------------------------------
function NameStep({ profile, avatars, onDone }: {
  profile: Profile; avatars: { avatar: string; catalog: AvatarItem[] }; onDone: () => void;
}) {
  const update = useUpdateProfile();
  const setAvatar = useSetAvatar();
  const [first, setFirst] = useState(profile.firstName);
  const [last, setLast] = useState(profile.lastName);
  const [avatar, setAvatarCode] = useState(avatars.avatar);
  const { general, fields } = errorOf(update.error ?? setAvatar.error);
  const pending = update.isPending || setAvatar.isPending;
  const unlocked = avatars.catalog.filter((a) => a.unlocked);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    try {
      await update.mutateAsync({ ...editable(profile), firstName: first.trim(), lastName: last.trim() });
      if (avatar !== avatars.avatar) await setAvatar.mutateAsync(avatar);
      onDone();
    } catch { /* greška se prikazuje iz stanja mutacije */ }
  }

  return (
    <StepCard step={1} title="Ko se penje s nama?" onSubmit={(e) => void submit(e)} actions={<NextButton pending={pending} />}>
      {general && <Notice kind="error">{general}</Notice>}
      <div className="form-row">
        <Field label="Ime" errors={fields.firstName}>
          {(p) => <input {...p} className="input" value={first} onChange={(e) => setFirst(e.target.value)}
            autoComplete="given-name" maxLength={60} required />}
        </Field>
        <Field label="Prezime" errors={fields.lastName}>
          {(p) => <input {...p} className="input" value={last} onChange={(e) => setLast(e.target.value)}
            autoComplete="family-name" maxLength={60} required />}
        </Field>
      </div>
      <fieldset className="onb-fieldset">
        <legend className="field-label">Izaberi avatar za stazu</legend>
        <ul className="avatar-grid onb-avatars">
          {unlocked.map((a) => (
            <li key={a.code}>
              <button type="button" className={`avatar-choice${a.code === avatar ? ' is-current' : ''}`}
                aria-pressed={a.code === avatar} onClick={() => setAvatarCode(a.code)}>
                <AvatarArt code={a.code} size={64} {...(a.code === avatar ? { className: 'avatar-pop' } : {})} />
                <span className="avatar-name">{a.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {unlocked.length < avatars.catalog.length && (
          <p className="field-hint">Još {avatars.catalog.length - unlocked.length} avatara otključavaš na turama, kako ti raste nivo.</p>
        )}
      </fieldset>
    </StepCard>
  );
}

// --- kamp 2: sigurnost ----------------------------------------------------------------------
function SafetyStep({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const update = useUpdateProfile();
  const [f, setF] = useState(() => editable(profile));
  const { general, fields } = errorOf(update.error);
  const set = (k: 'phone' | 'emergencyContactName' | 'emergencyContactPhone' | 'healthNotes') =>
    (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (update.isPending) return;
    const body = f.healthConsent ? f : { ...f, healthNotes: '' };
    update.mutate(body, { onSuccess: onDone });
  }

  return (
    <StepCard step={2} title="Sigurnost na prvom mjestu" onSubmit={submit}
      actions={<><SkipButton onClick={onDone} disabled={update.isPending} /><NextButton pending={update.isPending} /></>}>
      {general && <Notice kind="error">{general}</Notice>}
      <p className="muted">Ove podatke vidi samo vodič ture na koju si prijavljen, i to samo zbog tvoje sigurnosti.</p>
      <Field label="Tvoj telefon" errors={fields.phone}>
        {(p) => <input {...p} className="input" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel"
          inputMode="tel" maxLength={30} />}
      </Field>
      <div className="form-row">
        <Field label="Hitni kontakt (ime)" errors={fields.emergencyContactName}>
          {(p) => <input {...p} className="input" value={f.emergencyContactName} onChange={set('emergencyContactName')}
            autoComplete="off" maxLength={120} />}
        </Field>
        <Field label="Hitni kontakt (telefon)" errors={fields.emergencyContactPhone}>
          {(p) => <input {...p} className="input" type="tel" value={f.emergencyContactPhone} onChange={set('emergencyContactPhone')}
            autoComplete="off" inputMode="tel" maxLength={30} />}
        </Field>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={f.healthConsent} onChange={(e) => setF((x) => ({ ...x, healthConsent: e.target.checked }))} />
        <span>Želim unijeti zdravstvene napomene (npr. alergije) i dajem izričitu saglasnost da ih Frostbite čuva.
          Saglasnost povlačiš u Postavkama, a napomene se tada brišu.</span>
      </label>
      {f.healthConsent && (
        <Field label="Zdravstvene napomene" errors={fields.healthNotes ?? fields.healthConsent}>
          {(p) => <textarea {...p} className="input textarea onb-reveal" rows={3} maxLength={1000} value={f.healthNotes}
            onChange={set('healthNotes')} />}
        </Field>
      )}
    </StepCard>
  );
}

// --- kamp 3: privatnost ---------------------------------------------------------------------
function PrivacyStep({ initial, locked, onDone }: { initial: boolean; locked: boolean; onDone: () => void }) {
  const set = useSetPrivacy();
  const [pub, setPub] = useState(initial || locked);
  const { general } = errorOf(set.error);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (set.isPending) return;
    if (locked || pub === initial) { onDone(); return; }
    set.mutate(pub, { onSuccess: onDone });
  }

  const option = (value: boolean, title: string, text: string, mood: FrostiMood) => (
    <label className={`onb-option${pub === value ? ' is-picked' : ''}`}>
      <input type="radio" name="privacy" checked={pub === value} disabled={locked && !value} onChange={() => setPub(value)} />
      <Frosti mood={mood} size={56} />
      <strong>{title}</strong>
      <span className="muted">{text}</span>
    </label>
  );

  return (
    <StepCard step={3} title="Ko vidi tvoj profil?" onSubmit={submit}
      actions={<><SkipButton onClick={onDone} disabled={set.isPending} /><NextButton pending={set.isPending} /></>}>
      {general && <Notice kind="error">{general}</Notice>}
      <div className="onb-options" role="radiogroup" aria-label="Vidljivost profila">
        {option(true, 'Javni planinar', 'Prijavljeni planinari vide tvoje ime, avatar, nivo, bedževe i održane ture.', 'wave')}
        {option(false, 'Tajni jeti', 'Na spiskovima si anonimni „Planinar“, bez linka na profil.', 'think')}
      </div>
      {locked && <Notice>Kao vodič nudiš uslugu planinarima, pa je tvoj profil uvijek javan.</Notice>}
      <p className="field-hint">Email, telefon, hitni kontakt i zdravstvene napomene se nikad ne prikazuju na profilu.</p>
    </StepCard>
  );
}

// --- kamp 4: o meni ---------------------------------------------------------------------------
const BIO_IDEAS = ['Lovim izlaske sunca na vrhovima', 'Planinarim vikendom', 'Volim zimske ture', 'Uvijek nosim čaj u termosu',
  'Skupljam vrhove preko 2000 m', 'Tek počinjem, ali brzo učim'];

function AboutStep({ initial, onDone }: { initial: ProfileAbout; onDone: () => void }) {
  const save = useSaveAbout();
  const [f, setF] = useState(initial);
  const { general, fields } = errorOf(save.error);

  function addIdea(idea: string) {
    setF((x) => {
      const bio = x.bio.trim() ? `${x.bio.trim().replace(/[.!]?$/, '.')} ${idea}.` : `${idea}.`;
      return bio.length <= 500 ? { ...x, bio } : x;
    });
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (save.isPending) return;
    save.mutate(f, { onSuccess: onDone });
  }

  return (
    <StepCard step={4} title="Nešto o tebi" onSubmit={submit}
      actions={<><SkipButton onClick={onDone} disabled={save.isPending} /><NextButton pending={save.isPending}>Na vrh!</NextButton></>}>
      {general && <Notice kind="error">{general}</Notice>}
      <Field label="Grad" errors={fields.city}>
        {(p) => <input {...p} className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}
          autoComplete="address-level2" maxLength={80} />}
      </Field>
      <Field label="Kratko o sebi" hint={`${f.bio.length}/500 · klikni ideju ispod ili napiši svoje`} errors={fields.bio}>
        {(p) => <textarea {...p} className="input textarea" rows={3} maxLength={500} value={f.bio}
          onChange={(e) => setF({ ...f, bio: e.target.value })} />}
      </Field>
      <ul className="onb-chips" aria-label="Ideje za opis">
        {BIO_IDEAS.map((idea, i) => (
          <li key={idea}>
            <button type="button" className={`onb-chip chip-${i % 6}`} onClick={() => addIdea(idea)}>+ {idea}</button>
          </li>
        ))}
      </ul>
    </StepCard>
  );
}

// --- vrh ------------------------------------------------------------------------------------------
function Summit({ next, firstName, onGuide }: { next: string; firstName: string; onGuide: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <div className="onb-card onb-summit">
      <Confetti seed={2067} pieces={60} />
      <div className="onb-summit-head">
        <Frosti mood="happy" size={72} />
        <span className="onb-sticker">2067 m · Vrh</span>
      </div>
      <h1 className="onb-title" tabIndex={-1} ref={heading}>Bravo, {firstName}! Stigli smo na vrh.</h1>
      <p className="muted">Profil je spreman. Još samo jedno: pogledaj u četiri kratka koraka kako Frostbite radi i
        šta ti donosi na svakoj turi.</p>
      <div className="onb-actions">
        <Link className="btn btn-ghost" to={next} replace>Preskoči, znam kako</Link>
        <button type="button" className="btn btn-accent onb-next" onClick={onGuide}>
          Kako Frostbite radi <span className="arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );
}

// --- mapa planinara: kako aplikacija radi i šta korisnik dobija (zadnji korak) ----------------------
type GuideSlide = { icon: string; tone: string; mood: FrostiMood; label: string; title: string; how: string[]; gain: string };

const GUIDE: GuideSlide[] = [
  {
    icon: 'compass', tone: 't-sky', mood: 'think', label: 'Pronađi',
    title: 'Pronađi turu po svojoj mjeri',
    how: ['Pretraži ture po težini, datumu, društvu ili samostalnom vodiču.',
      'Svaka tura ima rutu na mapi, profil visine, uspon, trajanje i prognozu.',
      'Oznaka „U tvojoj zoni“ ili „Izazov“ poredi turu s onim što si već prešao.'],
    gain: 'Unaprijed znaš da li je tura za tebe, bez dopisivanja i nagađanja.',
  },
  {
    icon: 'check', tone: 't-mint', mood: 'happy', label: 'Prijavi se',
    title: 'Prijavi se jednim klikom',
    how: ['Prijava na turu je jedan klik, a do roka se možeš i odjaviti.',
      'Kad je tura puna, ideš na listu čekanja i mjesto dobijaš automatski.',
      'Email i zvonce javljaju potvrdu, izmjene termina i podsjetnik dan prije.'],
    gain: 'Sve prijave na jednom mjestu, u Mojim prijavama. Nema tabela ni grupnih poruka.',
  },
  {
    icon: 'backpack', tone: 't-sun', mood: 'wave', label: 'Spremi se',
    title: 'Spremi se za stazu',
    how: ['„Sačuvaj za teren“ čuva rutu, polazak i opremu i radi bez signala.',
      'Dogovori prevoz: ponudi mjesta u autu ili nađi prevoz do polaska.',
      'Vidi ko još ide na turu i kakva se prognoza očekuje.'],
    gain: 'Ruta je u džepu i u avionskom režimu, a do polaska stižeš lakše i jeftinije.',
  },
  {
    icon: 'flag', tone: 't-coral', mood: 'happy', label: 'Osvoji vrh',
    title: 'Pokaži QR, osvoji vrh',
    how: ['Na polasku pokažeš QR kod, a vodič skenira i upiše prisustvo.',
      'Svaka tura donosi iskustvo: raste ti nivo i otključavaš nove avatare.',
      'Skupljaš bedževe, a nakon ture ocjenjuješ turu i vodiča.'],
    gain: 'Tvoja planinarska historija, vrhovi i statistika rastu na profilu. Vodič zna da si tu i koga zvati ako zatreba.',
  },
];

function AppGuide({ next }: { next: string }) {
  const [i, setI] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [i]);
  const slide = GUIDE[i]!;
  const last = i === GUIDE.length - 1;

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowRight' && !last) { e.preventDefault(); setI(i + 1); }
    if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); setI(i - 1); }
  }

  return (
    <div className="onb-card onb-guide" onKeyDown={onKey}>
      <div className="onb-guide-top">
        <span className="label-mono">Mapa planinara · {i + 1}/{GUIDE.length}</span>
        <ol className="onb-guide-dots" aria-label="Koraci vodiča">
          {GUIDE.map((g, n) => (
            <li key={g.label}>
              <button type="button" className={`onb-guide-dot${n === i ? ' is-here' : ''}${n < i ? ' is-done' : ''}`}
                aria-current={n === i ? 'step' : undefined} onClick={() => setI(n)}>
                <span className="sr-only">Korak {n + 1}: </span>{g.label}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="onb-guide-slide" key={i}>
        <div className={`onb-guide-art ${slide.tone}`} aria-hidden="true">
          <span className="onb-guide-num">{String(i + 1).padStart(2, '0')}</span>
          <Glyph icon={slide.icon} size={72} className="onb-guide-glyph" />
          <span className="onb-guide-frosti"><Frosti mood={slide.mood} size={52} /></span>
        </div>
        <div className="onb-guide-text">
          <h1 className="onb-title" tabIndex={-1} ref={heading}>{slide.title}</h1>
          <ul className="onb-guide-how">
            {slide.how.map((h) => <li key={h}>{h}</li>)}
          </ul>
          <p className="onb-gain"><strong>Šta dobijaš:</strong> {slide.gain}</p>
        </div>
      </div>

      <div className="onb-actions">
        {i > 0 && <button type="button" className="btn btn-ghost" onClick={() => setI(i - 1)}>Nazad</button>}
        {!last && (
          <button type="button" className="btn btn-accent onb-next" onClick={() => setI(i + 1)}>
            Dalje <span className="arrow" aria-hidden="true">→</span>
          </button>
        )}
        {last && next !== '/ture' && next !== '/' && <Link className="btn btn-ghost" to={next} replace>Nastavi gdje sam stao</Link>}
        {last && (
          <Link className="btn btn-accent onb-next" to="/ture" replace>Pronađi prvu turu <span className="arrow" aria-hidden="true">→</span></Link>
        )}
      </div>
      <p className="field-hint onb-guide-hint">Savjet: strelicama ← → listaš korake. Ovaj vodič je uvijek i na početnoj, u dijelu „Kako funkcioniše“.</p>
    </div>
  );
}

// --- stranica ---------------------------------------------------------------------------------------
export function OnboardingPage() {
  const { data: me } = useMe();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'), '/ture');
  const [step, setStep] = useState(0);
  const profile = useProfile();
  const avatar = useMyAvatar();
  const privacy = usePrivacy();
  const about = useMyAbout();
  const finish = useFinishOnboarding();

  const user = me?.authenticated ? me.user : null;
  // korisnik koji je već završio uspon (npr. vrati se na /dobrodosli) ide dalje
  const alreadyDone = user?.onboardingDone && step === 0;
  useEffect(() => { if (alreadyDone) void navigate(next, { replace: true }); }, [alreadyDone, navigate, next]);

  if (!user || profile.isPending || avatar.isPending || privacy.isPending || about.isPending) return <Loading label="Pakujemo ranac" />;
  if (profile.isError || avatar.isError || privacy.isError || about.isError) {
    return <section className="container page"><Notice kind="error">Podatke nije moguće učitati. Osvježite stranicu.</Notice></section>;
  }

  const go = (n: number) => () => setStep(n);
  const reachSummit = () => finish.mutate(undefined, { onSuccess: () => setStep(SUMMIT) });

  return (
    <section className="container page onb">
      {step === SUMMIT && <span className="sr-only" role="status">Stigli ste na vrh. Onboarding je završen.</span>}
      <div className="onb-layout">
        <AscentMap step={Math.min(step, SUMMIT)} />
        <div className="onb-main">
          {step === 0 && (
            <StepCard step={0} title={`Dobro došao/la, ${user.firstName || 'planinaru'}!`} onSubmit={(e) => { e.preventDefault(); setStep(1); }}
              actions={<NextButton pending={false}>Kreni na uspon</NextButton>}>
              <p className="muted">Četiri kratka kampa i tvoj profil je spreman za prvu turu. Traje manje od dvije minute,
                a sve možeš kasnije promijeniti u Postavkama.</p>
              <ul className="onb-perks">
                <li><span className="onb-perk-dot p1" aria-hidden="true" />Ime i avatar</li>
                <li><span className="onb-perk-dot p2" aria-hidden="true" />Kontakt za hitne slučajeve</li>
                <li><span className="onb-perk-dot p3" aria-hidden="true" />Ko vidi tvoj profil</li>
                <li><span className="onb-perk-dot p4" aria-hidden="true" />Nešto o tebi</li>
              </ul>
            </StepCard>
          )}
          {step === 1 && <NameStep profile={profile.data} avatars={avatar.data} onDone={go(2)} />}
          {step === 2 && <SafetyStep profile={profile.data} onDone={go(3)} />}
          {step === 3 && <PrivacyStep initial={privacy.data.profilePublic} locked={privacy.data.locked} onDone={go(4)} />}
          {step === 4 && (
            <>
              {finish.error && <Notice kind="error">Završetak nije uspio. Pokušajte ponovo.</Notice>}
              <AboutStep initial={about.data} onDone={reachSummit} />
            </>
          )}
          {step === SUMMIT && <Summit next={next} firstName={user.firstName} onGuide={go(GUIDE_STEP)} />}
          {step === GUIDE_STEP && <AppGuide next={next} />}
        </div>
      </div>
    </section>
  );
}
