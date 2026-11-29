// Lijeno učitana stranica iz modula s imenovanim izvozima (React.lazy traži default izvoz).
// Više stranica istog modula dijeli jedan import(), pa se modul preuzima samo jednom.
import { lazy, type ComponentType } from 'react';

export function page<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M & string) {
  return lazy(async () => ({ default: (await load())[name] as ComponentType }));
}
