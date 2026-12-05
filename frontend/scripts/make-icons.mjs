// PNG ikonice za instalaciju aplikacije (manifest.webmanifest, apple-touch-icon), iz public/favicon.svg.
// Pokreće se ručno kad se favicon promijeni:  node scripts/make-icons.mjs
//  - icon-192.png, icon-512.png: zaobljena ikonica kao favicon (purpose "any")
//  - icon-maskable-512.png, apple-touch-icon.png: puna površina bez zaobljenja (sistem sam reže oblik);
//    vrhovi i sunce su već unutar sigurne zone maskable ikonice (krug od 80%), pa se crtež ne smanjuje
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

const ROOT = new URL('..', import.meta.url).pathname;
const PUBLIC = join(ROOT, 'public');
const svg = readFileSync(join(PUBLIC, 'favicon.svg'), 'utf8');

// puna površina: favicon bez clipPath zaobljenja
const fullBleed = svg.replace(/<defs>.*?<\/defs>/s, '').replace(/ clip-path="url\(#r\)"/, '');
if (fullBleed.includes('clip-path')) throw new Error('favicon.svg: neočekivan oblik zaobljenja');

const jobs = [
  ['icon-192.png', svg, 192],
  ['icon-512.png', svg, 512],
  ['icon-maskable-512.png', fullBleed, 512],
  ['apple-touch-icon.png', fullBleed, 180],
];

const browser = await chromium.launch();
for (const [name, source, size] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const src = `data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}`;
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style><img src="${src}" width="${size}" height="${size}">`);
  await page.locator('img').screenshot({ path: join(PUBLIC, name), omitBackground: true });
  await page.close();
  console.log(`public/${name} (${size}px)`);
}
await browser.close();
