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
