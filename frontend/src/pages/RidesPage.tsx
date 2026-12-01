// Dijeljenje prevoza za turu (P29): „nudim prevoz“ / „trebam prevoz“, javljanje, odluka autora i
// kratke poruke za dogovor. Vide samo učesnici i vodič ture; bez telefona, imena kao „Ime I.“.
// Nazivi mjesta, napomene i poruke su korisnički tekst: prikazuju se samo kao tekst.
import { useId, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';

import { ApiError } from '../api/client';
import { parseId } from '../api/public';
import {
  useCreateRide, useDecideRide, useJoinRide, useRemoveRide, useRideMessage, useRides, useWithdrawRide,
  type Ride, type RideKind,
} from '../api/rides';
import { PeopleList, PersonLink } from '../components/PersonLink';
import { Notice, SubmitButton } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { Loading } from '../components/guards';
import { formatDateTime, formatLong, formatTime, plural } from '../lib/format';
import { parseLocal, toLocal } from '../lib/tourDefaults';
import { NotFoundPage } from './StatusPages';
import './pages.css';
import './rides.css';

function errText(e: unknown) {
  return e instanceof ApiError ? e.detail : 'Radnja nije uspjela. Pokušajte ponovo.';
}

function RideForm({ tourId, startAt }: { tourId: number; startAt: string }) {
  const id = useId();
  const create = useCreateRide(tourId);
  const [kind, setKind] = useState<RideKind>('NUDIM');
  const [seats, setSeats] = useState(3);
  const [fromPlace, setFromPlace] = useState('');
  const [departAt, setDepartAt] = useState('');
  const [note, setNote] = useState('');
  const start = toLocal(new Date(startAt));
  const earliest = toLocal(new Date((parseLocal(start)?.getTime() ?? 0) - 24 * 3_600_000));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!create.isPending) create.mutate({ kind, seats, fromPlace, departAt, note });
  }

  return (
    <form className="card-form form ride-form" onSubmit={submit} aria-label="Novi oglas za prevoz">
      <h2>Objavite oglas</h2>
      <fieldset className="ride-kind">
        <legend className="field-label">Šta objavljujete?</legend>
        {(['NUDIM', 'TREBAM'] as const).map((k) => (
          <label key={k} className={`pill-option${kind === k ? ' is-on' : ''}`}>
            <input type="radio" className="sr-only" name={`${id}-kind`} checked={kind === k} onChange={() => setKind(k)} />
            {k === 'NUDIM' ? 'Nudim prevoz' : 'Trebam prevoz'}
          </label>
        ))}
      </fieldset>
      <div className="form-row">
        <div className="field">
          <label className="field-label" htmlFor={`${id}-from`}>Odakle</label>
          <input id={`${id}-from`} className="input" value={fromPlace} maxLength={80} required placeholder="npr. Sarajevo, Ilidža"
            onChange={(e) => setFromPlace(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-seats`}>{kind === 'NUDIM' ? 'Slobodnih mjesta' : 'Koliko osoba'}</label>
          <input id={`${id}-seats`} className="input" type="number" min={1} max={8} step={1} value={seats}
            onChange={(e) => setSeats(Math.max(1, Math.min(8, Number(e.target.value) || 1)))} />
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor={`${id}-time`}>Polazak (nije obavezno)</label>
        <input id={`${id}-time`} className="input" type="datetime-local" value={departAt} min={earliest} max={start}
          onChange={(e) => setDepartAt(e.target.value)} />
      </div>
      <div className="field">
        <label className="field-label" htmlFor={`${id}-note`}>Napomena (nije obavezno)</label>
        <textarea id={`${id}-note`} className="input textarea" rows={2} maxLength={300} value={note}
          placeholder="npr. mjesto u autu za ruksak, polazak s pumpe" onChange={(e) => setNote(e.target.value)} />
      </div>
      {create.isError && <Notice kind="error">{errText(create.error)}</Notice>}
      <SubmitButton pending={create.isPending}>Objavi oglas</SubmitButton>
    </form>
  );
}

function Thread({ tourId, ride }: { tourId: number; ride: Ride }) {
  const id = useId();
  const send = useRideMessage(tourId);
  const [text, setText] = useState('');
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!text.trim() || send.isPending) return;
    send.mutate({ rideId: ride.id, text }, { onSuccess: () => setText('') });
  }
  return (
    <section className="ride-thread" aria-label={`Dogovor: ${ride.owner}, ${ride.fromPlace}`}>
      <p className="ride-members"><span className="label-mono">U dogovoru</span> <PeopleList people={ride.members ?? []} /></p>
      {ride.messages && ride.messages.length > 0 ? (
        <ol className="ride-messages">
          {ride.messages.map((m) => (
            <li key={m.id} className={m.mine ? 'is-mine' : ''}>
              <span className="label-mono">{m.mine ? 'Vi' : <PersonLink person={m.authorUser} variant="inline" />} · {formatTime(m.at)}</span>
              <p>{m.text}</p>
            </li>
          ))}
        </ol>
      ) : <p className="muted field-hint">Još nema poruka. Dogovorite mjesto i vrijeme polaska.</p>}
      <form className="ride-send" onSubmit={submit}>
        <label className="sr-only" htmlFor={`${id}-msg`}>Poruka</label>
        <input id={`${id}-msg`} className="input" value={text} maxLength={500} placeholder="Poruka, npr. čekam kod pumpe u 6:30"
          onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn btn-sm btn-accent" disabled={!text.trim() || send.isPending}>Pošalji</button>
      </form>
      {send.isError && <Notice kind="error">{errText(send.error)}</Notice>}
    </section>
  );
}

function RideCard({ tourId, ride }: { tourId: number; ride: Ride }) {
  const join = useJoinRide(tourId);
  const withdraw = useWithdrawRide(tourId);
  const remove = useRemoveRide(tourId);
  const decide = useDecideRide(tourId);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const offer = ride.kind === 'NUDIM';
  const full = offer && ride.taken >= ride.seats;
  const error = [join, withdraw, remove, decide].find((m) => m.isError)?.error;

  return (
    <li className={`ride-card ride-${offer ? 'offer' : 'need'}${ride.mine ? ' is-mine' : ''}`}>
      <div className="ride-head">
        <span className="label-mono tag ride-kind-tag">{ride.kindLabel}</span>
        <strong>{ride.mine ? 'Vaš oglas' : <PersonLink person={ride.ownerUser} size={24} />}</strong>
      </div>
      <p className="ride-from"><span className="label-mono">Odakle</span> {ride.fromPlace}</p>
      <p className="mono ride-meta">
        {offer ? `${ride.taken}/${ride.seats} ${plural(ride.seats, ['mjesto', 'mjesta', 'mjesta'])} zauzeto` : `${ride.seats} ${plural(ride.seats, ['osoba', 'osobe', 'osoba'])}`}
        {ride.departAt && ` · polazak ${formatDateTime(ride.departAt)}`}
      </p>
      {ride.note && <p className="ride-note">{ride.note}</p>}

      {!ride.mine && (
        <div className="ride-actions">
          {!ride.myJoin ? (
            <button type="button" className="btn btn-sm btn-accent" disabled={full || join.isPending} onClick={() => join.mutate(ride.id)}>
              {full ? 'Nema slobodnih mjesta' : offer ? 'Tražim mjesto' : 'Mogu povesti'}
            </button>
          ) : (
            <>
              <span className={`status-chip ${ride.myJoin.status === 'PRIHVACENO' ? 'status-ok' : ride.myJoin.status === 'ODBIJENO' ? 'status-off' : 'status-wait'}`}>
                {ride.myJoin.label}
              </span>
              {ride.myJoin.status !== 'ODBIJENO' && (
                <button type="button" className="btn btn-sm btn-ghost" disabled={withdraw.isPending} onClick={() => withdraw.mutate(ride.id)}>Povuci</button>
              )}
            </>
          )}
        </div>
      )}

      {ride.mine && (
        <div className="ride-owner">
          {ride.joins && ride.joins.length > 0 ? (
            <ul className="ride-joins" aria-label="Ko se javio">
              {ride.joins.map((j) => (
                <li key={j.id}>
                  <PersonLink person={j.user} size={24} />
                  {j.status === 'CEKA' ? (
                    <span className="ride-decide">
                      <button type="button" className="btn btn-sm btn-accent" disabled={decide.isPending}
                        onClick={() => decide.mutate({ rideId: ride.id, joinId: j.id, accept: true })}>Prihvati</button>
                      <button type="button" className="btn btn-sm btn-ghost" disabled={decide.isPending}
                        onClick={() => decide.mutate({ rideId: ride.id, joinId: j.id, accept: false })}>Odbij</button>
                    </span>
                  ) : <span className={`status-chip ${j.status === 'PRIHVACENO' ? 'status-ok' : 'status-off'}`}>{j.label}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="muted field-hint">Još se niko nije javio.</p>}
          {confirmRemove ? (
            <span className="confirm-inline">
              <span className="label-mono">Ukloniti oglas i dogovor?</span>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => remove.mutate(ride.id)}>Da</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmRemove(false)}>Ne</button>
            </span>
          ) : <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmRemove(true)}>Ukloni oglas</button>}
        </div>
      )}
      {error !== undefined && <Notice kind="error">{errText(error)}</Notice>}
      {ride.messages && <Thread tourId={tourId} ride={ride} />}
    </li>
  );
}

export function RidesPage() {
  const { tourId } = useParams();
  const id = parseId(tourId);
  const rides = useRides(id);
  if (id === null) return <NotFoundPage />;
  if (rides.isPending) return <Loading label="Učitavanje prevoza" />;
  if (rides.isError) return rides.error instanceof ApiError && rides.error.status === 404 ? <NotFoundPage />
    : <div className="container page"><Notice kind="error">Prevoz trenutno nije moguće učitati.</Notice></div>;
  const { tour, canPost } = rides.data;
  const offers = rides.data.rides.filter((r) => r.kind === 'NUDIM');
  const needs = rides.data.rides.filter((r) => r.kind === 'TREBAM');

  return (
    <section className="container page rides-page">
      <Link to="/moje-prijave" className="back label-mono">← Moje prijave</Link>
      <span className="label-mono">Prevoz · {formatLong(tour.startAt)}</span>
      <h1 className="page-title">Prevoz: {tour.name}</h1>
      <p className="muted rides-intro">
        Oglase vide samo učesnici i vodič ove ture, s imenom u obliku „Ime I.“. Dogovor ide porukama ovdje, bez brojeva
        telefona. Sve se briše dan nakon ture.
      </p>
      <div className="rides-toolbar">
        <button type="button" className="btn btn-sm btn-ghost" disabled={rides.isFetching} onClick={() => void rides.refetch()}>
          {rides.isFetching ? 'Osvježavam…' : 'Osvježi'}
        </button>
      </div>
      {canPost && <RideForm tourId={tour.id} startAt={tour.startAt} />}
      {rides.data.rides.length === 0 ? (
        <div className="empty"><Frosti mood="think" size={88} /><p className="muted">Još nema oglasa. Budite prvi!</p></div>
      ) : (
        <div className="rides-cols">
          <section aria-label="Nude prevoz">
            <h2 className="section-title">Nude prevoz <span className="mono muted">({offers.length})</span></h2>
            {offers.length ? <ul className="ride-list">{offers.map((r) => <RideCard key={r.id} tourId={tour.id} ride={r} />)}</ul>
              : <p className="muted">Niko još ne nudi prevoz.</p>}
          </section>
          <section aria-label="Traže prevoz">
            <h2 className="section-title">Traže prevoz <span className="mono muted">({needs.length})</span></h2>
            {needs.length ? <ul className="ride-list">{needs.map((r) => <RideCard key={r.id} tourId={tour.id} ride={r} />)}</ul>
              : <p className="muted">Niko ne traži prevoz.</p>}
          </section>
        </div>
      )}
    </section>
  );
}
