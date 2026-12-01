// Faza B (handoff 6.6): "Podijeli turu". Tekst po mreži dolazi iz šablona na serveru, admin ga
// pregleda i po želji izmijeni, pa sam kopira ili otvori dijeljenje. Ništa se ne objavljuje
// automatski, a slika kartice se pravi i preuzima u pregledaču (ne šalje se na server).
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router';

import { ApiError } from '../api/client';
import { useTourShare, type ShareKit, type SharePost } from '../api/manage';
import { parseId } from '../api/public';
import { Notice } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { Loading } from '../components/guards';
import { SceneArt } from '../components/SceneArt';
import { SocialIcon } from '../components/SocialLinks';
import { formatLong } from '../lib/format';
import { keyToIndex } from '../lib/nav';
import { charCount, shareHref } from '../lib/share';
import { CARD_FORMATS, renderCard, type CardFormat } from '../lib/shareCard';
import { useClub, usePanelBase } from './ManagePages';
import { NotFoundPage } from './StatusPages';
import './pages.css';
import './share.css';

const HINTS: Record<SharePost['network'], string> = {
  facebook: 'Facebook preuzima samo link ture. Kopirajte tekst i zalijepite ga u objavu.',
  instagram: 'Instagram nema dijeljenje iz pregledača: preuzmite sliku, kopirajte tekst i objavite iz aplikacije. Linkovi u opisu nisu klikabilni, pa link ture stavite u opis profila.',
  whatsapp: 'Otvara WhatsApp s tekstom; izaberite kanal, grupu ili osobu. Sliku dodajte ručno.',
  viber: 'Otvara Viber (na uređaju gdje je instaliran) s tekstom; izaberite zajednicu ili osobu.',
  email: 'Otvara vaš program za email s naslovom i tekstom. Primaoce birate sami.',
};

/** Kopiranje u međuspremnik; bez Clipboard API-ja (stariji pregledač) označava tekst za ručno kopiranje. */
async function copyText(text: string, fallback: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    fallback?.focus();
    fallback?.select();
    return false;
  }
}

function useFlash(): [string | null, (msg: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [msg, (m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 2500);
  }];
}

