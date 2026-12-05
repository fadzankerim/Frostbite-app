# 001 — Hover pokreti samo na uređajima s pravim mišem

- **Status**: DONE (necommitovano)
- **Commit**: eaaadf3
- **Severity**: HIGH
- **Category**: 6. Accessibility (ungated `:hover` motion)
- **Estimated scope**: 18 CSS fajlova, 45 pravila, mehanički

## Problem

Aplikacija je „mobilno prvo“, a 45 `:hover` pravila pomjera elemente (`transform`) bez provjere da uređaj ima hover.
Na dodirnom ekranu tap aktivira lažni hover koji ostaje „zaglavljen“: kartica ostaje podignuta, naljepnica nakrivljena,
dok korisnik ne dodirne nešto drugo. Primjeri:

```css
/* frontend/src/components/tours.css — current */
.tour-card-link:hover { border-color: var(--fun-ink); transform: translate(-2px, -3px); box-shadow: 4px 5px 0 var(--fun-ink); }
/* frontend/src/styles/global.css — current */
.btn:hover { transform: translateY(-1px); }
/* frontend/src/components/feedback.css — current (dijeli pravilo sa stanjem .is-on) */
.rating-option:hover, .rating-option.is-on { transform: translateY(-2px) rotate(-6deg); }
```

## Target

Svako jednolinijsko pravilo najvišeg nivoa čiji selektor sadrži `:hover`, a tijelo `transform`, ide u
`@media (hover: hover) and (pointer: fine)`. Selektori bez `:hover` iz iste liste (npr. `.rating-option.is-on`) ostaju van medija:

```css
.rating-option.is-on { transform: translateY(-2px) rotate(-6deg); }
@media (hover: hover) and (pointer: fine) { .rating-option:hover { transform: translateY(-2px) rotate(-6deg); } }
```

## Repo conventions to follow

- Pravila su jednolinijska; mediji na jednoj liniji, kao `@media (prefers-reduced-motion: reduce) { ... }` u `components/social.css`.
- `:active` povratna informacija (pritisak) ostaje negejtovana: na dodir je ispravna.

## Steps

1. Iz `frontend/src` pokrenuti: `python3 -I ../../plans/gate_hover.py $(grep -rl ":hover" --include=*.css .)` (suho, treba ispisati `total 45`).
2. Ponoviti s `--apply` na kraju.
3. Pravila unutar postojećih `@media` blokova (reduced-motion poništavanja) se ne diraju; skripta preskače sve što nije na nivou 0.

## Boundaries

- Ne mijenjati vrijednosti, samo omotati. Ne dirati `:focus-visible`, `:active`, boje.
- Bez novih ovisnosti. Ako broj nije 45 (kod se promijenio), stati i prijaviti.

## Verification

- **Mechanical**: `cd frontend && npm run check && npm test && npm run build` prolaze.
- **Feel check**: u DevTools uključiti emulaciju dodira (iPhone), tapnuti karticu ture i dugme „Nazad“: ništa ne ostaje podignuto. Na desktopu mišem: hover podizanje radi kao prije.
- **Done when**: `grep -rn ":hover[^{]*{[^}]*transform" --include=*.css frontend/src` vraća samo linije koje počinju s `@media`.
