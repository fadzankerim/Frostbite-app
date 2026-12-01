// Ocjena ture nakon povratka (1-5 i kratak komentar). Ocjenu daju samo prisutni učesnici, a vidi je
// samo društvo, bez imena. Pravila (ko, do kada) provjerava server; ovdje su samo prikaz i forma.
import { useId, useState, type FormEvent } from 'react';

import { ApiError } from '../api/client';
import { useSaveFeedback, type FeedbackState, type PerceivedDifficulty } from '../api/hiker';
import type { PerceivedCount } from '../api/manage';
import { formatDate } from '../lib/format';

import { Notice } from './forms';
import './feedback.css';

const LABELS = ['', 'Loše', 'Slabo', 'Dobro', 'Vrlo dobro', 'Odlično'];
export const COMMENT_MAX = 1000;

function Star({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true" className={filled ? 'star is-on' : 'star'}>
      <path d="M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.8l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
    </svg>
  );
}

/** Ocjena kao niz zvjezdica (samo prikaz). */
export function RatingStars({ value, size = 18 }: { value: number; size?: number }) {
  return (
    <span className="rating-stars" style={{ height: size }} role="img" aria-label={`Ocjena ${value} od 5`}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} style={{ width: size, height: size }}><Star filled={i <= Math.round(value)} /></span>)}
    </span>
  );
}

function RatingInput({ value, onChange, name }: { value: number; onChange: (v: number) => void; name: string }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <fieldset className="rating-input" onMouseLeave={() => setHover(0)}>
      <legend className="field-label">Ocjena</legend>
      <div className="rating-options">
        {[1, 2, 3, 4, 5].map((i) => (
          <label key={i} className={`rating-option${i <= shown ? ' is-on' : ''}`} onMouseEnter={() => setHover(i)}>
            <input type="radio" className="sr-only" name={name} value={i} checked={value === i} onChange={() => onChange(i)} />
            <Star filled={i <= shown} />
            <span className="sr-only">{i} – {LABELS[i]}</span>
          </label>
        ))}
        <span className="rating-word label-mono" aria-hidden="true">{shown ? LABELS[shown] : 'Odaberite'}</span>
      </div>
    </fieldset>
  );
}

const PERCEIVED: { code: PerceivedDifficulty; label: string }[] = [
  { code: 'LAKSA', label: 'Lakša' }, { code: 'TACNA', label: 'Kao što je navedeno' }, { code: 'TEZA', label: 'Teža' },
];

/** „Koliko ti je tura bila teška?“ (P24): nije obavezno; drugi klik na isti odgovor ga poništava. */
function PerceivedInput({ value, onChange, name }: { value: PerceivedDifficulty | null; onChange: (v: PerceivedDifficulty | null) => void; name: string }) {
  return (
    <fieldset className="perceived-input">
      <legend className="field-label">Koliko vam je tura bila teška u odnosu na navedenu težinu? <span className="muted">(nije obavezno)</span></legend>
      <div className="perceived-options">
        {PERCEIVED.map((o) => (
          <label key={o.code} className={`perceived-option${value === o.code ? ' is-on' : ''}`}>
            <input type="radio" className="sr-only" name={name} value={o.code} checked={value === o.code}
              onChange={() => onChange(o.code)} onClick={() => { if (value === o.code) onChange(null); }} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Zbirno za admina društva: koliko je učesnika turu doživjelo lakšom, kao navedeno ili težom. */
export function PerceivedSummary({ counts }: { counts: PerceivedCount[] }) {
  const total = counts.reduce((n, c) => n + c.count, 0);
  if (!total) return null;
  return (
    <p className="perceived-summary">
      <span className="label-mono">Težina po osjećaju učesnika</span>
      {counts.map((c) => (
        <span key={c.code} className={`perceived-chip perceived-${c.code.toLowerCase()}`}>
          {c.label} <span className="mono">{c.count}</span>
        </span>
      ))}
    </p>
  );
}

/** Ocjena jedne prijave u historiji: poziv, forma, ili vlastita ocjena (kad je rok prošao). */
export function TourFeedback({ registrationId, state }: { registrationId: number; state: FeedbackState }) {
  const save = useSaveFeedback();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(state.rating ?? 0);
  const [comment, setComment] = useState(state.comment);
  const [perceived, setPerceived] = useState<PerceivedDifficulty | null>(state.perceivedDifficulty);
  const [isPublic, setPublic] = useState(state.public);
  const id = useId();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!rating) return;
    save.mutate({ registrationId, rating, comment, perceivedDifficulty: perceived, public: isPublic && comment.trim() !== '' }, { onSuccess: () => setOpen(false) });
  }

  if (!open) {
    return (
      <div className="feedback-bar">
        {state.rating ? (
          <>
            <span className="label-mono">Vaša ocjena</span>
            <RatingStars value={state.rating} />
          </>
        ) : (
          <span>Kako je bilo? <span className="muted">Ocjenu vidi samo društvo, bez vašeg imena.</span></span>
        )}
        {state.canRate && (
          <button type="button" className={`btn btn-sm ${state.rating ? 'btn-ghost' : 'btn-accent'}`}
            onClick={() => { setRating(state.rating ?? 0); setComment(state.comment); setPerceived(state.perceivedDifficulty); setPublic(state.public); save.reset(); setOpen(true); }}>
            {state.rating ? 'Izmijeni' : 'Ocijeni turu'}
          </button>
        )}
        {save.isSuccess && <span className="feedback-thanks" role="status">{save.data.detail}</span>}
      </div>
    );
  }

  return (
    <form className="feedback-form" onSubmit={submit} aria-label="Ocjena ture">
      <RatingInput value={rating} onChange={setRating} name={`${id}-rating`} />
      <PerceivedInput value={perceived} onChange={setPerceived} name={`${id}-perceived`} />
      <div className="field">
        <label className="field-label" htmlFor={`${id}-comment`}>Komentar (nije obavezan)</label>
        <textarea id={`${id}-comment`} className="input textarea" rows={3} maxLength={COMMENT_MAX} value={comment}
          aria-describedby={`${id}-hint`} onChange={(e) => setComment(e.target.value)} />
        <span className="field-hint" id={`${id}-hint`}>
          Šta je bilo dobro, šta bi moglo bolje? Bez imena drugih učesnika. Izmjena je moguća do {formatDate(state.until)}.
          <span className="mono"> {comment.length}/{COMMENT_MAX}</span>
        </span>
      </div>
      <label className="check-field feedback-public">
        <input type="checkbox" checked={isPublic} disabled={!comment.trim()} onChange={(e) => setPublic(e.target.checked)} />
        <span>Objavi komentar na profilu vodiča <span className="muted">(s imenom „Ime I.“, ili kao „Planinar“ ako ti je profil skriven)</span></span>
      </label>
      {save.error instanceof ApiError && <Notice kind="error">{save.error.detail}</Notice>}
      <div className="feedback-actions">
        <button type="submit" className="btn btn-sm btn-accent" disabled={!rating || save.isPending} aria-busy={save.isPending}>
          {save.isPending && <span className="spinner" aria-hidden="true" />}Pošalji ocjenu
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(false)}>Odustani</button>
      </div>
    </form>
  );
}
