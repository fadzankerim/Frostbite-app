// Crtani avatari planinara (SVG iz koda, pune boje, obris --fun-ink, bez gradijenata i vanjskih slika).
// Kodovi su isti kao u katalogu na serveru (app/profiles/avatars.py); server odlučuje šta je
// otključano. Ukrasna slika: ime osobe ili avatara uvijek nosi tekst ili aria-label pored.
import { useId, type ReactNode } from 'react';

import './avatars.css';

const Eyes = ({ y = 34, dx = 6, r = 2.2 }: { y?: number; dx?: number; r?: number }) => (
  <g className="av-ink">
    <circle cx={32 - dx} cy={y} r={r} />
    <circle cx={32 + dx} cy={y} r={r} />
    <circle className="av-glint" cx={32 - dx + 0.8} cy={y - 0.8} r={r * 0.35} />
    <circle className="av-glint" cx={32 + dx + 0.8} cy={y - 0.8} r={r * 0.35} />
  </g>
);

const Smile = ({ y = 44, w = 4 }: { y?: number; w?: number }) => (
  <path className="av-line" d={`M${32 - w} ${y} Q32 ${y + 3.5} ${32 + w} ${y}`} />
);

function frosti(hat: 'cap' | 'ski' | 'crown', fur = 'av-frosti-fur', face = 'av-frosti-face'): ReactNode {
  return (
    <>
      <circle className={`${fur} av-stroke`} cx="32" cy="38" r="19" />
      <ellipse className={`${face} av-stroke`} cx="32" cy="41" rx="12" ry="10" />
      {hat === 'ski' ? (
        <>
          <path className="av-cap-ski av-stroke" d="M13 33 Q32 8 51 33 Z" />
          <rect className="av-ink" x="13" y="34" width="38" height="3" rx="1.5" />
          <ellipse className="av-goggle av-stroke" cx="26.5" cy="36" rx="5.5" ry="4.2" />
          <ellipse className="av-goggle av-stroke" cx="37.5" cy="36" rx="5.5" ry="4.2" />
          <circle className={`${fur} av-stroke`} cx="32" cy="11" r="4" />
        </>
      ) : hat === 'crown' ? (
        <>
          <path className="av-gold-dark av-stroke" d="M17 25 L21 11 L27 19 L32 8 L37 19 L43 11 L47 25 Z" />
          <circle className="av-gem" cx="32" cy="19" r="2.2" />
          <Eyes y={39} dx={5} r={2} />
        </>
      ) : (
        <>
          <path className="av-cap av-stroke" d="M14 30 Q32 6 50 30 Z" />
          <rect className={`${fur} av-stroke`} x="13" y="28" width="38" height="5" rx="2.5" />
          <circle className={`${fur} av-stroke`} cx="32" cy="10" r="4.5" />
          <Eyes y={39} dx={5} r={2} />
        </>
      )}
      <circle className="av-blush" cx="23" cy="45" r="2.4" />
      <circle className="av-blush" cx="41" cy="45" r="2.4" />
      <Smile y={46} w={3.5} />
    </>
  );
}

