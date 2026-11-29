// Grb društva: štit u punoj boji s crtežom (ikone bedževa ili lik iz avatara). Kodovi su isti kao
// u katalogu na serveru (app/profiles/avatars.py, CLUB); otključava se iskustvom društva.
import { AvatarArt } from './AvatarArt';
import { Glyph } from './BadgeArt';
import './avatars.css';

const EMBLEMS: Record<string, { bg: string; icon?: string; avatar?: string }> = {
  vrh: { bg: 'sky', icon: 'peak' },
  sator: { bg: 'mint', icon: 'tent' },
  kompas: { bg: 'peach', icon: 'compass' },
  dom: { bg: 'sun', icon: 'house' },
  zastava: { bg: 'coral', icon: 'flag' },
  orao: { bg: 'sky', avatar: 'orao' },
  jeti: { bg: 'lilac', avatar: 'frosti' },
  zlatni_vrh: { bg: 'gold', icon: 'peak' },
};

export const EMBLEM_CODES = Object.keys(EMBLEMS);

/** `label` daje naziv za čitač ekrana; bez njega je grb ukrasan (naziv društva je u tekstu pored). */
export function ClubEmblem({ code, size = 56, label, locked = false, className }: {
  code: string; size?: number; label?: string; locked?: boolean; className?: string;
}) {
  const e = EMBLEMS[code] ?? EMBLEMS.vrh!;
  return (
    <span className={`club-emblem${locked ? ' is-locked' : ''}${className ? ` ${className}` : ''}`} style={{ width: size, height: size }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <svg viewBox="0 0 64 64" width={size} height={size} focusable="false" aria-hidden="true">
        <path className={`emblem-shield emblem-${e.bg}`} d="M32 3 L57 11 V30 Q57 50 32 61 Q7 50 7 30 V11 Z" />
        <path className="emblem-inner" d="M32 8 L52 14.5 V30 Q52 46 32 56 Q12 46 12 30 V14.5 Z" />
        {code === 'zlatni_vrh' && <path className="emblem-star" d="M44 9 l1.6 3.4 3.7.4 -2.8 2.5 .8 3.6 -3.3-1.9 -3.3 1.9 .8-3.6 -2.8-2.5 3.7-.4 z" />}
      </svg>
      <span className="emblem-art">
        {e.avatar ? <AvatarArt code={e.avatar} size={Math.round(size * 0.56)} /> : <Glyph icon={e.icon ?? 'peak'} size={Math.round(size * 0.5)} />}
      </span>
    </span>
  );
}
