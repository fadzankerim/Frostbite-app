# 002 — Padajući meniji u budžetu od 150–250ms

- **Status**: DONE (necommitovano)
- **Commit**: eaaadf3
- **Severity**: MEDIUM
- **Category**: 2. Easing & duration
- **Estimated scope**: 4 fajla, po jedna linija + jedan token

## Problem

Padajući paneli koriste `--dur-spring` (540ms, vrijeme smirivanja opruge namijenjeno ulasku stranice/kartica).
Za dropdown je budžet 150–250ms, a ovi se otvaraju desetine puta dnevno:

```css
/* frontend/src/components/layout.css — .user-dropdown */
transition: opacity var(--dur) var(--ease), transform var(--dur-spring) var(--spring), visibility var(--dur);
/* frontend/src/components/bell.css — .bell-panel */
transform-origin: top right; animation: bell-pop var(--dur-spring) var(--spring);
/* frontend/src/components/add-calendar.css — .add-cal-menu */
animation: add-cal-pop var(--dur-spring) var(--spring) both;
/* frontend/src/components/layout.css — mobilni meni, stavke */
.site-nav.is-open .nav-link { animation: rise var(--dur-spring) var(--spring) both; }
```

## Target

Novi token `--dur-pop: 240ms;` u `frontend/src/styles/tokens.css` odmah ispod `--dur-press`. Ista krivulja `--spring`
(kriva bez odskoka; skraćena na 240ms ostaje snažan ease-out). Sva četiri mjesta iznad koriste `var(--dur-pop)` umjesto `var(--dur-spring)`.

## Repo conventions to follow

- Tokeni pokreta žive u `tokens.css` (`--dur`, `--dur-spring`, `--dur-press`).

## Steps

1. `tokens.css`: dodati `  --dur-pop: 240ms;               /* padajući meniji i paneli (budžet 150–250ms) */` ispod `--dur-press`.
2. U četiri citirana pravila zamijeniti `var(--dur-spring)` sa `var(--dur-pop)`.

## Boundaries

- Ne dirati `--dur-spring` na karticama, stranici i dijalozima. Ne mijenjati krivulje.

## Verification

- **Mechanical**: `npm run check && npm test && npm run build`.
- **Feel check**: otvoriti zvono, korisnički meni i „Dodaj u kalendar“ deset puta zaredom: meni je tu prije nego što pogled stigne do njega; u Animations panelu na 10% vidi se širenje iz ugla dugmeta.
- **Done when**: `grep -n "dur-spring" components/bell.css components/add-calendar.css` je prazno, a u `layout.css` ostaje samo na `.site-nav` (cijeli panel).
