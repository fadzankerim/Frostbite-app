// QR kod kao čisti SVG iz matrice (uqr): bez innerHTML i bez vanjskih slika. Boje su tokeni
// --qr-dark i --qr-light, isti u obje teme, da čitač uvijek vidi taman kod na svijetloj podlozi.
import { useMemo } from 'react';
import { encode } from 'uqr';

import './qr.css';

/** Jedna putanja od svih tamnih modula (manji DOM od hiljadu <rect> elemenata). */
export function qrPath(data: boolean[][]): string {
  const parts: string[] = [];
  data.forEach((row, y) => row.forEach((on, x) => { if (on) parts.push(`M${x} ${y}h1v1h-1z`); }));
  return parts.join('');
}

export function QrCode({ value, label, size = 240 }: { value: string; label: string; size?: number }) {
  const qr = useMemo(() => encode(value, { ecc: 'M', border: 3 }), [value]);
  return (
    <svg className="qr-code" viewBox={`0 0 ${qr.size} ${qr.size}`} width={size} height={size} role="img"
      aria-label={label} shapeRendering="crispEdges">
      <rect className="qr-bg" width={qr.size} height={qr.size} />
      <path className="qr-fg" d={qrPath(qr.data)} />
    </svg>
  );
}
