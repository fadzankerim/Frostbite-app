// Panel vodiča (F15-F20). Lični podaci učesnika se ne zadržavaju u kešu nakon napuštanja
// stranice (gcTime: 0) i uvijek se ponovo dohvataju sa servera (koji bilježi svaki pristup).
import type { Person } from './people';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client';
import type { DifficultyCode, LatLng } from './public';

type Coded<T extends string = string> = { code: T; label: string };

export type GuideTourBrief = {
  id: number; name: string; startAt: string; club: { id: number; name: string };
  status: Coded; difficulty: Coded<DifficultyCode>; meetingPoint: string; start: LatLng | null;
};
export type GuideDashboard = { openTours: (GuideTourBrief & { applied: boolean })[]; myTours: GuideTourBrief[] };
export type Participant = {
  id: number; name: string; person: Person; phone: string; emergencyContactName: string; emergencyContactPhone: string;
  healthNotes: string; status: Coded<'PRIJAVLJEN' | 'NA_LISTI_CEKANJA'>; attendance: 'PRISUSTVOVAO' | 'NIJE_DOSAO' | null;
};
export type GuideTour = GuideTourBrief & {
  maxParticipants: number; canClose: boolean; attendanceOpen: boolean; canReport: boolean;
  report: { text: string; attendeesCount: number; createdAt: string } | null;
  participants: Participant[];
};

const DASH = ['guide', 'dashboard'] as const;
const tourKey = (id: number) => ['guide', 'tour', id] as const;

export function useGuideDashboard() {
  return useQuery({ queryKey: DASH, queryFn: () => api.get<GuideDashboard>('/api/guide/') });
}

export type CalendarRole = 'led' | 'applied' | 'open';
export type CalendarTour = GuideTourBrief & {
  role: CalendarRole; durationH: number; lengthKm: number; elevationGainM: number; canOpen: boolean; canApply: boolean;
  region: string; maxParticipants: number; taken: number; waiting: number;
};
export type GuideCalendar = { month: string; tours: CalendarTour[]; summary: { led: number; km: number; elevation: number } };

/** Kalendar vodiča za mjesec "YYYY-MM": ture koje vodi, prijave za vođenje i ture bez vodiča. */
export function useGuideCalendar(month: string) {
  return useQuery({
    queryKey: ['guide', 'calendar', month],
    queryFn: () => api.get<GuideCalendar>(`/api/guide/calendar/?month=${encodeURIComponent(month)}`),
    placeholderData: keepPreviousData,
  });
}

export function useGuideTour(id: number | null) {
  return useQuery({
    queryKey: tourKey(id ?? 0),
    queryFn: () => api.get<GuideTour>(`/api/guide/tours/${id}/`),
    enabled: id !== null,
    gcTime: 0,
    staleTime: 0,
  });
}

function useGuideAction<V>(id: number, path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: V) => api.post<{ detail: string }>(`/api/guide/tours/${id}/${path}/`, body),
    onSettled: () => Promise.all([
      qc.invalidateQueries({ queryKey: tourKey(id) }),
      qc.invalidateQueries({ queryKey: DASH }),
      qc.invalidateQueries({ queryKey: ['guide', 'calendar'] }),
    ]),
  });
}

export const useGuideApply = (id: number) => useGuideAction<undefined>(id, 'apply');
export const useGuideClose = (id: number) => useGuideAction<undefined>(id, 'close');
export const useGuideAttendance = (id: number) => useGuideAction<{ present: number[] }>(id, 'attendance');
export const useGuideReport = (id: number) => useGuideAction<{ text: string }>(id, 'report');

export type CheckInResult = { registrationId: number; name: string; already: boolean; detail: string };
/** QR kod za prisustvo: označava jednog učesnika odmah na serveru. Bez osvježavanja ture, da
 *  lokalno stanje liste prisustva (još nesačuvane kvačice) ostane netaknuto. */
export function useGuideCheckIn(id: number) {
  return useMutation({ mutationFn: (code: string) => api.post<CheckInResult>(`/api/guide/tours/${id}/checkin/`, { code }) });
}
