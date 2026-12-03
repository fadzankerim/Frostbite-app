// Panel admina društva (F18, F21-F28). Društvo iz URL-a server traži samo među društvima
// kojima korisnik upravlja; ovdje se samo pozivaju endpointi i osvježava keš.
import type { Person } from './people';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ShareNetwork } from '../lib/share';
import type { SocialNetwork } from '../lib/social';

import { api } from './client';
import type { PerceivedDifficulty } from './hiker';
import type { DifficultyCode, Elevation, LatLng } from './public';

type Coded<T extends string = string> = { code: T; label: string };

export type ManagedClub = { id: number; name: string; city: string };
/** Evidentirana uplata učesnika (P35); plaćanje je van aplikacije. */
export type Payment = { at: string; amount: number; note: string };
export type TourRow = {
  id: number; name: string; startAt: string; status: Coded; difficulty: Coded<DifficultyCode>;
  maxParticipants: number; taken: number | null; waiting: number | null; guideApps: number | null;
};
export type Dashboard = {
  club: ManagedClub;
  phases: { draft: number; active: number; done: number; cancelled: number };
  money: { earned: number; expected: number };
  fill: { taken: number; capacity: number; pct: number };
  guides: { name: string; led: number; person: Person }[];
  membersCount: number; pendingMembers: number; pendingGuides: number;
  unguided: TourRow[]; upcoming: TourRow[];
  months: { label: string; people: number; money: number }[];
  sources: SourceCount[];
  rating: { days: number; count: number; tours: number; average: number | null; difficulty: PerceivedCount[] };
};
/** Zbirni broj prijava po izvoru (?izvor=); bez ličnih podataka. */
export type SourceCount = { code: 'facebook' | 'instagram' | 'whatsapp' | 'viber' | 'email' | 'direktno'; label: string; count: number };
export type TourFormData = {
  name: string; region: string; description: string; startAt: string; registrationDeadline: string;
  meetingPoint: string; difficulty: DifficultyCode; lengthKm: number | string; elevationGainM: number | string;
  durationH: number | string; maxParticipants: number | string; price: number | string; membersOnly: boolean;
  requiredEquipment: string; route: LatLng[];
};
export type ManageTour = TourRow & {
  editable: boolean;
  transitions: ('publish' | 'close' | 'cancel')[];
  form: TourFormData;
  registrations: { id: number; name: string; person: Person; status: Coded; attendance: string | null; payment: Payment | null }[];
  guideApplications: { id: number; name: string; person: Person; status: Coded }[];
  assignable: { id: number; name: string }[];
  sources: SourceCount[];
  feedback: TourFeedbackSummary;
};
/** Ocjene učesnika: samo zbirno i bez imena (server ne šalje ništa što vodi do osobe). */
/** Koliko je učesnika turu doživjelo lakšom, kao navedeno ili težom (P24); samo zbirno. */
export type PerceivedCount = { code: PerceivedDifficulty; label: string; count: number };
export type TourFeedbackSummary = {
  count: number; average: number | null;
  distribution: { rating: number; count: number }[];
  difficulty: PerceivedCount[];
  comments: { rating: number; text: string; date: string }[];
};
export type ClubAvatar = import('./profile').MyAvatar;
export type ClubGuideRow = { id: number; name: string; person: Person; licenseNumber: string; since: string };
export type MemberRow = { id: number; name: string; person: Person; createdAt: string; validUntil: string | null };
export type ClubProfile = {
  name: string; city: string; description: string; email: string; phone: string;
  social: Record<SocialNetwork, string>;
};

/** Opseg panela: društvo (id > 0) ili samostalni vodič (ORGANIZER, P34). Isti ekrani i endpointi. */
export const ORGANIZER = 0;
export const apiBase = (clubId: number) => (clubId === ORGANIZER ? '/api/organizer' : `/api/manage/${clubId}`);
const base = apiBase;
const k = (clubId: number, ...rest: (string | number)[]) => ['manage', clubId, ...rest] as const;

export function useManagedClubs() {
  return useQuery({
    queryKey: ['manage', 'clubs'],
    queryFn: () => api.get<{ results: ManagedClub[] }>('/api/manage/').then((r) => r.results),
  });
}

export const useDashboard = (clubId: number) =>
  useQuery({ queryKey: k(clubId, 'dashboard'), queryFn: () => api.get<Dashboard>(`${base(clubId)}/`) });

