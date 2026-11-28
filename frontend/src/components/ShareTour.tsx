// "Podijeli turu" za planinare na javnoj stranici ture: linkovi za dijeljenje i kopiranje linka.
// Ništa se ne šalje automatski i nema skripti mreža na stranici; mreža se otvara tek na klik.
import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { formatLong } from '../lib/format';
import { hikerShareText, shareHref, tourShareLink, type ShareNetwork } from '../lib/share';
import { SocialIcon } from './SocialLinks';

import './social.css';

const NETWORKS: { key: ShareNetwork; label: string }[] = [
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'viber', label: 'Viber' },
  { key: 'facebook', label: 'Facebook' },
  { key: 'email', label: 'Email' },
];

type Props = { tour: { id: number; name: string; startAt: string; club: { name: string } } };

export function ShareTour({ tour }: Props) {
  const origin = window.location.origin;
  const when = formatLong(tour.startAt);
  const base = { name: tour.name, club: tour.club.name, when };
  const plainLink = tourShareLink(origin, tour.id);
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const say = (msg: string) => {
    setFlash(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFlash(null), 2500);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plainLink);
      say('Link je kopiran.');
    } catch {
      say(plainLink);
    }
  };

  // Sistemski meni za dijeljenje (telefoni); prekid od strane korisnika nije greška
  const canNativeShare = typeof navigator.share === 'function';
  const nativeShare = async () => {
    try {
      await navigator.share({ title: tour.name, text: `${tour.name} (${tour.club.name}) · ${when}`, url: tourShareLink(origin, tour.id) });
    } catch {
      /* korisnik je zatvorio meni */
    }
  };

  return (
    <section className="side-card share-tour" aria-labelledby="share-tour-title">
      <h2 className="label-mono" id="share-tour-title">Podijeli turu</h2>
      <ul className="social-links">
        {NETWORKS.map((n, i) => {
          const link = tourShareLink(origin, tour.id, n.key);
          const href = shareHref(n.key, hikerShareText(base, link), link, `${tour.name} · ${when}`);
          if (!href) return null;
          const external = href.startsWith('https://');
          return (
            <li key={n.key} style={{ '--i': i } as CSSProperties}>
              <a className={`social-link sticker social-${n.key}`} href={href}
                {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                <span className="social-badge"><SocialIcon network={n.key} /></span>
                <span>{n.label}</span>
                {external && <span className="sr-only"> (otvara se u novoj kartici)</span>}
              </a>
            </li>
          );
        })}
        <li style={{ '--i': NETWORKS.length } as CSSProperties}>
          <button type="button" className="social-link sticker social-website" onClick={() => { void copy(); }}>
            <span className="social-badge"><SocialIcon network="website" /></span>
            <span>Kopiraj link</span>
          </button>
        </li>
        {canNativeShare && (
          <li style={{ '--i': NETWORKS.length + 1 } as CSSProperties}>
            <button type="button" className="social-link sticker" onClick={() => { void nativeShare(); }}>Više…</button>
          </li>
        )}
      </ul>
      <p className="share-flash" role="status" aria-live="polite">{flash}</p>
    </section>
  );
}
