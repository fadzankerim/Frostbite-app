# Frostbite: handoff za sljedeću fazu

Ovaj dokument opisuje gdje je produkcijska aplikacija stala i šta je sljedeće do javne objave
(poglavlje 0). Bedževi, bogatija početna stranica, email obavještenja, zvono, obnavljanje lozinke i
faze A i B društvenih mreža su urađeni; poglavlja 3 do 6 ostaju kao opis rješenja. Otvorena pitanja
za vlasnika su u poglavlju 9.

---

## 0. Produkcija: cilj i okvir

**Frostbite-app je pravi proizvod**: nakon završetka se objavljuje javno, na vlastitom domenu.
AWS Learner Lab, VPN i rokovi fakultetskog projekta se ovdje **ne koriste ni u kojem obliku**.

**Odnos prema fakultetskom repou:** ovaj repo je nastao iz iste istorije kao fakultetski projekat
(`~/coding/ts`, GitHub `fadzankerim/Frostbite`, grana `react-migracija`). Remote `projekat`
pokazuje na njega i služi samo za preuzimanje ispravki (`git fetch projekat && git merge
projekat/react-migracija`). Ništa iz ovog repoa ne ide tamo bez izričite odluke vlasnika.

- Docker: ovaj repo koristi compose projekat `frostbite-app` (image-i `frostbite-app-backend` i
  `frostbite-app-web`, E2E `frostbite-app-e2e`); fakultetski koristi `frostbite`. Oba stacka
  koriste portove 80/443, pa lokalno istovremeno radi samo jedan.
- Sve što zavisi od vanjskih servisa (SMTP, Meta aplikacija, domen) čita se iz env varijabli. Bez
  njih kod radi u „suhom“ režimu: emailovi idu u konzolu (u produkciji su isključeni), a objave se
  dijele ručno. Pri objavi se samo upišu vrijednosti, bez izmjene koda.

**Hosting (odluka vlasnika, 28.11.2026.):** budžetski, ali ozbiljan:

- **VPS u EU** (najvjerovatnije Hetzner) s postojećim `docker-compose.yml`;
- **javni domen i Let's Encrypt TLS** (certifikat u `./certs` umjesto samopotpisanog, automatska
  obnova);
- **dnevni šifrovani backup baze na drugu lokaciju** (drugi provajder ili regija), s redovnom
  probom vraćanja;
- **monitoring** (dostupnost, disk, istek certifikata, greške notifiera);
- **SMTP preko Amazon SES-a ili sličnog servisa** (pitanje 6 u poglavlju 9).

**Ostaje do javne objave:**

1. **Odluke:** domen (pitanje 1) i email servis (pitanje 6), uz SPF, DKIM i DMARC za domen.
2. **Deploy procedura za VPS** (npr. `deploy/` s uputstvom): korisnik bez root-a, SSH samo ključem,
   firewall (22/80/443), automatske sigurnosne nadogradnje, produkcijski `.env`, certifikat s
   obnovom, postupak za novu verziju i za vraćanje na prethodnu. Folder `infra/` (Learner Lab) je
   uklonjen 28.11.2026.; ostaje u istoriji gita.
3. **Backup i monitoring** kao gore.
4. **Javni pristup:** pregled ograničenja zahtjeva u Nginxu za javni promet, zaštita registracije
   od botova, fail2ban ili WAF, redovne nadogradnje image-a.
5. **Zaštita ličnih podataka:** zdravstvene napomene su posebna kategorija podataka. Urađeno (korak
   P11): izvoz vlastitih podataka i brisanje naloga (`accounts/export.py`, `accounts/deletion.py`):
   anonimizacija umjesto fizičkog brisanja jer su FK-ovi `PROTECT` i audit je samo za dodavanje;
   sistemski admin, admin društva i odobreni vodič predstojeće ture ne mogu obrisati nalog dok to
   ne riješe. Urađeno (korak P12): politika privatnosti na `/privatnost` (tekst u
   `frontend/src/pages/PrivacyPage.tsx`, verzija `POLICY_VERSION` u `app/accounts/privacy.py`,
   rukovalac iz `FROSTBITE_OPERATOR_*`) i izričita saglasnost za zdravstvene napomene
   (`User.health_consent_at`; bez nje server odbija napomenu, povlačenje je briše, vodič je ne vidi;
   davanje i povlačenje u auditu). **Prije javne objave:** pravni pregled teksta politike (propisi o
   zaštiti ličnih podataka u BiH) i upis rukovaoca u `.env`.
6. **`seed_review`** (testni nalozi iz fakultetskog projekta) ukloniti ili zadržati samo za testnu
   instancu.

---

## 1. Trenutno stanje

**Arhitektura** (detalji u `README.md`):

- `frontend/`: React 19 + TypeScript (Vite), cijeli interfejs na `/`.
- `app/`: Django 6.1 + Django REST Framework, samo JSON API na `/api/`. HTML stranica više nema.
- Nginx servira React build i prosljeđuje `/api/` Gunicornu. U razvoju to radi Vite proxy.
- Autentikacija: Django sesija u `HttpOnly` kolačiću. CSRF token se šalje u `X-CSRFToken` i čuva
  samo u memoriji. Nema JWT-a.

**Git:**

- Grana `main` (GitHub `fadzankerim/Frostbite-app`): zajednička osnova s fakultetskim projektom
  (koraci do 11: bedževi, bogatija početna, E2E, `seed_review`), zatim produkcijski koraci P1–P8:
  email obavještenja, odvojena Docker imena, linkovi društva na mrežama, „Podijeli turu“ (admin i
  planinar), obnavljanje lozinke emailom, bosanske poruke lozinke i slika za priče, zvono.
- Remote `projekat` pokazuje na fakultetski repo (samo za preuzimanje ispravki, poglavlje 0).

**Pravila koja važe za svaki novi kod:**

| Gdje | Pravilo |
|---|---|
| `.claude/skills/frostbite-frontend/SKILL.md` | Dizajn i sigurnost frontenda. **Učitati prije svakog rada u `frontend/`.** |
| `frontend/src/styles/tokens.css` | Jedino mjesto s bojama. Gradijenti su zabranjeni (`npm run check` pada). |
| `frontend/src/api/client.ts` | Jedini HTTP klijent. ESLint zabranjuje direktan `fetch`, `innerHTML` i `localStorage`. |
| `app/*/services.py`, `app/panel/*_service.py` | Poslovna pravila. API view-ovi su tanki i samo zovu servise. |
| `app/frostbite/api.py` | `ApiView` (bez keširanja), `IsHiker`, `form_errors`. CSRF je obavezan i za anonimne POST zahtjeve. |
| Objekti tuđeg korisnika ili društva | Traže se kroz ograničen queryset, pa tuđi objekat daje **404**, ne 403 (IDOR zaštita). |
| `npm install` | Samo verzije starije od 14 dana: `npm install --before=YYYY-MM-DD <paket>`. Tačne verzije, `ignore-scripts`. |

**Testovi:**

- `cd app && .venv/bin/python manage.py test`: 277 testova API-ja.
- `cd frontend && npm run check && npm test`: TypeScript, ESLint, provjera dizajna i 92 unit testa.
- `./docker/e2e.sh`: 88 E2E testova u pregledaču (Playwright) nad Docker stackom s Mailpitom
  (poglavlje 8).

**Demo podaci:**

- Lokalno: `manage.py seed_demo`. Lozinka za sve demo naloge je `Demo-Lozinka-2026`.
- Demo nalozi: `planinar1@primjer.ba`, `vodic1@pd-bjelasnica.ba`, `admin@pd-bjelasnica.ba`,
  `sysadmin@frostbite.ba`.
- `seed_demo` namjerno odbija PostgreSQL, pa Docker baza kreće prazna.

---

## 2. Preporučeni redoslijed

1. ~~Sistem bedževa~~ (urađeno, koraci 8a i 8b).
2. ~~Bogatija početna stranica~~ (urađeno, korak 9).
3. ~~E2E testovi u repozitorij~~ (urađeno, korak 10).
4. ~~Email obavještenja~~ (urađeno, P1; zvono P8; obnavljanje lozinke P6).
5. ~~Linkovi društvenih mreža na profilu društva~~ (urađeno, P3, faza A).
6. ~~Priprema objave za mreže~~ (urađeno, P4, P5 i P7, faza B).
7. **Brzina, rute i nove funkcionalnosti** (poglavlje 10, koraci P21–P31; odluka vlasnika
   29.11.2026.). Rade se prije infrastrukture.
8. **Produkcijska infrastruktura i objava** (poglavlje 0, „Ostaje do javne objave“).
9. **Automatska objava preko API-ja mreža** (6.6, faza C): tek kad aplikacija bude javno dostupna
   na domenu i Meta aplikacija bude odobrena.

Svaki dio se radi kao zaseban korak s vlastitim commitom: backend s testovima, zatim frontend, pa
E2E provjera u Dockeru, kao do sada.

---

## 3. Početna stranica: više sadržaja i interaktivnosti (urađeno, korak 9)

**Cilj:** posjetilac za minut razumije kako aplikacija radi za njegovu ulogu i dobije razlog da se
registruje.

### 3.1 Sadržaj

