// Suučesnici na turi i profili. Ko šta smije vidjeti odlučuje server (app/profiles/people.py):
// spisak vide planinari prijavljeni na istu turu i vodič ture; profil vide svi prijavljeni (vodič
// uvijek), a skriven profil je anoniman.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { BadgeRole } from './badges';
import { api } from './client';
import type { Level } from './profile';
import type { ProfileNetwork } from '../lib/social';

import type { DifficultyCode, LatLng, TourSummary } from './public';

/** Osoba za prikaz (server: people.person). id je null kad gledalac ne smije otvoriti profil. */
export type Person = { id: number | null; name: string; avatar: string };

export type Participant = { id: number | null; name: string; avatar: string | null; me: boolean; hidden: boolean };
export type TourParticipants = { count: number; waitlist: number; participants: Participant[] };

export type HikerProfile = {
  id: number; name: string; avatar: string; me: boolean; hidden: boolean; memberSince: number; level: Level;
  stats: { tours: number; km: number; elevation: number; regions: number };
  regions: { name: string; count: number }[];
  badges: { code: string; name: string; description: string; icon: string; tier: number; role: BadgeRole }[];
  history: { id: number; name: string; region: string; month: string; difficulty: { code: DifficultyCode; label: string }; start: LatLng | null }[];
  about: ProfileAbout;
  clubs: { id: number; name: string; avatar: string; roles: ('Vodič' | 'Admin' | 'Član')[] }[];
  yearly: { year: number; months: { month: number; tours: number; km: number; elevation: number }[] };
  peaks: { tourId: number; name: string; region: string; maxM: number; month: string }[];
  recent: { kind: 'tour' | 'badge'; id: number | string; label: string; month: string }[];
  together: { id: number; name: string; month: string }[];
  /** samo za vodiče (društvo ili samostalni, P36), inače null */
  guide: GuideSection | null;
};

export type GuideReview = {
  id: number; rating: number; comment: string; month: string; tour: { id: number; name: string };
  author: { id: number | null; name: string; avatar: string | null }; reported: boolean;
};
export type GuideSection = {
  solo: boolean; verified: boolean; licenseIssuer: string; experienceYears: number | null; regions: string; about: string;
  clubs: { id: number; name: string }[]; led: number;
  rating: { average: number | null; count: number; min: number };
  upcoming: TourSummary[]; reviews: GuideReview[]; canReport: boolean;
};

/** „O meni“ (P32). showClubs dobija samo vlasnik profila. */
export type ProfileAbout = { bio: string; city: string; social: Partial<Record<ProfileNetwork, string>>; showClubs?: boolean };

export function useTourParticipants(tourId: number, enabled = true) {
  return useQuery({
    queryKey: ['tours', 'participants', tourId],
    queryFn: () => api.get<TourParticipants>(`/api/tours/${tourId}/participants/`),
    enabled,
    retry: false,
  });
}

export function useHikerProfile(id: number | null) {
  return useQuery({
    queryKey: ['hikers', id],
    queryFn: () => api.get<HikerProfile>(`/api/hikers/${id}/`),
    enabled: id !== null,
    retry: false,
  });
}

const PRIVACY_KEY = ['me', 'privacy'] as const;

export function usePrivacy() {
  return useQuery({ queryKey: PRIVACY_KEY, queryFn: () => api.get<{ profilePublic: boolean; locked: boolean }>('/api/me/privacy/') });
}

export function useSetPrivacy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (profilePublic: boolean) => api.put<{ profilePublic: boolean; locked: boolean; detail: string }>('/api/me/privacy/', { profilePublic }),
    onSuccess: (d) => Promise.all([
      qc.setQueryData(PRIVACY_KEY, { profilePublic: d.profilePublic, locked: d.locked }),
      qc.invalidateQueries({ queryKey: ['tours', 'participants'] }),
      qc.invalidateQueries({ queryKey: ['hikers'] }),
    ]),
  });
}

const ABOUT_KEY = ['me', 'about'] as const;

export const useMyAbout = () => useQuery({ queryKey: ABOUT_KEY, queryFn: () => api.get<ProfileAbout>('/api/me/about/') });

export function useSaveAbout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: ProfileAbout) => api.put<ProfileAbout & { detail: string }>('/api/me/about/', d),
    onSuccess: (d) => Promise.all([
      qc.setQueryData(ABOUT_KEY, { bio: d.bio, city: d.city, social: d.social, showClubs: d.showClubs }),
      qc.invalidateQueries({ queryKey: ['hikers'] }),
    ]),
  });
}

export function useReportReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post<{ detail: string }>(`/api/me/reviews/${id}/report/`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hikers'] }),
  });
}
