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

/** QR kod kao PNG slika za galeriju telefona (P28): radi bez signala i bez memorije aplikacije.
 *  Crta se na canvasu iz iste matrice; ispod koda ide naziv ture i termin (bez ličnih podataka). */
export function downloadQrPng(value: string, caption: string[], fileName: string): Promise<void> {
  const qr = encode(value, { ecc: 'M', border: 3 });
  const cell = 12;
  const size = qr.size * cell;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size + 30 * caption.length + 20;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('canvas'));
  const css = getComputedStyle(document.documentElement);     // isti tokeni u obje teme
  const dark = css.getPropertyValue('--qr-dark').trim();
  ctx.fillStyle = css.getPropertyValue('--qr-light').trim();
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = dark;
  qr.data.forEach((row, y) => row.forEach((on, x) => { if (on) ctx.fillRect(x * cell, y * cell, cell, cell); }));
  ctx.font = '600 20px Geist Variable, sans-serif';
  ctx.textAlign = 'center';
  caption.forEach((line, i) => ctx.fillText(line.slice(0, 48), size / 2, size + 26 + i * 30));
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (!blob) { reject(new Error('png')); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    resolve();
  }, 'image/png'));
}
