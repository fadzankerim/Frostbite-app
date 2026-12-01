// Samostalni vodič (P33): zahtjev, status i izmjena vlastitih podataka; odluke sistemskog admina.
// Prava provjerava server (app/organizers/).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client';
import type { Person } from './people';

type Coded<T extends string = string> = { code: T; label: string };
export type OrganizerStatus = 'ZAHTJEV' | 'ODOBREN' | 'ODBIJEN' | 'SUSPENDOVAN';
export type OrganizerProfile = {
  status: Coded<OrganizerStatus>; licenseNumber: string; licenseIssuer: string; experienceYears: number;
  regions: string; aboutGuiding: string; paymentInfo: string; reason: string; createdAt: string; decidedAt: string | null;
};
export type OrganizerInput = Pick<OrganizerProfile, 'licenseNumber' | 'licenseIssuer' | 'regions' | 'aboutGuiding' | 'paymentInfo'>
  & { experienceYears: number | '' };
export type OrganizerAction = 'approve' | 'reject' | 'suspend' | 'reinstate';
export type OrganizerRow = OrganizerProfile & {
  id: number; actions: OrganizerAction[]; user: { name: string; email: string; person: Person };
};

const KEY = ['organizer', 'profile'] as const;

export const useMyOrganizer = () =>
  useQuery({ queryKey: KEY, queryFn: () => api.get<{ profile: OrganizerProfile | null }>('/api/organizer/profile/').then((r) => r.profile) });

function useSave(method: 'post' | 'put') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: OrganizerInput) => api[method]<{ profile: OrganizerProfile; detail: string }>('/api/organizer/profile/', d),
    onSuccess: (d) => qc.setQueryData(KEY, d.profile),
  });
}
export const useSubmitOrganizer = () => useSave('post');
export const useEditOrganizer = () => useSave('put');

export const useOrganizerRequests = () =>
  useQuery({ queryKey: ['system', 'organizers'], queryFn: () => api.get<{ pending: OrganizerRow[]; other: OrganizerRow[] }>('/api/system/organizers/') });

export function useDecideOrganizer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, reason }: { id: number; action: OrganizerAction; reason: string }) =>
      api.post<OrganizerRow & { detail: string }>(`/api/system/organizers/${id}/decide/`, { action, reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['system'] }),
  });
}
