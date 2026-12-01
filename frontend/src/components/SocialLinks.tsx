import type { CSSProperties, ReactNode } from 'react';

import { safeExternalHref, SOCIAL_NETWORKS, type SocialLinks as Links, type SocialNetwork } from '../lib/social';

import './social.css';

/** Pojednostavljene crtane ikonice (vlastiti crtež, ne logotipi mreža), boja iz tokena preko CSS-a. */
type IconName = SocialNetwork | 'email' | 'strava';

const ICONS: Record<IconName, ReactNode> = {
  facebook: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M15 7.5h-1.6A2.4 2.4 0 0 0 11 9.9V20.5M9 12.5h5.5" />
    </>
  ),
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="3.8" />
      <circle cx="17" cy="7" r="0.6" />
    </>
  ),
  whatsapp: (
    <>
      <path d="M4.5 19.5l1.2-3.6A8 8 0 1 1 8.4 18.6z" />
      <path d="M9.3 9.2c.3 2.6 2.1 4.6 4.8 5.4l1-1.1-1.5-.9-.7.7c-1-.5-1.9-1.4-2.3-2.4l.7-.7-.8-1.6z" />
    </>
  ),
  viber: (
    <>
      <path d="M12 3.5c-4.8 0-8 2.6-8 7.3 0 2.8 1.1 4.7 3.2 5.8v3.9l3-2.6c.6.1 1.2.1 1.8.1 4.8 0 8-2.6 8-7.2s-3.2-7.3-8-7.3z" />
      <path d="M12.5 7.5a3.5 3.5 0 0 1 3 3M12.5 9.5a1.4 1.4 0 0 1 1 1" />
    </>
  ),
  strava: (
    <>
      <path d="M10.5 3.5l-5 10h3.2l1.8-3.6 1.8 3.6h3.2z" />
      <path d="M14.2 13.5l-1.6 3.2 3.2 3.8 3.2-7" />
    </>
  ),
  email: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <path d="M4.5 7l7.5 6 7.5-6" />
    </>
  ),
  website: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.4 3.4 5.2 3.4 8.5s-1 6.1-3.4 8.5M12 3.5C9.6 5.9 8.6 8.7 8.6 12s1 6.1 3.4 8.5" />
    </>
  ),
};

export function SocialIcon({ network }: { network: IconName }) {
  return (
    <svg className="social-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{ICONS[network]}</svg>
  );
}

/** Ikonice mreža na javnom profilu društva. Otvara se u novoj kartici, bez Referer-a i window.opener-a. */
export function SocialLinks({ links, clubName }: { links: Links; clubName: string }) {
  const items = SOCIAL_NETWORKS.flatMap((n) => {
    const href = safeExternalHref(links[n.key]);
    return href ? [{ ...n, href }] : [];
  });
  if (items.length === 0) return null;
  return (
    <ul className="social-links" aria-label={`${clubName} na mrežama`}>
      {items.map((n, i) => (
        <li key={n.key} style={{ '--i': i } as CSSProperties}>
          <a className={`social-link sticker social-${n.key}`} href={n.href} target="_blank" rel="noopener noreferrer">
            <span className="social-badge"><SocialIcon network={n.key} /></span>
            <span>{n.label}</span>
            <span className="sr-only"> (otvara se u novoj kartici)</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
