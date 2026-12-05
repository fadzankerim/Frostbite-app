// Naslov u tabu pregledača. Statične stranice ga daju kroz `handle: { title }` u ruteru (router.tsx),
// a stranice čiji naslov zavisi od podataka (tura, društvo, profil) kroz usePageTitle(). Oba čita
// Layout i postavlja document.title. Naslov stranice s podacima ima prednost nad onim iz rutera.
import { useEffect, useSyncExternalStore } from 'react';

export const APP_NAME = 'Frostbite';
export const DEFAULT_TITLE = `${APP_NAME} · planinarske ture`;

let current: string | null = null;
const listeners = new Set<() => void>();

function set(value: string | null): void {
  current = value;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Naslov iz podataka; dok podaci nisu stigli (undefined), vrijedi naslov iz rutera. */
export function usePageTitle(title: string | undefined): void {
  useEffect(() => {
    if (!title) return;
    set(title);
    return () => { if (current === title) set(null); };
  }, [title]);
}

export function useDataTitle(): string | null {
  return useSyncExternalStore(subscribe, () => current);
}

/** Puni naslov za tab: „Ture · Frostbite“, a bez naslova stranice zadani naslov aplikacije. */
export function fullTitle(title: string | null | undefined): string {
  return title ? `${title} · ${APP_NAME}` : DEFAULT_TITLE;
}
