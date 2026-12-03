// Radnje planinara: prijave na ture, odabir, članstva, profil i lozinka.
// Prava provjerava server (IsHiker / prijava); ovdje su samo pozivi i osvježavanje keša.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CalendarLinks } from '../lib/share';
import { api } from './client';
import type { DifficultyCode, TourSummary } from './public';

export type RegStatus = 'PRIJAVLJEN' | 'NA_LISTI_CEKANJA' | 'ODJAVLJEN';
export type Registration = {
  id: number;
  status: RegStatus;
  label: string;
  attendance: string | null;
  canCancel?: boolean;
  /** ocjena ture nakon povratka (samo u historiji, samo za prisutne); null = nije moguća */
  feedback?: FeedbackState | null;
  /** QR kod za prisustvo (sedmicu prije polaska do kraja ture, samo prijavljeni) */
  checkin?: { token: string; present: boolean };
  /** samostalni vodič je evidentirao uplatu (P35) */
  paid?: boolean;
  tour: {
    id: number; name: string; startAt: string; club: { id: number | null; name: string }; solo?: boolean;
    difficulty: { code: DifficultyCode; label: string }; cancelled: boolean; public: boolean;
    /** „Dodaj u kalendar“ (samo javna tura) */
    calendar: CalendarLinks | null;
  };
};
/** Težina po osjećaju učesnika u odnosu na navedenu (P24); pitanje nije obavezno. */
export type PerceivedDifficulty = 'LAKSA' | 'TACNA' | 'TEZA';
export type FeedbackState = {
  canRate: boolean; until: string; rating: number | null; comment: string; perceivedDifficulty: PerceivedDifficulty | null;
  /** komentar je javan na profilu vodiča (P36) */
  public: boolean;
};
export type FeedbackInput = { registrationId: number; rating: number; comment: string; perceivedDifficulty: PerceivedDifficulty | null; public: boolean };
export type Selection = { max: number; ids: number[]; tours: TourSummary[] };
export type ConfirmResult = { tourId: number; name: string; ok: boolean; status?: RegStatus; label?: string; detail?: string };
export type Membership = {
  id: number; status: string; label: string; validUntil: string | null; expired: boolean; createdAt: string;
  club: { id: number; name: string; city: string; public: boolean };
};
export type Profile = {
  email: string; firstName: string; lastName: string; phone: string;
  emergencyContactName: string; emergencyContactPhone: string; healthNotes: string;
  /** izričita saglasnost za zdravstvene napomene (bez nje server ne čuva napomene) */
  healthConsent: boolean; healthConsentAt: string | null;
};
export type PasswordInput = { oldPassword: string; newPassword: string; newPasswordConfirm: string };

const KEYS = {
  registrations: ['me', 'registrations'] as const,
  memberships: ['me', 'memberships'] as const,
  profile: ['me', 'profile'] as const,
  selection: ['selection'] as const,
};

// --- prijave na ture ------------------------------------------------------------
export function useRegisterTour(tourId: number) {
  const qc = useQueryClient();
  return useMutation({
    // source: ?izvor= iz linka (samo za zbirnu analitiku društva; server prihvata samo poznate vrijednosti)
    mutationFn: (source?: string) => api.post<{ id: number; status: RegStatus; label: string }>(`/api/tours/${tourId}/register/`, source ? { source } : {}),
    onSettled: () => Promise.all([
      qc.invalidateQueries({ queryKey: ['tours'] }),
      qc.invalidateQueries({ queryKey: KEYS.registrations }),
    ]),
  });
}

export function useMyRegistrations() {
  return useQuery({
    queryKey: KEYS.registrations,
    queryFn: () => api.get<{ upcoming: Registration[]; history: Registration[] }>('/api/me/registrations/'),
  });
}

export function useCancelRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (registrationId: number) => api.post<{ detail: string }>(`/api/me/registrations/${registrationId}/cancel/`),
    onSettled: () => Promise.all([
      qc.invalidateQueries({ queryKey: KEYS.registrations }),
      qc.invalidateQueries({ queryKey: ['tours'] }),
    ]),
  });
}

