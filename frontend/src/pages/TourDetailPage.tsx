import { Link, useParams, useSearchParams } from 'react-router';
import { BookmarkMinus, BookmarkPlus } from 'lucide-react';

import { useMe } from '../api/auth';
import { ApiError } from '../api/client';
import { useRegisterTour, useSelectionAdd, useSelectionRemove } from '../api/hiker';
import { parseId, useTour, type TourDetail } from '../api/public';
import { Confetti } from '../components/Confetti';
import { Frosti } from '../components/Frosti';
import { AltitudeTicker } from '../components/AltitudeTicker';
import { Notice } from '../components/forms';
import { Loading } from '../components/guards';
import { PeopleList, PersonLink } from '../components/PersonLink';
import { SceneArt } from '../components/SceneArt';
import { ShareTour } from '../components/ShareTour';
import { ElevationProfile } from '../components/ElevationProfile';
import { FitNote, FitTag } from '../components/FitTag';
import { MapView } from '../components/Map';
import { ParticipantsStrip } from '../components/Participants';
import { TourWeather } from '../components/TourWeather';
import { AddToCalendar } from '../components/AddToCalendar';
import { CopyButton } from '../components/CopyButton';
import { DifficultyBadge, SpotsBar } from '../components/TourCard';
import { countdown, formatLong, formatNumber, formatPrice, toDms } from '../lib/format';
import { NotFoundPage } from './StatusPages';
import './pages.css';
import { usePageTitle } from '../lib/pageTitle';

/** Prijava na turu i odabir. Šta je dozvoljeno odlučuje server; ovdje je samo prikaz stanja. */
function RegisterPanel({ t }: { t: TourDetail }) {
  const { data: me } = useMe();
  const register = useRegisterTour(t.id);
  const add = useSelectionAdd();
  const remove = useSelectionRemove();
  const loggedIn = me?.authenticated ?? false;
  const error = [register.error, add.error, remove.error].find((e) => e instanceof ApiError) as ApiError | undefined;
  // ?izvor= (link iz objave na mreži) ide uz prijavu i preživljava prijavu na nalog preko next=
  const [params] = useSearchParams();
  const raw = params.get('izvor') ?? '';
  const source = /^[a-z]{2,12}$/.test(raw) ? raw : '';
  const nextUrl = `/prijava?next=${encodeURIComponent(`/ture/${t.id}${source ? `?izvor=${source}` : ''}`)}`;

  if (register.isSuccess) {
    const waiting = register.data.status === 'NA_LISTI_CEKANJA';
    return (
      <div className="register-done" role="status">
        {!waiting && <Confetti seed={t.id} />}
        <Frosti mood={waiting ? 'think' : 'happy'} size={96} />
        <strong>{waiting ? 'Upisani ste na listu čekanja.' : 'Prijavljeni ste! Vidimo se na stazi.'}</strong>
        {!waiting && <AddToCalendar links={t.calendar} primary />}
        <Link className="btn btn-ghost btn-block" to="/moje-prijave">Moje prijave</Link>
      </div>
    );
  }
  if (t.myRegistration) {
    return (
      <>
        <Notice kind="ok">{t.myRegistration.status === 'PRIJAVLJEN' ? 'Prijavljeni ste na ovu turu.' : 'Na listi ste čekanja.'}</Notice>
        {t.myRegistration.status === 'PRIJAVLJEN' && <AddToCalendar links={t.calendar} />}
        <Link className="btn btn-ghost btn-block" to="/moje-prijave">Moje prijave</Link>
      </>
    );
  }
  if (t.deadlinePassed) return <Notice>Rok za prijavu je istekao.</Notice>;
  if (!t.canRegister) return null;
  if (t.membersOnlyBlocked) {
    return (
      <>
        <Notice>Ova tura je samo za članove društva {t.club.name} s važećim članstvom.</Notice>
        <Link className="btn btn-ghost btn-block" to={`/drustva/${t.club.id}`}>Zatraži članstvo u društvu</Link>
      </>
    );
  }

  return (
    <>
      {error && <Notice kind="error">{error.detail}</Notice>}
      {loggedIn ? (
        <button type="button" className="btn btn-accent btn-block" disabled={register.isPending}
          onClick={() => register.mutate(source || undefined)} aria-busy={register.isPending}>
          {register.isPending && <span className="spinner" aria-hidden="true" />}
          {t.freeSpots > 0 ? 'Prijavi se' : 'Upiši me na listu čekanja'}
          {!register.isPending && <span className="arrow" aria-hidden="true">→</span>}
        </button>
      ) : (
        <Link className="btn btn-accent btn-block" to={nextUrl}>Prijavi se <span className="arrow" aria-hidden="true">→</span></Link>
      )}
      {t.inSelection ? (
        <button type="button" className="btn btn-ghost btn-block" disabled={remove.isPending} onClick={() => remove.mutate(t.id)}>
          <BookmarkMinus />Ukloni iz odabira
        </button>
      ) : (
        <button type="button" className="btn btn-ghost btn-block" disabled={add.isPending} onClick={() => add.mutate(t.id)}>
          <BookmarkPlus />Dodaj u odabir
        </button>
      )}
      {!loggedIn && <p className="field-hint">Za prijavu je potreban nalog. Ture možete odabrati i prije prijave.</p>}
    </>
  );
}

