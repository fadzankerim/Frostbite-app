# 003 — Dijalozi se zatvaraju blagim nestajanjem, ne „teleportom“

- **Status**: DONE (necommitovano)
- **Commit**: eaaadf3
- **Severity**: LOW
- **Category**: 8. Missed opportunities
- **Estimated scope**: 1 fajl (global.css), jedan blok

## Problem

Tri `<dialog>` elementa imaju ulaznu animaciju, ali pri zatvaranju nestaju u istom frejmu, zajedno sa zatamnjenjem:
`.badge-dialog` (`components/badges.css`), `.people-dialog` (`components/participants.css`), `.tcal-sheet` (`components/tour-calendar.css`).
Komentar u `badges.css` traži da se na samom dijalogu ne animira `transform` (zarobio bi konfete); `opacity` to ne radi.

## Target

```css
/* frontend/src/styles/global.css — iza bloka „Prelazi stranica“ */
/* Dijalozi: izlaz kraći od ulaza, samo opacity (transform na dialogu bi zarobio konfete) */
.badge-dialog, .people-dialog, .tcal-sheet,
.badge-dialog::backdrop, .people-dialog::backdrop, .tcal-sheet::backdrop {
  transition: opacity 180ms var(--ease), display 180ms allow-discrete, overlay 180ms allow-discrete;
}
.badge-dialog:not([open]), .people-dialog:not([open]), .tcal-sheet:not([open]),
.badge-dialog:not([open])::backdrop, .people-dialog:not([open])::backdrop, .tcal-sheet:not([open])::backdrop { opacity: 0; }
```

Bez `@starting-style`: ulaz ostaje na postojećim keyframe animacijama. Preglednici bez `allow-discrete` zatvaraju odmah, kao sada.

## Steps

1. Dodati blok iznad `.center-screen` u `global.css`.

## Boundaries

- Ne dirati ulazne animacije niti JS. Reduced motion već svodi trajanje na 1ms (globalno pravilo).

## Verification

- **Mechanical**: `npm run check && npm test && npm run build`.
- **Feel check**: otvoriti i zatvoriti listu učesnika (Escape i dugme ×): dijalog i pozadina nestaju zajedno za ~180ms; ponovno otvaranje odmah tokom nestajanja radi bez zaglavljivanja.
- **Done when**: zatvaranje sva tri dijaloga je vidljivo izblijeđivanje u Chrome/Safari.
