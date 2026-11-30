import react from '@vitejs/plugin-react';
import type { Plugin, Rollup } from 'vite';
import { defineConfig } from 'vitest/config';

import { swSource } from './sw/template.ts';

/** Kratak hash (FNV-1a) za verziju keša; dovoljno da se promijeni s promjenom builda. */
function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** Service worker za offline paket ture (P28): sw/template.ts uz verziju i spisak za precache.
 *  Precache je samo ono što treba stranici „Na terenu“ (ulaz aplikacije i stranica /teren sa svim
 *  statičkim uvozima i CSS-om) i latinični fontovi, ne cijela aplikacija. */
function serviceWorker(): Plugin {
  return {
    name: 'frostbite-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const chunks = Object.values(bundle).filter((b): b is Rollup.OutputChunk => b.type === 'chunk');
      const byName = new Map(chunks.map((c) => [c.fileName, c]));
      const roots = chunks.filter((c) => c.isEntry || (c.facadeModuleId ?? '').endsWith('/pages/FieldPages.tsx'));
      if (roots.length < 2) this.error('Service worker: nema ulaza ili stranice FieldPages.');
      const files = new Set<string>();
      const walk = (c: Rollup.OutputChunk) => {
        if (files.has(c.fileName)) return;
        files.add(c.fileName);
        c.viteMetadata?.importedCss.forEach((f) => files.add(f));
        c.imports.forEach((f) => { const d = byName.get(f); if (d) walk(d); });
      };
      roots.forEach(walk);
      Object.keys(bundle).filter((f) => f.endsWith('.woff2') && /-latin(-ext)?-wght/.test(f)).forEach((f) => files.add(f));
      const list = ['/index.html', '/favicon.svg', '/theme-init.js', ...[...files].sort().map((f) => `/${f}`)];
      const version = fnv(Object.keys(bundle).sort().join('\n'));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(version, list) });
    },
  };
}

// React aplikacija je cijeli interfejs (/); Django služi samo JSON API (/api/).
// U razvoju Vite prosljeđuje /api na Django (manage.py runserver), pa sve radi na istom
// originu kao u produkciji - kolačići i CSRF bez CORS-a.
const DJANGO = 'http://127.0.0.1:8000';

export default defineConfig({
  base: '/',
  plugins: [react(), serviceWorker()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: DJANGO, changeOrigin: false } },
  },
  build: {
    sourcemap: false,          // bez izvornog koda u produkciji
    assetsInlineLimit: 0,      // bez data: URI-ja; sve kao zasebne datoteke (CSP)
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