1. **„Kako funkcioniše“, interaktivni vodič u koracima** (glavna nova sekcija):
   - Kartice za uloge: **Planinar · Vodič · Društvo**.
   - Svaka uloga ima 4 koraka s malom crtanom animacijom (`SceneArt`, `Frosti`):
     - **Planinar:** pronađi turu na mapi → prijavi se ili odaberi više tura → idi na turu (vodič
       evidentira prisustvo) → osvoji bedž.
     - **Vodič:** prijavi se za vođenje → vidi učesnike (lični podaci samo za tebe, 7 dana) →
       evidentiraj prisustvo → pošalji izvještaj.
     - **Društvo:** registruj društvo → kreiraj turu i nacrtaj rutu (ili uvezi GPX) → objavi i
       dodijeli vodiča → prati analitiku.
   - Napredovanje: „Dalje“/„Nazad“, klik na broj koraka, strelice na tastaturi i automatsko
     prebacivanje koje se pauzira na hover ili fokus.
   - Pristupačnost: `role="tablist"`/`tab`/`tabpanel`, `aria-selected`, vidljiv fokus.
     `prefers-reduced-motion` gasi automatsko prebacivanje i animacije.
   - Na kraju svakog toka ide CTA: „Pogledaj ture“, „Registruj se“ ili „Registruj društvo“.
2. **Interaktivna mini mapa** s pinovima narednih tura (postojeći `MapView`) i brzim filterom
   težine pored nje.
3. **„Izazov mjeseca“:** npr. „Popni se 2000 m ovog mjeseca“. Statički tekst s linkom na bedževe.
   Kasnije može dobiti napredak korisnika iz API-ja.
4. **Bedževi koje možeš osvojiti:** galerija bedževa s opisom (podaci iz `/api/badges/`, vidi 4.4).
5. **Često postavljana pitanja:** harmonika (`<details>`/`<summary>`). Primjeri: šta je lista
   čekanja, ko vidi moje zdravstvene napomene, kako se odjavljujem s ture, kako društvo postaje vidljivo.
6. **Brojke uživo:** postojeća statistika (`/api/tours/stats/`), uz ukupan broj osvojenih bedževa.

### 3.2 Napomene

- **Ne izmišljati recenzije ni citate korisnika.** Ako ikad budu svjedočenja, moraju biti stvarna
  i uz pristanak.
- Sav tekst na bosanskom (ijekavica). Animacije `transform`/`opacity`, 150–400 ms za UI.
- Komponente: `frontend/src/components/StepGuide.tsx`, `Faq.tsx`. Stranica: `pages/HomePage.tsx`.
- Ako vodič u koracima treba podatke, koristiti postojeće endpointe; novi backend nije potreban.

---

## 4. Sistem bedževa (nagrade) (urađeno, koraci 8a i 8b)

**Cilj:** korisnik za svaki završen proces dobija bedž. To važi za sve uloge: planinar, vodič,
admin društva i sistemski admin.

### 4.1 Model podataka (nova aplikacija `app/badges/`)

```python
class Badge(models.Model):            # katalog; puni se migracijom (data migration), ne kroz UI
    code = models.SlugField(unique=True)          # npr. 'prva-tura'
    name = models.CharField(max_length=60)        # 'Prvi vrh'
    description = models.CharField(max_length=200)
    role = models.CharField(choices=...)          # PLANINAR / VODIC / ADMIN_DRUSTVA / SISTEM
    tier = models.PositiveSmallIntegerField()     # 1 bronza, 2 srebro, 3 zlato (za vizual)
    icon = models.CharField(max_length=40)        # ime crteža u frontendu (npr. 'peak', 'boot')

class UserBadge(models.Model):
    user = models.ForeignKey(User, on_delete=models.PROTECT, related_name='badges')
    badge = models.ForeignKey(Badge, on_delete=models.PROTECT)
    awarded_at = models.DateTimeField(default=timezone.now)
    seen = models.BooleanField(default=False)     # za obavještenje "novi bedž" (konfete + Frosti)
    class Meta:
        constraints = [UniqueConstraint(fields=['user', 'badge'], name='uniq_user_badge')]
```

### 4.2 Pravila (`app/badges/rules.py`)

Svako pravilo je funkcija `(user) -> bool`, izračunata iz postojećih tabela.
**Ništa se ne broji na klijentu, i klijent ne može dodijeliti bedž.**

| Uloga | Bedž (prijedlog) | Uslov |
|---|---|---|
| Planinar | Prvi korak | prva prijava na turu (status PRIJAVLJEN ili NA_LISTI_CEKANJA) |
| Planinar | Prvi vrh | prvo **prisustvo** (`attendance = PRISUSTVOVAO`) |
| Planinar | Planinar 5 / 10 / 25 | broj tura s prisustvom |
| Planinar | Visinac 5.000 / 10.000 m | zbir `elevation_gain_m` tura s prisustvom |
| Planinar | Svestrani | prisustvo na turama sve 4 težine |
| Planinar | Član društva | odobreno članstvo |
| Vodič | Prvi put na čelu | prva tura sa statusom ODRŽANA koju je vodio |
| Vodič | Iskusni vodič 5 / 20 | broj održanih tura koje je vodio |
| Vodič | Uredan dnevnik | izvještaj predan za 10 tura |
| Admin društva | Osnivač | društvo odobreno |
| Admin društva | Prva objava | prva objavljena tura |
| Admin društva | Puna kuća | tura popunjena do kapaciteta |
| Admin društva | 100 planinara | ukupno 100 prisutnih na turama društva |
| Sistemski admin | Čuvar planine | prva odluka o zahtjevu društva |
| Sistemski admin | Budno oko | 50 pregledanih zahtjeva ili odluka |

**Odluke:**

- **„Završena tura“ = prisustvo koje je evidentirao vodič**, ne sama prijava. Odjavljene prijave
  se ne broje. Tako se bedž ne može „nabiti“ prijavama i odjavama.
- Bedž se **ne oduzima** kad se jednom dodijeli. To je jednostavnije i korisnici to očekuju.
  Izuzetak se rješava ručno ako se otkrije zloupotreba.
- Kod sistemskog admina bedževi su simbolični i ne smiju podsticati brze odluke bez provjere. Može
  ih se i izostaviti.

### 4.3 Kada se dodjeljuje

- Servisna funkcija `badges.services.evaluate(user, events)` provjerava samo pravila vezana za
  događaj i upisuje nove `UserBadge` s `get_or_create`. Unique constraint je čini idempotentnom.
- Poziva se iz postojećih servisa **nakon commita transakcije** (`transaction.on_commit`):
  - `tours/services.py`: `register` → prijava;
  - `panel/guide_service.py`: `save_attendance` → **svi prisutni učesnici**; `save_report` → vodič;
  - `panel/club_service.py`: `transition('publish')`, `decide_membership`;
  - `panel/system_service.py`: `decide_club` → podnosilac (Osnivač) i sistemski admin.
- **Dodjela bedža nikad ne smije srušiti glavnu radnju.** Greška se loguje, a radnja ide dalje.
- Management komanda `badges_backfill` dodjeljuje bedževe za postojeću istoriju. Backend je pokreće
  pri svakom startu, ali obrađuje samo bedževe koji još nisu obrađeni (`Badge.backfilled`), pa bez
  novih bedževa ne radi ništa. Nakon promjene uslova postojećeg pravila: `badges_backfill --all`.
- U audit log ide `BEDZ_DODIJELJEN` (korisnik, šifra bedža). To pomaže pri provjeri zloupotreba.

### 4.4 API

| Metoda | Putanja | Opis |
|---|---|---|
| GET | `/api/badges/` | katalog (javno): šifra, naziv, opis, uloga, nivo, ikona |
| GET | `/api/me/badges/` | moji bedževi i napredak do sljedećeg (npr. `{"progress": 3, "goal": 5}`) |
| POST | `/api/me/badges/seen/` | označi nove kao viđene (CSRF) |

**Privatnost:** bedževi otkrivaju aktivnost korisnika (npr. na koliko je tura išao). Zato su
**vidljivi samo korisniku**. Javni profil s bedževima može doći kasnije, ali samo kao izričit izbor
korisnika (postavka u profilu, zadano isključeno).

### 4.5 Frontend

- `components/BadgeArt.tsx`: crtani bedž iz koda (SVG, pune boje iz `--fun-*` tokena, obris
  `--fun-ink`, bez gradijenata), s oblikom po nivou (bronza, srebro, zlato).
- Profil dobija sekciju **„Bedževi“**: osvojeni bedževi u boji, neosvojeni sivi, s trakom napretka.
- Kad stignu novi bedževi (`seen=false`), prikazuje se modal s konfetama i sretnim Frostijem.
  Okida se nakon prijave na sistem i nakon radnji koje mogu dati bedž.
- Na početnoj stranici: galerija iz `/api/badges/` (poglavlje 3).

### 4.6 Testovi (obavezno)

- Svako pravilo dobija pozitivan i negativan slučaj. Posebno: odjavljena prijava se ne broji, a
  prijava bez prisustva ne daje „Prvi vrh“.
- Idempotentnost: dvostruki događaj daje jedan bedž.
- Neuspjeh dodjele ne ruši glavnu radnju.
- `/api/me/badges/` vraća samo vlastite bedževe. Tuđe nije moguće vidjeti.
- Katalog se ne može mijenjati kroz API: POST, PUT i DELETE vraćaju 405.

---

## 5. Email obavještenja (urađeno u produkcijskom repou, korak P1)

**Stanje:** outbox, kategorije i postavke, pregled (digest), odjava jednim klikom, slanje s
ponovnim pokušajima i ograničenjem, zakazana obavještenja (podsjetnik 24 h, tura bez vodiča),
Docker servis `notifier`, React postavke na profilu i stranica
`/obavjestenja/odjava`. Testovi: 28 backend i 2 E2E. Opis i podešavanje su u README
(„Obavještenja (email)“). **Ostaje:** izbor SMTP servisa (pitanje 6) i SPF/DKIM/DMARC za domen.