export const useManageTours = (clubId: number) =>
  useQuery({ queryKey: k(clubId, 'tours'), queryFn: () => api.get<{ upcoming: TourRow[]; past: TourRow[] }>(`${base(clubId)}/tours/`) });

export type ClubCalendarTour = TourRow & {
  durationH: number; lengthKm: number; elevationGainM: number; region: string; meetingPoint: string; price: number;
  guides: string[]; guidePeople: Person[]; taken: number; waiting: number; guideApps: number;
};
export type ClubCalendar = { month: string; tours: ClubCalendarTour[] };

/** Kalendar društva za mjesec "YYYY-MM": sve ture (i nacrti i otkazane). */
export const useClubCalendar = (clubId: number, month: string) =>
  useQuery({
    queryKey: k(clubId, 'calendar', month),
    queryFn: () => api.get<ClubCalendar>(`${base(clubId)}/calendar/?month=${encodeURIComponent(month)}`),
    placeholderData: keepPreviousData,
  });

export const useManageTour = (clubId: number, tourId: number | null) =>
  useQuery({
    queryKey: k(clubId, 'tour', tourId ?? 0),
    queryFn: () => api.get<ManageTour>(`${base(clubId)}/tours/${tourId}/`),
    enabled: tourId !== null,
  });

export type SharePost = { network: ShareNetwork; label: string; text: string; limit: number; link: string };
export type ShareKit = {
  tour: {
    id: number; name: string; startAt: string; club: string; region: string; date: string; stats: string; price: string;
    membersOnly: boolean; difficulty: { code: DifficultyCode; label: string };
  };
  url: string;
  subject: string;
  posts: SharePost[];
  publicFrom: string;
  publicNow: boolean;
};

/** Faza B: prijedlozi objave ture po mreži (šablon na serveru). Samo čitanje. */
export const useTourShare = (clubId: number, tourId: number | null) =>
  useQuery({
    queryKey: k(clubId, 'share', tourId ?? 0),
    queryFn: () => api.get<ShareKit>(`${base(clubId)}/tours/${tourId}/share/`),
    enabled: tourId !== null,
    retry: false,
  });

export const useClubGuides = (clubId: number) =>
  useQuery({ queryKey: k(clubId, 'guides'), queryFn: () => api.get<{ results: ClubGuideRow[] }>(`${base(clubId)}/guides/`).then((r) => r.results) });

export const useMembers = (clubId: number) =>
  useQuery({ queryKey: k(clubId, 'members'), queryFn: () => api.get<{ pending: MemberRow[]; active: MemberRow[] }>(`${base(clubId)}/members/`) });

export const useClubProfile = (clubId: number) =>
  useQuery({ queryKey: k(clubId, 'profile'), queryFn: () => api.get<ClubProfile>(`${base(clubId)}/profile/`) });

/** Sve izmjene osvježavaju cijeli keš ovog društva (pregled, ture, vodiči, članovi). */
function useManageMutation<V, R = { detail: string }>(clubId: number, fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => Promise.all([
      qc.invalidateQueries({ queryKey: ['manage', clubId] }),
      qc.invalidateQueries({ queryKey: ['tours'] }),
    ]),
  });
}

/** Proračun iz rute (terrain/stats.py na serveru). `elevation` je null kad za rutu nema visina. */
export type RouteStats = {
  lengthKm: number;
  walkingTimeH: number;
  elevation: Elevation | null;
  suggested: {
    lengthKm: number; elevationGainM: number | null; durationH: number;
    /** prijedlog težine po pravilima (terrain/difficulty.py) i razlozi za njega */
    difficulty: DifficultyCode; difficultyReasons: string[];
  };
};

/** POST jer ruta može imati 500 tačaka; ništa se ne čuva, pa se keš ne osvježava. */
export const useRouteStats = (clubId: number) =>
  useMutation({
    mutationFn: (route: LatLng[]) => api.post<RouteStats>(`${base(clubId)}/route-stats/`, { route }),
    meta: { skipBadgeRefresh: true },
  });

/** Staza iz kataloga OpenStreetMapa (P27). Ruta dolazi tek u detalju (do 500 tačaka). */
export type TrailRow = {
  id: number; name: string; ref: string; from: string; to: string; operator: string;
  lengthKm: number; gainM: number | null; maxM: number | null; start: LatLng | null; osmUrl: string;
};
export type TrailDetail = TrailRow & { route: LatLng[]; attribution: string };

