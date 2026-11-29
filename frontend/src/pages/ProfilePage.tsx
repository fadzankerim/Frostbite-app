// Moj profil: avatar, nivo i iskustvo, uloge i bedževi. Postavke (lični podaci, lozinka,
// obavještenja, privatnost, moji podaci) su na /postavke.
import { Link, Navigate, useLocation } from 'react-router';

import { displayName, useMe } from '../api/auth';
import { useHikerProfile } from '../api/people';
import { useMyAvatar } from '../api/profile';
import { AvatarArt } from '../components/AvatarArt';
import { MyBadgesSection } from '../components/Badges';
import { Notice } from '../components/forms';
import { HikerProfileBody } from './HikerProfilePage';
import { LevelBar } from '../components/LevelBar';
import { LEGACY_HASH } from './SettingsPages';
import './pages.css';
import './settings.css';

const ROLE_LABELS = { systemAdmin: 'Sistemski admin', clubAdmin: 'Admin društva', guide: 'Vodič' } as const;

export function ProfilePage() {
  const { data } = useMe();
  const { hash } = useLocation();
  const avatar = useMyAvatar();
  const hiker = data?.authenticated && !data.user.roles.systemAdmin;
  const mine = useHikerProfile(hiker ? data.user.id : null);
  if (hash && LEGACY_HASH[hash] && LEGACY_HASH[hash] !== '/profil') return <Navigate to={LEGACY_HASH[hash]} replace />;
  if (!data?.authenticated) return null;     // RequireAuth je već preusmjerio
  const { user } = data;
  const roles = (Object.keys(ROLE_LABELS) as (keyof typeof ROLE_LABELS)[]).filter((r) => user.roles[r]);

  return (
    <section className="container page">
      <div className="profile-hero">
        <Link to="/postavke/profil" className="profile-hero-avatar" aria-label="Promijeni avatar">
          <AvatarArt code={avatar.data?.avatar ?? user.avatar} size={112} className="avatar-pop" />
          <span className="profile-hero-edit label-mono" aria-hidden="true">Promijeni</span>
        </Link>
        <div className="profile-hero-main">
          <span className="label-mono">Profil · ID {String(user.id).padStart(5, '0')}</span>
          <h1 className="page-title">{displayName(user)}</h1>
          <div className="chips">
            {!user.roles.systemAdmin && <span className="chip chip-fun">Planinar</span>}
            {roles.map((r) => <span key={r} className="chip chip-accent">{ROLE_LABELS[r]}</span>)}
          </div>
          {avatar.data && <LevelBar {...avatar.data.level} />}
          {avatar.isError && <Notice kind="error">Nivo nije moguće učitati.</Notice>}
        </div>
        <div className="profile-hero-actions">
          <Link className="btn btn-ghost btn-sm" to="/postavke">Postavke</Link>
          {hiker && <Link className="btn btn-ghost btn-sm" to={`/planinari/${user.id}`}>Kako me drugi vide</Link>}
        </div>
      </div>
      {mine.data && <HikerProfileBody p={mine.data} showBadges={false} />}
      <MyBadgesSection />
    </section>
  );
}
