// Profil visine ture (P25), po dataviz specifikaciji: jedna serija (bez legende, naslov je imenuje),
// linija 2px i površina kao blagi nanos boje, recesivna mreža, okrugli koraci osa. Najstrmija
// dionica je istaknuta debljom linijom druge boje i direktnom oznakom, najviša tačka markerom s
// oznakom. Crosshair prati pokazivač (miš, dodir) i strelice na tastaturi; tabela je alternativa.
import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';

import type { Elevation } from '../api/public';
import { formatNumber } from '../lib/format';
import { niceScale } from './ColumnChart';
import './chart.css';
import './elevation.css';

const W = 640;
const H = 240;
const PAD = { left: 52, right: 14, top: 26, bottom: 30 };
const PW = W - PAD.left - PAD.right;
const PH = H - PAD.top - PAD.bottom;

const km = (v: number) => `${formatNumber(v < 10 ? Math.round(v * 10) / 10 : Math.round(v))} km`;
const m = (v: number) => `${formatNumber(Math.round(v))} m`;

/** Opseg y-ose s okruglim koracima; najmanje 100 m raspona da ravna tura ne izgleda strmo. */
function yScale(lo: number, hi: number) {
  const { step } = niceScale(Math.max(hi - lo, 100));
  const min = Math.floor(lo / step) * step;
  const max = Math.max(Math.ceil(hi / step) * step, min + step);
  return { min, max, step };
}

/** Red tabele na otprilike svakom kilometru (najviše ~25 redova). */
function tableRows(profile: [number, number][]) {
  const total = profile[profile.length - 1]![0];
  const every = Math.max(1, Math.ceil(total / 25));
  const rows: [number, number][] = [];
  let next = 0;
  for (const p of profile) {
    if (p[0] >= next - 1e-9) { rows.push(p); next += every; }
  }
  const last = profile[profile.length - 1]!;
  if (rows[rows.length - 1] !== last) rows.push(last);
  return rows;
}

