// Suučesnici na turi i profili planinara. Ko šta smije vidjeti odlučuje server (app/profiles/people.py):
// spisak i profile vide samo planinari prijavljeni na istu turu i vodič ture; skriven profil je anoniman.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { BadgeRole } from './badges';
import { api } from './client';
import type { Level } from './profile';
import type { DifficultyCode, LatLng } from './public';

export type Participant = { id: number | null; name: string; avatar: string | null; me: boolean; hidden: boolean };
export type TourParticipants = { count: number; waitlist: number; participants: Participant[] };

export type HikerProfile = {
  id: number; name: string; avatar: string; me: boolean; hidden: boolean; memberSince: number; level: Level;
  stats: { tours: number; km: number; elevation: number; regions: number };
  regions: { name: string; count: number }[];
  badges: { code: string; name: string; description: string; icon: string; tier: number; role: BadgeRole }[];
  history: { id: number; name: string; region: string; month: string; difficulty: { code: DifficultyCode; label: string }; start: LatLng | null }[];
};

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
  return useQuery({ queryKey: PRIVACY_KEY, queryFn: () => api.get<{ profilePublic: boolean }>('/api/me/privacy/') });
}

export function useSetPrivacy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (profilePublic: boolean) => api.put<{ profilePublic: boolean; detail: string }>('/api/me/privacy/', { profilePublic }),
    onSuccess: (d) => Promise.all([
      qc.setQueryData(PRIVACY_KEY, { profilePublic: d.profilePublic }),
      qc.invalidateQueries({ queryKey: ['tours', 'participants'] }),
      qc.invalidateQueries({ queryKey: ['hikers'] }),
    ]),
  });
}