/** Crteži po kodu. Svaki koristi prostor 64×64 unutar kruga pozadine. */
const ART: Record<string, { bg: string; draw: () => ReactNode }> = {
  frosti: { bg: 'sky', draw: () => frosti('cap') },
  frosti_skijas: { bg: 'mint', draw: () => frosti('ski') },
  zlatni_frosti: { bg: 'lilac', draw: () => frosti('crown', 'av-gold', 'av-cream') },
  lisica: {
    bg: 'mint',
    draw: () => (
      <>
        <path className="av-fox av-stroke" d="M14 30 L12 10 L28 22 Z M50 30 L52 10 L36 22 Z" />
        <path className="av-ink" d="M15 24 L14 14 L22 21 Z M49 24 L50 14 L42 21 Z" />
        <path className="av-fox av-stroke" d="M11 30 Q32 14 53 30 Q49 46 32 55 Q15 46 11 30 Z" />
        <path className="av-cream" d="M14 33 Q24 36 32 44 Q40 36 50 33 Q46 46 32 53 Q18 46 14 33 Z" />
        <Eyes y={33} dx={8} />
        <ellipse className="av-ink" cx="32" cy="47" rx="3" ry="2.2" />
      </>
    ),
  },
  sova: {
    bg: 'lilac',
    draw: () => (
      <>
        <path className="av-owl av-stroke" d="M16 24 L13 10 L24 18 Z M48 24 L51 10 L40 18 Z" />
        <ellipse className="av-owl av-stroke" cx="32" cy="37" rx="19" ry="19" />
        <circle className="av-owl-light av-stroke" cx="24.5" cy="33" r="8" />
        <circle className="av-owl-light av-stroke" cx="39.5" cy="33" r="8" />
        <circle className="av-white" cx="24.5" cy="33" r="4.5" />
        <circle className="av-white" cx="39.5" cy="33" r="4.5" />
        <circle className="av-ink" cx="25" cy="33.5" r="2.6" />
        <circle className="av-ink" cx="39" cy="33.5" r="2.6" />
        <path className="av-beak av-stroke" d="M29 40 L35 40 L32 46 Z" />
        <path className="av-line" d="M24 50 Q26 48 28 50 M30 52 Q32 50 34 52 M36 50 Q38 48 40 50" />
      </>
    ),
  },
  jez: {
    bg: 'peach',
    draw: () => (
      <>
        <path className="av-hedgehog av-stroke"
          d="M10 42 L8 32 L15 31 L12 21 L20 22 L19 13 L27 17 L30 8 L35 16 L41 10 L42 19 L50 15 L48 24 L56 25 L51 33 L57 38 L52 44 Z" />
        <ellipse className="av-skin av-stroke" cx="32" cy="42" rx="14" ry="12" />
        <Eyes y={40} dx={5.5} r={2} />
        <ellipse className="av-ink" cx="32" cy="48" rx="2.6" ry="2" />
        <circle className="av-blush" cx="22.5" cy="45" r="2.2" />
        <circle className="av-blush" cx="41.5" cy="45" r="2.2" />
      </>
    ),
  },
  medvjed: {
    bg: 'sun',
    draw: () => (
      <>
        <circle className="av-bear av-stroke" cx="18" cy="21" r="7.5" />
        <circle className="av-bear av-stroke" cx="46" cy="21" r="7.5" />
        <circle className="av-bear-light" cx="18" cy="21" r="3.6" />
        <circle className="av-bear-light" cx="46" cy="21" r="3.6" />
        <circle className="av-bear av-stroke" cx="32" cy="37" r="19" />
        <ellipse className="av-bear-light av-stroke" cx="32" cy="44" rx="9" ry="7" />
        <ellipse className="av-ink" cx="32" cy="41" rx="3.6" ry="2.6" />
        <Eyes y={33} dx={7} />
        <path className="av-line" d="M32 43.5 V46 M29 47 Q32 49 35 47" />
      </>
    ),
  },
  vuk: {
    bg: 'sky',
    draw: () => (
      <>
        <path className="av-wolf av-stroke" d="M13 30 L14 8 L28 21 Z M51 30 L50 8 L36 21 Z" />
        <path className="av-wolf-light" d="M16 24 L16 14 L23 21 Z M48 24 L48 14 L41 21 Z" />
        <path className="av-wolf av-stroke" d="M10 32 Q32 12 54 32 L50 42 Q42 56 32 56 Q22 56 14 42 Z" />
        <path className="av-wolf-light" d="M20 40 Q32 34 44 40 Q42 53 32 54 Q22 53 20 40 Z" />
        <path className="av-ink" d="M20 30 L29 32 L20 34 Z M44 30 L35 32 L44 34 Z" />
        <ellipse className="av-ink" cx="32" cy="43" rx="4" ry="3" />
        <path className="av-line" d="M32 46 V49 M28 50 Q32 52 36 50" />
      </>
    ),
  },
  divokoza: {
    bg: 'mint',
    draw: () => (
      <>
        <path className="av-horn" d="M26 22 Q22 8 30 6 Q27 12 29 20 M38 22 Q42 8 34 6 Q37 12 35 20" />
        <ellipse className="av-chamois av-stroke" cx="15" cy="30" rx="7" ry="3.5" transform="rotate(-20 15 30)" />
        <ellipse className="av-chamois av-stroke" cx="49" cy="30" rx="7" ry="3.5" transform="rotate(20 49 30)" />
        <path className="av-chamois av-stroke" d="M19 28 Q32 16 45 28 Q46 44 38 54 Q32 58 26 54 Q18 44 19 28 Z" />
        <path className="av-chamois-dark" d="M22 28 L28 30 L27 46 L24 44 Z M42 28 L36 30 L37 46 L40 44 Z" />
        <path className="av-cream" d="M28 28 Q32 26 36 28 L36 46 Q32 48 28 46 Z" />
        <Eyes y={34} dx={7} r={1.9} />
        <ellipse className="av-ink" cx="32" cy="51" rx="3.2" ry="2.2" />
      </>
    ),
  },
  ris: {
    bg: 'peach',
    draw: () => (
      <>
        <path className="av-lynx av-stroke" d="M15 28 L16 10 L27 21 Z M49 28 L48 10 L37 21 Z" />
        <path className="av-tuft" d="M16 10 L15 3 M48 10 L49 3" />
        <path className="av-lynx av-stroke" d="M8 40 L14 36 L11 30 Q32 14 53 30 L50 36 L56 40 L49 44 Q42 56 32 56 Q22 56 15 44 Z" />
        <path className="av-cream" d="M22 42 Q32 36 42 42 Q40 53 32 54 Q24 53 22 42 Z" />
        <g className="av-spot">
          <circle cx="20" cy="33" r="1.4" /><circle cx="44" cy="33" r="1.4" />
          <circle cx="26" cy="25" r="1.3" /><circle cx="38" cy="25" r="1.3" /><circle cx="32" cy="23" r="1.3" />
        </g>
        <Eyes y={35} dx={7} />
        <path className="av-nose-pink av-stroke" d="M29.5 42 L34.5 42 L32 45 Z" />
        <path className="av-line" d="M32 45 V47 M29 48.5 Q32 50 35 48.5" />
      </>
    ),
  },
  orao: {
    bg: 'sky',
    draw: () => (
      <>
        <path className="av-eagle av-stroke" d="M12 46 Q10 26 24 16 Q34 10 44 16 Q54 24 52 40 L46 36 L48 46 L40 42 Q36 54 26 54 Q18 52 12 46 Z" />
        <path className="av-cream" d="M22 22 Q32 16 42 22 Q36 22 32 26 Q28 22 22 22 Z" />
        <path className="av-ink" d="M21 30 L31 31 L22 34 Z" />
        <circle className="av-beak" cx="26" cy="32" r="2.6" />
        <circle className="av-ink" cx="26.5" cy="32" r="1.4" />
        <path className="av-beak av-stroke" d="M34 31 Q48 30 50 38 Q50 44 45 46 Q46 40 41 39 L34 39 Z" />
      </>
    ),
  },
  snjezni_leopard: {
    bg: 'lilac',
    draw: () => (
      <>
        <circle className="av-snow av-stroke" cx="17" cy="21" r="6" />
        <circle className="av-snow av-stroke" cx="47" cy="21" r="6" />
        <circle className="av-spot" cx="17" cy="21" r="2.5" />
        <circle className="av-spot" cx="47" cy="21" r="2.5" />
        <circle className="av-snow av-stroke" cx="32" cy="38" r="19" />
        <g className="av-ring">
          <circle cx="21" cy="30" r="2.6" /><circle cx="43" cy="30" r="2.6" /><circle cx="32" cy="23" r="2.6" />
          <circle cx="18" cy="42" r="2.2" /><circle cx="46" cy="42" r="2.2" />
        </g>
        <ellipse className="av-white av-stroke" cx="32" cy="45" rx="8" ry="6" />
        <Eyes y={35} dx={7} />
        <path className="av-nose-pink av-stroke" d="M29.5 41 L34.5 41 L32 44 Z" />
        <path className="av-line" d="M32 44 V46 M29 47.5 Q32 49 35 47.5" />
      </>
    ),
  },
};