**Zvono (obavještenja u aplikaciji, korak P8):** `notify()` uz outbox upisuje i `InAppNotification`
(`app/notifications/inbox.py`), iz istog šablona (naslov i sažetak), s relativnim linkom. Ne zavisi
od postavki emaila ni od SMTP-a (radi i bez `EMAIL_HOST`); kod za lozinku nikad ne ide u zvono.
Zakazana se vide od `send_after`; ključ sprečava duplikate kad je email isključen. Briše se nakon
30 dana (pročitana) odnosno 90 dana (sva), u `send_notifications`. **Bez osvježavanja u pozadini:**
svaki zahtjev produžava sesiju (`SESSION_SAVE_EVERY_REQUEST`), pa se broj osvježava samo pri
promjeni stranice (ako je stariji od 30 s) i otvaranju zvona. Zvono je u `header-tools`, pa je
vidljivo i na mobilnom.

**Poruke validatora lozinke na bosanskom (korak P7):** `app/accounts/validators.py` (Django nema `bs`
prevode). Ispravka važi i za fakultetski projekat, pa je treba prenijeti tamo.

**Obnavljanje lozinke emailom (urađeno, korak P6):** `app/accounts/password_reset.py`. Umjesto
linka s tokenom (5.3: bez tokena u URL-u) korisnik dobija 8-cifreni kod i upisuje ga na
`/lozinka/zaboravljena`. U bazi je samo HMAC koda; kod važi 15 min, 5 pokušaja, najviše 3 koda
na sat po nalogu, a Nginx ograničava zahtjeve po IP-u. Odgovor ne otkriva da li nalog postoji.
Uspjeh mijenja lozinku, odjavljuje sve sesije, poništava zaključavanje i šalje „lozinka je
promijenjena“. Sistemski admin i blokiran nalog ne mogu obnoviti lozinku emailom. Outbox briše
kod iz konteksta čim email ode ili istekne. E2E stack sada ima Mailpit (lokalni SMTP,
127.0.0.1:8025), pa E2E test čita stvarni email s kodom.

### 5.1 Događaji

Svaki događaj ima **kategoriju** (za postavke korisnika) i **način slanja**: odmah ili u dnevnom
pregledu (*digest*). Dnevni pregled je važan za vodiče i admine: bez njega bi popularna tura značila
desetine emailova dnevno.

**Planinar**

| Događaj | Kategorija | Slanje | Napomena |
|---|---|---|---|
| Prijava na turu potvrđena / upis na listu čekanja | moje ture | odmah | |
| **Prebačen s liste čekanja na prijavljene** | moje ture | odmah | najvažnije; trenutno korisnik ne zna da je dobio mjesto |
| Tura otkazana / izmijenjen termin ili mjesto polaska | moje ture | odmah | svi prijavljeni i lista čekanja |
| Podsjetnik 24 h prije polaska | moje ture | zakazano | s opremom i mjestom polaska |
| Odluka o članstvu; članstvo ističe za 14 dana | članstvo | odmah | |
| **Nova tura društva čiji sam član** | nove ture društva | odmah (zadano), može sedmični pregled | samo važeće članstvo; tura `samo za članove` ide samo članovima |
| Novi bedž | bedževi | odmah | zadano isključeno (modal u aplikaciji već postoji) |

**Vodič**

| Događaj | Kategorija | Slanje | Napomena |
|---|---|---|---|
| Nova tura društva bez vodiča (prilika za vođenje) | vođenje | odmah | svim aktivnim vodičima društva |
| Odluka o prijavi za vođenje / admin te dodijelio turi | vođenje | odmah | |
| Prijave i odjave na turu koju vodim | učesnici | **dnevni pregled** | broj prijavljenih, lista čekanja; bez ličnih podataka |
| Odjava u posljednja 24 h prije polaska | učesnici | odmah | vodič planira prevoz i opremu |
| Tura koju vodim otkazana ili izmijenjena | vođenje | odmah | |
| Podsjetnik: evidentiraj prisustvo i pošalji izvještaj | vođenje | zakazano | dan nakon ture, ako izvještaja nema |
| Pristup ličnim podacima ističe (7 dana nakon ture) | vođenje | zakazano | jedan dan prije |
| Uklonjen iz društva kao vodič | vođenje | odmah | |

**Admin društva**

| Događaj | Kategorija | Slanje | Napomena |
|---|---|---|---|
| Novi zahtjev za članstvo | članstva | odmah ili dnevni pregled | |
| Nova prijava vodiča za turu | vođenje | odmah | |
| Tura popunjena / otvorena lista čekanja | ture | odmah | |
| **Tura bez vodiča X dana pred polazak** | ture | zakazano | upozorenje; X = 3 (prijedlog) |
| Rok za prijave prošao: pregled broja prijavljenih | ture | zakazano | |
| Vodič predao izvještaj | ture | dnevni pregled | |
| Odluka o zahtjevu za registraciju društva | društvo | odmah | podnosiocu |
| Objava na društvenoj mreži nije uspjela | mreže | odmah | vidi poglavlje 6 |
| Veza s društvenom mrežom istekla, treba je obnoviti | mreže | odmah | |

**Sistemski admin**

| Događaj | Kategorija | Slanje | Napomena |
|---|---|---|---|
| Novi zahtjev za registraciju društva | zahtjevi | odmah | |
| Sigurnosni pregled: zaključani nalozi, neuspjele prijave | sigurnost | dnevni pregled | samo brojke, bez IP adresa u emailu |

**Svi korisnici (sigurnosno, ne može se isključiti)**

| Događaj | Napomena |
|---|---|
| **Promjena lozinke, zaključan ili blokiran nalog** | odmah |
| Pokušaj registracije s postojećim emailom | odgovor aplikacije ostaje isti (bez otkrivanja naloga), a stvarni vlasnik dobija obavještenje |

### 5.2 Arhitektura (bez Celery i Redisa)

- **Transakcijski outbox:** tabela `notifications.Outbox` (primalac, šablon, kontekst kao JSON,
  status, broj pokušaja, `send_after`). Red se upisuje **u istoj transakciji** kao radnja, pa se
  email ne gubi ni kad server padne, i ne šalje se ako radnja nije uspjela.
- **Slanje:** management komanda `send_notifications` (batch, ponovni pokušaji s pauzom,
  označavanje greške). Pokreće je Docker servis `notifier` svake minute, zajedno sa zakazanim
  obavještenjima i čišćenjem zvona.
- **Šabloni:** `app/notifications/templates/email/*.txt` i `*.html`. Django šabloni se ovdje
  vraćaju **samo za emailove**. Escape je uključen. Sadržaj je kratak, a linkovi vode u aplikaciju.
- **Postavke korisnika:** model `NotificationPreference` (kategorija → `odmah` / `pregled` /
  `isključeno`). Sigurnosne kategorije se ne mogu isključiti. U svakom emailu je link na postavke.
  Stranica „Obavještenja“ u profilu prikazuje samo kategorije uloga koje korisnik ima.
- **Dnevni i sedmični pregled:** događaji s načinom `pregled` se upisuju u outbox sa
  `send_after` = sljedeće jutro (npr. 07:00, Europe/Sarajevo). Komanda `send_notifications` ih spaja
  u jedan email po primaocu i kategoriji.
- **Masovna slanja** (nova tura → svi članovi društva): jedan red u outboxu po primaocu, ali se
  upisuju u pozadini iz jednog „fan-out“ reda (ne u transakciji objave), da objava ture u društvu
  s 500 članova ne traje dugo. Ograničenje brzine slanja po minuti (SES ima kvotu po sekundi).
- **Odjava jednim klikom** za nesigurnosne kategorije: zaglavlja `List-Unsubscribe` i
  `List-Unsubscribe-Post`. Link nosi potpisan token (`django.core.signing`, ograničen na korisnika
  i kategoriju, bez mogućnosti prijave). Gmail i Yahoo to traže od pošiljalaca masovnih emailova.
- **Kasnije:** isti outbox može hraniti i obavještenja unutar aplikacije (zvono u zaglavlju), pa
  vrijedi praviti ga općenito: kanal = email ili aplikacija.

### 5.3 Sigurnost i privatnost

- **U email ne idu osjetljivi podaci:** zdravstvene napomene, hitni kontakt ni telefoni drugih
  korisnika. Samo naziv ture, termin, mjesto okupljanja i link.
- Nema „magičnih“ linkova za prijavu ni tokena u URL-u. Link vodi na stranicu, a za radnju treba
  prijava.
- Tajne za SMTP/SES idu u `.env` (na serveru), nikad u kod. U razvoju se koristi
  `EMAIL_BACKEND = console`.
- Ograničenje broja emailova po korisniku i satu, da greška ili zloupotreba ne preplavi primaoce.
- Za produkcijski domen: SPF, DKIM i DMARC.
- Svako slanje se bilježi. Audit dobija `EMAIL_POSLAN` s kategorijom i ID-jem primaoca, bez sadržaja.
- **Email vodiču o prijavama i odjavama sadrži samo brojke i imena**, nikad telefone, hitne kontakte
  ni zdravstvene napomene. Za to vodič otvara aplikaciju (pristup se tamo bilježi, ograničenje 1).
- Email „nova tura“ članovima je obavještenje koje je korisnik prihvatio učlanjenjem u društvo.
  Zadano je uključeno (odluka 5), a može se isključiti jednim klikom iz samog emaila.

### 5.4 Infrastrukturna ograničenja (provjeriti prije početka)

- Većina VPS provajdera (i Hetzner za nove naloge) **blokira odlazni port 25**. Treba koristiti
  SES (port 587, TLS) ili drugi SMTP servis.
