// Dijeljenje prevoza (P29). Ko šta vidi i smije odlučuje server (app/rides/services.py): oglase
// vide samo učesnici i vodič ture, poruke samo autor oglasa i prihvaćeni.
import type { Person } from './people';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client';

export type RideKind = 'NUDIM' | 'TREBAM';
export type JoinStatus = 'CEKA' | 'PRIHVACENO' | 'ODBIJENO';
export type RideMessage = { id: number; author: string; authorUser: Person; mine: boolean; text: string; at: string };
export type Ride = {
  id: number; kind: RideKind; kindLabel: string; owner: string; ownerUser: Person; mine: boolean; fromPlace: string; note: string;
  seats: number; taken: number; departAt: string | null;
  myJoin: { id: number; status: JoinStatus; label: string } | null;
  /** samo autor oglasa: ko se javio */
  joins?: { id: number; name: string; user: Person; status: JoinStatus; label: string }[];
  /** samo autor i prihvaćeni: ko je u dogovoru i poruke */
  people?: string[];
  members?: Person[];
  messages?: RideMessage[];
};
export type RidesPage = { tour: { id: number; name: string; startAt: string }; canPost: boolean; rides: Ride[] };
export type RideInput = { kind: RideKind; seats: number; fromPlace: string; departAt: string; note: string };

const key = (tourId: number) => ['rides', tourId] as const;
const base = (tourId: number) => `/api/tours/${tourId}/rides`;

export function useRides(tourId: number | null) {
  return useQuery({
    queryKey: key(tourId ?? 0),
    queryFn: () => api.get<RidesPage>(`${base(tourId ?? 0)}/`),
    enabled: tourId !== null,
    retry: false,
  });
}

function useRideMutation<V>(tourId: number, fn: (v: V) => Promise<{ detail: string }>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    meta: { skipBadgeRefresh: true },
    onSettled: () => qc.invalidateQueries({ queryKey: key(tourId) }),
  });
}

export const useCreateRide = (tourId: number) =>
  useRideMutation(tourId, (d: RideInput) => api.post<{ detail: string }>(`${base(tourId)}/`, d));
export const useRemoveRide = (tourId: number) =>
  useRideMutation(tourId, (rideId: number) => api.delete<{ detail: string }>(`${base(tourId)}/${rideId}/`));
export const useJoinRide = (tourId: number) =>
  useRideMutation(tourId, (rideId: number) => api.post<{ detail: string }>(`${base(tourId)}/${rideId}/join/`));
export const useWithdrawRide = (tourId: number) =>
  useRideMutation(tourId, (rideId: number) => api.delete<{ detail: string }>(`${base(tourId)}/${rideId}/join/`));
export const useDecideRide = (tourId: number) =>
  useRideMutation(tourId, ({ rideId, joinId, accept }: { rideId: number; joinId: number; accept: boolean }) =>
    api.post<{ detail: string }>(`${base(tourId)}/${rideId}/joins/${joinId}/decide/`, { accept }));
export const useRideMessage = (tourId: number) =>
  useRideMutation(tourId, ({ rideId, text }: { rideId: number; text: string }) =>
    api.post<{ detail: string }>(`${base(tourId)}/${rideId}/messages/`, { text }));
