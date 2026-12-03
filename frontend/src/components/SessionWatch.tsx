// Praćenje isteka sesije, bez stalnog indikatora u zaglavlju. Trajanje neaktivnosti javlja server
// (/api/auth/me/ i prijava: sessionSeconds; "Zapamti me" daje dužu sesiju). Upozorenje se pojavi
// tek u zadnje 2 minute; "Ostani prijavljen" šalje jedan zahtjev i time produžava sesiju.
// Kad brojač dođe do nule, provjerava sesiju na serveru i, ako je istekla, vodi na prijavu.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { ME_KEY, resetSession, useMe, type Me } from '../api/auth';
import { api, setCsrfToken } from '../api/client';
import { DEFAULT_SESSION_SECONDS, formatClock, getLastActivity, secondsLeft, subscribeActivity } from '../lib/session';

const WARN_SECONDS = 120;
const EXPIRED_NOTICE = 'Sesija je istekla zbog neaktivnosti. Prijavite se ponovo.';

export function SessionWatch() {
  const last = useSyncExternalStore(subscribeActivity, getLastActivity);
  const { data: me } = useMe();
  const total = me?.sessionSeconds ?? DEFAULT_SESSION_SECONDS;
  const [now, setNow] = useState(() => Date.now());
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const checking = useRef(false);

  const left = secondsLeft(now, last, total);
  const warn = left <= WARN_SECONDS;

  // dok je daleko od isteka, dovoljno je provjeravati rijetko; u zadnje 2 minute svake sekunde
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), warn ? 1000 : 15_000);
    return () => window.clearInterval(id);
  }, [warn]);

  useEffect(() => {
    if (left > 0 || checking.current) return;
    checking.current = true;
    api.get<Me>('/api/auth/me/')
      .then((res) => {
        if (res.authenticated) {
          qc.setQueryData(ME_KEY, res);      // aktivnost u drugom tabu je produžila sesiju
          return;
        }
        setCsrfToken(null);
        resetSession(qc, res);
        const next = location.pathname + location.search;
        navigate(`/prijava?next=${encodeURIComponent(next)}`, { replace: true, state: { notice: EXPIRED_NOTICE } });
      })
      .catch(() => undefined)
      .finally(() => { checking.current = false; });
  }, [left, qc, navigate, location.pathname, location.search]);

  function extend() {
    api.get<Me>('/api/auth/me/').then((res) => qc.setQueryData(ME_KEY, res)).catch(() => undefined);
  }

  if (!warn || left === 0) return null;
  return (
    <div className="session-warning sticker" role="status" aria-live="polite">
      <span>Sesija ističe za <span className="mono">{formatClock(left)}</span> zbog neaktivnosti.</span>
      <button type="button" className="btn btn-sm btn-accent" onClick={extend}>Ostani prijavljen</button>
    </div>
  );
}
