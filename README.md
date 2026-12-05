# Frostbite

Web aplikacija za planinarska društva, ture i vodiče. 

Planinarska društva objavljuju ture, upravljaju vodičima i članovima. Planinari pronalaze ture na mapi, prijavljuju se na jednu ili više njih i učlanjuju se u društva. Vodiči vode ture i imaju uvid u podatke o učesnicima, a sistemski admin odobrava društva i prati sigurnost platforme.


---

## Sadržaj

- [Funkcionalnosti](#funkcionalnosti)
- [Tehnologije](#tehnologije)
- [Struktura projekta](#struktura-projekta)
- [Lokalno pokretanje](#lokalno-pokretanje)
- [Pokretanje u Dockeru](#pokretanje-u-dockeru)
- [JSON API](#json-api)
- [Frontend (React)](#frontend-react)
- [Demo nalozi](#demo-nalozi)
- [Testovi](#testovi)
- [Produkcija (VPS)](#produkcija-vps)
- [Sigurnost](#sigurnost)
- [Česti problemi](#česti-problemi)

---

## Funkcionalnosti

| Uloga | Šta može |
|---|---|
| **Javnost** (bez prijave) | Pregled tura u narednih 30 dana na mapi i u listi, pretraga i filteri, detalji ture sa rutom, GPS koordinatama i GPX izvozom, pregled društava, registracija |
| **Planinar** | Prijava na jednu ili više tura (lista čekanja kad je tura puna), odjava do roka, zahtjev za članstvo, zahtjev za registraciju društva, profil sa hitnim kontaktom i zdravstvenim napomenama |
| **Vodič** | Prijava za vođenje tura svog društva, lista učesnika sa ličnim podacima (samo za ture koje vodi, do 7 dana nakon ture), zatvaranje prijava, evidencija prisustva, izvještaj sa ture |
| **Admin društva** | Analitika društva, ture (crtanje rute klikom na mapu ili uvoz GPX), objava i otkazivanje, vodiči (odobravanje i direktna dodjela), članstva, profil društva |
| **Sistemski admin** | Analitika platforme i sigurnosni pokazatelji, odobravanje i suspenzija društava, blokiranje naloga, evidencija aktivnosti |

Detaljna prava svake uloge (funkcionalnosti F01 do F31) definisana su u sigurnosnoj politici, u dokumentu *Definicija aplikacije, sigurnosna politika i plan izvedbe*.

## Tehnologije

| Sloj | Tehnologija |
|---|---|
| Backend | Python 3.12+ (server: 3.14), Django 6.1 + Django REST Framework (samo JSON API), Gunicorn |
| Baza | PostgreSQL 18 (produkcija), SQLite (lokalni razvoj) |
| Web server | Nginx (TLS 1.2/1.3, sigurnosna zaglavlja, CSP) |
| Frontend | React 19, TypeScript, Vite, React Router, TanStack Query; vlastiti CSS (tokeni, svijetla i tamna tema), fontovi Geist |
| Mape | Leaflet 1.9.4 (npm paket, dio builda), podloge Esri World Topo, OpenTopoMap, OpenStreetMap |
| Grafika | crtani SVG elementi iz koda: maskota Frosti, generisane ilustracije planina, grafikoni |
| Infrastruktura | Docker Compose (Nginx, Django/Gunicorn, PostgreSQL, notifier); produkcija na VPS-u u EU s javnim domenom |


## Struktura projekta

```
.
├── app/                        Django: samo JSON API (/api/)
│   ├── frostbite/              postavke, glavni URL-ovi, zajednička API pravila
│   ├── accounts/               korisnici, prijava, zaključavanje naloga, pravila pristupa
│   ├── clubs/                  društva i članstva
│   ├── tours/                  ture, prijave, lista čekanja, odabir, GPX
│   ├── panel/                  vodič, admin društva, sistemski admin, analitika (*_service.py)
│   ├── badges/                 bedževi (pravila i dodjela na serveru)
│   ├── notifications/          email obavještenja (outbox) i zvono u aplikaciji
│   ├── social/                 „Podijeli turu“: tekst objave po mreži iz šablona
│   ├── audit/                  evidencija aktivnosti (samo dodavanje)
│   └── requirements.txt
├── frontend/                   React aplikacija (cijeli interfejs)
│   ├── src/api/                pozivi API-ja (jedan klijent: same-origin, CSRF)
│   ├── src/pages/              stranice po ulogama
│   ├── src/components/         mapa, kartice, maskota, ilustracije, grafikoni
│   └── src/styles/tokens.css   sve boje (bez gradijenata)
├── docker/nginx/               Nginx za Docker (TLS, zaglavlja, CSP, React + /api/)
├── docker/e2e.sh               E2E testovi nad zasebnim Docker stackom (s Mailpitom)
├── docker-compose.yml          Nginx + Django/Gunicorn + PostgreSQL + notifier
├── docker-compose.e2e.yml      izmjene za E2E stack
└── primjer-ruta.gpx            primjer GPX datoteke za testiranje uvoza rute
```

Važna mjesta u kodu:

- `app/accounts/permissions.py`: centralna pravila pristupa (koje društvo, koja tura, koja uloga)
- `app/accounts/backends.py`: prijava i zaključavanje naloga
- `app/tours/services.py`: prijava i odjava sa ture (transakcije i lista čekanja)
- `app/panel/*_service.py`: pravila panela vodiča, admina društva i sistemskog admina
- `app/frostbite/settings.py`: sve sigurnosne postavke Django-a
- `frontend/src/api/client.ts`: jedini HTTP klijent (samo `/api/`, CSRF token u memoriji)
- `.claude/skills/frostbite-frontend/SKILL.md`: pravila dizajna i sigurnosti za frontend

## Lokalno pokretanje

Potrebno: **Python 3.12 ili noviji**, **Node.js 24** i `git`. PostgreSQL nije potreban; lokalno se koristi SQLite.

```bash
# 1. Preuzmite projekat
git clone <adresa-repozitorija> frostbite
cd frostbite

# 2. Django API: okruženje, paketi, baza i demo podaci
cd app
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_demo
.venv/bin/python manage.py runserver          # API na :8000 (terminal 1)

# 3. React interfejs (terminal 2)
cd frontend
npm ci
npm run dev
```

Aplikacija je dostupna na **http://localhost:5173**. Vite prosljeđuje `/api` na Django, pa sve radi
na istom originu kao u produkciji (kolačići i CSRF bez CORS-a).

Na Windowsu umjesto `.venv/bin/python` koristite `.venv\Scripts\python`.

**Ponovno postavljanje demo podataka:**

```bash
rm dev.sqlite3
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_demo
```

**Nalog sistemskog admina bez demo podataka** (jedini način; ne može se kreirati kroz web aplikaciju):

```bash
.venv/bin/python manage.py create_system_admin
```

## Pokretanje u Dockeru

Potrebno: Docker sa Compose pluginom. Aplikacija radi u produkcijskom režimu (PostgreSQL, HTTPS, `__Host-` kolačići).

```bash
cp .env.example .env          # upišite DJANGO_SECRET_KEY i DB_PASSWORD
docker compose up -d --build
docker compose exec backend python manage.py create_system_admin
```

Aplikacija je na `https://localhost` (samopotpisani certifikat, pregledač će tražiti potvrdu).

Compose projekat se zove `frostbite-app` (image-i `frostbite-app-backend` i `frostbite-app-web`,
volume `frostbite-app_db-data`), da se ne bi miješao sa stackom fakultetskog projekta (`frostbite`).
Oba stacka koriste portove 80/443, pa prije pokretanja ovog ugasite onaj drugi (`docker compose down`
u njegovom folderu).

| Servis | Uloga | Izložen |
|---|---|---|
| `web` | Nginx: TLS, sigurnosna zaglavlja, CSP, rate limit, React aplikacija, `/api/` -> backend | 80, 443 |
| `backend` | Django + Gunicorn (3 procesa × 4 niti), ne-root korisnik, datotečni sistem samo za čitanje, healthcheck na `/api/health/` | ne |
| `db` | PostgreSQL 18 na internoj mreži bez izlaza na internet | ne |

Backend pri svakom pokretanju izvrši `check --deploy`, migracije, `badges_backfill` (samo novi bedževi
iz kataloga; cijela istorija uz `--all`) i `clearsessions`. Istekle sesije notifier briše i svake minute.
`web` i `notifier` čekaju da backend prođe healthcheck (`/api/health/`: proces i baza).

Nginx dodatno: `/robots.txt` i `/sitemap.xml` (pravi ih Django iz javnih tura i `FROSTBITE_PUBLIC_URL`),
pregled linka ture za društvene mreže (botovi WhatsAppa, Facebooka i sl. za `/ture/<id>` dobijaju
Open Graph oznake iz `/api/tours/<id>/preview/`) i kompresija javnih lista (`/api/tours/`, `/api/clubs/`).
Pravi certifikat: stavite `fullchain.crt` i `privkey.key` u `./certs` i u `docker-compose.yml`
zamijenite volume `certs` sa `./certs:/etc/nginx/certs:ro`.

Korisne komande:

```bash
docker compose logs -f backend                    # logovi
docker compose exec backend python manage.py shell
docker compose down                               # zaustavljanje (podaci ostaju)
docker compose down -v                            # zaustavljanje i BRISANJE baze
```

`seed_demo` ne radi u Dockeru jer odbija PostgreSQL bazu. Demo podaci su samo za lokalni razvoj.

## JSON API

Django služi samo JSON API pod `/api/` (Django REST Framework); interfejs je React aplikacija.
Autentikacija: Django sesija u `HttpOnly` kolačiću, bez JWT-a i bez tokena u pregledaču.
Svaki zahtjev koji mijenja stanje mora imati zaglavlje `X-CSRFToken`, i za neprijavljene
korisnike (zaštita od login CSRF-a). API prima i vraća samo JSON, i ništa nije dozvoljeno bez prijave
osim endpointa koji to izričito dozvoljavaju.

| Metoda | Putanja | Opis |
|---|---|---|
| GET | `/api/auth/csrf/` | `{"csrfToken"}`; CSRF kolačić je HttpOnly, pa se token dobija ovdje |
| GET | `/api/auth/me/` | `{"authenticated", "user": {id, email, firstName, lastName, roles}}` |
| POST | `/api/auth/login/` | `{"email", "password"}` → podaci korisnika i **novi** `csrfToken` |
| POST | `/api/auth/logout/` | 204, sesija se briše |
| POST | `/api/auth/register/` | `{"email", "firstName", "lastName", "phone", "password", "passwordConfirm"}` → 201 |
| POST | `/api/auth/password-reset/` | `{"email"}` → uvijek isti odgovor; ako aktivan nalog postoji, 8-cifreni kod stiže emailom (503 bez EMAIL_HOST u produkciji) |
| POST | `/api/auth/password-reset/confirm/` | `{"email", "code", "password", "passwordConfirm"}`; kod važi 15 min, 5 pokušaja, najviše 3 koda na sat; sistemski admin i blokiran nalog ne mogu |
| GET | `/api/tours/` | javne ture društava i odobrenih samostalnih vodiča (`?q, difficulty, club, host=drustva|samostalni, date_from, date_to`; neispravan filter → 400); `club` je `{id, name}` domaćina (id null za samostalnog vodiča), `organizer` je osoba ili null |
| GET | `/api/tours/<id>/` | detalji javne ture (ruta, vodiči samo imenom, vlastita prijava) |
| GET | `/api/tours/<id>/gpx/` | ruta javne ture kao GPX datoteka |
| GET | `/api/tours/<id>/weather/` | prognoza za termin i polaznu tačku javne ture (MET Norway, keš na serveru; `available` ili `reason`: `no_location`, `past`, `later`, `unavailable`) |
| GET | `/api/tours/<id>/calendar.ics` | javna tura kao događaj za kalendar (iCalendar, podsjetnik 12 h prije) |
| GET | `/api/tours/filters/` | težine i odobrena društva za filtere |
| GET | `/api/tours/stats/` | zbirne brojke za početnu |
| GET | `/api/clubs/`, `/api/clubs/<id>/` | odobrena društva, javni profil i njihove ture |
| POST | `/api/tours/<id>/register/` | prijava na turu (puna tura → lista čekanja) · planinar; opciono `{"source"}` iz `?izvor=` (facebook, instagram, whatsapp, viber, email; ostalo = direktno) |
| GET | `/api/me/tour-fit/` | „Prikladno za mene“: za svaku javnu turu `ZONA` ili `IZAZOV` s razlozima, iz vlastitih tura s potvrđenim prisustvom (`profiles/fit.py`); bez iskustva prazno · planinar |
| GET | `/api/tours/<id>/offline/` | offline paket ture („Sačuvaj za teren“): samo podaci o turi (ruta, polazak, oprema, profil visine, vodiči, prognoza), bez ičega o učesnicima i bez QR koda; samo ko ide na turu (i lista čekanja) ili je odobren vodič, do dana nakon ture · planinar, vodič |
| GET, POST | `/api/tours/<id>/rides/` | dijeljenje prevoza: oglasi ture (vide samo učesnici i vodič; ime „Ime I.“; javljanja vidi autor, poruke autor i prihvaćeni) i objava oglasa `{kind: NUDIM\|TREBAM, seats 1-8, fromPlace, departAt?, note?}` (jedan po turi) · planinar, vodič |
| DELETE | `/api/tours/<id>/rides/<r>/` | uklanjanje vlastitog oglasa · autor |
| POST, DELETE | `/api/tours/<id>/rides/<r>/join/` | javljanje na oglas i povlačenje · učesnik |
| POST | `/api/tours/<id>/rides/<r>/joins/<j>/decide/` | `{accept: bool}`; na „nudim“ ne više od broja mjesta · autor |
| POST | `/api/tours/<id>/rides/<r>/messages/` | poruka u dogovoru (do 500 znakova) · autor i prihvaćeni |
| GET | `/api/me/registrations/` | vlastite prijave (predstojeće sa `canCancel`, historija sa `feedback`: može li se ocijeniti, do kada, vlastita ocjena; `checkin`: QR kod za prisustvo sedmicu prije polaska do kraja ture) · planinar |
| POST | `/api/me/registrations/<id>/cancel/` | odjava do roka; prvi sa liste čekanja dobija mjesto · planinar |
| POST | `/api/me/registrations/<id>/feedback/` | `{"rating": 1-5, "comment", "perceivedDifficulty": "LAKSA" \| "TACNA" \| "TEZA" \| null}`: ocjena ture nakon povratka (težina po osjećaju nije obavezna); samo prisutni, do 30 dana od polaska, izmjena do roka · planinar |
| GET, POST | `/api/selection/` | odabir više tura (sesija, dijeli se sa starim stranicama); POST `{"tourId"}` |
| DELETE | `/api/selection/<id>/` | ukloni turu iz odabira |
| POST | `/api/selection/confirm/` | prijava na sve odabrane ture, rezultat po turi · planinar |
| POST | `/api/clubs/<id>/membership/` | zahtjev za članstvo · planinar |
| GET | `/api/me/memberships/` | vlastita članstva i zahtjevi · planinar |
| GET, POST | `/api/clubs/request/` | zahtjev za registraciju društva (najviše jedan na čekanju) · planinar |
| GET, PUT | `/api/me/avatar/` | nivo i iskustvo (`profiles/levels.py`, samo iz potvrđenih podataka) i katalog avatara; PUT `{"avatar"}` samo za otključan avatar |
| GET, PUT | `/api/me/privacy/` | `{"profilePublic", "locked"}`: da li prijavljeni korisnici vide moj profil (zadano da; skriven = anoniman „Planinar“; vodič ne može sakriti profil, `locked`) |
| GET, PUT | `/api/me/about/` | „O meni“ na javnom profilu: `{bio (500), city (80), social {instagram, facebook, strava, website}, showClubs}`; samo provjereni https linkovi |
| POST | `/api/me/reviews/<id>/report/` | vodič prijavljuje javnu recenziju sa svog profila sistemskom adminu |
| GET, POST, PUT | `/api/organizer/profile/` | samostalni vodič: moj zahtjev/status (`null` bez zahtjeva), novi zahtjev (licenca, izdavalac, iskustvo, regije, opis, način plaćanja; ponovo tek nakon odbijanja), izmjena kad je odobren (licenca zaključana) · planinar |
| GET, POST | `/api/organizer/tours/` | ture samostalnog vodiča (isti oblik kao `/api/manage/<c>/tours/`; nova tura je NACRT, organizator je njen odobreni vodič, bez „samo za članove“); isto i `tours/<id>/`, `transition/`, `weather/`, `share/`, `calendar/`, `route-stats/`, `trails/` · odobren organizator |
| POST | `/api/organizer/tours/<id>/payments/<reg>/` | evidencija uplate učesnika: `{paid, amount? (zadano cijena), note?}`; samo prijavljeni na vlastitu turu · organizator |
| GET | `/api/organizer/earnings/` | zarada: naplaćeno, očekivano (neplaćeni na predstojećim), nenaplaćeno (prisutni neplaćeni na održanim), 12 mjeseci i pregled po turama · organizator |
| GET | `/api/tours/<id>/participants/` | ko ide na turu: samo za planinare s aktivnom prijavom na istu turu i vodiča ture, inače 404; ime s inicijalom, avatar (`profiles/people.py`) |
| GET | `/api/hikers/<id>/` | profil korisnika: sekcija vodiča (`guide`: licenca provjerena, iskustvo, vođene ture, prosjek ocjena od 3 ocjene, predstojeće ture, javne recenzije uz pristanak autora), nivo, bedževi, statistika, regije, održane ture (mjesec, polazna tačka), „O meni“, društva (vodič/admin uvijek, članstva uz `showClubs`), godina po mjesecima, najviše tačke, nedavno i zajedničke ture; vidi ga svaki prijavljeni korisnik (vodič uvijek), skriven profil 404. Gdje god API vraća osobu, uz ime je i `person` `{id, name, avatar}` (`id` null kad profil nije dostupan) |
| GET, PUT | `/api/me/profile/` | vlastiti profil (email, uloge i status se ne mogu mijenjati) |
| POST | `/api/me/password/` | promjena lozinke uz staru; ostale sesije se odjavljuju |
| POST | `/api/me/export/` | `{"password"}` → svi vlastiti podaci kao JSON (uključuje zdravstvene napomene); bilježi se |
| GET, POST | `/api/me/delete/` | GET: šta sprečava brisanje; POST `{"password", "confirm": true}`: nepovratna anonimizacija naloga i odjava |
| GET | `/api/legal/` | verzija politike privatnosti i rukovalac podacima (iz okruženja) |
| GET, PUT | `/api/me/notifications/` | postavke obavještenja za kategorije vlastitih uloga (`odmah`, `pregled`, `iskljuceno`); sigurnosna se ne može isključiti |
| GET | `/api/me/inbox/` | zvono: broj nepročitanih i posljednjih 30 obavještenja u aplikaciji |
| POST | `/api/me/inbox/read/` | `{"ids": [..]}` ili `{"all": true}`; samo vlastita obavještenja |
| POST | `/api/notifications/unsubscribe/` | `{"token"}`: odjava od jedne kategorije sa stranice `/obavjestenja/odjava` |
| POST | `/api/notifications/unsubscribe/<token>/` | odjava jednim klikom iz email klijenta (RFC 8058, bez CSRF-a; ovlaštenje je potpisan token) |
| GET | `/api/badges/` | katalog bedževa (javno) i ukupan broj dodijeljenih |
| GET | `/api/me/badges/` | vlastiti bedževi uloga korisnika: `earned`, `seen`, `progress`/`goal` |
| POST | `/api/me/badges/seen/` | označi nove bedževe kao viđene |
| GET | `/api/guide/` | ture koje vodič vodi i ture vlastitih društava bez vodiča · vodič |
| GET | `/api/guide/calendar/?month=YYYY-MM` | kalendar vodiča za mjesec (zadano tekući, Sarajevo): ture koje vodi, prijave za vođenje i ture društava bez vodiča (`role`, `canOpen`, `canApply`), regija i popunjenost, zbir km i uspona · vodič |
| GET | `/api/guide/tours/<id>/` | učesnici sa ličnim podacima (samo odobreni vodič, do 7 dana nakon ture; pristup se bilježi) |
| GET | `/api/guide/tours/<id>/weather/` | prognoza za turu koju vodič vodi (i kad prijave nisu otvorene) · vodič |
| POST | `/api/guide/tours/<id>/apply/` · `close/` · `attendance/` · `report/` | prijava za vođenje, zatvaranje prijava, prisustvo `{"present": [id]}`, izvještaj `{"text"}` |
| POST | `/api/guide/tours/<id>/checkin/` | `{"code"}`: QR kod planinara (potpisan, `tours/checkin.py`) → prisutan; samo vodič ture, na dan ture; kod tuđe ture 400 bez podataka o osobi |
| GET | `/api/manage/` | društva kojima korisnik upravlja · admin društva |
| GET | `/api/manage/<c>/` | analitika društva (faze, popunjenost, procjena prihoda, serije po mjesecu, prijave po izvoru i prosjek ocjena u 90 dana) |
| GET | `/api/manage/<c>/calendar/?month=YYYY-MM` | kalendar društva za mjesec (zadano tekući, Sarajevo): sve ture uključujući nacrte i otkazane, popunjenost, lista čekanja, odobreni vodiči i prijave vodiča · admin društva |
| GET | `/api/manage/<c>/trails/?q=` | katalog planinarskih staza iz OpenStreetMapa (pretraga bez dijakritika, najviše 20; bez rute) · admin društva |
| GET | `/api/manage/<c>/trails/<id>/` | staza s rutom (do 500 tačaka) i linkom na OSM relaciju · admin društva |
| POST | `/api/manage/<c>/route-stats/` | proračun iz rute za formu ture: dužina, uspon i spust, najviša i najniža tačka, najstrmiji dio, profil visine, prijedlog trajanja (DIN 33466) i težine s razlozima (`terrain/difficulty.py`); ništa se ne čuva; `elevation` je `null` bez pločica visina |
| GET, POST | `/api/manage/<c>/tours/` | ture društva; kreiranje (uvijek NACRT; ruta kao lista `[lat, lng]`, najviše 500 tačaka) |
| GET, PUT | `/api/manage/<c>/tours/<id>/` | detalji (prijave samo imenom i statusom; ocjene učesnika zbirno i bez imena) i izmjena (samo nacrt/objavljena/zatvorena) |
| GET | `/api/manage/<c>/tours/<id>/weather/` | prognoza za turu društva · admin društva |
| POST | `/api/manage/<c>/tours/<id>/transition/` · `guides/assign/` · `guides/<app>/decide/` | objava/zatvaranje/otkazivanje, dodjela i odobravanje vodiča |
| GET, POST | `/api/manage/<c>/guides/` · `guides/<id>/remove/` | vodiči društva (dodavanje po emailu - ista poruka bez obzira na nalog) |
| GET, POST | `/api/manage/<c>/members/` · `members/<id>/decide/` | zahtjevi za članstvo i aktivni članovi |
| GET, PUT | `/api/manage/<c>/avatar/` | grb društva: nivo društva (održane ture i prisutni) i katalog; PUT `{"avatar"}` samo za otključan grb · admin društva |
| GET, PUT | `/api/manage/<c>/profile/` | profil društva (naziv i status mijenja samo sistemski admin); linkovi na mreže u `social` (`facebook`, `instagram`, `whatsapp`, `viber`, `website`), samo `https://` i poznati domeni (`app/clubs/social.py`) |
| GET | `/api/manage/<c>/tours/<id>/share/` | „Podijeli turu“: prijedlog teksta po mreži iz šablona (`app/social/services.py`), samo objavljena tura; ništa se ne objavljuje automatski |
| GET | `/api/system/reviews/` | javne recenzije vodiča: prijavljene (nesakrivene) i posljednje objavljene · sistemski admin |
| POST | `/api/system/reviews/<id>/hide/` | `{hidden}`: sakrij ili vrati javnu recenziju · sistemski admin |
| GET | `/api/system/organizers/` | zahtjevi za samostalne vodiče (na čekanju i odlučeni) s licencom i iskustvom · sistemski admin |
| POST | `/api/system/organizers/<id>/decide/` | `{action: approve\|reject\|suspend\|reinstate, reason}` (razlog obavezan za odbijanje i suspenziju) · sistemski admin |
| GET | `/api/system/` | analitika platforme i sigurnosni događaji (samo zbirni podaci) · sistemski admin |
| GET, POST | `/api/system/clubs/` · `clubs/<id>/decide/` | društva; odobravanje, odbijanje, suspenzija `{"action"}` |
| GET, POST | `/api/system/users/?q=&page=` · `users/<id>/toggle/` | nalozi (ime, email, status); blokiranje gasi sve sesije; vlastiti nalog ne |
| GET | `/api/system/audit/?action=&page=` | evidencija aktivnosti, samo čitanje |

""Admin društva" vidi samo društva kojima upravlja: tuđe društvo, tura, vodič ili članstvo daju 404
(i preko URL-a vlastitog društva). Pravila su u `panel/club_service.py`, `panel/guide_service.py` i `panel/system_service.py`,
zajednička za stare stranice i API.

"Planinar" znači prijavljen korisnik koji nije sistemski admin (isto pravilo kao `hiker_required`).
Pravila prijave, odjave i liste čekanja su u `tours/services.py` i ista su za stare i nove stranice.

Javni endpointi (`tours`, `clubs`) koriste `public_tours()` i `approved_clubs()`:
samo objavljene ture odobrenih društava u narednih 30 dana; sve ostalo je 404. Odgovori sadrže samo
izričito nabrojana polja (bez učesnika, kreatora i kontakata korisnika).

Prijava i registracija koriste Django forme i `LockoutEmailBackend` (zaključavanje naloga,
generička poruka greške, validatori lozinke, audit log, isti odgovor za postojeći email).
Nepoznate putanje i greške vraćaju JSON (`{"detail": ...}`) bez internih detalja.

## Frontend (React)

Cijeli interfejs je u `frontend/` (React 19, TypeScript, Vite, React Router, TanStack Query).
Pravila dizajna i sigurnosti su u `.claude/skills/frostbite-frontend/SKILL.md`.

Stare adrese iz Django verzije (`/nalog/prijava/`, `/nalog/profil/`, `/ture/<id>/ruta.gpx`) i adrese
iz perioda migracije (`/novo/...`) Nginx trajno preusmjerava na nove.

Interfejs ima svijetlu i tamnu temu (prekidač u zaglavlju; bez izbora prati sistem), maskotu Frosti
i generisane crtane ilustracije planina na karticama tura i društava (`SceneArt`, isti crtež za isti ID).

| Komanda | Šta radi |
|---|---|
| `npm run check` | TypeScript, ESLint (sigurnosna pravila) i provjera dizajna (bez gradijenata, boje samo iz tokena) |
| `npm test` | unit testovi (open redirect, ID-jevi i filteri iz URL-a, sesija, formatiranje, ruta, grafikon) |
| `npm run build` | `check` + produkcijski build bez source mapa |

U Dockeru se frontend gradi u Nginx image-u (`npm ci`, pa `npm run build`); build pada ako `check` ne prođe.
Nove pakete instalirati samo u verzijama starijim od 14 dana: `npm install --before=YYYY-MM-DD <paket>`.
QR kod za prisustvo koristi `uqr` (crtanje matrice kao SVG) i `jsqr` (čitanje sa kamere, učitava se tek
kad vodič otvori skener); oba bez ovisnosti. Kamera je dozvoljena samo vlastitom originu
(`Permissions-Policy: camera=(self)`), a slika se obrađuje samo u pregledaču.

## Demo nalozi

Komanda `seed_demo` kreira sljedeće naloge. Lozinka za sve je `Demo-Lozinka-2026`.

| Email | Uloga |
|---|---|
| `sysadmin@frostbite.ba` | sistemski admin |
| `admin@pd-bjelasnica.ba` | admin društva PD Bjelašnica |
| `admin@pd-prenj.ba` | admin društva PD Prenj |
| `vodic1@pd-bjelasnica.ba` | vodič (PD Bjelašnica) |
| `vodic@pd-prenj.ba` | vodič (PD Prenj) |
| `planinar1@primjer.ba` | planinar, član PD Bjelašnica |
| `planinar2@primjer.ba` | planinar |

Demo podaci postoje samo lokalno: `seed_demo` odbija da se pokrene u produkciji i na PostgreSQL bazi.

### Nalozi za recenzente (`seed_review`)

Naslijeđeno iz fakultetskog projekta: komanda pravi testne naloge za sve uloge i ture u svim
statusima, **jednom**, nad bazom bez korisničkih podataka (ranije kreirani sistemski admini su
dozvoljeni). Na javnom serveru se ne koristi; može poslužiti za pregled na testnoj instanci:

```bash
docker compose exec backend python manage.py seed_review --potvrdi
```

| Nalog | Uloga |
|---|---|
| `sistem@frostbite.test` | sistemski admin |
| `admin.alfa@frostbite.test`, `admin.beta@frostbite.test` | admin društva PD Alfa (test) i PD Beta (test) |
| `vodic1.alfa`, `vodic2.alfa`, `vodic1.beta`, `vodic2.beta` `@frostbite.test` | po dva vodiča u svakom društvu |
| `planinar1@frostbite.test` | planinar, član PD Alfa, ima zdravstvenu napomenu (testni podatak) |
| `planinar2@frostbite.test` | planinar, zahtjev za članstvo u PD Alfa čeka odluku |
| `planinar3@frostbite.test` | planinar, član PD Beta, podnio zahtjev za registraciju PD Gama |

Svaki nalog dobija vlastitu nasumičnu lozinku od 20 znakova. Lozinke se **ispišu samo jednom** i
nigdje se ne čuvaju (u bazi je samo hash), pa ispis treba odmah sačuvati van servera (npr. u
`users.txt`, koji je u `.gitignore`) i predati recenzentima. Ture pokrivaju sve statuse: nacrt,
objavljena (i samo za članove, i popunjena s listom čekanja), prijave zatvorene (jučerašnja tura,
za evidenciju prisustva), održana (s izvještajem) i otkazana. Domen `.test` i nazivi društava su
izmišljeni, da se ne mogu zamijeniti sa stvarnim osobama ili društvima.

## Obavještenja (email)

Aplikacija `app/notifications/` šalje obavještenja planinarima, vodičima, adminima društava i
sistemskom adminu (popis događaja: handoff, poglavlje 5.1).

- **Outbox:** radnja (prijava na turu, objava, odluka...) u istoj transakciji upisuje red u tabelu
  `notification_outbox`. Ako radnja ne uspije, obavještenja nema; greška pri pravljenju
  obavještenja se samo loguje i ne ruši radnju.
- **Slanje:** `manage.py send_notifications` svake minute (Docker servis `notifier`). Dodaje i zakazana obavještenja (podsjetnik 24 h prije ture,
  upozorenje adminu za turu bez vodiča 3 dana prije polaska), šalje dospjele redove, ponavlja
  neuspjele (najviše 5 puta) i ograničava broj emailova po korisniku na sat.
- **Postavke:** profil → „Obavještenja na email“. Pregled (digest) skuplja obavještenja u jedan
  email ujutro (vodiču dnevno, nove ture sedmično). Svaki email ima link za odjavu i zaglavlje
  `List-Unsubscribe`, osim sigurnosnih (promjena lozinke, zaključan ili blokiran nalog).
- **Privatnost:** emailovi sadrže samo nazive, termin, mjesto polaska, imena i linkove. Telefoni,
  hitni kontakti i zdravstvene napomene nikad ne idu u email (provjerava test).

Podešavanje (env varijable u `.env`, vidi `.env.example`):

| Varijabla | Značenje |
|---|---|
| `EMAIL_HOST`, `EMAIL_PORT` (587), `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS` (1) | SMTP (npr. Amazon SES ili drugi servis; port 25 je kod većine VPS provajdera blokiran) |
| `DEFAULT_FROM_EMAIL` | pošiljalac, npr. `Frostbite <obavjestenja@domen.ba>` |
| `FROSTBITE_PUBLIC_URL` | javna adresa aplikacije za linkove u emailovima i objavama, npr. `https://frostbite.ba` |
| `FROSTBITE_EMAIL_NOTE` | opciona napomena na dnu svakog emaila |
| `FROSTBITE_OPERATOR_NAME`, `FROSTBITE_OPERATOR_EMAIL`, `FROSTBITE_OPERATOR_ADDRESS` | rukovalac podacima za politiku privatnosti (`/privatnost`) |

**Bez `EMAIL_HOST` u produkciji slanje je isključeno:** redovi ostaju u outboxu i ističu po roku
(3 dana, pregled 8 dana), pa uključivanje SMTP-a kasnije ne pošalje stara obavještenja. U razvoju
emailovi idu u konzolu (`runserver`), a u testovima u memoriju.

## Testovi

```bash
cd app && .venv/bin/python manage.py test       # 211 testova API-ja
cd frontend && npm run check && npm test         # TypeScript, ESLint, dizajn + 86 unit testova
./docker/e2e.sh                                  # 63 E2E testa u pregledaču (Playwright) nad Dockerom
```

Pored ispravnog rada testovi provjeravaju i sigurnosna pravila:

- izolaciju društava i IDOR (tuđe društvo, tura, prijava ili članstvo daju 404),
- pristup ličnim podacima (samo odobreni vodič, u vremenskom prozoru, uz audit),
- zaključavanje naloga i neotkrivanje postojanja naloga,
- CSRF za svaki zahtjev koji mijenja stanje (i bez prijave),
- podmetanje polja (mass assignment: status, društvo, uloge),
- XSS u nazivima tura, napomenama i evidenciji (sadržaj ostaje tekst),
- blokiranje naloga i promjenu lozinke (gašenje ostalih sesija),
- otvoreno preusmjeravanje nakon prijave (frontend).

Test koji provjerava PostgreSQL trigger za evidenciju aktivnosti preskače se lokalno (SQLite) i izvršava se na serveru.

### E2E testovi (`frontend/e2e/`)

`./docker/e2e.sh` podigne **zaseban** Docker stack (projekat `frostbite-app-e2e`, baza `frostbite_e2e`,
portovi samo na `127.0.0.1:8080` i `127.0.0.1:8443`), ubaci podatke komandom `seed_e2e` i pokrene
Playwright u Chromiumu. Postavke su iste kao u produkciji: Nginx, HTTPS, `__Host-` kolačići,
sigurnosna zaglavlja. Baza se briše prije svakog pokretanja, a razvojni stack ostaje netaknut.
Emailovi idu u Mailpit (lokalni SMTP, ništa ne izlazi van; pregled na `http://127.0.0.1:8025` uz
`E2E_KEEP=1`), a notifier šalje svake 2 s, pa testovi čitaju stvarne emailove (npr. kod za lozinku).

Prvi put: `cd frontend && npm ci && npx playwright install chromium`.

```bash
./docker/e2e.sh                          # svi testovi, pa gašenje stacka
./docker/e2e.sh e2e/security.spec.ts     # jedan fajl (argumenti idu Playwrightu)
E2E_KEEP=1 ./docker/e2e.sh               # stack ostaje na https://localhost:8443
cd frontend && npx playwright show-report e2e-report    # izvještaj s tragovima grešaka
```

| Fajl | Šta provjerava |
|---|---|
| `public.spec.ts` | javni dio; nacrti i društva na čekanju nisu javni; zaštićene stranice traže prijavu |
| `auth.spec.ts` | generička poruka greške, zaključavanje naloga, registracija bez otkrivanja naloga, odjava gasi sesiju, promjena lozinke gasi ostale sesije, `?next=` ne vodi na drugi domen |
| `security.spec.ts` | HTTP→HTTPS, sigurnosna zaglavlja (bez duplikata), kolačići, CSRF i Origin, samo JSON, prava po ulogama, IDOR (404), nacrt nije javan, sistemski admin ne vidi lične podatke, nema source mapa ni skrivenih datoteka |
| `hiker.spec.ts`, `guide.spec.ts`, `admin.spec.ts`, `system.spec.ts` | glavni tokovi svake uloge u pregledaču i zabranjene stranice za tu ulogu |
| `organizer.spec.ts` | samostalni vodič: zahtjev s greškama uz polja, odobrenje kod sistemskog admina, vlastita tura (nacrt → objava, oznaka i filter „Samostalni vodiči“), prijava planinara, način plaćanja, evidencija uplate i zarada |
| `calendar.spec.ts` | kalendar vodiča i društva: prikazi Dan/Sedmica/Mjesec/Lista u URL-u, detalji ture u bočnom panelu, otvaranje učesnika, prijava za vođenje, filteri, pristup tuđem društvu |
| `checkin.spec.ts` | QR kod za prisustvo s lažnom kamerom (Chromium čita y4m video s kodom planinara); `Permissions-Policy` dozvoljava kameru samo vlastitom originu |

`seed_e2e` odbija da radi bez `FROSTBITE_E2E=1` i nad bazom čije ime ne završava na `_e2e`, pa se
ne može slučajno pokrenuti nad pravom bazom.

## Produkcija (VPS)

Cilj je javna aplikacija na vlastitom domenu. Plan (handoff, poglavlje 0): VPS u EU, postojeći
`docker-compose.yml`, Let's Encrypt TLS, dnevni šifrovani backup baze na drugu lokaciju, monitoring
i SMTP preko Amazon SES-a ili sličnog servisa. Domen i email servis još nisu izabrani.

```
Internet ── 80/443 ──> web (Nginx: TLS, zaglavlja, CSP, rate limit, React)
                         │  /api/
                         ▼
                       backend (Django/Gunicorn, samo za čitanje) ── db (PostgreSQL, interna mreža)
                       notifier (send_notifications svake minute) ── SMTP
```

Do pisanja deploy procedure (priprema servera, firewall, certifikat, backup, monitoring) server se
postavlja kao u [Pokretanje u Dockeru](#pokretanje-u-dockeru), uz produkcijski `.env`:

- `DJANGO_ALLOWED_HOSTS` i `TLS_CN`: javni domen;
- `FROSTBITE_PUBLIC_URL`: `https://<domen>` (linkovi u emailovima i objavama);
- `EMAIL_*` i `DEFAULT_FROM_EMAIL`: SMTP servis (bez `EMAIL_HOST` emailovi i obnavljanje lozinke
  emailom su isključeni);
- pravi certifikat u `./certs` (`fullchain.crt`, `privkey.key`) umjesto samopotpisanog.

Prvi put nakon pokretanja: `docker compose exec backend python manage.py create_system_admin`.

### Katalog staza (OpenStreetMap)

Pri kreiranju ture admin može izabrati označenu planinarsku stazu iz kataloga (`app/trails/`).
Staze se uvoze iz OpenStreetMapa (relacije `route=hiking` u BiH, Overpass API), ručno ili
periodično (npr. jednom mjesečno), nikad iz zahtjeva korisnika:

```bash
docker compose exec backend python manage.py trails_import
```

U katalog ulaze staze s imenom, dužine 1–100 km, čiji se dijelovi mogu složiti u jednu liniju (rupe
do 1 km ili 10 % dužine). Nepotpun odgovor Overpassa ne briše postojeće staze. Podaci su
© OpenStreetMap saradnici pod licencom ODbL: atribucija se prikazuje uz katalog i izabranu stazu.
`TRAILS_USER_AGENT` (npr. s kontaktom) i `TRAILS_OVERPASS_URL` se mogu postaviti u `.env`.

### Visine terena (proračun rute)

Forma ture računa uspon, spust, najvišu tačku i trajanje iz rute (`app/terrain/`). Visine se čitaju
iz HGT pločica na disku (SRTM 1″, ~30 m, javni skup Terrain Tiles na AWS-u). Backend pri proračunu
ne zove vanjski servis. Pločice za BiH (20 pločica, ~26 MB svaka, ~520 MB) se preuzimaju jednom:

```bash
mkdir -p data/dem
docker compose run --rm --user "$(id -u):$(id -g)" dem-download   # piše u ./data/dem
docker compose restart backend                                     # backend ih čita (read-only)
```

Visinski podaci tura (profil na stranici ture) se računaju pri čuvanju rute i čuvaju uz turu; ture bez njih se izračunaju pri prvom prikazu. Nakon preuzimanja novih pločica: `docker compose exec backend python manage.py terrain_backfill --all`.

Lokalno, bez Dockera: `cd app && .venv/bin/python manage.py dem_download` (`DEM_DIR`, zadano
`data/dem` u korijenu repoa). Bez pločica forma računa samo dužinu i trajanje po ravnom. Druga
područja: `--lat OD DO --lng OD DO` (cijeli stepeni). Atribucija („Visine: SRTM (NASA/USGS),
Mapzen Terrain Tiles“) se prikazuje uz izračunate visine.

## Sigurnost

Sažetak mjera; potpuna pravila su u sigurnosnoj politici.

- **Pristup:** svaki objekat se dohvata kroz ograničen upit (vlastito društvo, ture koje vodič vodi), pa tuđi objekat daje 404, isto kao nepostojeći. Django admin panel nije uključen.
- **Nalozi:** lozinke od najmanje 10 znakova uz provjeru čestih lozinki. Zaključavanje nakon 5 neuspjeha na 15 minuta, vezano za nalog, ne za IP adresu (napadač mijenja adrese, a mnogi korisnici dijele jednu javnu adresu). Obnavljanje lozinke kodom iz emaila, bez tokena u URL-u. Ista poruka za svaki neuspjeh prijave i isti odgovor pri registraciji postojećeg emaila. Sesija ističe nakon 2 sata neaktivnosti ili zatvaranjem pregledača, a uz „Zapamti me“ nakon 14 dana neaktivnosti (sistemski admin uvijek dobija kraću sesiju); kolačići su `Secure`, `HttpOnly` i s prefiksom `__Host-`.
- **Lični podaci:** telefon, hitni kontakt i zdravstvene napomene vidi samo odobreni vodič ture, najkasnije 7 dana nakon nje. Svaki pristup se bilježi. Zdravstvene napomene se čuvaju samo uz izričitu saglasnost (povlačenje ih briše; vodič ih bez saglasnosti ne vidi). Politika privatnosti je na `/privatnost`. Korisnik može preuzeti sve svoje podatke (JSON) i trajno obrisati nalog (anonimizacija: istorija tura ostaje bez veze s osobom); obje radnje traže lozinku.
- **Evidencija aktivnosti:** samo dodavanje; izmjenu i brisanje blokiraju i aplikacija i PostgreSQL trigger.
- **Web:** samo HTTPS, stroga CSP (`default-src 'self'`, bez umetnutog JavaScript-a), HSTS i zaštita od clickjackinga. Ograničenje broja zahtjeva na prijavi, registraciji i promjeni lozinke, i velikodušan opšti limit za cijeli API po IP adresi (prosjek 20/s, nalet do 200).
- **Frontend:** sesija samo u `HttpOnly` kolačiću (bez tokena u pregledaču), CSRF token samo u memoriji, jedan API klijent (same-origin), ESLint zabranjuje `innerHTML`, `eval` i pohranu u pregledaču (osim izbora teme), produkcijski build bez source mapa, ovisnosti u tačnim verzijama bez install skripti.
- **Datoteke:** aplikacija ne prima datoteke. GPX ruta se čita u pregledniku i na server se šalju samo koordinate; slika za dijeljenje ture pravi se i preuzima u pregledaču.
- **Kontejneri:** spolja je dostupan samo Nginx (80/443). Baza je na internoj mreži bez izlaza na internet, backend radi kao ne-root korisnik s datotečnim sistemom samo za čitanje, bez Linux capabilities i uz `no-new-privileges`.

## Česti problemi

| Problem | Rješenje |
|---|---|
| `docker compose up`: port 80 ili 443 je zauzet | Upaljen je drugi stack (npr. fakultetski projekat `frostbite`): ugasite ga sa `docker compose down` u njegovom folderu. |
| „Obnavljanje lozinke emailom trenutno nije dostupno“ | U produkciji nije postavljen `EMAIL_HOST` (vidi [Obavještenja](#obavještenja-email)). |
| Mapa je siva | Pločice mape se učitavaju sa interneta; provjerite konekciju. Na serveru domeni podloga moraju biti u CSP-u (`img-src`). |
| Nova verzija se ne vidi | `index.html` se ne kešira, a ostale datoteke imaju hash u imenu; osvježite stranicu (`Ctrl+Shift+R`). |
| `npm run dev`: greške u konzoli za `/api` | Django API nije pokrenut: `cd app && .venv/bin/python manage.py runserver`. |
| Build pada na „Provjera dizajna“ | U kodu je gradijent ili boja van `tokens.css`; poruka navodi datoteku i red. |