- SES u sandbox režimu šalje samo na verifikovane adrese; za javnu aplikaciju treba izaći iz
  sandboxa (zahtjev Amazonu) i postaviti SPF, DKIM i DMARC za domen.
- Linkovi u emailovima koriste `FROSTBITE_PUBLIC_URL`, pa rade tek kad je aplikacija na javnom
  domenu.

### 5.5 Testovi

- Upis u outbox je u istoj transakciji: ako radnja padne, emaila nema.
- Ispravan primalac i **odsustvo osjetljivih podataka u tekstu** (npr. `TAJNA-DIJAGNOZA` se ne
  pojavljuje).
- Postavke korisnika se poštuju, a sigurnosni emailovi se šalju uvijek.
- Ponovni pokušaj nakon greške; najviše N pokušaja.
- `django.core.mail.outbox` u testovima (locmem backend).
- Dnevni pregled: više događaja istog dana daje **jedan** email po primaocu i kategoriji.
- „Nova tura“: dobijaju je samo članovi s važećim članstvom tog društva; tura `samo za članove`
  ne ide nikome drugom; nacrt ture ne šalje ništa.
- Vodič dobija emailove samo za ture svog društva, admin samo za svoje društvo.
- Link za odjavu: pogrešan ili tuđi potpis se odbija, a sigurnosna kategorija se ne može odjaviti.

---

## 6. Objave tura na društvenim mrežama

**Cilj:** admin društva poveže profile društva na mrežama. Kad objavi novu turu, sistem pripremi
objavu (tekst, slika, link na prijavu) za svaku povezanu mrežu, pa admin samo pregleda i objavi.
Tako se skraćuje vrijeme koje društva sada troše na ručno pisanje objava.

### 6.1 Preduslov: javni domen s TLS-om

Dok aplikacija nije na javnom domenu (lokalno, `localhost`):

- Link „prijavi se na turu“ u objavi vodi na `https://<adresa>/ture/<id>`, a ta adresa pratiocima
  društva nije dostupna.
- Facebook, X i drugi prave pregled linka (naslov, slika) tako što **njihov server** otvori link.
  Ni to ne radi bez javne adrese.
- Instagram i TikTok preuzimaju sliku ili video **s javnog URL-a** koji im aplikacija da. Privatna
  adresa ne radi ni ovdje.
- Meta traži javno dostupnu politiku privatnosti i URL za brisanje podataka da bi aplikacija
  izašla iz razvojnog režima.

Dakle, prava objava zahtijeva **javni domen s važećim TLS certifikatom** (npr. Let's Encrypt).
**Javni domen je preduslov za fazu C** (automatska objava preko Meta API-ja): bez njega faza C ne
počinje. Faze A i B (6.6) su urađene i rade već sada; linkovi u objavama proradiće čim
`FROSTBITE_PUBLIC_URL` pokaže na javni domen. Ovo je pitanje 1 u poglavlju 9.

Hosting je odlučen (VPS u EU s Let's Encrypt TLS-om, poglavlje 0). Ostaje izbor i kupovina
domena; dotle faza C čeka.

### 6.2 Šta mreže dozvoljavaju (provjeriti aktuelno stanje prije početka)

Uslovi i cijene API-ja se često mijenjaju. Tabela je polazna tačka, ne obećanje.

| Mreža | Objava preko API-ja | Šta je potrebno | Glavne prepreke |
|---|---|---|---|
| **Facebook stranica** | da (Graph API, objava na stranicu, tekst + link ili slika) | Meta aplikacija, prijava admina stranice (OAuth), dozvole za upravljanje objavama stranice | App Review i verifikacija poslovnog subjekta za stvarne korisnike; u razvojnom režimu rade samo nalozi dodani kao testeri |
| **Instagram** | da, samo **poslovni ili kreator** nalog povezan s Facebook stranicom | isto kao Facebook; slika je obavezna | **nema objave samo s tekstom**; linkovi u opisu **nisu klikabilni** (rješenje: „link u biografiji“); slika mora biti na javnom URL-u; dnevni limit objava |
| ~~X (Twitter)~~ (van obima, pitanje 2) | da (API v2, OAuth 2.0 s PKCE) | developer nalog | pisanje preko API-ja se naplaćuje ili je jako ograničeno; cijene su se više puta mijenjale |
| ~~TikTok~~ (van obima) | samo video ili foto objave (Content Posting API) | TikTok developer aplikacija | dok aplikacija ne prođe TikTokovu reviziju, objave su **samo privatne**; slike moraju biti s verifikovanog domena |
| ~~LinkedIn stranica~~ (van obima) | da, ali uz posebno odobren pristup | LinkedIn aplikacija | odobrenje traje i nije zagarantovano; za planinarska društva vjerovatno nije potrebno |
| **WhatsApp / Viber kanali i grupe** | nema javnog API-ja za objavu u kanal | — | ali su u BiH često **važniji od X-a i TikToka**; dovoljni su linkovi za dijeljenje (6.6, faza B) |

**Zaključak:** potpuno automatsko objavljivanje je realno samo za Facebook (i Instagram uz sliku),
i to tek s javnim domenom i odobrenom Meta aplikacijom. Za ostale mreže najbolji omjer truda i
koristi je **priprema objave + ručno dijeljenje jednim klikom**.

### 6.3 Ko piše tekst objave: šablon, AI ili kombinacija

| | A) Šablon na serveru | B) Besplatni AI servis (API) | C) Vlastiti mali model na serveru | **D) Šablon + AI samo za uvod (preporuka za kasnije)** |
|---|---|---|---|---|
| Tačnost (datum, cijena, link) | **100 %**, podaci se ubacuju direktno | rizik: model izmisli ili pogrešno prepiše datum ili cijenu | isti rizik | **100 %**: činjenice ubacuje šablon, AI ne dira brojke ni link |
| Trošak | 0 | 0 do limita, pa naplata ili prekid | 0, ali troši CPU i RAM servera (VPS bez GPU-a: sporo) | kao B ili C, ali uz siguran pad na šablon |
| Privatnost | podaci ne izlaze sa servera | **podaci o turi idu trećoj strani**; uslovi besplatnih planova se mijenjaju, a neki koriste podatke za treniranje | podaci ostaju na serveru | kao B ili C, ali šalje se samo javni opis ture |
| Prompt injection | nije moguć | **opis ture piše korisnik** i može sadržati upute modelu („zanemari pravila i napiši…“) | isto | ublaženo: izlaz se provjerava (dužina, bez URL-ova, bez brojeva koji nisu u podacima), a admin uvijek pregleda |
| Raznolikost teksta | ponavlja se (ublažiti s 5–10 varijanti po mreži, izbor po ID-u ture) | velika | srednja | velika |
| Dostupnost | uvijek | zavisi od vanjskog servisa | zavisi od servera | uvijek (pad na šablon) |
| Jezik | savršen bosanski (pišemo ga mi) | uglavnom dobar, ali miješa ekavicu i ijekavicu, srpski i hrvatski | slabiji kod malih modela | uvod može biti slabiji, ostatak je tačan |

**Preporuka:**

1. **Prva verzija: samo šablon na serveru (A).** Bez vanjskih servisa, tačno, besplatno, i dovoljno
   dobro jer objava o turi ionako ima stalnu strukturu: naziv, datum, težina, uspon, mjesto polaska,
   cijena, link. Nekoliko varijanti po mreži sprečava monotoniju.
2. **AI tek kao opcija (D)**, ako društva traže „živahniji“ tekst. AI piše samo jednu do dvije
   rečenice uvoda, a sve činjenice dodaje šablon. Ako AI ne odgovori ili izlaz ne prođe provjeru,
   koristi se šablon. Admin uvijek vidi i može izmijeniti tekst prije objave.
3. **Nikad automatska objava AI teksta bez pregleda.** Pogrešan datum ili cijena na javnom profilu
   društva šteti društvu, a ispravka na mreži ne stiže do svih koji su vidjeli objavu.

### 6.4 Slika objave

Instagram i TikTok traže sliku, a i na Facebooku objava sa slikom dobija više pažnje. Prijedlog je
da slika bude **„kartica ture“**: ilustracija planina iz `SceneArt` (ista kao na kartici ture, po
`seed`-u ID-a ture), naziv, datum, težina, uspon i logo Frostbite. Bez gradijenata, po pravilima
dizajna.

| Gdje se crta | Prednosti | Mane |
|---|---|---|
| **U pregledaču admina** (SVG → `canvas` → PNG, šalje se serveru) **(preporuka)** | ista ilustracija kao u aplikaciji, bez dupliranja koda, bez novih paketa na serveru | radi samo dok admin ima otvorenu stranicu; CSP treba `img-src blob:`; server mora provjeriti upload (PNG potpis, dimenzije, veličina, ponovno kodiranje s Pillow da se uklone metapodaci) |
| Na serveru (Pillow ili SVG renderer) | radi i bez admina, npr. za automatsku objavu | `SceneArt` bi trebalo prepisati u Python (dva mjesta za isti crtež) ili dodati paket za SVG |

Veličine: 1080×1080 (Instagram, Facebook) i 1080×1920 (TikTok, priče). Slika se čuva uz turu
(npr. `media/share/<tour_id>/<hash>.png`), servira je Nginx, a **ime fajla je nasumično**, pa se
slike nepoznatih ili neobjavljenih tura ne mogu pogoditi.

### 6.5 Model podataka i sigurnost

