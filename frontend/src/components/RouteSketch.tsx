// Skica rute bez podloge mape (P28, teren bez signala): linija rute u pravoj razmjeri, početak i
// kraj, strelica sjevera i razmjernik. Podloge mapa se ne keširaju (uslovi korištenja servisa
// podloga ne dozvoljavaju masovno preuzimanje), pa je ovo orijentacija, ne navigacija.
import type { LatLng } from '../api/public';
import { formatNumber } from '../lib/format';

const W = 600;
const H = 380;
const PAD = 28;
const M_PER_DEG = 111_320;

function niceMeters(max: number): number {
  const steps = [100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  return [...steps].reverse().find((s) => s <= max) ?? 100;
}

export function RouteSketch({ route, label }: { route: LatLng[]; label: string }) {
  if (route.length < 2) return null;
  const lats = route.map((p) => p[0]);
  const lngs = route.map((p) => p[1]);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);            // stepen dužine je kraći od stepena širine
  const w = Math.max((Math.max(...lngs) - Math.min(...lngs)) * kx, 1e-6);
  const h = Math.max(Math.max(...lats) - Math.min(...lats), 1e-6);
  const scale = Math.min((W - 2 * PAD) / w, (H - 2 * PAD) / h);   // px po stepenu (širine)
  const ox = (W - w * scale) / 2;
  const oy = (H - h * scale) / 2;
  const x = (lng: number) => ox + (lng - Math.min(...lngs)) * kx * scale;
  const y = (lat: number) => oy + (Math.max(...lats) - lat) * scale;
  const d = route.map(([la, ln], i) => `${i ? 'L' : 'M'}${x(ln).toFixed(1)} ${y(la).toFixed(1)}`).join(' ');
  const [s, e] = [route[0]!, route[route.length - 1]!];
  const pxPerM = scale / M_PER_DEG;
  const bar = niceMeters((W / 3) / pxPerM);
  const barPx = bar * pxPerM;
  const loop = Math.abs(s[0] - e[0]) + Math.abs(s[1] - e[1]) < 0.0005;

  return (
    <svg className="route-sketch" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <path className="sketch-route-halo" d={d} />
      <path className="sketch-route" d={d} />
      <circle className="sketch-start" cx={x(s[1])} cy={y(s[0])} r={7} />
      {!loop && <circle className="sketch-end" cx={x(e[1])} cy={y(e[0])} r={7} />}
      <text className="sketch-label" x={x(s[1]) + 11} y={y(s[0]) + 4}>{loop ? 'Start i cilj' : 'Start'}</text>
      {!loop && <text className="sketch-label" x={x(e[1]) + 11} y={y(e[0]) + 4}>Cilj</text>}
      <g className="sketch-north" transform={`translate(${W - 26} 30)`} aria-hidden="true">
        <path d="M0 -14 L6 6 L0 2 L-6 6 Z" />
        <text y={20} textAnchor="middle">S</text>
      </g>
      <g className="sketch-scale" transform={`translate(${PAD} ${H - 14})`} aria-hidden="true">
        <line x1={0} x2={barPx} y1={0} y2={0} />
        <line x1={0} x2={0} y1={-4} y2={4} /><line x1={barPx} x2={barPx} y1={-4} y2={4} />
        <text x={barPx + 6} y={4}>{bar >= 1000 ? `${formatNumber(bar / 1000)} km` : `${bar} m`}</text>
      </g>
    </svg>
  );
}