export function ElevationProfile({ data }: { data: Elevation }) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const p = data.profile;
  if (p.length < 2) return null;

  const totalKm = p[p.length - 1]![0] || 1;
  const hs = p.map((q) => q[1]);
  const ys = yScale(Math.min(...hs), Math.max(...hs));
  const xs = niceScale(totalKm);
  const x = (k: number) => PAD.left + (k / totalKm) * PW;
  const y = (h: number) => PAD.top + PH - ((h - ys.min) / (ys.max - ys.min)) * PH;
  const f = (n: number) => n.toFixed(1);

  const line = p.map(([k, h], i) => `${i ? 'L' : 'M'}${f(x(k))} ${f(y(h))}`).join(' ');
  const area = `${line} L${f(x(totalKm))} ${f(PAD.top + PH)} L${f(PAD.left)} ${f(PAD.top + PH)} Z`;
  const steep = p.filter(([k]) => k >= data.steepestFromKm - 1e-9 && k <= data.steepestToKm + 1e-9);
  const steepLine = steep.map(([k, h], i) => `${i ? 'L' : 'M'}${f(x(k))} ${f(y(h))}`).join(' ');
  const topX = x(data.maxAtKm);
  const topY = y(data.maxM);
  const yTicks = Array.from({ length: Math.round((ys.max - ys.min) / ys.step) + 1 }, (_, i) => ys.min + i * ys.step);
  const xTicks = Array.from({ length: Math.floor(totalKm / xs.step) + 1 }, (_, i) => i * xs.step);
  const cur = active !== null ? p[active] : undefined;
  const steepWord = data.steepestPct < 0 ? 'spust' : 'uspon';
  const steepPct = formatNumber(Math.round(Math.abs(data.steepestPct)));
  const summary = `Profil visine: od ${m(data.minM)} do ${m(data.maxM)}, uspon ${m(data.gainM)}, spust ${m(data.lossM)}, `
    + `dužina ${km(totalKm)}, najstrmije ${steepPct} % (${steepWord}).`;

  const nearest = (clientX: number, rect: DOMRect) => {
    const k = ((clientX - rect.left) / rect.width * W - PAD.left) / PW * totalKm;
    let best = 0;
    for (let i = 1; i < p.length; i++) if (Math.abs(p[i]![0] - k) < Math.abs(p[best]![0] - k)) best = i;
    return best;
  };
  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (svg) setActive(nearest(e.clientX, svg.getBoundingClientRect()));
  };
  const onKey = (e: KeyboardEvent<SVGRectElement>) => {
    const stepBy = e.shiftKey ? 10 : 1;
    const i = active ?? 0;
    const next = e.key === 'ArrowRight' ? i + stepBy : e.key === 'ArrowLeft' ? i - stepBy
      : e.key === 'Home' ? 0 : e.key === 'End' ? p.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    setActive(Math.min(p.length - 1, Math.max(0, next)));
  };

  return (
    <figure className="chart elev" aria-labelledby={`${id}-t`}>
      <figcaption className="chart-head">
        <div>
          <span id={`${id}-t`} className="chart-title">Profil visine</span>
          <span className="mono elev-totals">
            <span>↑ {m(data.gainM)}</span><span>↓ {m(data.lossM)}</span><span>▲ {m(data.maxM)}</span>
          </span>
          {steep.length >= 2 && (
            <span className="elev-key">
              <svg width="18" height="8" aria-hidden="true"><line x1="1" x2="17" y1="4" y2="4" /></svg>
              najstrmija dionica: {steepPct} % ({steepWord}), {km(data.steepestFromKm)} – {km(data.steepestToKm)}
            </span>
          )}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={table} onClick={() => setTable((t) => !t)}>
          {table ? 'Grafikon' : 'Tabela'}
        </button>
      </figcaption>

      {table ? (
        <table className="chart-table">
          <caption className="sr-only">{summary}</caption>
          <thead><tr><th scope="col">Udaljenost</th><th scope="col">Visina</th></tr></thead>
          <tbody>{tableRows(p).map(([k, h]) => <tr key={k}><td className="mono">{km(k)}</td><td className="mono">{m(h)}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="chart-plot">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
            {yTicks.map((t) => (
              <g key={`y${t}`} className="chart-grid">
                <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
                <text x={PAD.left - 8} y={y(t)} dominantBaseline="middle" textAnchor="end">{formatNumber(t)}</text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={`x${t}`} className="chart-x" x={x(t)} y={H - 10} textAnchor="middle">{formatNumber(t)}{t === 0 ? ' km' : ''}</text>
            ))}
            <path className="elev-area" d={area} />
            <path className="elev-line" d={line} pathLength={1} />
            {steep.length >= 2 && <path className="elev-steep" d={steepLine} />}
            <circle className="elev-top" cx={topX} cy={topY} r={4} />
            <text className="elev-label elev-label-strong" x={topX} y={topY - 10}
              textAnchor={topX > W - 80 ? 'end' : topX < PAD.left + 80 ? 'start' : 'middle'}>{m(data.maxM)}</text>
            <line className="chart-base" x1={PAD.left} x2={W - PAD.right} y1={PAD.top + PH} y2={PAD.top + PH} />
            {cur && (
              <g className="elev-cross" aria-hidden="true">
                <line x1={x(cur[0])} x2={x(cur[0])} y1={PAD.top} y2={PAD.top + PH} />
                <circle cx={x(cur[0])} cy={y(cur[1])} r={4} />
              </g>
            )}
            {/* zona za pokazivač i tastaturu: cijela površina grafikona */}
            <rect className="chart-hit elev-hit" x={PAD.left} y={PAD.top} width={PW} height={PH} tabIndex={0}
              aria-label="Profil visine: strelice lijevo i desno pomjeraju tačku"
              onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setActive(null)}
              onKeyDown={onKey} onFocus={() => setActive((a) => a ?? 0)} onBlur={() => setActive(null)} />
          </svg>
          {cur && (
            <div className="chart-tip elev-tip" role="status"
              style={{ left: `${Math.min(88, Math.max(12, (x(cur[0]) / W) * 100))}%` }}>
              <strong className="mono">{m(cur[1])}</strong>
              <span className="label-mono">{km(cur[0])}</span>
            </div>
          )}
        </div>
      )}
      <p className="muted elev-note">{data.attribution}. Visine su iz modela terena (~30 m), pa su vrhovi i kratki strmi dijelovi blago zaobljeni.</p>
    </figure>
  );
}