/** Ocjena ture 1-5 (samo prisutni, do 30 dana od polaska). Domaćin je vidi bez imena; komentar je javan samo uz pristanak. */
export function useSaveFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ registrationId, rating, comment, perceivedDifficulty, public: isPublic }: FeedbackInput) =>
      api.post<{ rating: number; comment: string; public: boolean; detail: string }>(`/api/me/registrations/${registrationId}/feedback/`,
        { rating, comment, perceivedDifficulty, public: isPublic }),
    onSettled: () => qc.invalidateQueries({ queryKey: KEYS.registrations }),
  });
}

// --- odabir više tura ------------------------------------------------------------
export function useSelection() {
  return useQuery({ queryKey: KEYS.selection, queryFn: () => api.get<Selection>('/api/selection/') });
}

function useSelectionMutation<V>(fn: (v: V) => Promise<Selection>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (sel) => {
      qc.setQueryData(KEYS.selection, sel);
      return qc.invalidateQueries({ queryKey: ['tours', 'detail'] });
    },
  });
}

export const useSelectionAdd = () => useSelectionMutation((tourId: number) => api.post<Selection>('/api/selection/', { tourId }));
export const useSelectionRemove = () => useSelectionMutation((tourId: number) => api.delete<Selection>(`/api/selection/${tourId}/`));

export function useSelectionConfirm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ results: ConfirmResult[] }>('/api/selection/confirm/').then((r) => r.results),
    onSettled: () => Promise.all([
      qc.invalidateQueries({ queryKey: KEYS.selection }),
      qc.invalidateQueries({ queryKey: KEYS.registrations }),
      qc.invalidateQueries({ queryKey: ['tours'] }),
    ]),
  });
}

// --- članstva ------------------------------------------------------------------------
export function useMyMemberships() {
  return useQuery({
    queryKey: KEYS.memberships,
    queryFn: () => api.get<{ results: Membership[] }>('/api/me/memberships/').then((r) => r.results),
  });
}

export function useRequestMembership(clubId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ detail: string }>(`/api/clubs/${clubId}/membership/`),
    onSettled: () => Promise.all([
      qc.invalidateQueries({ queryKey: ['clubs', 'detail', clubId] }),
      qc.invalidateQueries({ queryKey: KEYS.memberships }),
    ]),
  });
}

// --- profil i lozinka -------------------------------------------------------------
export function useProfile() {
  return useQuery({ queryKey: KEYS.profile, queryFn: () => api.get<Profile>('/api/me/profile/') });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: Omit<Profile, 'email' | 'healthConsentAt'>) => api.put<Profile & { detail: string }>('/api/me/profile/', p),
    onSuccess: (p) => Promise.all([
      qc.setQueryData(KEYS.profile, p),
      qc.invalidateQueries({ queryKey: ['auth', 'me'] }),    // ime u zaglavlju
    ]),
  });
}

export function useChangePassword() {
  return useMutation({ mutationFn: (p: PasswordInput) => api.post<{ detail: string }>('/api/me/password/', p) });
}

// --- zahtjev za registraciju društva (F09) ----------------------------------------------
export type ClubRequestInput = { name: string; city: string; description: string; email: string; phone: string };

export function useClubRequestStatus() {
  return useQuery({ queryKey: ['me', 'club-request'], queryFn: () => api.get<{ canRequest: boolean }>('/api/clubs/request/') });
}

export function useRequestClub() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: ClubRequestInput) => api.post<{ id: number; detail: string }>('/api/clubs/request/', d),
    onSettled: () => qc.invalidateQueries({ queryKey: ['me', 'club-request'] }),
  });
}

// --- moji podaci: izvoz i brisanje naloga ----------------------------------------------
/** Izvoz svih vlastitih podataka (JSON). Traži lozinku jer sadrži zdravstvene napomene. */
export function useExportData() {
  return useMutation({ mutationFn: (password: string) => api.post<Record<string, unknown>>('/api/me/export/', { password }) });
}

/** Šta još sprečava brisanje naloga (npr. admin društva, vodič predstojeće ture). */
export function useDeleteBlockers() {
  return useQuery({ queryKey: ['me', 'delete-blockers'], queryFn: () => api.get<{ blockers: string[] }>('/api/me/delete/') });
}

/** Nepovratno brisanje (anonimizacija) naloga. Server odjavljuje korisnika; zatim se stranica
 *  potpuno ponovo učita, pa iz memorije nestaje sve iz prethodne sesije (CSRF token, keš). */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: (password: string) => api.post<{ detail: string }>('/api/me/delete/', { password, confirm: true }),
    onSuccess: () => window.location.replace('/prijava?obrisan=1'),
  });
}
