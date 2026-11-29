// Zvono u zaglavlju: obavještenja u aplikaciji. Linkovi su samo relativne putanje u aplikaciji
// (server ih takve vraća, ovdje se još jednom provjeravaju). Bez osvježavanja u pozadini.
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';

import { INBOX_KEY, useInbox, useMarkRead, type InboxItem } from '../api/notifications';
import { formatDateTime } from '../lib/format';
import { safeNext } from '../lib/safeNext';
import { Frosti } from './Frosti';

import './bell.css';

function BellIcon() {
  return (
    <svg className="bell-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </svg>
  );
}

function Item({ n, onOpen }: { n: InboxItem; onOpen: (n: InboxItem) => void }) {
  const to = n.url ? safeNext(n.url, '') : '';
  const content = (
    <>
      <span className={`bell-dot${n.read ? '' : ' is-unread'}`} aria-hidden="true" />
      <span className="bell-text">
        <strong>{n.title}</strong>
        {n.body && <span className="muted">{n.body}</span>}
        <span className="mono bell-time">{formatDateTime(n.createdAt)}{n.read ? '' : ' · novo'}</span>
      </span>
    </>
  );
  return (
    <li>
      {to
        ? <Link className="bell-item" to={to} onClick={() => onOpen(n)}>{content}</Link>
        : <button type="button" className="bell-item" onClick={() => onOpen(n)}>{content}</button>}
    </li>
  );
}

export function Bell() {
  const qc = useQueryClient();
  const inbox = useInbox(true);
  const markRead = useMarkRead();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();

  // promjena stranice: zatvori panel i osvježi broj ako je stariji od 30 s
  const [lastPath, setLastPath] = useState(location.pathname);
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname);
    setOpen(false);
  }
  useEffect(() => {
    void qc.refetchQueries({ queryKey: INBOX_KEY, stale: true });
  }, [location.pathname, qc]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open) void qc.refetchQueries({ queryKey: INBOX_KEY });      // izričita radnja: uvijek svježe
    setOpen((o) => !o);
  };
  const onOpen = (n: InboxItem) => {
    if (!n.read) markRead.mutate({ ids: [n.id] });
    setOpen(false);
  };

  const unread = inbox.data?.unread ?? 0;
  const items = inbox.data?.results ?? [];
  const label = unread ? `Obavještenja, ${unread} ${unread === 1 ? 'nepročitano' : 'nepročitanih'}` : 'Obavještenja';

  return (
    <div className="bell" ref={ref}>
      <button type="button" className={`bell-btn${unread ? ' has-unread' : ''}`} aria-expanded={open}
        aria-controls="bell-panel" aria-label={label} onClick={toggle}>
        <BellIcon />
        {unread > 0 && <span key={unread} className="count-badge mono bell-count" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      <section id="bell-panel" className={`bell-panel${open ? ' is-open' : ''}`} aria-label="Obavještenja" hidden={!open}>
        <header className="bell-head">
          <span className="label-mono">Obavještenja</span>
          {unread > 0 && (
            <button type="button" className="link-btn" onClick={() => markRead.mutate({ all: true })} disabled={markRead.isPending}>
              Označi sve kao pročitano
            </button>
          )}
        </header>
        {inbox.isError && <p className="bell-empty muted">Obavještenja nije moguće učitati.</p>}
        {!inbox.isError && items.length === 0 && (
          <div className="bell-empty">
            <Frosti mood="think" size={64} />
            <p className="muted">{inbox.isPending ? 'Učitavanje…' : 'Još nema obavještenja.'}</p>
          </div>
        )}
        {items.length > 0 && <ul className="bell-list">{items.map((n) => <Item key={n.id} n={n} onOpen={onOpen} />)}</ul>}
        <footer className="bell-foot">
          <Link to="/postavke/obavjestenja" className="link" onClick={() => setOpen(false)}>Postavke obavještenja</Link>
        </footer>
      </section>
    </div>
  );
}
