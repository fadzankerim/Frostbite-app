# Planovi animacija (improve-animations, commit eaaadf3)

| # | Plan | Ozbiljnost | Status |
|---|------|-----------|--------|
| 001 | [Hover pokreti samo uz pravi miš](001-gate-hover-motion.md) | HIGH | DONE |
| 002 | [Padajući meniji 240ms](002-dropdown-duration.md) | MEDIUM | DONE |
| 003 | [Izlaz dijaloga](003-dialog-exit.md) | LOW | DONE |

Redoslijed: 001 → 002 → 003; nezavisni su, nema konflikata među fajlovima osim `global.css` (001 i 003, različiti blokovi).

Svjesno nije planirano:
- Globalno gašenje animacija pri `prefers-reduced-motion` (1ms) je dokumentovana odluka projekta (skill frostbite-frontend: „ukrasne animacije se gase, sadržaj ostaje“).
- Frosti u onboardingu animira `left/top` (900ms): rijedak ekran, jedan element; LOW, bez plana.
- Kiša u prognozi (`ease-in`): ukrasno padanje, fizički tačno.
