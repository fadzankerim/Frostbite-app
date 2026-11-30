// Izbor rute iz kataloga planinarskih staza (P27, OpenStreetMap). Admin pretraži stazu, a izbor
// prepiše rutu ture (pa proračun iz P22 popuni parametre). Prethodna ruta se može vratiti.
// Nazivi staza su korisnički sadržaj iz OSM-a: prikazuju se samo kao tekst.
import { useEffect, useId, useState } from 'react';

import { fetchTrail, useTrails, type TrailDetail } from '../api/manage';
import type { LatLng } from '../api/public';
import { formatNumber } from '../lib/format';
import { Notice } from './forms';
import './trails.css';

type Props = {
  clubId: number;
  route: LatLng[];
  onPick: (trail: TrailDetail) => void;
  onUndo: (previous: LatLng[]) => void;
};

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function TrailPicker({ clubId, route, onPick, onUndo }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim(), 300);
  const trails = useTrails(clubId, query, open);
  const [loading, setLoading] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [picked, setPicked] = useState<{ name: string; osmUrl: string; previous: LatLng[] } | null>(null);

  async function pick(trailId: number) {
    setLoading(trailId);
    setError(false);
    try {
      const t = await fetchTrail(clubId, trailId);
      setPicked({ name: t.name, osmUrl: t.osmUrl, previous: route });
      onPick(t);
      setOpen(false);
    } catch {
      setError(true);
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="trail-picker">
      {picked && (
        <Notice kind="ok">
          Ruta je preuzeta sa staze „{picked.name}“ (
          <a className="link" href={picked.osmUrl} target="_blank" rel="noopener noreferrer">OpenStreetMap ↗</a>).
          Provjerite je na mapi i po potrebi doradite.{' '}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onUndo(picked.previous); setPicked(null); }}>
            Vrati prethodnu rutu
          </button>
        </Notice>
      )}
      {!open ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
          Izaberi stazu iz kataloga
        </button>
      ) : (
        <section className="trail-search" aria-label="Katalog planinarskih staza">
          <div className="trail-search-head">
            <label className="field-label" htmlFor={`${id}-q`}>Pretraga staza (naziv, polazište, cilj)</label>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Zatvori</button>
          </div>
          <input id={`${id}-q`} className="input" type="search" value={q} maxLength={80} autoComplete="off"
            placeholder="npr. Bjelašnica, Treskavica, Prenj" onChange={(e) => setQ(e.target.value)} />
          {error && <Notice kind="error">Stazu trenutno nije moguće učitati.</Notice>}
          {trails.isPending ? <p className="muted field-hint">Učitavanje staza…</p>
            : trails.isError ? <Notice kind="error">Katalog staza trenutno nije dostupan.</Notice>
              : trails.data.results.length === 0 ? (
                <p className="muted field-hint">
                  {trails.data.total === 0 && !query ? 'Katalog je prazan (staze se uvoze komandom trails_import).' : 'Nema staza za ovu pretragu.'}
                </p>
              ) : (
                <ul className="trail-list" aria-busy={trails.isFetching}>
                  {trails.data.results.map((t) => (
                    <li key={t.id}>
                      <button type="button" className="trail-item" disabled={loading !== null} onClick={() => void pick(t.id)}
                        aria-busy={loading === t.id}>
                        <span className="trail-name">{t.name}{t.ref && <span className="label-mono tag">{t.ref}</span>}</span>
                        {(t.from || t.to) && <span className="muted trail-ends">{[t.from, t.to].filter(Boolean).join(' → ')}</span>}
                        <span className="mono trail-stats">
                          <span>{formatNumber(t.lengthKm)} km</span>
                          {t.gainM !== null && <span>↑ {formatNumber(t.gainM)} m</span>}
                          {t.maxM !== null && <span>▲ {formatNumber(t.maxM)} m</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          {trails.data && trails.data.total > trails.data.results.length && (
            <p className="muted field-hint">Prikazano {trails.data.results.length} od {trails.data.total}. Suzite pretragu.</p>
          )}
          <p className="muted trail-attr">
            Staze: <a className="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
              © OpenStreetMap saradnici</a> (ODbL). Označene planinarske staze u BiH koje se mogu složiti u jednu liniju.
          </p>
        </section>
      )}
    </div>
  );
}
