/** Linkovi društva na mrežama (faza A). Server provjerava https:// i domen; ovdje je samo druga linija odbrane. */

export type SocialNetwork = 'facebook' | 'instagram' | 'whatsapp' | 'viber' | 'website';
export type SocialLinks = Partial<Record<SocialNetwork, string>>;

export const SOCIAL_NETWORKS: readonly { key: SocialNetwork; label: string; placeholder: string }[] = [
  { key: 'facebook', label: 'Facebook', placeholder: 'https://www.facebook.com/...' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://www.instagram.com/...' },
  { key: 'whatsapp', label: 'WhatsApp kanal', placeholder: 'https://whatsapp.com/channel/...' },
  { key: 'viber', label: 'Viber zajednica', placeholder: 'https://invite.viber.com/?g2=...' },
  { key: 'website', label: 'Web stranica', placeholder: 'https://...' },
];

/** Vraća adresu samo ako je ispravan https:// URL bez korisnika i lozinke; inače null (link se ne prikazuje). */
/** Mreže na profilu korisnika (P32): server prihvata samo ove ključeve (profiles/about.py). */
export type ProfileNetwork = 'instagram' | 'facebook' | 'strava' | 'website';
export const PROFILE_NETWORKS: readonly { key: ProfileNetwork; label: string; placeholder: string }[] = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://www.instagram.com/...' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://www.facebook.com/...' },
  { key: 'strava', label: 'Strava', placeholder: 'https://www.strava.com/athletes/...' },
  { key: 'website', label: 'Web stranica', placeholder: 'https://...' },
];

export function safeExternalHref(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 200 || !value.startsWith('https://')) return null;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) return null;
    return u.href;
  } catch {
    return null;
  }
}
