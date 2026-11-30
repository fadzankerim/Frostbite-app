// Izvorni kod service workera (P28) kao tekst: vite.config.ts ga upisuje u dist/sw.js uz verziju
// i spisak za precache. Tekst (a ne zaseban .js) jer config ne smije zavisiti od Node API-ja.
export function swSource(version: string, precache: string[]): string {
  return `// Frostbite service worker (P28): aplikacija se otvara i bez signala, da planinar na terenu vidi
// sačuvane ture (/teren). Verziju i spisak za precache ubacuje build (frontend/vite.config.ts).
//
// Pravila:
// - samo GET zahtjevi na vlastiti origin; /api/ se NIKAD ne kešira i ne presreće (sesija, CSRF,
//   lični podaci idu uvijek mrežom);
// - /assets/ (imena s hashom): prvo keš, inače mreža (i upis u keš);
// - navigacija: prvo mreža; bez mreže sačuvani index.html (React Router prikaže stranicu);
// - podatke tura za teren upisuje sama stranica (src/lib/offline.ts) u DATA keš; ovaj fajl ih ne
//   dira, osim što ih ne briše pri novoj verziji.
const VERSION = ${JSON.stringify(version)};
const SHELL = 'fb-shell-' + VERSION;
const DATA = 'fb-offline-data';
const PRECACHE = ${JSON.stringify(precache)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== DATA && k.startsWith('fb-')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/index.html', { cacheName: SHELL })
      .then((r) => r || Response.error())));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(req, { cacheName: SHELL }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(SHELL).then((c) => c.put(req, copy));
      }
      return res;
    })));
  }
});
`;
}
