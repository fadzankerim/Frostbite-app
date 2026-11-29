// „Prikladno za mene“ (P26): da li je tura u zoni vlastitog iskustva ili izazov. Računa server iz
// tura s prisustvom koje je potvrdio vodič; bez iskustva (ili za anonimnog posjetioca) nema ništa.
// Oznaka je savjet: prijavu ne mijenja.
import { useTourFit } from '../api/profile';
import './fit.css';

const TEXT = { ZONA: 'U vašoj zoni', IZAZOV: 'Izazov' } as const;

export function FitTag({ tourId }: { tourId: number }) {
  const { data } = useTourFit();
  const f = data?.tours[String(tourId)];
  if (!f) return null;
  return (
    <span className={`label-mono tag fit-tag fit-${f.fit.toLowerCase()}`} title={f.reasons.join('; ')}>
      <span aria-hidden="true">{f.fit === 'ZONA' ? '✓ ' : '↑ '}</span>{TEXT[f.fit]}
    </span>
  );
}

/** Na stranici ture: oznaka s razlozima (šta tačno prelazi dosadašnje iskustvo). */
export function FitNote({ tourId }: { tourId: number }) {
  const { data } = useTourFit();
  const f = data?.tours[String(tourId)];
  if (!f) return null;
  return (
    <section className={`fit-note fit-${f.fit.toLowerCase()}`} aria-label="Prikladno za mene">
      <span className="label-mono">{f.fit === 'ZONA' ? 'U vašoj zoni' : 'Izazov za vas'}</span>
      <ul>{f.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      {f.fit === 'IZAZOV' && (
        <p className="muted fit-hint">Iz vašeg potvrđenog iskustva na turama. Ako niste sigurni, pitajte vodiča ili društvo prije prijave.</p>
      )}
    </section>
  );
}
