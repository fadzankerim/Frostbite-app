// Bez @types/node: E2E kod koristi samo process.env i upis lažnog videa za kameru (checkin.spec.ts).
declare const process: { env: Record<string, string | undefined> };
declare module 'node:fs' {
  export function writeFileSync(path: string, data: Uint8Array): void;
}
