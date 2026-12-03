// „Sačuvaj za teren“ (P28): offline paket ture u memoriji pregledača (samo podaci o turi).
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Download } from 'lucide-react';

import { useMe } from '../api/auth';
import { getTour, offlineSupported, saveTour } from '../lib/offline';

export function SaveOffline({ tourId }: { tourId: number }) {
  const { data: me } = useMe();
  const [state, setState] = useState<'unknown' | 'none' | 'saving' | 'saved' | 'error'>('unknown');

  useEffect(() => {
    let alive = true;
    if (offlineSupported()) void getTour(tourId).then((t) => { if (alive) setState(t ? 'saved' : 'none'); });
    return () => { alive = false; };
  }, [tourId]);

  if (!offlineSupported() || !me?.authenticated || state === 'unknown') return null;
  const userId = me.user.id;

  async function save() {
    setState('saving');
    try {
      await saveTour(tourId, userId);
      setState('saved');
    } catch {
      setState('error');
    }
  }

  if (state === 'saved') {
    return (
      <span className="save-offline">
        <Link className="btn btn-sm btn-ghost" to={`/teren/${tourId}`}>Na terenu ✓</Link>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void save()} title="Osvježi rutu, opremu i prognozu">Osvježi</button>
      </span>
    );
  }
  return (
    <span className="save-offline">
      <button type="button" className="btn btn-sm btn-ghost" disabled={state === 'saving'} aria-busy={state === 'saving'}
        onClick={() => void save()}>
        {state === 'saving' ? <span className="spinner" aria-hidden="true" /> : <Download />}Sačuvaj za teren
      </button>
      {state === 'error' && <span className="field-hint" role="alert">Čuvanje nije uspjelo. Pokušajte dok imate signal.</span>}
    </span>
  );
}
