/** Faza B: linkovi za ručno dijeljenje ture. Ništa se ne šalje automatski; pregledač samo otvara mrežu. */
import { safeExternalHref } from './social';

export type ShareNetwork = 'facebook' | 'instagram' | 'whatsapp' | 'viber' | 'email';

const enc = encodeURIComponent;

/**
 * Link koji otvara dijeljenje na mreži s (izmijenjenim) tekstom. Instagram nema link za dijeljenje
 * (preuzmi sliku + kopiraj tekst), pa vraća null. Link ture mora biti https:// (inače null).
 */
export function shareHref(network: ShareNetwork, text: string, link: string, subject = ''): string | null {
  const safeLink = safeExternalHref(link);
  if (!safeLink) return null;
  switch (network) {
    case 'facebook':
      // Facebook uzima samo link (tekst admin zalijepi sam); pregled linka pravi Facebookov server
      return `https://www.facebook.com/sharer/sharer.php?u=${enc(safeLink)}`;
    case 'whatsapp':
      return `https://wa.me/?text=${enc(text)}`;
    case 'viber':
      return `viber://forward?text=${enc(text)}`;
    case 'email':
      return `mailto:?subject=${enc(subject)}&body=${enc(text)}`;
    default:
      return null;
  }
}

/** „Dodaj u kalendar“: iCalendar datoteka javne ture (server je pravi; samo GET, bez prijave). */
export const calendarHref = (tourId: number) => `/api/tours/${tourId}/calendar.ics`;

/** Broj znakova (kodne tačke, kao Pythonov len() na serveru): 📅 je jedan znak, a ne dvije UTF-16 jedinice. */
export const charCount = (text: string) => [...text].length;

/** Kratak tekst kad planinar dijeli javnu turu (bez admin šablona): naziv, društvo, polazak i link. */
export function hikerShareText(t: { name: string; club: string; when: string }, link: string): string {
  return `⛰️ ${t.name} (${t.club})\n📅 ${t.when}\n${link}`;
}

/** Link na javnu stranicu ture s oznakom izvora (samo za brojanje, bez praćenja). */
export function tourShareLink(origin: string, tourId: number, network?: ShareNetwork): string {
  return `${origin}/ture/${tourId}${network ? `?izvor=${network}` : ''}`;
}
