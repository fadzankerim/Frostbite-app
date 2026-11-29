// Ko ide na turu: složeni avatari (kao u kolaborativnim aplikacijama) i dijalog sa spiskom.
// Spisak i profile vide samo suučesnici i vodič ture (server: app/profiles/people.py). Ostali vide
// samo broj i anonimne siluete. Skriveni profili su anonimni "Planinar", bez linka.
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';

import { useTourParticipants, type Participant } from '../api/people';
import { plural } from '../lib/format';

import { AnonAvatar, AvatarArt } from './AvatarArt';
import './participants.css';

const MAX_SHOWN = 6;
const people = (n: number) => `${n} ${plural(n, ['planinar', 'planinara', 'planinara'])}`;

function Face({ p, size }: { p: Participant; size: number }) {
  return p.avatar ? <AvatarArt code={p.avatar} size={size} /> : <AnonAvatar size={size} />;
}

function Stack({ list, total }: { list: { key: string; node: ReactNode }[]; total: number }) {
  return (
    <span className="avatar-stack" aria-hidden="true">
      {list.map((x, i) => <span key={x.key} className="avatar-stack-item" style={{ zIndex: list.length - i }}>{x.node}</span>)}
      {total > list.length && <span className="avatar-stack-more mono">+{total - list.length}</span>}
    </span>
  );
}

function ParticipantsDialog({ tourName, data, dialog }: {
  tourName: string; data: { participants: Participant[]; waitlist: number }; dialog: RefObject<HTMLDialogElement | null>;
}) {
  const titleId = useId();
  return (
    <dialog ref={dialog} className="people-dialog" aria-labelledby={titleId}
      onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="people-dialog-body">
        <div className="people-dialog-head">
          <div>
            <span className="label-mono">Ko ide</span>
            <h2 id={titleId}>{tourName}</h2>
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => dialog.current?.close()} aria-label="Zatvori spisak">✕</button>
        </div>
        <ul className="people-list">
          {data.participants.map((p, i) => (
            <li key={p.id ?? `anon-${i}`}>
              {p.id !== null ? (
                <Link className="people-row" to={`/planinari/${p.id}`} onClick={() => dialog.current?.close()}>
                  <Face p={p} size={44} />
                  <span className="people-name">{p.name}{p.me && <span className="chip chip-fun people-me">Vi</span>}</span>
                  {p.me && p.hidden && <span className="label-mono muted">skriveno drugima</span>}
                  <span className="arrow" aria-hidden="true">→</span>
                </Link>
              ) : (
                <span className="people-row is-anon">
                  <Face p={p} size={44} />
                  <span className="people-name muted">Planinar <span className="label-mono">(skriven profil)</span></span>
                </span>
              )}
            </li>
          ))}
        </ul>
        {data.waitlist > 0 && <p className="muted field-hint">Na listi čekanja: {people(data.waitlist)}.</p>}
      </div>
    </dialog>
  );
}

/** Traka „Ko ide“. `canSee`: korisnik je suučesnik ili vodič (server to ponovo provjerava). */
export function ParticipantsStrip({ tourId, tourName, count, canSee }: { tourId: number; tourName: string; count: number; canSee: boolean }) {
  const q = useTourParticipants(tourId, canSee);
  const dialog = useRef<HTMLDialogElement>(null);
  if (count === 0) return <p className="people-strip muted">Još niko nije prijavljen. Budite prvi!</p>;

  if (!canSee || !q.data) {
    const n = Math.min(count, MAX_SHOWN);
    return (
      <div className="people-strip">
        <Stack list={Array.from({ length: n }, (_, i) => ({ key: String(i), node: <AnonAvatar size={36} /> }))} total={count} />
        <span>
          <strong>{people(count)}</strong> ide na turu
          {!canSee && <span className="muted people-note"> · spisak vide prijavljeni učesnici</span>}
        </span>
      </div>
    );
  }

  const list = q.data.participants.slice(0, MAX_SHOWN).map((p, i) => ({ key: `${p.id ?? 'a'}-${i}`, node: <Face p={p} size={36} /> }));
  return (
    <div className="people-strip">
      <button type="button" className="people-open" onClick={() => dialog.current?.showModal()}
        aria-label={`Ko ide na turu: ${people(q.data.count)}. Otvori spisak`}>
        <Stack list={list} total={q.data.count} />
        <span><strong>{people(q.data.count)}</strong> ide na turu</span>
        <span className="link people-cta">Pogledaj ko <span className="arrow" aria-hidden="true">→</span></span>
      </button>
      <ParticipantsDialog tourName={tourName} data={q.data} dialog={dialog} />
    </div>
  );
}

/** Dugme „Ko ide“ (npr. u „Moje prijave“): spisak se učitava tek na klik. */
export function ParticipantsButton({ tourId, tourName }: { tourId: number; tourName: string }) {
  const [wanted, setWanted] = useState(false);
  const q = useTourParticipants(tourId, wanted);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (wanted && q.data && !dialog.current?.open) dialog.current?.showModal();
  }, [wanted, q.data]);
  return (
    <>
      <button type="button" className="btn btn-sm btn-ghost" disabled={wanted && q.isFetching}
        onClick={() => { if (wanted && q.data) dialog.current?.showModal(); else setWanted(true); }}>Ko ide</button>
      {wanted && q.data && <ParticipantsDialog tourName={tourName} data={q.data} dialog={dialog} />}
    </>
  );
}
