// Slika kartice ture (handoff 6.4): SceneArt (SVG) -> canvas -> PNG, sve u pregledaču.
// Slika se samo preuzima (faza B); na server se ništa ne šalje. Boje se čitaju iz tokena
// (tokens.css), fontovi su lokalni Geist. Bez gradijenata: samo pune površine i linije.
import type { DifficultyCode } from '../api/public';
import { formatDay, formatMonth } from './format';

export const CARD_SIZE = 1080;
const SCENE_H = 540;
const PAD = 72;

export type CardData = {
  name: string;
  club: string;
  region: string;
  startAt: string;
  date: string;
  stats: string;
  price: string;
  membersOnly: boolean;
  difficulty: { code: DifficultyCode; label: string };
  url: string;
};

const DIFF_TOKEN: Record<DifficultyCode, string> = {
  LAKA: '--d-easy', SREDNJA: '--d-medium', TESKA: '--d-hard', VRLO_TESKA: '--d-extreme',
};

// Svojstva koja SceneArt dobija iz CSS-a; samostalna SVG slika ne vidi stilove stranice.
// Sva su i SVG presentation atributi.
const STYLE_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap',
  'stroke-linejoin', 'stroke-opacity', 'opacity', 'display', 'visibility'] as const;

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Kopija SVG-a s izračunatim stilovima kao atributima elemenata (boje iz tokena postaju vrijednosti). */
export function inlineSvg(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const src = [svg, ...svg.querySelectorAll('*')];
  const dst = [clone, ...clone.querySelectorAll('*')];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const target = dst[i] as SVGElement;
    target.removeAttribute('class');
    target.removeAttribute('style');
    // presentation atributi, ne style="": strogi CSP (bez 'unsafe-inline') blokira inline stilove
    for (const prop of STYLE_PROPS) {
      const value = cs.getPropertyValue(prop);
      if (value) target.setAttribute(prop, value);
    }
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.removeAttribute('aria-hidden');
  return new XMLSerializer().serializeToString(clone);
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** Prelama tekst u najviše maxLines redova; posljednji red dobija "…" ako tekst ne stane. */
export function wrapLines(measure: (s: string) => number, text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i]!;
    if (measure(next) <= width || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = words[i]!;
    if (lines.length === maxLines) {
      const last = lines[maxLines - 1]!;
      let cut = last;
      while (cut && measure(`${cut}…`) > width) cut = cut.slice(0, -1).trimEnd();
      lines[maxLines - 1] = `${cut}…`;
      return lines;
    }
  }
  if (line) lines.push(line);
  // jedna predugačka riječ: skrati je
  return lines.map((l) => {
    if (measure(l) <= width) return l;
    let cut = l;
    while (cut && measure(`${cut}…`) > width) cut = cut.slice(0, -1);
    return `${cut}…`;
  });
}

function sticker(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, ink: string) {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + 6, w, h, 14);
  ctx.fill();
  ctx.fillStyle = fill;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
}