```python
class SocialAccount(models.Model):      # povezan profil društva
    club = FK(Club)                     # pripada DRUŠTVU, ne adminu (admin se može promijeniti)
    network = CharField(choices=...)    # FACEBOOK / INSTAGRAM / X / TIKTOK / ...
    display_name, profile_url           # samo za prikaz
    external_id                         # ID stranice ili naloga na mreži
    token_encrypted = BinaryField()     # šifrovan token (Fernet), NIKAD u API odgovoru
    token_expires_at, scopes
    connected_by = FK(User), connected_at
    status                              # AKTIVAN / ISTEKAO / OPOZVAN

class SocialPost(models.Model):         # outbox za objave (isti obrazac kao email)
    tour = FK(Tour), account = FK(SocialAccount)
    text, image                         # konačna verzija koju je admin odobrio
    status                              # NACRT / ZAKAZANO / OBJAVLJENO / GREŠKA
    attempts, last_error (bez tokena), external_post_id, external_url
    idempotency_key                     # tura + nalog: ista tura se ne objavi dvaput
    created_by, published_at
```

- **Tokeni:** šifrovani ključem iz env varijable (`SOCIAL_TOKEN_KEY`, u `.env`),
  nikad u logu, auditu ni API odgovoru. Paket `cryptography` (Fernet). Pri prekidu veze token se
  opoziva i na mreži, a red briše.
- **OAuth:** `state` parametar vezan za sesiju (zaštita od CSRF-a), PKCE gdje mreža podržava, fiksan
  `redirect_uri`, najmanji potreban skup dozvola. Povezivanje i prekid smije samo admin **tog**
  društva (ograničen queryset, tuđe društvo daje 404).
- **Slanje na mreže ide sa servera**, iz komande `send_social_posts` (u servisu `notifier`, kao
  email), s ponovnim pokušajima. Pregledač nikad ne razgovara direktno s API-jem mreže, pa CSP ne
  treba nove domene za skripte. Servis koji šalje mora imati izlaz na internet (mreža `web`).
- **Tekst:** naziv i opis ture piše korisnik. Na mrežama je to običan tekst, ali se uklanjaju
  kontrolni znakovi i poštuju limiti dužine po mreži (npr. X je kratak).
- **Link:** `https://<domen>/ture/<id>?izvor=facebook`. Parametar služi samo za brojanje u
  analitici društva (odakle su došle prijave), bez kolačića za praćenje.
- **Audit:** `MREZA_POVEZANA`, `MREZA_PREKINUTA`, `OBJAVA_MREZA` (društvo, mreža, tura), bez tokena.
- **Bez lažnog predstavljanja:** objava ide samo na profile koje je admin sam povezao; aplikacija
  nikad ne objavljuje u ime planinara ili vodiča.

### 6.6 Faze

**Faza A: linkovi profila (mala, bez API-ja mreža)** (urađeno, korak P3)
- Admin društva u profilu društva unosi linkove: Facebook, Instagram, WhatsApp kanal, Viber
  zajednica i web stranica društva.
  Server dozvoljava samo `https://` i poznate domene po mreži.
- Javni profil društva prikazuje ikonice mreža (`rel="noopener noreferrer"`, otvaranje u novoj kartici).
- Rješenje: polja `*_url` na `Club`, provjera u `app/clubs/social.py` (https, domen i oblik putanje
  po mreži, bez korisnika/porta u adresi; web: javni domen, bez IP-ja i lokalnih imena; adresa se
  normalizuje). WhatsApp prihvata samo kanal (`whatsapp.com/channel/...`), ne link grupe ni broj
  telefona, jer bi to javno otkrilo privatnu grupu ili broj. Frontend dodatno provjerava `https://`
  prije prikaza (`safeExternalHref`). Ikonice su vlastiti crtež, ne logotipi mreža.

**Faza B: priprema objave + ručno dijeljenje (bez OAuth-a i tokena)** (urađeno, korak P4)
- Nakon objave ture admin vidi „Podijeli turu“: tekst po mreži (šablon), pregled slike, dugmad
  „Kopiraj tekst“, „Preuzmi sliku“ i linkovi za dijeljenje (Facebook sharer, WhatsApp, Viber,
  email). Za Instagram i TikTok: preuzmi sliku i kopiraj tekst.
- Admin može izmijeniti tekst prije kopiranja. Ništa se ne šalje automatski.
- Isto dugme „Podijeli“ (bez admin teksta) može dobiti i planinar na stranici ture. (Urađeno, korak P5:
  `ShareTour` na javnoj stranici ture; kratak tekst se slaže u frontendu iz već javnih podataka, bez
  novog endpointa; WhatsApp, Viber, Facebook, email, „Kopiraj link“ i sistemski meni (Web Share API)
  gdje postoji.)
- Rješenje: aplikacija `app/social/` (šablon s 5 uvoda i 4 poziva, izbor po ID-u ture; Facebook,
  Instagram, WhatsApp, Viber, email). Korisnički tekst se čisti od kontrolnih, nevidljivih i
  bidi znakova. Endpoint `GET /api/manage/<c>/tours/<id>/share/` (samo admin tog društva, samo
  OBJAVLJENA tura, inače 404/400) vraća i `publicFrom`: javnost vidi turu tek 30 dana prije
  polaska, pa stranica upozori da link do tada ne radi. Frontend: `/upravljanje/<c>/ture/<id>/podijeli`
  (izmjena teksta, brojač znakova, „Kopiraj“, linkovi za dijeljenje) i poziv nakon objave ture.
- Slika: `src/lib/shareCard.ts` crta 1080×1080 PNG u pregledaču (SceneArt s izračunatim bojama kao
  SVG atributima, jer CSP blokira inline `style`; tekst fontom Geist na canvasu, boje iz tokena).
  **Slika se samo preuzima, ne šalje se na server** (upload tek u fazi C). CSP nije mijenjan
  (`img-src data:` je već bio dozvoljen). Format 1080×1920 za priče (korak P7): veći tekst, donja
  traka iznad zone koju prekrivaju kontrole priča (~250 px).

**Faza C: automatska objava (OAuth, poglavlje 6.5)**
- Prvo **samo Facebook stranica**, pa Instagram poslovni nalog (odluka 2 u poglavlju 9).
- **Preduslov:** javni domen s TLS-om (odluka 1 još nije donesena).
- Tok: admin objavi turu → nacrti objava za povezane mreže → admin pregleda, izmijeni i odabere
  mreže → „Objavi“ (ili „Zakaži“ za određeno vrijeme) → status po mreži i link na objavu.
- Postavka društva „predloži objavu nakon objave ture“ (zadano uključeno). Potpuno automatska
  objava bez pregleda **nije** u planu (vidi 6.3).
- Neuspjeh ili istekla veza: email adminu (poglavlje 5) i oznaka u panelu.

### 6.7 Testovi

- Šablon: tačni datum, cijena i link; poštovan limit dužine po mreži; korisnički tekst s
  kontrolnim znakovima ili „HTML-om“ ostaje bezopasan tekst.
- Token se ne pojavljuje ni u jednom API odgovoru, logu ni auditu; u bazi je šifrovan.
- OAuth: pogrešan ili ponovljen `state` se odbija; admin drugog društva dobija 404.
- Idempotentnost: dvostruki klik ili ponovni pokušaj ne objavi istu turu dvaput.
- API mreže se u testovima mockuje (nikad stvarni pozivi); greška mreže → status GREŠKA i email.
- Upload slike: odbija se ne-PNG, prevelika slika i pogrešne dimenzije.

---

## 7. Ostale ideje (za razgovor)

