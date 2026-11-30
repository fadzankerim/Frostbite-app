// Offline paket ture (P28): jedino mjesto koje smije koristiti Cache API (ESLint).
//
// Čuva se samo ono što vrati /api/tours/<id>/offline/: podaci o turi, bez ičega o učesnicima i bez
// QR koda (pravilo projekta: bez ličnih podataka u memoriji pregledača). Keš je vezan za nalog koji
// ga je napravio: briše se pri odjavi i kad se prijavi drugi nalog. Istek sesije ga NE briše, jer na
// planini telefon dugo miruje. Ture se same brišu dan nakon završetka (expiresAt sa servera).
import { api } from '../api/client';
import type { Elevation, LatLng } from '../api/public';
import type { TourWeather } from '../api/weather';

export const DATA_CACHE = 'fb-offline-data';
const PREFIX = '/offline-data/';
const OWNER = `${PREFIX}owner.json`;
const tourKey = (id: number) => `${PREFIX}tour-${id}.json`;

export type OfflineTour = {
  id: number; name: string; club: string; region: string; startAt: string; durationH: number;
  difficulty: { code: string; label: string }; lengthKm: number; elevationGainM: number;
  meetingPoint: string; start: LatLng | null; route: LatLng[]; elevation: Elevation | null;
  requiredEquipment: string; guides: string[]; weather: TourWeather; savedAt: string; expiresAt: string;
};

export const offlineSupported = () =>
  typeof window !== 'undefined' && 'caches' in window && 'serviceWorker' in navigator && window.isSecureContext;

/** Service worker se registruje tek kad korisnik prvi put nešto sačuva za teren. */
async function ensureWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
}

const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });

async function read<T>(cache: Cache, key: string): Promise<T | null> {
  const r = await cache.match(key);
  if (!r) return null;
  try { return await r.json() as T; } catch { return null; }
}

export async function saveTour(tourId: number, userId: number): Promise<OfflineTour> {
  const data = await api.get<OfflineTour>(`/api/tours/${tourId}/offline/`);
  const cache = await caches.open(DATA_CACHE);
  const owner = await read<{ userId: number }>(cache, OWNER);
  if (owner && owner.userId !== userId) await clearOffline();
  const fresh = await caches.open(DATA_CACHE);
  await fresh.put(OWNER, json({ userId }));
  await fresh.put(tourKey(tourId), json(data));
  await ensureWorker().catch(() => undefined);   // bez workera podaci i dalje rade dok je stranica otvorena
  return data;
}

export async function removeTour(tourId: number): Promise<void> {
  const cache = await caches.open(DATA_CACHE);
  await cache.delete(tourKey(tourId));
}

/** Sačuvane ture (najbliža prva); istekle se usput brišu. */
export async function listTours(now = new Date()): Promise<OfflineTour[]> {
  if (!offlineSupported() || !(await caches.has(DATA_CACHE))) return [];
  const cache = await caches.open(DATA_CACHE);
  const out: OfflineTour[] = [];
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (!path.startsWith(`${PREFIX}tour-`)) continue;
    const t = await read<OfflineTour>(cache, path);
    if (!t || new Date(t.expiresAt) < now) { await cache.delete(req); continue; }
    out.push(t);
  }
  return out.sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export async function getTour(tourId: number): Promise<OfflineTour | null> {
  return (await listTours()).find((t) => t.id === tourId) ?? null;
}

/** Odjava ili prijava drugog naloga: briše sve sačuvane ture (ljuska aplikacije ostaje, nije lična). */
export async function clearOffline(): Promise<void> {
  if (typeof window !== 'undefined' && 'caches' in window) await caches.delete(DATA_CACHE);
}

/** Pri prijavi: ako je keš napravio drugi nalog, briše se. */
export async function claimOffline(userId: number): Promise<void> {
  if (!('caches' in window) || !(await caches.has(DATA_CACHE))) return;
  const owner = await read<{ userId: number }>(await caches.open(DATA_CACHE), OWNER);
  if (!owner || owner.userId !== userId) await clearOffline();
}
