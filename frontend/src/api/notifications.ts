// Postavke obavještenja i odjava iz emaila. Server odlučuje koje kategorije korisnik vidi i
// koji načini su dozvoljeni (sigurnosna kategorija se ne može isključiti).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client';

export type NotificationMode = 'odmah' | 'pregled' | 'iskljuceno';
export type NotificationCategory = {
  code: string; label: string; description: string; security: boolean;
  mode: NotificationMode; modes: { code: NotificationMode; label: string }[];
};

const KEY = ['me', 'notifications'] as const;

export function useNotificationSettings() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ results: NotificationCategory[] }>('/api/me/notifications/').then((d) => d.results),
  });
}

export function useSaveNotificationSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, mode }: { code: string; mode: NotificationMode }) =>
      api.put<{ results: NotificationCategory[]; detail: string }>('/api/me/notifications/', { [code]: mode }),
    onSuccess: (d) => qc.setQueryData(KEY, d.results),
  });
}

/** Odjava jednim klikom sa stranice iz emaila (token je potpisan na serveru). */
export function useUnsubscribe() {
  return useMutation({
    mutationFn: (token: string) => api.post<{ detail: string; category: string }>('/api/notifications/unsubscribe/', { token }),
  });
}

// --- zvono (obavještenja u aplikaciji) ---------------------------------------------------
export type InboxItem = { id: number; category: string; title: string; body: string; url: string | null; createdAt: string; read: boolean };
export type Inbox = { unread: number; results: InboxItem[] };

export const INBOX_KEY = ['me', 'inbox'] as const;

/**
 * Obavještenja u aplikaciji. NEMA osvježavanja u pozadini (refetchInterval, fokus prozora): svaki
 * zahtjev produžava sesiju, pa bi zvono držalo neaktivnu sesiju živom. Osvježava se pri promjeni
 * stranice (radnja korisnika) i otvaranju zvona.
 */
export function useInbox(enabled: boolean) {
  return useQuery({
    queryKey: INBOX_KEY,
    queryFn: () => api.get<Inbox>('/api/me/inbox/'),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (what: { ids: number[] } | { all: true }) => api.post<{ unread: number }>('/api/me/inbox/read/', what),
    onMutate: (what) => {
      // odmah u prikazu; server potvrđuje broj nepročitanih
      qc.setQueryData<Inbox>(INBOX_KEY, (d) => d && {
        unread: 'all' in what ? 0 : Math.max(0, d.unread - d.results.filter((n) => !n.read && what.ids.includes(n.id)).length),
        results: d.results.map((n) => ('all' in what || what.ids.includes(n.id) ? { ...n, read: true } : n)),
      });
    },
    onSuccess: ({ unread }) => qc.setQueryData<Inbox>(INBOX_KEY, (d) => d && { ...d, unread }),
  });
}