export const AVATAR_CODES = Object.keys(ART);

/** Avatar planinara. `label` daje ime za čitač ekrana; bez njega je slika ukrasna. */
export function AvatarArt({ code, size = 48, label, locked = false, className }: {
  code: string; size?: number; label?: string; locked?: boolean; className?: string;
}) {
  const art = ART[code] ?? ART.frosti!;
  const clip = `av${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg className={`avatar-art${locked ? ' is-locked' : ''}${className ? ` ${className}` : ''}`} viewBox="0 0 64 64"
      width={size} height={size} focusable="false" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <defs><clipPath id={clip}><circle cx="32" cy="32" r="30.5" /></clipPath></defs>
      <circle className={`av-bg av-bg-${art.bg}`} cx="32" cy="32" r="30.5" />
      <g clipPath={`url(#${clip})`}>{art.draw()}</g>
      <circle className="av-ring-outline" cx="32" cy="32" r="30.5" />
    </svg>
  );
}

/** Anonimni planinar (skriven profil): silueta bez lica. */
export function AnonAvatar({ size = 48, label }: { size?: number; label?: string }) {
  return (
    <svg className="avatar-art is-anon" viewBox="0 0 64 64" width={size} height={size} focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <circle className="av-bg av-bg-anon" cx="32" cy="32" r="30.5" />
      <circle className="av-anon" cx="32" cy="26" r="10" />
      <path className="av-anon" d="M14 54 Q16 38 32 38 Q48 38 50 54 Z" />
    </svg>
  );
}
