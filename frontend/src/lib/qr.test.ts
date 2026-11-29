// QR kod za prisustvo: ono što crta planinarov ekran (uqr) mora pročitati vodičev skener (jsQR).
import jsQR from 'jsqr';
import { encode } from 'uqr';
import { describe, expect, it } from 'vitest';

import { qrPath } from '../components/QrCode';

const TOKEN = 'fbp:1234.567:Xq3k9vLrN0bU2s8yT1cZa4eQwPfHgJmK5dVnR7oYiB0';

/** Matrica -> RGBA slika (svaki modul `scale` piksela), kao kamera koja gleda ekran. */
function toImage(data: boolean[][], scale = 6) {
  const n = data.length * scale;
  const px = new Uint8ClampedArray(n * n * 4).fill(255);
  data.forEach((row, y) => row.forEach((on, x) => {
    if (!on) return;
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        const i = ((y * scale + dy) * n + (x * scale + dx)) * 4;
        px[i] = px[i + 1] = px[i + 2] = 0;
      }
    }
  }));
  return { px, n };
}

describe('QR kod za prisustvo', () => {
  it('kod iz uqr se čita s jsQR', () => {
    const qr = encode(TOKEN, { ecc: 'M', border: 3 });
    const { px, n } = toImage(qr.data);
    expect(jsQR(px, n, n, { inversionAttempts: 'dontInvert' })?.data).toBe(TOKEN);
  });

  it('putanja crta samo tamne module', () => {
    expect(qrPath([[true, false], [false, true]])).toBe('M0 0h1v1h-1zM1 1h1v1h-1z');
    expect(qrPath([[false]])).toBe('');
  });
});
