import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { clearOffline, claimOffline } from '../lib/offline';
import { api, setCsrfToken } from './client';

export type Roles = { systemAdmin: boolean; clubAdmin: boolean; guide: boolean; organizer: boolean };
export type User = {
  id: number; email: string; firstName: string; lastName: string; avatar: string; roles: Roles;
  /** false: nalog je registrovan Googleom i još nema lozinku */
  hasPassword: boolean;
  /** email povezanog Google naloga ili null */
  googleEmail: string | null;
  /** false: novi korisnik još nije prošao onboarding „Prvi uspon“ (/dobrodosli) */
  onboardingDone: boolean;
};
/** googleLogin: server ima podešenu prijavu Googleom (inače se dugme ne prikazuje) */
export type Me = ({ authenticated: true; user: User } | { authenticated: false; user: null }) & {
  googleLogin?: boolean;
  /** koliko sekundi neaktivnosti sesija traje (2 h zadano, 14 dana uz „Zapamti me“); samo uz prijavu */
  sessionSeconds?: number;
};

export type LoginInput = { email: string; password: string; remember: boolean };
export type RegisterInput = {
  email: string; firstName: string; lastName: string; phone: string; password: string; passwordConfirm: string;
};

export const ME_KEY = ['auth', 'me'] as const;
export const ANONYMOUS: Me = { authenticated: false, user: null };

/** Adresa za početak prijave Googleom. Obična navigacija (ne fetch): server preusmjerava na Google,
 *  a Google nazad na /api/auth/google/callback/. ?next= prolazi kroz safeNext i na serveru. */
export function googleStartUrl(next: string, remember = false): string {
  const q = new URLSearchParams({ ...(next ? { next } : {}), ...(remember ? { zapamti: '1' } : {}) });
  return q.size ? `/api/auth/google/start/?${q}` : '/api/auth/google/start/';
}

/** Poruke za ?greska= nakon povratka s Googlea (kod je iz fiksnog skupa; tekst nikad iz URL-a). */
export const GOOGLE_ERRORS: Record<string, string> = {
  nedostupno: 'Prijava Googleom trenutno nije dostupna.',
  otkazano: 'Prijava Googleom je otkazana.',
  neuspjelo: 'Prijava Googleom nije uspjela. Pokušajte ponovo.',
  postoji: 'Nalog s ovim emailom već postoji. Prijavite se emailom i lozinkom, pa povežite Google u Postavkama (Lozinka i sigurnost).',
  nedozvoljeno: 'Ovaj nalog se ne može prijaviti Googleom.',
  nepotvrden: 'Email na Google nalogu nije potvrđen.',
  zauzet: 'Ovaj Google nalog je već povezan s drugim Frostbite nalogom.',
  'vec-povezan': 'Google nalog je već povezan.',
};

export function googleError(code: string | null): string | null {
  return code && Object.hasOwn(GOOGLE_ERRORS, code) ? (GOOGLE_ERRORS[code] ?? null) : null;
}

/** Nakon promjene veze s Googleom ili lozinke: "me" dobija nove podatke s servera. */
function setMeUser(qc: QueryClient, res: Me) {
  const me = { authenticated: res.authenticated, user: res.user } as Me;
  qc.setQueryData<Me>(ME_KEY, (old) => ({
    ...me, googleLogin: res.googleLogin ?? old?.googleLogin ?? false,
    ...(me.authenticated && old?.sessionSeconds ? { sessionSeconds: res.sessionSeconds ?? old.sessionSeconds } : {}),
  }));
}

/** Povezivanje Googlea: lozinka -> server vraća adresu Googlea, pregledač ide tamo. */
export function useGoogleLink() {
  return useMutation({
    mutationFn: (password: string) => api.post<{ url: string }>('/api/me/google/link/', { password }),
    onSuccess: ({ url }) => {
      if (url.startsWith('https://accounts.google.com/')) window.location.assign(url);
    },
  });
}

export function useGoogleUnlink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => api.post<Me & { detail: string }>('/api/me/google/unlink/', { password }),
    onSuccess: (res) => setMeUser(qc, res),
  });
}

export type PasswordSetInput = { code: string; password: string; passwordConfirm: string };

/** Lozinka za nalog registrovan Googleom: prazan unos šalje kod na email, zatim kod + lozinka. */
export function useSetPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PasswordSetInput | null) =>
      api.post<Partial<Me> & { detail: string }>('/api/me/password/set/', input ?? {}),
    onSuccess: (res) => {
      if (res.authenticated) setMeUser(qc, res as Me);
    },
  });
}

/** Promjena sesije (prijava, odjava, istek): brišu se SVI podaci prethodne sesije, a "me" se
 *  postavlja na novo stanje. "me" se ne briše nego zamjenjuje, da komponente koje ga prate
 *  odmah vide promjenu. */
export function resetSession(qc: QueryClient, me: Me): void {
  qc.cancelQueries();
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] });
  // odjava (ANONYMOUS) ne zna da li server nudi Google; zadržava se zadnja poznata vrijednost
  qc.setQueryData<Me>(ME_KEY, (old) => ({ ...me, googleLogin: me.googleLogin ?? old?.googleLogin ?? false }));
}

/** Ko je prijavljen. Uloge služe samo za prikaz - server provjerava prava za svaki zahtjev. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: () => api.get<Me>('/api/auth/me/'),
    staleTime: Infinity,          // osvježava se eksplicitno (prijava, odjava, istek sesije)
    refetchOnWindowFocus: false,  // provjera ne smije sama produžavati sesiju
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => api.post<Me & { csrfToken: string }>('/api/auth/login/', input),
    onSuccess: ({ csrfToken, ...me }) => {
      setCsrfToken(csrfToken);    // server je promijenio token pri prijavi
      resetSession(qc, me);       // ništa iz prethodne (anonimne ili tuđe) sesije
      if (me.authenticated) void claimOffline(me.user.id);   // ture za teren drugog naloga se brišu (P28)
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<null>('/api/auth/logout/'),
    onSettled: () => {
      setCsrfToken(null);
      resetSession(qc, ANONYMOUS);
      void clearOffline();          // sačuvane ture za teren pripadaju nalogu koji se odjavio (P28)
    },
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (input: RegisterInput) => api.post<{ detail: string }>('/api/auth/register/', input),
  });
}

export function displayName(user: User): string {
  return `${user.firstName} ${user.lastName}`.trim() || user.email;
}

/** Obnavljanje lozinke, korak 1: kod na email (isti odgovor bez obzira da li nalog postoji). */
export function usePasswordResetRequest() {
  return useMutation({
    mutationFn: (email: string) => api.post<{ detail: string }>('/api/auth/password-reset/', { email }),
  });
}

export type PasswordResetInput = { email: string; code: string; password: string; passwordConfirm: string };

/** Obnavljanje lozinke, korak 2: kod i nova lozinka. Nakon toga se korisnik prijavljuje. */
export function usePasswordResetConfirm() {
  return useMutation({
    mutationFn: (input: PasswordResetInput) => api.post<{ detail: string }>('/api/auth/password-reset/confirm/', input),
  });
}

/** Kraj onboardinga: server bilježi da je uspon završen (podatke koraka čuvaju postojeći endpointi). */
export function useFinishOnboarding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<Me>('/api/me/onboarding/'),
    onSuccess: (res) => setMeUser(qc, res),
  });
}
