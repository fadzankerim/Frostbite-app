// "Moji podaci" na profilu: izvoz svih vlastitih podataka (JSON) i brisanje naloga.
// Obje radnje traže lozinku. Izvoz se pravi u pregledaču (Blob) iz odgovora API-ja; ništa se ne čuva.
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { useMe } from '../api/auth';
import { ApiError } from '../api/client';
import { useDeleteAccount, useDeleteBlockers, useExportData } from '../api/hiker';
import { Field, Notice, PasswordInput } from './forms';
import { Frosti } from './Frosti';

function downloadJson(data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `frostbite-moji-podaci-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportCard() {
  const exp = useExportData();
  const [password, setPassword] = useState('');
  const errors = exp.error instanceof ApiError ? exp.error.fieldErrors : {};
  const general = exp.error instanceof ApiError && !errors.password ? exp.error.detail : null;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (exp.isPending) return;
    exp.mutate(password, {
      onSuccess: (data) => downloadJson(data),
      onSettled: () => setPassword(''),
    });
  }

  return (
    <form className="card-form form" onSubmit={onSubmit} noValidate>
      <h2>Preuzmi moje podatke</h2>
      <p className="muted">
        Sve što Frostbite čuva o vama u jednoj JSON datoteci: profil (i zdravstvene napomene), prijave na ture,
        članstva, bedževi, postavke obavještenja i evidencija vaših aktivnosti.
      </p>
      {exp.isSuccess && <Notice kind="ok">Datoteka je preuzeta. Čuvajte je na sigurnom, sadrži lične podatke.</Notice>}
      {general && <Notice kind="error">{general}</Notice>}
      <Field label="Lozinka (potvrda)" errors={errors.password}>
        {(p) => <PasswordInput {...p} value={password} onChange={setPassword} autoComplete="current-password" />}
      </Field>
      <button type="submit" className="btn btn-sm" disabled={exp.isPending || !password} aria-busy={exp.isPending}>
        {exp.isPending && <span className="spinner" aria-hidden="true" />}
        Preuzmi podatke (JSON)
      </button>
    </form>
  );
}

function DeleteCard() {
  const blockers = useDeleteBlockers();
  const del = useDeleteAccount();
  const [password, setPassword] = useState('');
  const [sure, setSure] = useState(false);
  const errors = del.error instanceof ApiError ? del.error.fieldErrors : {};
  const general = del.error instanceof ApiError && !Object.keys(errors).length ? del.error.detail : null;
  const blocked = blockers.data?.blockers ?? [];

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (del.isPending || !sure) return;
    del.mutate(password, { onError: () => setPassword('') });
  }

  return (
    <form className="card-form form danger-zone" onSubmit={onSubmit} noValidate>
      <h2>Obriši nalog</h2>
      <p className="muted">Brisanje je <strong>trajno i ne može se poništiti</strong>. Šta se dešava:</p>
      <ul className="danger-list">
        <li>brišu se ime, email, telefon, hitni kontakt i zdravstvene napomene;</li>
        <li>odjavljujete se sa svih predstojećih tura (mjesto dobija prvi s liste čekanja);</li>
        <li>članstva u društvima prestaju, a bedževi i obavještenja se brišu;</li>
        <li>održane ture ostaju u statistici društava kao „Obrisan korisnik“, bez veze s vama.</li>
      </ul>
      {blocked.length > 0 ? (
        <Notice>
          <strong>Nalog još ne može biti obrisan:</strong>
          <ul className="danger-list">{blocked.map((b) => <li key={b}>{b}</li>)}</ul>
        </Notice>
      ) : (
        <>
          {general && <Notice kind="error">{general}</Notice>}
          <Field label="Lozinka (potvrda)" errors={errors.password}>
            {(p) => <PasswordInput {...p} value={password} onChange={setPassword} autoComplete="current-password" />}
          </Field>
          <label className="check-row">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            <span>Razumijem da je brisanje naloga trajno.</span>
          </label>
          <button type="submit" className="btn btn-sm btn-danger" disabled={del.isPending || !sure || !password} aria-busy={del.isPending}>
            {del.isPending && <span className="spinner" aria-hidden="true" />}
            Trajno obriši nalog
          </button>
        </>
      )}
    </form>
  );
}

export function MyDataSection() {
  const { data: me } = useMe();
  const noPassword = me?.authenticated === true && !me.user.hasPassword;
  return (
    <section className="my-data" id="moji-podaci" aria-labelledby="my-data-title">
      <div className="my-data-head">
        <Frosti mood="think" size={56} />
        <div>
          <h2 className="section-title" id="my-data-title">Moji podaci</h2>
          <p className="muted">Vaši podaci pripadaju vama: možete ih preuzeti ili trajno obrisati nalog.</p>
        </div>
      </div>
      {noPassword && (
        <Notice>Nalog je kreiran preko Googlea i još nema lozinku, a izvoz i brisanje traže potvrdu lozinkom.
          Postavite je na <Link className="link" to="/postavke/sigurnost">Lozinka i sigurnost</Link>.</Notice>
      )}
      <div className="profile-grid">
        <ExportCard />
        <DeleteCard />
      </div>
    </section>
  );
}
