// Profil planinara: iskustvo, nivo i avatar. Šta je otključano odlučuje server (app/profiles/).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ME_KEY, useMe } from './auth';
import { api } from './client';

export type Level = { level: number; name: string; xp: number; floor: number; next: number | null };
export type AvatarItem = { code: string; name: string; level: number; unlocked: boolean };
export type MyAvatar = { avatar: string; level: Level; catalog: AvatarItem[] };

const AVATAR_KEY = ['me', 'avatar'] as const;

export function useMyAvatar() {
  return useQuery({ queryKey: AVATAR_KEY, queryFn: () => api.get<MyAvatar>('/api/me/avatar/') });
}

export function useSetAvatar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (avatar: string) => api.put<MyAvatar & { detail: string }>('/api/me/avatar/', { avatar }),
    onSuccess: (d) => Promise.all([
      qc.setQueryData(AVATAR_KEY, d),
      qc.invalidateQueries({ queryKey: ME_KEY }),        // avatar u zaglavlju
    ]),
  });
}

/** Udio puta do sljedećeg nivoa (0-1); na zadnjem nivou 1. */
export function levelProgress(l: Level): number {
  if (l.next === null) return 1;
  return Math.min(1, Math.max(0, (l.xp - l.floor) / (l.next - l.floor)));
}

/** „Prikladno za mene“ (P26): oznaka za javne ture iz vlastitog potvrđenog iskustva. */
export type TourFit = { fit: 'ZONA' | 'IZAZOV'; reasons: string[] };
export type TourFitMap = {
  experience: null | { tours: number; difficulty: string; gainM: number; lengthKm: number; durationH: number };
  tours: Record<string, TourFit>;
};

/** Jedan zahtjev za sve javne ture; kartice ga dijele kroz keš. Samo za prijavljenog planinara
 *  (sistemski admin se ne prijavljuje na ture); anonimni posjetilac ne šalje ništa. */
export function useTourFit() {
  const { data: me } = useMe();
  const enabled = !!me?.authenticated && !me.user.roles.systemAdmin;
  return useQuery({
    queryKey: ['me', 'tour-fit'],
    queryFn: () => api.get<TourFitMap>('/api/me/tour-fit/'),
    enabled,
    staleTime: 5 * 60_000,
  });
}