/** Crta karticu 1080×1080. `svg` je prikazani SceneArt (u DOM-u, da bi stilovi bili izračunati). */
export async function renderCard(svg: SVGSVGElement, d: CardData): Promise<HTMLCanvasElement> {
  const sans = token('--font-sans') || 'sans-serif';
  const mono = token('--font-mono') || 'monospace';
  await Promise.all([document.fonts.load(`600 64px ${sans}`), document.fonts.load(`500 30px ${mono}`)]);
  const c = {
    paper: token('--surface'), ink: token('--ink'), ink2: token('--ink-2'), line: token('--line'),
    funInk: token('--fun-ink'), funPaper: token('--fun-paper'), sun: token('--fun-sun'), coral: token('--fun-coral'),
    diff: token(DIFF_TOKEN[d.difficulty.code]), accent: token('--accent'),
  };

  const canvas = document.createElement('canvas');
  canvas.width = CARD_SIZE;
  canvas.height = CARD_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');

  ctx.fillStyle = c.paper;
  ctx.fillRect(0, 0, CARD_SIZE, CARD_SIZE);

  const scene = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(inlineSvg(svg))}`);
  ctx.drawImage(scene, 0, 0, CARD_SIZE, SCENE_H);
  ctx.fillStyle = c.funInk;
  ctx.fillRect(0, SCENE_H - 3, CARD_SIZE, 6);

  // naljepnica s datumom, blago nakrivljena preko ivice ilustracije
  ctx.save();
  ctx.translate(PAD + 70, SCENE_H - 10);
  ctx.rotate(-0.08);
  sticker(ctx, -70, -70, 140, 132, c.funPaper, c.funInk);
  ctx.textAlign = 'center';
  ctx.fillStyle = c.ink;
  ctx.font = `600 64px ${sans}`;
  ctx.fillText(formatDay(d.startAt), 0, 14);
  ctx.fillStyle = c.coral;
  ctx.font = `500 26px ${mono}`;
  ctx.fillText(formatMonth(d.startAt).toUpperCase(), 0, 46);
  ctx.restore();

  const width = CARD_SIZE - PAD * 2;
  let y = SCENE_H + 120;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = c.ink2;
  ctx.font = `500 26px ${mono}`;
  const label = [d.club, d.region].filter(Boolean).join(' · ').toUpperCase();
  ctx.fillText(wrapLines((s) => ctx.measureText(s).width, label, width, 1)[0] ?? '', PAD, y);

  y += 72;
  ctx.fillStyle = c.ink;
  ctx.font = `600 62px ${sans}`;
  const title = wrapLines((s) => ctx.measureText(s).width, d.name, width, 2);
  title.forEach((line, i) => ctx.fillText(line, PAD, y + i * 70));
  y += (title.length - 1) * 70 + 58;

  ctx.fillStyle = c.ink2;
  ctx.font = `500 32px ${sans}`;
  ctx.fillText(wrapLines((s) => ctx.measureText(s).width, d.date, width, 1)[0] ?? '', PAD, y);

  // težina (romb u boji težine) i brojke
  y += 58;
  ctx.fillStyle = c.diff;
  ctx.save();
  ctx.translate(PAD + 12, y - 11);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-10, -10, 20, 20);
  ctx.restore();
  ctx.fillStyle = c.ink;
  ctx.font = `500 28px ${mono}`;
  const stats = `${d.difficulty.label.toUpperCase()} · ${d.stats}`;
  ctx.fillText(wrapLines((s) => ctx.measureText(s).width, stats, width - 40, 1)[0] ?? '', PAD + 40, y);

  // donja traka: cijena (naljepnica), samo za članove, adresa
  const bottom = CARD_SIZE - PAD;
  ctx.font = `600 32px ${sans}`;
  const priceW = ctx.measureText(d.price).width + 48;
  sticker(ctx, PAD, bottom - 62, priceW, 62, c.sun, c.funInk);
  ctx.fillStyle = c.funInk;
  ctx.fillText(d.price, PAD + 24, bottom - 20);

  ctx.textAlign = 'right';
  ctx.fillStyle = c.ink2;
  ctx.font = `500 24px ${mono}`;
  const host = d.url.replace(/^https:\/\//, '');
  ctx.fillText(wrapLines((s) => ctx.measureText(s).width, host, width - priceW - 40, 1)[0] ?? '', CARD_SIZE - PAD, bottom - 22);
  ctx.fillStyle = c.accent;
  ctx.font = `600 26px ${mono}`;
  ctx.fillText(d.membersOnly ? 'FROSTBITE · SAMO ZA ČLANOVE' : 'FROSTBITE', CARD_SIZE - PAD, bottom - 62);

  ctx.strokeStyle = c.line;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, CARD_SIZE - 2, CARD_SIZE - 2);
  return canvas;
}