export function TourDetailPage() {
  const { id } = useParams();
  const tourId = parseId(id);
  const tour = useTour(tourId);
  usePageTitle(tour.data?.name);

  if (tourId === null) return <NotFoundPage />;
  if (tour.isPending) return <Loading label="Učitavanje ture" />;
  if (tour.isError) {
    if (tour.error instanceof ApiError && tour.error.status === 404) return <NotFoundPage />;
    return <div className="container page"><Notice kind="error">Turu nije moguće učitati. Pokušajte ponovo.</Notice></div>;
  }
  const t = tour.data;
  const start = t.route[0] ?? null;
  const coords = start ? `${start[0].toFixed(6)}, ${start[1].toFixed(6)}` : null;
  const gmaps = start ? `https://www.google.com/maps/search/?api=1&query=${start[0].toFixed(6)},${start[1].toFixed(6)}` : null;
  const directions = start ? `https://www.google.com/maps/dir/?api=1&destination=${start[0].toFixed(6)},${start[1].toFixed(6)}` : null;
  const left = countdown(t.startAt);

  return (
    <div className="container detail-page">
      <Link to="/ture" className="back label-mono">← Sve ture</Link>
      <div className="banner has-scene"><SceneArt seed={t.id} difficulty={t.difficulty.code} width={800} /></div>

      <header className="detail-head">
        <div className="detail-badges">
          <DifficultyBadge code={t.difficulty.code} label={t.difficulty.label} />
          {t.membersOnly && <span className="label-mono tag">Samo za članove</span>}
          {t.organizer && <span className="label-mono tag tag-fun">Samostalni vodič</span>}
          {left && <span className="label-mono tag tag-accent">Polazak za {left}</span>}
          <FitTag tourId={t.id} />
        </div>
        <h1 className="detail-title">{t.name}</h1>
        <p className="muted">
          {t.organizer ? <PersonLink person={t.organizer} size={24} />
            : <Link className="link" to={`/drustva/${t.club.id}`}>{t.club.name}</Link>}
          {t.region ? ` · ${t.region}` : ''}
        </p>
      </header>

      <div className="detail-grid">
        <div className="detail-main">
          <div className="frame detail-map">
            <div className="frame-bar">
              <span className="label-mono">Ruta · {t.route.length ? `${t.route.length} tačaka` : 'nije ucrtana'}</span>
              {start && <span className="label-mono hide-sm">{toDms(start[0], 'N', 'S')} {toDms(start[1], 'E', 'W')}</span>}
            </div>
            <div className="frame-map">
              {t.route.length >= 2
                ? <MapView label={`Mapa rute ture ${t.name}`} route={t.route} />
                : <div className="map-empty"><span className="label-mono">Ruta za ovu turu još nije ucrtana</span></div>}
            </div>
          </div>

          {coords && (
            <section className="gps">
              <div>
                <span className="label-mono">GPS koordinate polaska</span>
                <p className="mono gps-coords">{coords}</p>
                <p className="muted gps-meta">{t.meetingPoint}</p>
              </div>
              <div className="gps-actions">
                <CopyButton text={coords} />
                {directions && <a className="btn btn-ghost btn-sm" href={directions} target="_blank" rel="noopener noreferrer">Navigacija ↗</a>}
                {gmaps && <a className="btn btn-ghost btn-sm" href={gmaps} target="_blank" rel="noopener noreferrer">Google mape ↗</a>}
                <a className="btn btn-ghost btn-sm" href={`/api/tours/${t.id}/gpx/`} download>GPX</a>
              </div>
            </section>
          )}

          <ul className="stat-grid">
            <li><AltitudeTicker value={t.lengthKm} unit="km" duration={900} decimals={t.lengthKm % 1 ? 1 : 0} /><span className="label-mono">Dužina</span></li>
            <li><AltitudeTicker value={t.elevationGainM} unit="m" duration={1100} /><span className="label-mono">Uspon</span></li>
            <li><span className="mono altitude">{formatNumber(t.durationH)}<span className="altitude-unit"> h</span></span><span className="label-mono">Trajanje</span></li>
            <li><span className="mono altitude price">{formatPrice(t.price)}</span><span className="label-mono">Cijena</span></li>
          </ul>

          <FitNote tourId={t.id} />

          {t.elevation && <ElevationProfile data={t.elevation} />}

          <TourWeather path={`/api/tours/${t.id}/weather/`} hideWhenMissing />

          {t.description && (
            <section className="prose-block"><h2>O turi</h2><p className="prose">{t.description}</p></section>
          )}
          {t.requiredEquipment && (
            <section className="prose-block"><h2>Potrebna oprema</h2><p className="prose">{t.requiredEquipment}</p></section>
          )}

          <section className="prose-block" aria-label="Ko ide na turu">
            <h2>Ko ide</h2>
            <ParticipantsStrip tourId={t.id} tourName={t.name} count={t.maxParticipants - t.freeSpots} canSee={t.canSeeParticipants} />
            {t.canSeeParticipants && (
              <p><Link className="link" to={`/prevoz/${t.id}`}>Prevoz: ponudite ili potražite mjesto u autu →</Link></p>
            )}
          </section>
        </div>

        <aside className="detail-side">
          <div className="side-card">
            <dl className="facts">
              <div><dt className="label-mono">Polazak</dt><dd>{formatLong(t.startAt)}</dd></div>
              <div><dt className="label-mono">Okupljanje</dt><dd>{t.meetingPoint}</dd></div>
              <div><dt className="label-mono">Rok prijave</dt><dd>{formatLong(t.registrationDeadline)}</dd></div>
              <div><dt className="label-mono">Vodič</dt><dd>{t.guidePeople.length ? <PeopleList people={t.guidePeople} /> : 'Još nije određen'}</dd></div>
            </dl>
            <SpotsBar free={t.freeSpots} max={t.maxParticipants} />
            {t.paymentInfo && (
              <div className="payment-info">
                <span className="label-mono">Plaćanje vodiču</span>
                <p>{t.paymentInfo}</p>
                <span className="field-hint">Plaća se direktno vodiču, ne kroz aplikaciju.</span>
              </div>
            )}

            <RegisterPanel t={t} />
          </div>
          <ShareTour tour={t} />
        </aside>
      </div>
    </div>
  );
}