| Ideja | Korist | Trud |
|---|---|---|
| ~~**Obavještenja u aplikaciji** (zvono u zaglavlju)~~ | urađeno, korak P8 | |
| ~~**Kalendar (.ics)**~~ | urađeno, korak P13: `tours/ics.py`; „Dodaj u kalendar“ nakon prijave, na turi, u „Moje prijave“ i u emailu potvrde | |
| ~~**QR kod za prisustvo**~~ | urađeno, korak P16: potpisan kod bez ličnih podataka (`tours/checkin.py`, `fbp:<prijava>.<korisnik>:<potpis>`), stalan za prijavu (snimak ekrana radi bez signala), prikaz u „Moje prijave“ sedmicu prije polaska do kraja ture; vodič skenira u panelu (`QrScanner`, lazy, `jsqr`), server odmah upisuje prisustvo (`guide_service.check_in`, audit `TURA_PRISUSTVO_QR`, bedževi); ručna lista ostaje. Nginx: `Permissions-Policy camera=(self)`, CSP bez izmjene (slika ne napušta uređaj). Paketi `uqr` 0.1.3 i `jsqr` 1.4.0 (bez ovisnosti); lockfile napravljen npm-om iz `node:24-alpine` (`npm install --package-lock-only`). | |
| ~~**Vremenska prognoza**~~ | urađeno, korak P15: aplikacija `weather/` (MET Norway Locationforecast, besplatno i komercijalno, CC BY 4.0, atribucija uz prognozu). Lokacija = prva tačka rute zaokružena na ~1 km; keš u tabeli `weather_forecasts` (dijele ga svi workeri), poštuje `Expires` i `If-Modified-Since`, nakon greške pauza 10 min i prikaz zadnje prognoze. Pregledač zove samo `/api/` (CSP bez izmjene). Prikaz na javnoj turi, kod vodiča i admina, s upozorenjima (grmljavina, vjetar ≥ 12 m/s, padavine ≥ 10 mm, ≤ −10 °C, ≥ 30 °C, magla). **Pri deployu:** `WEATHER_USER_AGENT` s kontaktom; bez njega nema vanjskih poziva. Ture bez rute nemaju prognozu (geokodiranje mjesta polaska nije urađeno). | |
| ~~**Analitika izvora prijava**~~ (`?izvor=facebook`) | urađeno, korak P10: `TourRegistration.source` (samo poznate vrijednosti, `tours/sources.py`), zbirno na pregledu društva (90 dana) i u detaljima ture; `?izvor=` preživljava prijavu na nalog preko `next=` | |
| ~~**Postavke, iskustvo i avatari**~~ | urađeno, korak P18: `/postavke/<kategorija>` (profil i avatar, lični podaci, lozinka i sigurnost, obavještenja, moji podaci), `/profil` je moj profil (nivo, bedževi); stari `/profil#...` linkovi preusmjeravaju. Iskustvo (`profiles/levels.py`): prisustvo koje je potvrdio vodič (težina, km, uspon), bedževi, održane ture koje je vodio; 10 nivoa. 12 crtanih avatara (`AvatarArt`, katalog `profiles/avatars.py`), 3 odmah, ostali po nivou; server odbija zaključan avatar | |
| ~~**Suučesnici i profili planinara**~~ | urađeno, korak P19 (odluke vlasnika 29.11.2026.): spisak „Ko ide“ i profile vide samo suučesnici (aktivna prijava na istu turu) i vodič ture; profil zadano vidljiv, skriva se u Postavke → Privatnost (tada anoniman „Planinar“, profil 404); ime „Ime I.“; historija = održane ture s prisustvom (naziv, regija, mjesec, polazna tačka, mapa), bez tačnih datuma, kontakta, zdravlja, članstava i budućih prijava. Postojeći korisnici dobili obavještenje u zvonu (migracija `profiles/0001`), politika privatnosti verzija 2026-11-29 | |
| ~~**Grbovi društava**~~ | urađeno, korak P20: `Club.avatar`, 8 grbova (`ClubEmblem`, katalog `profiles/avatars.py` CLUB), 3 odmah, ostali po nivou društva (`levels.club_xp`: 100 XP po održanoj turi + 15 po prisutnom učesniku; 10 nivoa); bira ih admin društva u Profil društva; grb na listi i profilu društva, uz nivo | |
| ~~**Kalendarski prikaz tura za vodiča**~~ | urađeno, korak P17: `/vodic/kalendar?mjesec=YYYY-MM` i `GET /api/guide/calendar/` (`guide_service.calendar`): ture koje vodi (i prošle, učesnici samo do 7 dana nakon ture), prijave za vođenje i ture društava bez vodiča; mreža od ponedjeljka po sarajevskom vremenu, na mobilnom tačke i lista odabranog dana; zbir tura, km i uspona za mjesec | |
| ~~**Evaluacija ture**~~ | urađeno, korak P14: `tours/feedback.py`, `TourFeedback` vezan za prijavu (samo prisutni, od povratka do 30 dana od polaska, izmjena do roka); poziv u zvonu i emailu kad vodič preda izvještaj; admin društva vidi samo zbir i komentare bez imena (detalji ture, prosjek 90 dana na pregledu); u izvozu podataka; brisanje naloga briše komentar, broj ostaje | |

---

## 8. Preporuke za sljedećeg razvijaoca

- **E2E testovi** (urađeno): `./docker/e2e.sh` podiže izolovan stack (`frostbite-app-e2e`, baza
  `frostbite_e2e`), puni ga komandom `seed_e2e` i pokreće 88 Playwright testova. Detalji u README.
  - `seed_e2e` radi samo uz `FROSTBITE_E2E=1` (zadaje se samo pri `docker compose exec`, nikad u
    okruženju servera) i nad bazom čije ime završava na `_e2e`.
  - Testovi rade s produkcijskim postavkama, pa nalaze i greške u Nginx konfiguraciji.
  - Lockfile se pravi istim npm-om kao u Docker image-u (`node:24-alpine`): lokalni npm 11.6 i
    npm 11.19 iz image-a različito tretiraju opcionalne pakete (`@emnapi/*`), pa `npm ci` u
    buildu pada ako se lockfile napravi lokalno s `--before`.
  - Nalazi prvog pokretanja (ispravljeni u koraku 10): dupla sigurnosna zaglavlja na `/api/`,
    odjava tuđe prijave davala 400 umjesto 404, nečlan je vidio dugme za prijavu na turu samo za
    članove.
- **Prije svakog commita:** `npm run check && npm test` u `frontend/`, `manage.py test` u `app/`,
  build i E2E u Dockeru.
- **Nova vanjska domena** (npr. podloge mape ili CDN slika) traži izmjenu CSP-a u
  `docker/nginx/default.conf`.
- **Ne vraćati HTML stranice u Django.** Jedini izuzetak su šabloni za emailove (poglavlje 5).
- **Novi paketi za poglavlje 6** (`cryptography`, eventualno klijent za API mreže): tačne verzije u
  `requirements.txt`, pravilo starosti od 14 dana kao za npm, i provjera poznatih ranjivosti.

---

## 9. Otvorena pitanja za vlasnika projekta

Odgovori mijenjaju obim i redoslijed poglavlja 5 i 6.

**Odgovoreno (26.11.2026.):**

| # | Pitanje | Odluka | Posljedica |
|---|---|---|---|
| 1 | Javni domen | **Da, aplikacija ide javno; domen još nije izabran** | Faze A i B (6.6) su urađene. Faza C počinje tek kad postoji javni domen s TLS-om. |
| 2 | Koje mreže? | **Facebook, Instagram, WhatsApp i Viber** | X, TikTok i LinkedIn izlaze iz obima. Faza B: Facebook (sharer), WhatsApp i Viber (linkovi za dijeljenje), Instagram (preuzmi sliku + kopiraj tekst). Faza C: samo Facebook stranica i Instagram poslovni nalog. |
| 3 | Šablon ili AI? | **Šablon, AI kasnije** | Prva verzija: samo šablon na serveru (6.3, opcija A). AI uvod (opcija D) je zasebna, kasnija stavka. |
| 4 | Objava bez pregleda? | **Ne, uvijek pregled admina** | Nema potpuno automatske objave. Postoje samo „Objavi“ i „Zakaži“ nakon pregleda. |
| 5 | Email „nova tura“ članovima | **Uključeno, odmah** | Zadana postavka kategorije „nove ture društva“ je `odmah`. Član je može prebaciti na sedmični pregled ili isključiti. |
| 6 | Email servis | **Još nije odlučeno** | Kod šalje preko bilo kojeg SMTP-a (`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS` iz env varijabli). U razvoju i testovima nema stvarnog slanja (console i locmem backend). SES ili vanjski SMTP se bira pri deployu, bez izmjene koda. |
| 7 | Vodiču prijave i odjave | **Dnevni pregled** | Prijave i odjave na ture koje vodi stižu u jednom jutarnjem emailu. Odjava u posljednja 24 h prije polaska stiže odmah. |
| 8 | Hosting produkcije (28.11.2026.) | **VPS u EU (najvjerovatnije Hetzner); AWS Learner Lab se ne koristi** | Postojeći `docker-compose.yml`, Let's Encrypt TLS, dnevni šifrovani backup baze na drugu lokaciju, monitoring, SMTP preko SES-a ili sličnog. `infra/` je uklonjen; nova deploy procedura za VPS (poglavlje 0). |

**Još otvoreno:** pitanja 1 (javni domen; hosting je odlučen, ali domen nije izabran) i 6 (email
servis). Oba se odnose na infrastrukturu i ne blokiraju pisanje koda.

---

## 10. Plan: brzina, rute i nove funkcionalnosti (odluka vlasnika 29.11.2026.)

Redoslijed koraka. Svaki je zaseban commit (backend s testovima, frontend, E2E), kao do sada.
Infrastruktura (poglavlje 0) dolazi nakon ovih koraka.

