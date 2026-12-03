// Politika privatnosti. Tekst opisuje ono što aplikacija stvarno radi (provjeriti uz svaku izmjenu
// obrade podataka i tada promijeniti POLICY_VERSION u app/accounts/privacy.py). Rukovalac podacima
// dolazi iz okruženja servera (/api/legal/), ne iz koda.
import { Link } from 'react-router';

import { useLegal } from '../api/public';
import { Notice } from '../components/forms';
import { Frosti } from '../components/Frosti';
import { formatDate } from '../lib/format';
import './pages.css';

function Operator() {
  const legal = useLegal();
  if (legal.isPending) return <p className="muted">Učitavanje…</p>;
  const op = legal.data?.operator;
  if (!op?.configured) {
    return <Notice>Podaci o rukovaocu još nisu postavljeni na ovom serveru (probna instanca).</Notice>;
  }
  return (
    <p>
      <strong>{op.name}</strong>
      {op.address && <>, {op.address}</>}
      <br />
      Kontakt za pitanja o privatnosti: <a className="link" href={`mailto:${op.email}`}>{op.email}</a>
    </p>
  );
}

export function PrivacyPage() {
  const legal = useLegal();
  const version = legal.data?.policyVersion;
  return (
    <section className="container page privacy">
      <div className="profile-head">
        <Frosti mood="think" size={80} />
        <div>
          <span className="label-mono">Privatnost{version && ` · verzija ${formatDate(`${version}T12:00:00`)}`}</span>
          <h1 className="page-title">Politika privatnosti</h1>
          <p className="muted page-lead">
            Kratko i bez sitnih slova: koje podatke Frostbite čuva, zašto, ko ih vidi i šta možete s njima.
          </p>
        </div>
      </div>

      <div className="privacy-body">
        <section>
          <h2>1. Ko odgovara za vaše podatke</h2>
          <Operator />
        </section>

        <section>
          <h2>2. Koje podatke čuvamo</h2>
          <ul>
            <li><strong>Nalog:</strong> email, ime i prezime, lozinka (samo kao jednosmjerni heš, nikad u čitljivom obliku).</li>
            <li>
              <strong>Prijava Googleom (ako je koristite):</strong> od Googlea dobijamo samo email, ime i prezime i stalni
              identifikator Google naloga, kojim vas prepoznajemo pri sljedećoj prijavi. Ne dobijamo vašu Google lozinku niti
              pristup drugim Google podacima. Vezu prekidate na <Link className="link" to="/postavke/sigurnost">Postavke → Lozinka i sigurnost</Link>.
            </li>
            <li><strong>Opciono, ako ih unesete:</strong> telefon, hitni kontakt (ime i telefon).</li>
            <li>
              <strong>Zdravstvene napomene</strong> (npr. alergije): posebno osjetljiv podatak. Čuvamo ih <strong>samo uz vašu
              izričitu saglasnost</strong>, koju dajete i povlačite na <Link className="link" to="/postavke/licni-podaci">Postavke → Lični podaci</Link>.
              Povlačenjem saglasnosti napomene se brišu.
            </li>
            <li><strong>Aktivnost u aplikaciji:</strong> prijave na ture i prisustvo, članstva u društvima, uloge (vodič, admin društva), bedževi, postavke obavještenja.</li>
            <li><strong>Profil planinara:</strong> izabrani avatar, nivo i iskustvo (računaju se iz potvrđenog prisustva i bedževa) i izbor da li je profil javan prijavljenim korisnicima.</li>
            <li><strong>Dijeljenje prevoza (ako ga koristite):</strong> oglas (nudim ili trebam prevoz, odakle, broj mjesta, vrijeme polaska, napomena), javljanja na oglase i poruke u dogovoru.</li>
            <li><strong>Izvor prijave:</strong> ako ste na turu došli preko linka iz objave na mreži (npr. Facebook), bilježimo samo naziv mreže, za zbirnu statistiku društva.</li>
            <li><strong>Sigurnost:</strong> evidencija važnih radnji (prijava, izmjene, pristup ličnim podacima) s vremenom i IP adresom.</li>
          </ul>
        </section>

        <section>
          <h2>3. Zašto ih obrađujemo</h2>
          <ul>
            <li><strong>Da bi usluga radila</strong> (nalog, prijave na ture, članstva): bez ovih podataka ne možete koristiti aplikaciju.</li>
            <li><strong>Vaša saglasnost:</strong> zdravstvene napomene, da bi vodič mogao reagovati u slučaju nezgode.</li>
            <li><strong>Sigurnost i sprječavanje zloupotrebe:</strong> evidencija aktivnosti, zaključavanje naloga nakon pogrešnih lozinki.</li>
            <li><strong>Obavještenja:</strong> emailovi o turama i članstvima, koje možete isključiti po vrsti. Sigurnosna obavještenja (npr. promjena lozinke) uvijek stižu.</li>
          </ul>
          <p>Podatke ne prodajemo, ne koristimo za reklame i ne pravimo profile ponašanja.</p>
        </section>

        <section>
          <h2>4. Ko vidi vaše podatke</h2>
          <ul>
            <li><strong>Vodič ture</strong> na koju ste prijavljeni: ime, telefon, hitni kontakt i zdravstvene napomene (samo uz saglasnost), najkasnije do 7 dana nakon ture. Svaki takav pristup se bilježi.</li>
            <li><strong>Admin društva:</strong> vaše ime i status prijave ili članstva, ali ne kontakt ni zdravstvene podatke.</li>
            <li>
              <strong>Samostalni vodič</strong> (organizator ture bez društva, odobren od sistemskog admina): na svojoj turi vidi
              isto što i vodič ture društva i bilježi da li ste mu platili (iznos i kratku napomenu). Plaćanje se ne obavlja
              kroz aplikaciju; vi i vodič se dogovarate direktno.
            </li>
            <li>
              <strong>Prijavljeni korisnici</strong> (klikom na vaše ime bilo gdje u aplikaciji): vaš javni profil, tj. ime s
              inicijalom prezimena, avatar, nivo, bedževe i održane ture na kojima ste bili (naziv, regija, mjesec i godina, polazna
              tačka). Nikad kontakt, zdravstvene napomene, članstva ni buduće prijave. Spisak učesnika ture vide samo suučesnici i
              vodič. Profil možete sakriti u <Link className="link" to="/postavke/privatnost">Postavke → Privatnost</Link>; tada
              ste na spiskovima anonimni „Planinar“, bez linka. Profil vodiča je uvijek javan jer vodič nudi uslugu planinarima.
            </li>
            <li>
              <strong>Dijeljenje prevoza:</strong> oglas s vašim imenom u obliku „Ime I.“ vide učesnici i vodič te ture (i kad je
              profil sakriven, jer je objava oglasa ili javljanje vaša svjesna radnja). Ko se javio vidi samo autor oglasa, a
              poruke samo autor i prihvaćeni. Telefon se nikad ne prikazuje; tekst poruke ne ide u email.
            </li>
            <li><strong>Sistemski admin:</strong> podaci naloga i evidencija aktivnosti, radi sigurnosti platforme.</li>
            <li>
              <strong>Tehnički pružaoci usluga:</strong> server (hosting u EU) i servis za slanje emailova. Podloge mape učitavaju se
              direktno s Esri, OpenStreetMap i OpenTopoMap servera, pa ti servisi vide IP adresu vašeg pregledača.
            </li>
            <li>Dugmad „Podijeli“ otvaraju društvenu mrežu tek kad ih kliknete; na stranici nema skripti društvenih mreža.</li>
            <li>„Dodaj u Google kalendar“ i „Outlook.com“ šalju toj usluzi naziv, vrijeme, mjesto okupljanja i opis ture tek kad ih kliknete; .ics datoteka se ne šalje nikome.</li>
          </ul>
        </section>

        <section>
          <h2>5. Kolačići i pohrana u pregledaču</h2>
          <p>
            Koristimo samo neophodne kolačiće: sesiju prijave i zaštitu od lažnih zahtjeva (CSRF). Sesija ističe nakon
            2 sata neaktivnosti ili zatvaranjem pregledača; ako pri prijavi izaberete „Zapamti me“, ostaje do 14 dana
            neaktivnosti na tom uređaju. U pregledaču se pamti još izbor svijetle ili tamne teme. Nema analitičkih ni reklamnih
            kolačića, pa ni banera za pristanak.
          </p>
          <p>
            Ako na turi na koju idete ili koju vodite izaberete „Sačuvaj za teren“, podaci o toj turi (ruta, mjesto polaska,
            oprema, profil visine, imena vodiča i vremenska prognoza) se čuvaju u memoriji vašeg pregledača, da budu dostupni
            bez signala. Tu nema podataka o drugim učesnicima, vašoj prijavi ni QR koda. Sačuvane ture se brišu pri odjavi,
            dan nakon ture ili kad ih sami uklonite na stranici „Na terenu“.
          </p>
        </section>

        <section>
          <h2>6. Koliko dugo čuvamo podatke</h2>
          <ul>
            <li>Podatke naloga dok nalog ne obrišete.</li>
            <li>Obavještenja u aplikaciji: pročitana 30 dana, ostala najviše 90 dana. Kod za obnavljanje lozinke: 15 minuta.</li>
            <li>Oglasi, javljanja i poruke o prevozu: do dana nakon ture (ili ranije, kad se tura otkaže ili se odjavite s ture).</li>
            <li>
              Evidenciju aktivnosti čuvamo radi sigurnosti. Nakon brisanja naloga ostaje, ali više nije povezana s vašim
              imenom ni emailom.
            </li>
          </ul>
        </section>

        <section>
          <h2>7. Vaša prava</h2>
          <ul>
            <li><strong>Pristup i prenosivost:</strong> preuzmite sve svoje podatke na <Link className="link" to="/postavke/podaci">Postavke → Moji podaci</Link>.</li>
            <li><strong>Ispravka:</strong> lične podatke mijenjate na profilu.</li>
            <li><strong>Brisanje:</strong> nalog trajno brišete na profilu → Moji podaci.</li>
            <li><strong>Povlačenje saglasnosti</strong> za zdravstvene napomene, bilo kada, na profilu.</li>
            <li><strong>Obavještenja:</strong> svaku vrstu emaila možete isključiti na profilu ili linkom iz samog emaila.</li>
            <li>Ako smatrate da su vaša prava povrijeđena, možete se obratiti rukovaocu (gore) ili Agenciji za zaštitu ličnih podataka u Bosni i Hercegovini.</li>
          </ul>
        </section>

        <section>
          <h2>8. Kako štitimo podatke</h2>
          <p>
            Sva komunikacija ide preko HTTPS-a. Lozinke se čuvaju kao heš, nalog se privremeno zaključava nakon više pogrešnih
            lozinki, a lični podaci drugih korisnika dostupni su samo ulogama kojima su nužni. Izvoz podataka i brisanje
            naloga traže potvrdu lozinkom.
          </p>
        </section>

        <section>
          <h2>9. Izmjene politike</h2>
          <p>
            Kad se promijeni način obrade podataka, mijenjamo i ovu stranicu i datum verzije na vrhu. Za izmjene koje
            traže vašu novu saglasnost, pitaćemo vas ponovo.
          </p>
        </section>
      </div>
    </section>
  );
}