// --- slika kartice --------------------------------------------------------------------
function ShareCard({ kit }: { kit: ShareKit }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? '');
  const [format, setFormat] = useState<CardFormat>('square');
  const fmt = CARD_FORMATS[format];
  const t = kit.tour;

  // slika prati temu (svijetla/tamna) kao i ostatak aplikacije
  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(document.documentElement.dataset.theme ?? ''));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const svg = host.current?.querySelector('svg');
    if (!svg) return;
    setPreview(null);
    renderCard(svg, { ...t, url: kit.url }, format)
      .then((c) => {
        if (cancelled) return;
        canvas.current = c;
        setPreview(c.toDataURL('image/png'));
        setFailed(false);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [kit, t, theme, format]);

  const download = () => {
    canvas.current?.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = format === 'story' ? `tura-${t.id}-prica.png` : `tura-${t.id}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  };

  return (
    <section className="share-card-col" aria-labelledby="share-card-title">
      <h2 className="section-title" id="share-card-title">Slika objave</h2>
      {/* SceneArt se crta van ekrana da bi pregledač izračunao boje iz tokena */}
      <div className="share-render" ref={host} aria-hidden="true">
        <SceneArt key={format} seed={t.id} difficulty={t.difficulty.code} width={fmt.sceneWidth} />
      </div>
      <fieldset className="share-format">
        <legend className="sr-only">Format slike</legend>
        {(Object.keys(CARD_FORMATS) as CardFormat[]).map((f) => (
          <label key={f} className={`share-format-opt${f === format ? ' is-on' : ''}`}>
            <input type="radio" name="share-format" className="sr-only" value={f} checked={f === format} onChange={() => setFormat(f)} />
            {CARD_FORMATS[f].label}
          </label>
        ))}
      </fieldset>
      <div className={`share-preview share-preview-${format}`}>
        {preview
          ? <img src={preview} width={fmt.w / 2} height={fmt.h / 2} alt={`Kartica ture ${t.name} (${fmt.label}): ${t.date}, ${t.price}`} />
          : failed
            ? <p className="muted share-preview-msg">Ovaj pregledač ne može napraviti sliku.</p>
            : <span className="share-preview-msg"><Loading label="Crtam karticu" /></span>}
      </div>
      <button type="button" className="btn btn-sm" onClick={download} disabled={!preview}>
        Preuzmi sliku (PNG, {fmt.w} × {fmt.h})
      </button>
      <p className="field-hint">Slika se pravi u vašem pregledaču i ne šalje se na server.</p>
    </section>
  );
}

// --- tekst po mreži -------------------------------------------------------------------
function PostEditor({ post, kit, text, onText }: { post: SharePost; kit: ShareKit; text: string; onText: (v: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [flash, setFlash] = useFlash();
  const id = useId();
  const count = charCount(text);
  const over = count > post.limit;
  const href = shareHref(post.network, text, post.link, kit.subject);
  const external = href?.startsWith('https://');

  return (
    <div className="share-editor">
      <label className="field-label" htmlFor={id}>Tekst za {post.label}</label>
      <textarea
        id={id} ref={area} className="input textarea share-text" rows={14} value={text} spellCheck
        onChange={(e) => onText(e.target.value)} aria-describedby={`${id}-count ${id}-hint`} aria-invalid={over}
      />
      <div className="share-meta">
        <span id={`${id}-count`} className={`mono ${over ? 'share-over' : 'muted'}`}>
          {count} / {post.limit}{over ? ' · predugo za ovu mrežu' : ''}
        </span>
        {text !== post.text && <button type="button" className="link-btn" onClick={() => onText(post.text)}>Vrati prijedlog</button>}
      </div>
      <p className="field-hint" id={`${id}-hint`}>{HINTS[post.network]}</p>
      <div className="share-actions">
        <button type="button" className="btn btn-sm btn-accent"
          onClick={() => { void copyText(text, area.current).then((ok) => setFlash(ok ? 'Tekst je kopiran.' : 'Tekst je označen: kopirajte ga sa Ctrl+C.')); }}>
          Kopiraj tekst
        </button>
        <button type="button" className="btn btn-sm btn-ghost"
          onClick={() => { void copyText(post.link, null).then((ok) => setFlash(ok ? 'Link je kopiran.' : post.link)); }}>
          Kopiraj link
        </button>
        {href && (
          <a className={`btn btn-sm btn-ghost share-open social-${post.network}`} href={href}
            {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            <span className="social-badge"><SocialIcon network={post.network} /></span>
            {post.network === 'email' ? 'Otvori email' : `Podijeli na ${post.label}`}
            {external && <span aria-hidden="true">↗</span>}
          </a>
        )}
      </div>
      <p className="share-flash" role="status" aria-live="polite">{flash}</p>
    </div>
  );
}

function ShareTexts({ kit }: { kit: ShareKit }) {
  const [active, setActive] = useState(0);
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(kit.posts.map((p) => [p.network, p.text])));
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId();
  const post = kit.posts[active]!;

  const onKey = (e: KeyboardEvent) => {
    const next = keyToIndex(e.key, active, kit.posts.length);
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  };

  return (
    <section className="share-text-col" aria-labelledby="share-text-title">
      <h2 className="section-title" id="share-text-title">Tekst objave</h2>
      <div className="share-tabs" role="tablist" aria-label="Mreža">
        {kit.posts.map((p, i) => (
          <button
            key={p.network} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab"
            id={`${uid}-tab-${p.network}`} aria-selected={i === active} aria-controls={`${uid}-panel`}
            tabIndex={i === active ? 0 : -1} className={`share-tab social-${p.network}${i === active ? ' is-on' : ''}`}
            onClick={() => setActive(i)} onKeyDown={onKey}
          >
            <span className="social-badge"><SocialIcon network={p.network} /></span>
            <span>{p.label}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${post.network}`}>
        <PostEditor key={post.network} post={post} kit={kit} text={texts[post.network] ?? post.text}
          onText={(v) => setTexts((s) => ({ ...s, [post.network]: v }))} />
      </div>
    </section>
  );
}

export function ManageTourShare() {
  const club = useClub();
  const base = usePanelBase();
  const { tourId } = useParams();
  const id = parseId(tourId);
  const kit = useTourShare(club.id, id);
  if (id === null) return <NotFoundPage />;
  if (kit.isPending) return <Loading label="Pripremam objavu" />;
  const back = <Link to={`${base}/ture/${id}`} className="back label-mono">← Tura</Link>;
  if (kit.isError) {
    if (kit.error instanceof ApiError && kit.error.status === 404) return <NotFoundPage />;
    return (
      <div className="manage-body">
        {back}
        <Notice kind="error">{kit.error instanceof ApiError ? kit.error.detail : 'Prijedlog objave nije moguće učitati.'}</Notice>
      </div>
    );
  }
  const k = kit.data;

  return (
    <div className="manage-body share-page">
      {back}
      <div className="share-head">
        <Frosti mood="wave" size={72} />
        <div>
          <span className="label-mono">Podijeli turu</span>
          <h2 className="detail-title">{k.tour.name}</h2>
          <p className="muted">Pregledajte prijedlog, izmijenite ga po želji i podijelite. Ništa se ne objavljuje automatski.</p>
        </div>
      </div>
      {!k.publicNow && (
        <Notice kind="info">
          Tura postaje javno vidljiva {formatLong(k.publicFrom)} (30 dana prije polaska). Do tada link iz objave
          ne radi (stranica ture nije dostupna), pa je podijelite od tog dana.
        </Notice>
      )}
      <div className="share-grid">
        <ShareTexts kit={k} />
        <ShareCard kit={k} />
      </div>
    </div>
  );
}