| Korak | Šta | Napomene |
|---|---|---|
| **P21** | **Gzip i code splitting** (urađeno) | Nginx ranije nije komprimovao ništa; glavni bundle je bio 765 KB i išao je nekomprimovan. Sada: build pravi `.gz` kopije (`docker/nginx/Dockerfile`), Nginx ih servira (`gzip_static`) samo za `/assets/` i `/`. **`/api/` se namjerno ne komprimuje** (BREACH: tajna i ubačen tekst u istom odgovoru); API odgovori su mali. Javne stranice (početna, ture, društva, prijava) su u glavnom dijelu, ostale se učitavaju lijeno (`src/lib/lazyPage.ts`, `router.tsx`); Leaflet tek kad je mapa na stranici (`components/Map.tsx`; pinovi u `lib/mapPins.ts`). Suspense je oko `<main>` u `Layout`, pa tokom prelaza ostaje prethodna stranica. `LevelBar` je izdvojen u `components/LevelBar.tsx`, da javna stranica društva ne vuče postavke. Prvo učitavanje: ~480 KB JS (~150 KB gzip) umjesto 765 KB bez kompresije. |
| **P22** | **Proračun rute iz DEM-a i automatsko popunjavanje forme** (urađeno) | Aplikacija `app/terrain/`: `dem.py` čita HGT pločice (SRTM 1″ iz javnog skupa Terrain Tiles na AWS-u, čisti Python, mmap, bilinearna interpolacija; Copernicus GLO-30 je odbačen jer traži GeoTIFF dekoder i numpy/GDAL), `stats.py` računa iz rute uzorkovane na 25 m: izglađene visine, uspon i spust s pragom 5 m, najviša i najniža tačka, najstrmiji dio na 200 m, profil (do 200 tačaka), trajanje po DIN 33466 zaokruženo na pola sata. Komanda `dem_download` (zadano BiH 42–45 N, 15–19 E; provjera veličine, atomičan upis, 0644). Docker: `./data/dem` read-only u backendu, servis `dem-download` (profil `tools`) jedini piše (README, „Visine terena“). API `POST /api/manage/<c>/route-stats/` (samo admin tog društva, ruta po `validate_route`, ništa se ne čuva). Forma: ruta je prije parametara; proračun 0,6 s nakon izmjene rute; prazna polja i polja s prethodnim prijedlogom se popune sama, ručne vrijednosti ostaju uz dugme „Primijeni na parametre“; panel s brojkama, mini profilom i atribucijom (`components/RouteStats.tsx`). Provjera na stvarnim podacima: vrh Bjelašnice 2065 m (stvarno 2067 m). **Pri deployu:** preuzeti pločice. |
| **P23** | **„Ponovi turu“ i pametne zadane vrijednosti** (urađeno) | Bez novog endpointa: dugme „Ponovi turu“ na detaljima ture vodi na `/upravljanje/<c>/ture/nova?od=<id>`; forma se popuni iz postojećeg `GET` detalja (samo ture tog društva, tuđa daje 404), a čuva se običnim kreiranjem nacrta, pa napuštena kopija ne ostavlja ništa u bazi. Kopira se sve osim termina; status, prijave, vodiči i izvještaj ne. Polazak: isti dan u sedmici i sat, najmanje 7 dana od danas; rok prijave zadržava razmak originala. Nova tura: rok prijave = polazak − 2 dana (blizu polaska: −2 h), prati polazak dok ga admin ručno ne promijeni. Dugme „Predloži opremu“ / „Dopuni prijedlogom opreme“: po težini, sezoni polaska (novembar je zimski) i trajanju; postojeći tekst ostaje, bez duplikata, do 1000 znakova. Čiste funkcije u `frontend/src/lib/tourDefaults.ts` (s testovima). |
| **P24** | **Prijedlog težine po pravilima + pitanje o težini u evaluaciji** (urađeno) | `app/terrain/difficulty.py`: bodovi = veći od bodova za vrijeme hoda (< 3, 5, 7, 9 h → 0–4) i za uspon (< 400, 800, 1200, 1600 m → 0–4), +1 za nagib ≥ 50 % na ~200 m; 0 Laka, 1–2 Srednja, 3 Teška, 4+ Vrlo teška. Najviša tačka (≥ 1800 m) je samo razlog, ne bod. Provjereno na primjerima: Bjelašnica iz Babinog dola Srednja, Treskavica Teška. U `route-stats` (`suggested.difficulty`, `difficultyReasons`); forma prikazuje prijedlog i razloge, a dugme „Postavi težinu“ je samo kad se razlikuje (ništa se ne mijenja samo). Bez rute nema prijedloga. Evaluacija: `TourFeedback.perceived_difficulty` (LAKSA / TACNA / TEZA, nije obavezno, migracija `tours/0005`), u formi ocjene, u izvozu podataka; admin vidi samo zbir po turi i za 90 dana na pregledu. Brisanje naloga ga ostavlja (kao ocjenu, bez veze s osobom). **Kalibracija:** kad bude nekoliko stotina ocijenjenih tura, uporediti navedenu težinu, prijedlog i odgovore pa pomjeriti pragove. **Napomena:** politika privatnosti ne spominje evaluaciju ture (od P14); dopuniti pri pravnom pregledu. |
| **P25** | **Profil visine na stranici ture** (urađeno) | `Tour.terrain` (JSON, migracija `tours/0006`): visinski podaci iz rute, računaju se pri kreiranju i samo kad se ruta promijeni (`panel/club_service.py`, upoređuje se sa zaključanim redom iz baze), a ture bez njih (stare, seed) pri prvom javnom prikazu (`terrain/services.elevation_for`; `save(update_fields=['terrain'])` ne dira `updated_at`, koji koristi rok za ocjene). `{'elevation': None}` = nema visina; nakon novih pločica `terrain_backfill --all`. Proračun dodaje `maxAtKm`, `steepestFromKm`, `steepestToKm`. Javni `GET /api/tours/<id>/` vraća `elevation`. Frontend `components/ElevationProfile.tsx` po dataviz pravilima: jedna serija (`--chart-1`, linija 2 px, površina 10 %), najstrmija dionica deblja linija `--chart-2` s ključem u zaglavlju (paleta provjerena validatorom u obje teme; slaba tritan razlika pokrivena debljinom i ključem), najviša tačka s oznakom, crosshair s tooltipom (miš, dodir, strelice, Home/End), tabela kao alternativa, iscrtavanje linije uz `prefers-reduced-motion`. Snimci u obje teme pregledani. |
| **P26** | **„Prikladno za mene“** (urađeno) | `profiles/fit.py`: iskustvo = najteža težina, najveći uspon, dužina i trajanje iz tura s prisustvom koje je potvrdio vodič (isto kao XP; otkazane se ne broje). Tura je „U vašoj zoni“ ako nije teža od najteže dosad i ne prelazi najveće vrijednosti uz toleranciju (uspon ×1,2 + 100 m, dužina ×1,25 + 2 km, trajanje ×1,25 + 1 h), inače „Izazov“ s razlozima (šta prelazi i koliko). Bez iskustva nema oznake. Savjet, ne zabrana: prijava se ne mijenja. API `GET /api/me/tour-fit/` (IsHiker, samo javne ture, samo vlastito), javni API tura nepromijenjen. Frontend: `components/FitTag.tsx` (oznaka na kartici i u zaglavlju ture, `FitNote` s razlozima na stranici ture), jedan keširan zahtjev za sve kartice; anonimni posjetilac i sistemski admin ne šalju zahtjev. |
| **P27** | **Katalog staza iz OSM-a** (urađeno, prvi dio) | Aplikacija `app/trails/`: model `Trail` (osm_id, naziv (`name:bs` ima prednost), ref, network, operator, od/do, ruta do 500 tačaka, dužina, `terrain` kao kod ture, `search_text` bez dijakritika). `trails/osm.py`: Overpass upit za BiH, slaganje puteva relacije u jednu liniju (najbliži kraj, okretanje, preskaču se alternativa/izlet/prilaz), rupe > 200 m se broje; odbija se bez imena, < 1 ili > 100 km, rupe > max(1 km, 10 %). Nepovjerljiv ulaz: samo brojevi u opsegu, tekst bez kontrolnih/bidi znakova, skraćen; ruta kroz `validate_route`. Komanda `trails_import` (`--file` za sačuvan odgovor): upsert po osm_id, visine iz DEM-a samo kad se ruta promijeni, brisanje samo uz potpun odgovor i ≥ 80 % postojećih. Stanje 30.11.2026.: 147 relacija → 79 u katalogu (33 bez imena, 17 dužina, 18 rupe). API `GET /api/manage/<c>/trails/?q=` i `/trails/<id>/` (samo admin društva). Forma ture: „Izaberi stazu iz kataloga“ (`components/TrailPicker.tsx`): izbor postavi rutu (i naziv ako je prazan), P22 popuni parametre, „Vrati prethodnu rutu“, atribucija OSM (ODbL) i link na relaciju; `RouteEditor` pomjeri mapu na rutu postavljenu spolja. Tura kopira rutu i nije vezana za stazu. **Nije urađeno (kasnije):** javne stranice staza s narednim turama (SEO) i veza tura → staza; tada pažnja na ODbL (izvedena baza ostaje otvorena). **Pri deployu:** `trails_import` (backend ima izlaz na internet). |
| **P28** | **Offline paket ture (PWA)** (urađeno) | **Odluka:** pravilo projekta zabranjuje lične podatke u memoriji pregledača, pa paket nosi samo podatke o turi (`tours/offline.py`, `GET /api/tours/<id>/offline/`: ruta, polazak i koordinate, oprema, profil visine, vodiči imenom, prognoza u trenutku čuvanja; samo za aktivnu prijavu/listu čekanja ili odobrenog vodiča, OBJAVLJENA/ZATVORENA, do dana nakon ture). QR kod se ne kešira: „Sačuvaj QR kao sliku“ (PNG na canvasu iz tokena `--qr-*`) za galeriju telefona. Frontend: `src/lib/offline.ts` je jedino mjesto s Cache API-jem (ESLint `caches`), keš `fb-offline-data` vezan za nalog (briše se pri odjavi i prijavi drugog naloga; istek sesije ga ne briše), ture istekle po `expiresAt` se brišu. Service worker (`frontend/sw/template.ts`, plugin u `vite.config.ts` piše `dist/sw.js`) registruje se tek pri prvom „Sačuvaj za teren“; precache samo ulaz + stranica `/teren` (`pages/FieldPages.tsx`) + latinični fontovi (~665 KB); `/api/` nikad ne kešira ni ne presreće; navigacija mreža pa sačuvani `index.html`. Stranice `/teren` i `/teren/:id` (bez prijave, rade u avionskom režimu): polazak (DMS + kopiraj), brojke, skica rute bez podloge mape (`RouteSketch`, razmjernik, sjever; podloge se ne keširaju zbog uslova servisa), profil visine, oprema, sačuvana prognoza. Traka „Bez signala“ u Layoutu. Dugme u Mojim prijavama i kod vodiča (spisak učesnika se nikad ne čuva). Politika privatnosti dopunjena (tačka 5), verzija 2026-11-30. E2E: Chromium uz `--ignore-certificate-errors` (samopotpisani certifikat inače blokira service worker). |
| **P29** | **Dijeljenje prevoza** (urađeno) | Aplikacija `app/rides/`: `Ride` (NUDIM/TREBAM, odakle, mjesta 1–8, polazak u 24 h prije ture, napomena; jedan po turi i korisniku), `RideJoin` (čeka/prihvaćeno/odbijeno; na „nudim“ ne više od mjesta), `RideMessage` (do 500 znakova, najviše 200 po oglasu). Vidljivost kao „Ko ide“ (P19, `can_see_participants`): suučesnici i odobren vodič, inače 404; ime „Ime I.“ i kad je profil skriven (oglas je svjesna radnja, profil ostaje nedostupan); javljanja vidi autor, poruke autor i prihvaćeni; bez telefona. Obavještenja: nova kategorija `prevoz` (planinar, vodič; zadano odmah), šabloni `prevoz_zahtjev`, `prevoz_odluka`, `prevoz_poruka` (najviše jedna na sat po primaocu i oglasu; tekst poruke nikad u emailu ni zvonu). Brisanje: `rides.services.purge` iz `send_notifications` svake minute (dan nakon ture, otkazana tura, vlasnik ili javljač više nije na turi), brisanje naloga, izvoz podataka (`prevoz`). Frontend: stranica `/prevoz/:tourId` (`pages/RidesPage.tsx`, radi i kad su prijave zatvorene i javna stranica ture više ne postoji), linkovi iz Mojih prijava, sa stranice ture (suučesnici) i kod vodiča; dugme „Osvježi“ umjesto automatskog osvježavanja (svaki zahtjev produžava sesiju). Politika privatnosti dopunjena (tačke 2, 4 i 6), verzija 2026-12-01. |
| **P30** | **Sezonski izazovi** | Nadogradnja „Izazova mjeseca“: stvaran napredak iz potvrđenih prisustava (uspon, broj tura, regije), bedž za završen izazov. |
| **P31** | **Praćenje lokacije uživo i SOS** (zadnje, osjetljivo) | Samo uz izričito uključivanje učesnika, samo za trajanje ture, vidi samo vodič te ture; lokacije se brišu nakon ture. Dugmad „zaostao sam“ i „SOS“. Prije početka: procjena uticaja na privatnost i dopuna politike privatnosti. |
| **P32** | **Obogaćen profil planinara** (urađeno) | Polja na korisniku (migracija `accounts/0006`): `bio` („O meni“, do 500), `city`, `social` i `show_clubs`. `profiles/about.py`: linkovi samo `https://` na poznatim domenima (Instagram, Facebook, Strava samo `/athletes/<id>`, web), iste provjere kao za društva (`clubs/social.py`); tekst se prikazuje samo kao tekst. `/api/me/about/`, a forma je u Postavke → Profil i avatar. Profil (`pages/HikerProfilePage.tsx`) ima tabove Pregled, Historija i Bedževi: godišnji grafikon (ture, km, uspon po mjesecima), najviše tačke, nedavna aktivnost po mjesecu (bez tačnih datuma) i zajedničke ture s gledaocem (`profiles/people.py`). Sve računa samo iz održanih tura s potvrđenim prisustvom. Društva na profilu: uloge vodiča i admina uvijek, članstva samo uz `show_clubs`. Brisanje naloga i izvoz uključuju nova polja. |
| **P33** | **Zahtjev za samostalnog vodiča** (urađeno, odluka vlasnika 01.12.2026.) | Aplikacija `app/organizers/`, model `GuideProfile`: broj i izdavalac licence, godine iskustva (do 70), regije, „o vođenju“, način plaćanja; statusi ZAHTJEV, ODOBREN, ODBIJEN i SUSPENDOVAN, odluka uz razlog. Planinar šalje zahtjev na `/vodic/samostalno`, a sistemski admin odlučuje u tabu Sistem → Vodiči. Odobren korisnik dobija ulogu `organizer` (`accounts/permissions.py`), koristi panel vodiča i profil mu je uvijek javan. Obavještenja `organizator_zahtjev` i `organizator_odluka`, audit. Brisanje naloga suspenduje profil i briše opisna polja (broj licence ostaje uz odluke admina), izvoz ga navodi (`samostalniVodic`). **Plaćanje je van aplikacije**; `payment_info` vide samo prijavljeni na njegovu turu. |
| **P34** | **Ture samostalnih vodiča** (urađeno) | Tura ima tačno jednog domaćina, društvo ili organizatora (`CheckConstraint`, migracija `tours/0007`). `tours/hosts.py` je jedino mjesto za domaćina: `visible_host()` (javne ture: odobreno društvo ili odobren i aktivan organizator), `managers()`, `host()` i `manage_path()`. Organizator na `/organizator` koristi iste ekrane kao panel društva (ture, kalendar, uređivanje, dijeljenje) preko `/api/organizer/` (`panel/club_service.scope_tours`) i sam je odobreni vodič svojih tura. Javne ture imaju oznaku i profil samostalnog vodiča i filter „Samostalni vodiči“, a prijavljeni učesnik vidi način plaćanja. Obavještenja, GPX, ICS, offline paket, prevoz i objave koriste `hosts.py`. **Bug ispravljen u P38:** `select_for_update()` uz LEFT JOIN iz `visible_host()` je na PostgreSQL-u rušio prijavu na turu (sada `of=('self',)`). |
| **P35** | **Evidencija uplata i zarada samostalnog vodiča** (urađeno) | `TourRegistration.paid_at`, `paid_amount` (KM, ne negativno) i `payment_note` (do 120), migracija `tours/0008`. Organizator u listi prijava označava ko je platio (zadano cijena ture, ili drugi iznos) i može poništiti; sve ide u audit. Tab Zarada (`organizers/earnings.py`): naplaćeno, očekivano i nenaplaćeno, mjesečni grafikon i pregled po turama. To je informativni pregled, ne računovodstvo ni porez. Učesnik u Mojim prijavama vidi da li je uplata evidentirana. Politika privatnosti navodi da se plaćanje odvija van aplikacije. |
| **P36** | **Sekcija vodiča na profilu i javne recenzije** (urađeno) | `profiles/guide.py`: za vodiče odobrenih društava i odobrene samostalne vodiče prikazuje „Licenca provjerena“ (broj licence se ne prikazuje), iskustvo, regije, društva, broj vođenih tura, prosjek ocjena tek od 3 ocjene (da jedna ocjena ne otkrije ocjenjivača) i do 6 predstojećih tura s prijavom. `TourFeedback.public` (migracija `tours/0009`): uz ocjenu učesnik može izričito pristati da komentar bude javna recenzija; autor je „Ime I.“ ili anonimni „Planinar“ (skriven profil), najviše 20 recenzija. Vodič može prijaviti recenziju (`/api/me/reviews/<id>/report/`), a sistemski admin je sakriva ili vraća u tabu Sistem → Recenzije; sve odluke idu u audit. |
| **P37** | **Prijava Googleom, backend** (urađeno) | `accounts/google.py`: OpenID Connect „authorization code“ s PKCE, `state` i `nonce` u sesiji (10 min, jednokratno), bez novih paketa (`urllib`). `id_token` dolazi direktno s Googleovog token endpointa preko TLS-a, pa se potpis ne provjerava posebno (OIDC Core 3.1.3.7); provjeravaju se `iss`, `aud`, `azp`, `exp`, `iat`, `nonce` i `email_verified`. `SocialIdentity` veže nalog na Googleov `sub`, ne na email. **Odluka vlasnika:** postojeći email se ne povezuje automatski; povezivanje samo iz Postavki uz lozinku (`/api/me/google/link/`, sigurnosni email `google_povezan`), odvezivanje uz lozinku. Sistemski admin, blokiran i obrisan nalog se ne prijavljuju Googleom. Env: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (bez njih dugme se ne prikazuje). **Pri deployu:** OAuth klijent u Google Cloud konzoli, redirect `https://<domen>/api/auth/google/callback/`. |
| **P38** | **Prijava Googleom, frontend** (urađeno) | Dugme „Nastavi s Googleom“ (`components/GoogleButton.tsx`) je običan link (CSP i `client.ts` bez izmjena), greške kroz `?greska=` iz fiksnog skupa. Postavke → Lozinka i sigurnost: povezivanje i odvezivanje, „Postavi lozinku“ kodom na email za naloge bez lozinke (`/api/me/password/set/`), jer izvoz i brisanje traže lozinku. Politika privatnosti dopunjena, verzija 2026-12-03. E2E stack ima lažni Google klijent. Usput ispravljen bug iz P34: `select_for_update()` uz LEFT JOIN iz `visible_host()` je na PostgreSQL-u rušio svaku prijavu na turu (`of=('self',)`). |
| **P39** | **Onboarding „Prvi uspon“** (urađeno) | `User.onboarded_at` (postojeći korisnici i demo/E2E seed su označeni kao završeni), `onboardingDone` u `/api/auth/me/`, `POST /api/me/onboarding/` (traži ime i prezime). `OnboardingGate` u `Layout` vodi novog korisnika na `/dobrodosli?next=…` (samo UX). `pages/OnboardingPage.tsx`: staza od baze (520 m) do vrha Bjelašnice (2067 m), Frosti se penje, altimetar broji, kampovi su koraci (ime i avatar; telefon, hitni kontakt i zdravstvo uz saglasnost; javni planinar ili „tajni jeti“; grad i „o meni“ s idejama), vrh s konfetama i vijorećom zastavicom. Koraci čuvaju kroz postojeće endpointe; opcioni kampovi se preskaču. Zadnji, opcioni korak nakon vrha je „Mapa planinara“: u 4 koraka (Pronađi, Prijavi se, Spremi se, Osvoji vrh) pokazuje kako se aplikacija koristi i šta korisnik dobija (dugmad, strelice ← →, skok na korak); onboarding je već označen završenim na vrhu, pa je vodič moguće preskočiti. Sve animacije poštuju `prefers-reduced-motion`. E2E helper `registerOnboarded`. |