export const useTrails = (clubId: number, q: string, enabled: boolean) =>
  useQuery({
    queryKey: k(clubId, 'trails', q),
    queryFn: () => api.get<{ results: TrailRow[]; total: number; attribution: string }>(
      `${base(clubId)}/trails/?${new URLSearchParams({ q })}`),
    enabled,
    staleTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });

export const fetchTrail = (clubId: number, id: number) => api.get<TrailDetail>(`${base(clubId)}/trails/${id}/`);

/** Nova tura; uz publish: true server je odmah objavljuje (inače ostaje nacrt). */
export const useCreateTour = (clubId: number) =>
  useManageMutation(clubId, ({ publish, ...d }: TourFormData & { publish: boolean }) =>
    api.post<{ id: number; detail: string; published: boolean }>(`${base(clubId)}/tours/`, { ...d, publish }));
export const useUpdateTour = (clubId: number, tourId: number) =>
  useManageMutation(clubId, (d: TourFormData) => api.put<{ id: number; detail: string }>(`${base(clubId)}/tours/${tourId}/`, d));
export const useTransition = (clubId: number, tourId: number) =>
  useManageMutation(clubId, (action: string) => api.post<{ detail: string }>(`${base(clubId)}/tours/${tourId}/transition/`, { action }));
export const useAssignGuide = (clubId: number, tourId: number) =>
  useManageMutation(clubId, (guideId: number) => api.post<{ detail: string }>(`${base(clubId)}/tours/${tourId}/guides/assign/`, { guideId }));
export const useDecideGuide = (clubId: number, tourId: number) =>
  useManageMutation(clubId, ({ appId, decision }: { appId: number; decision: 'approve' | 'reject' }) =>
    api.post<{ detail: string }>(`${base(clubId)}/tours/${tourId}/guides/${appId}/decide/`, { decision }));
export const useAddGuide = (clubId: number) =>
  useManageMutation(clubId, (d: { email: string; licenseNumber: string }) => api.post<{ detail: string }>(`${base(clubId)}/guides/`, d));
export const useRemoveGuide = (clubId: number) =>
  useManageMutation(clubId, (id: number) => api.post<{ detail: string }>(`${base(clubId)}/guides/${id}/remove/`));
export const useDecideMember = (clubId: number) =>
  useManageMutation(clubId, ({ id, decision }: { id: number; decision: 'approve' | 'reject' }) =>
    api.post<{ detail: string }>(`${base(clubId)}/members/${id}/decide/`, { decision }));
export const useSaveClubProfile = (clubId: number) =>
  useManageMutation(clubId, (d: Omit<ClubProfile, 'name'>) => api.put<ClubProfile & { detail: string }>(`${base(clubId)}/profile/`, d));

// --- grb društva -----------------------------------------------------------------------
export function useClubAvatar(clubId: number) {
  return useQuery({ queryKey: ['manage', clubId, 'avatar'], queryFn: () => api.get<ClubAvatar>(`/api/manage/${clubId}/avatar/`) });
}

export function useSetClubAvatar(clubId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (avatar: string) => api.put<ClubAvatar & { detail: string }>(`/api/manage/${clubId}/avatar/`, { avatar }),
    onSuccess: (d) => Promise.all([
      qc.setQueryData(['manage', clubId, 'avatar'], d),
      qc.invalidateQueries({ queryKey: ['clubs'] }),
    ]),
  });
}

// --- uplate i zarada samostalnog vodiča (P35) ---------------------------------------------
export type Earnings = {
  collected: number; expected: number; outstanding: number; paidCount: number;
  series: { label: string; value: number }[];
  tours: { id: number; name: string; startAt: string; status: Coded; price: number; registered: number; paid: number; collected: number }[];
};

export const useEarnings = () =>
  useQuery({ queryKey: k(ORGANIZER, 'earnings'), queryFn: () => api.get<Earnings>('/api/organizer/earnings/') });

export const useMarkPayment = (tourId: number) =>
  useManageMutation(ORGANIZER, (d: { regId: number; paid: boolean; amount?: number; note?: string }) =>
    api.post<{ id: number; payment: Payment | null; detail: string }>(`/api/organizer/tours/${tourId}/payments/${d.regId}/`,
      { paid: d.paid, amount: d.amount, note: d.note }));
