# CȘE CNEAB

Platforma pentru Consiliul Școlar al Elevilor de la Colegiul Național Economic „Andrei Bârseanu” din Brașov.

## Structura proiectului

- `frontend/` - Next.js, React, TypeScript și Tailwind CSS
- `backend/` - FastAPI, SQLAlchemy și Alembic

## Documentație și planuri

Documentația funcțiilor existente este în `reference/`:

- [Fișiere încărcate și linkuri media](reference/media-storage.md)
- [Cache pentru conținutul public](reference/public-caching.md)
- [Autentificarea în doi pași](reference/two-factor-authentication.md)
- [Pagina „Implică-te”](reference/get-involved-page.md)
- [Pagina „Contact”](reference/contact-page.md)
- [Monitorizare și bugete de performanță](reference/monitoring.md)
- [Teste de sarcină](reference/load-testing.md)

Folderul `docs/` conține numai planuri de implementat.

## Pornire rapidă cu SQLite

În Git Bash:

```bash
cd backend
rm -rf .venv
python -m venv .venv
source .venv/Scripts/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python run.py
```

În alt terminal:

```bash
cd frontend
npm install
npm run dev
```

- Frontend: http://localhost:3000
- API: http://localhost:8000
- Documentație API: http://localhost:8000/docs
- Backend-ul aplică automat migrările și încarcă membrii BEx la prima pornire.

## Anunțuri

Noutățile și rezultatele se administrează din „Conținut site”. Fiecare articol
poate avea o categorie (General, Important, Oportunitate, Actualizare eveniment)
și cel mult 3 etichete dintr-o listă fixă.

- **Important** se folosește doar când elevii au ceva de făcut: anunțul spune ce
  anume, până când și unde se află sursa oficială sau persoana de contact.
- **Fixare:** cel mult 2 articole publicate și neexpirate în fiecare secțiune.
- **Expiră la:** de la acel moment articolul nu mai este fixat și nu mai apare pe
  pagina principală. Rămâne în arhivă, marcat „Expirat”, până când este arhivat
  manual. Ora introdusă este cea locală a editorului și se păstrează în UTC.
- **Publicarea programată nu există încă.** Un articol cu starea „Publicat” este
  vizibil imediat; pentru mai târziu, păstrează-l ca ciornă.

## Health checks și loguri

- `GET /api/v1/health/live` verifică dacă procesul API răspunde, fără să depindă
  de baza de date.
- `GET /api/v1/health/ready` verifică și conexiunea la baza de date. Folosește
  acest endpoint pentru verificările de disponibilitate.
- `GET /api/v1/health` rămâne alias pentru readiness și este folosit de
  interfața site-ului.

Fiecare cerere are un ID (antetul `X-Request-ID`) și o linie de log cu metoda,
șablonul rutei, statusul și durata, fără adrese IP, parametri, parole, cookie-uri
sau corpul cererii. În production logurile sunt JSON; `LOG_FILE` le scrie și
într-un fișier rotit zilnic. Administratorul vede erorile, coada de e-mailuri,
latența API și Web Vitals în panou, la **Monitorizare**. Alerte, investigații și
bugete de performanță: [`reference/monitoring.md`](reference/monitoring.md).

## Conturi pentru panoul de administrare

Panoul este disponibil la http://localhost:3000/admin/login. Conturile sunt
stocate în baza de date SQLite, iar parolele sunt păstrate doar ca hash
Argon2id. Înainte de prima pornire, pornește de la `backend/.env.example` și
generează în Git Bash cheia de sesiune:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Pune rezultatul la `AUTH_SECRET_KEY`. Cheia rămâne doar în fișierul local
`backend/.env`, ignorat de Git. Apoi, din `backend/`, aplică migrările și
creează primul administrator (parola se introduce interactiv, minimum 12
caractere):

```bash
uv run alembic upgrade head
uv run python -m app.core.users create-admin <utilizator>
```

Administratorul creează restul conturilor din secțiunea „Conturi” a panoului,
completează prenumele și numele, alege rolul (administrator, președinte,
vicepreședinte, secretar executiv sau utilizator) și, opțional, asociază un
profil din echipă. Dacă numele de utilizator rămâne gol, se generează
`prenume.nume`, fără diacritice. Parola stabilită de administrator
este temporară și trebuie schimbată la prima autentificare. Conturile nu se
șterg, ci se dezactivează. Înainte de a crea un cont, de a reseta o parolă sau
de a schimba rolul, adresa de e-mail ori accesul cuiva, administratorul își
confirmă identitatea (parolă sau passkey, valabil 10 minute).
Fiecare utilizator își poate schimba parola din „Parola mea”.

- Fiecare cont are un nume permanent în baza de date: `user_1`, `user_2`, …
- Primul cont (`user_1`) este mereu administrator activ.
- Un cont are un singur rol. Pot fi activi cel mult un președinte, trei
  vicepreședinți și un secretar; pentru a schimba președintele, dă mai întâi alt
  rol celui vechi.
- Rolul „utilizator” permite doar autentificarea și schimbarea parolei.
- Vederea `user_roles` din baza de date arată fiecare utilizator și rolul său.

Alte comenzi, rulate pe server:

```bash
uv run python -m app.core.users list
uv run python -m app.core.users reset-password <utilizator>
uv run python -m app.core.users list-bans
uv run python -m app.core.users unban <identificator>
```

### Trecerea de la conturile din `.env`

Instalările care au încă `ADMIN_*` și `BEX_1_*`–`BEX_5_*` în `backend/.env`
importă conturile o singură dată, după migrare:

```bash
uv run python -m app.core.users import-env
```

`ADMIN_FIRST_NAME` și `ADMIN_LAST_NAME` sunt obligatorii. Pentru conturile BEx,
`BEX_N_FIRST_NAME` și `BEX_N_LAST_NAME` pot lipsi (se folosesc numele implicite);
„nume prenume” trebuie să fie identic cu numele membrului din echipă, altfel nu
se importă niciun cont. După ce
verifici autentificarea, șterge variabilele `ADMIN_*` și `BEX_*` din `.env`.
Migrarea șterge sesiunile și notificările existente.

În producție setează `ENVIRONMENT=production` și configurează `CORS_ORIGINS` cu
originea reală a frontend-ului; loginul și logoutul resping cererile cu o
origine neautorizată.

### Protecția autentificării

- **Blocare de browser.** După a patra încercare nereușită într-un interval de
  15 minute, pagina de login avertizează că mai există o singură încercare. A
  cincea blochează permanent acel profil de browser și redirecționează către
  `/ip-blocat`. Identitatea browserului este un identificator aleatoriu semnat,
  păstrat într-un cookie `HttpOnly`; ștergerea cookie-urilor îl schimbă.
  Administratorul deblochează din „Browsere blocate” sau cu comanda `unban`.
- **Întârziere pe adresă IP.** După cinci încercări nereușite de la aceeași
  adresă (sau același bloc IPv6 /64), urmează o pauză de 30 de secunde care se
  dublează până la 15 minute. Se resetează după 24 de ore fără eșecuri. Un
  browser care s-a autentificat în contul respectiv în ultimele 90 de zile nu
  este întârziat. Baza de date păstrează doar un HMAC al adresei.
- **Întârziere pe cont.** După 20 de încercări nereușite pentru același nume de
  utilizator, de la oricâte adrese, se aplică aceeași pauză. Browserele obișnuite
  ale proprietarului și passkey-urile nu sunt întârziate.
- **Parole noi.** Sunt respinse parolele prea folosite, formate doar din cifre
  sau care conțin numele de utilizator.

Sesiunile sunt înregistrate în `auth_sessions` și pot fi revocate: la logout,
la schimbarea sau resetarea parolei și la dezactivarea contului. În producție
cookie-urile au atributul `Secure`, iar documentația OpenAPI este dezactivată.

Adminul poate gestiona toate resursele. Membrii BEx pot citi și actualiza
statusul sesizărilor și își pot edita propriul profil: biografie,
responsabilități, proiecte, realizări și date de contact opționale. Datele de
contact completate sunt publice pe profilul membrului. Președintele și
secretarul executiv pot adăuga evenimente. Toți membrii BEx pot, ca și adminul,
să le editeze, să le schimbe starea și să le șteargă. Președintele poate edita prezentarea
și ordinea/funcțiile/fotografiile echipei; administratorul poate gestiona toate
profilurile. Sesiunile sunt cookie-uri HTTP-only,
semnate și cu expirare; API-ul aplică permisiunile independent de interfață.
Panoul reîmprospătează notificările la fiecare 5 secunde.

### Passkey-uri și securitatea contului

Autentificarea cu passkey este opțională; parola și „Ai uitat parola?” rămân
valabile. Din panou → „Securitate”, fiecare membru al echipei:

1. își confirmă identitatea cu parola (sau cu un passkey existent), valabil 10
   minute;
2. scrie un nume pentru dispozitiv și apasă „Adaugă passkey” (cel mult 10);
3. de la următoarea autentificare apasă „Autentificare cu passkey”, fără nume
   de utilizator.

Tot acolo se redenumesc și se elimină passkey-urile, se văd și se închid
sesiunile active și se vede activitatea contului din ultimele 180 de zile.
Proprietarul este anunțat în panou și pe e-mail când se adaugă sau se elimină un
passkey.

Sunt necesare un browser cu WebAuthn (Chrome, Edge, Safari sau Firefox recente),
HTTPS (în dezvoltare, adresa `http://localhost:3000`, nu `127.0.0.1`) și un
dispozitiv sau o cheie FIDO2 cu verificare (PIN, amprentă, față). Cheile doar
U2F nu sunt acceptate. Un passkey sincronizat poate exista pe mai multe
dispozitive.

**Recuperare.** Cine își pierde dispozitivul intră cu parola (sau o resetează) și
elimină passkey-ul. Dacă și parola e pierdută, administratorul verifică
identitatea persoanei, apoi, în „Conturi”, resetează parola și apasă „Elimină
passkey-urile”; acțiunea închide sesiunile și este înregistrată. Pentru singurul
administrator, de pe server, din `backend/`:

```bash
uv run python -m app.core.users reset-password <utilizator>
uv run python -m app.core.users remove-passkeys <utilizator>
```

Resetarea parolei nu șterge passkey-urile. Conturile dezactivate sau fără rol în
echipă nu le pot folosi.

**Configurare.** În producție, fără alte setări, se folosește
`https://cse-cneab.adv.ro`. În afara producției, fără alte setări, merg atât
`http://localhost:3000`, cât și `https://cse-cneab.adv.ro`; serverul public
trebuie totuși să ruleze cu `ENVIRONMENT=production`. Pentru alt domeniu setează în `backend/.env` atât
`WEBAUTHN_RP_ID`, cât și `WEBAUTHN_ORIGINS` (vezi `.env.example`); valorile
nesigure opresc pornirea. Schimbarea `WEBAUTHN_RP_ID` face inutilizabile
passkey-urile deja înregistrate. La actualizare rulează `uv sync` (sau
`pip install -r requirements.txt`) și `uv run alembic upgrade head` (`run.py`
aplică migrările singur).

### Noutăți, sondaje, feedback și documente

Elevii pot trimite feedback din formularul de pe pagina principală, pot
participa la sondajele deschise din `/sondaje` și pot consulta documentele
publice din `/documente`. Echipa gestionează feedback-ul, sondajele și
documentele din panoul de administrare. Documentele publice folosesc linkuri
HTTPS sau HTTP către fișiere găzduite; pagina oferă căutare, filtre pe
categorie și previzualizare pentru imagini și PDF-uri. Încărcarea directă a
fișierelor nu este inclusă momentan. Votul este anonim și limitat la un vot
per adresă IP. Baza de date păstrează un HMAC al adresei IP folosind cheia
`AUTH_SECRET_KEY`, nu adresa brută; persoanele care folosesc aceeași rețea
publică partajează limita de vot. În cazul unui reverse proxy, configurează
Uvicorn să accepte antetele proxy numai de la adrese proxy de încredere.

Noutățile publicate apar pe pagina principală și în arhiva `/noutati`. Fiecare
articol are o adresă `/noutati/<slug>`, dată de publicare și imagine opțională;
pagina articolului generează și metadate Open Graph pentru distribuirea linkului.
Administratorul poate publica separat rezultate ale proiectelor CȘE în
`/rezultate`; această secțiune conține doar articole editoriale, nu statusul sau
datele autorilor mesajelor din Cutia cu idei ori sesizări.
Pagina `/evenimente` oferă calendar lunar, filtre după categorie și după
evenimente viitoare ori trecute și pagini individuale `/evenimente/<slug>` cu
adăugare în Google Calendar și descărcarea unui fișier calendar (`.ics`).
Orele evenimentelor sunt ora României, indiferent de fusul orar al vizitatorului.
Organizatorii pot completa opțional categoria, publicul vizat, informațiile de
înscriere (doar pe un site extern), un link oficial și un contact public.
Administratorul și membrii BEx pot marca un eveniment ca anulat sau reprogramat,
cu o explicație. Starea este „Publicat”, „Ciornă”, „Anulat (vizibil public)” sau
„Anulat”, care ascunde evenimentul de pe site. Site-ul nu primește înscrieri și
nu colectează date personale ale elevilor pentru evenimente.

Formularele de feedback acceptă cel mult cinci trimiteri valide per adresă IP
în 15 minute; la depășire blochează trimiterea timp de 15 minute și răspund cu
HTTP 429 și `Retry-After`. Baza păstrează doar un HMAC al IP-ului, nu adresa
brută. Administratorul și membrii BEx autentificați pot vedea mesajele și
datele de contact; accesul public la lista și la detaliile feedbackului este
interzis. În panoul securizat, mesajele pot fi marcate „Nepotrivită / spam”
pentru moderare.

### Întrebări frecvente

Pagina publică `/intrebari-frecvente` răspunde la întrebările elevilor, cu
căutare (fără să conteze diacriticele) și filtru pe categorii. Administratorul
le gestionează în secțiunea „Întrebări frecvente” a panoului: întrebare,
răspuns (text simplu), una dintre cele șase categorii, ordinea în categorie și
starea (ciornă, publicată sau arhivată). Doar cele publicate sunt vizibile
public. Data „Actualizat la” se schimbă numai când se modifică întrebarea sau
răspunsul.

Pagina principală arată direct primele cinci întrebări publicate, cu răspunsul
la un clic, și un buton „Vezi toate întrebările”. Sunt alese cele cu numărul de
ordine cel mai mic din toate categoriile (la egalitate, cele adăugate primele).

Pagina pornește goală: nu se încarcă întrebări predefinite. Publicați doar
răspunsuri verificate cu regulamentele și procedurile școlii și nu includeți
date de contact personale fără acordul persoanei.

### Notificări prin e-mail

Sesizările au un formular separat de Cutia cu idei și cer numele persoanei plus
cel puțin o metodă de contact. Doar administratorul și membrii BEx autentificați
pot vedea detaliile și actualiza stadiul sesizării; notificarea este marcată
importantă în panou.

Adresele de e-mail ale echipei se completează în secțiunea „Conturi” a
panoului. În `backend/.env` configurează serverul SMTP folosit de furnizorul tău:
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` și
`SMTP_FROM_EMAIL`. În mod obișnuit se folosește STARTTLS pe portul 587; pentru
SSL implicit pe portul 465 setează `SMTP_USE_SSL=true` și
`SMTP_STARTTLS=false`. `FRONTEND_URL` controlează linkul din mesaj. E-mailurile
se trimit după salvarea unei sesizări, a unei idei sau a unui eveniment; dacă SMTP-ul nu este
configurat ori nu răspunde, notificarea rămâne în panou și eroarea este
înregistrată în logul backend-ului.

Fiecare notificare din panou (idee, sesizare, eveniment, sondaj, articol,
document, browser blocat) se trimite și pe e-mail administratorului și membrilor
BEx care au o adresă (alerta de browser blocat doar administratorului). Adresa
expeditorului no-reply este `SMTP_FROM_EMAIL`. Un e-mail nereușit se reîncearcă
după 1 min, 5 min, 30 min, 2 h și 12 h; apoi apare ca netrimis în secțiunea
„E-mailuri”, unde poate fi retrimis. Mesajele publice (idei și sesizări)
trimit echipei cel mult 30 de e-mailuri pe oră în total; peste limită mesajul se
salvează și apare în panou, dar fără e-mail, iar administratorul este anunțat. Fără server configurat, e-mailurile
așteaptă cel mult 72 de ore.

Adresele se editează în secțiunea „Conturi” sau se importă din `backend/`
dintr-un fișier cu linii `utilizator=adresa` (ținut în afara Git):

```bash
uv run python -m app.core.users import-emails ../emailuri-test.txt
uv run python -m app.core.users test-email adresa@exemplu.ro
```

„Ai uitat parola?” de pe pagina de autentificare trimite la adresa contului un
link valabil 30 de minute, folosit o singură dată (cel mult 3 pe oră). Necesită
serverul de e-mail configurat și `FRONTEND_URL` cu adresa publică a site-ului.
Resetarea nu deblochează un browser blocat.

Autentificarea în doi pași (opțională) cere `TWO_FACTOR_ENCRYPTION_KEY`; vezi [reference/two-factor-authentication.md](reference/two-factor-authentication.md).

## Baza de date

Aplicația folosește doar SQLite (`DATABASE_URL=sqlite+aiosqlite:///...`), cu
WAL și chei străine activate. Fișierul trebuie să stea pe un disc local al
serverului care rulează backendul.

Backendul verifică singur integritatea bazei, fișierul WAL, blocajele și vechimea
backupului și anunță administratorii. Comenzile manuale, limitele măsurate și
procedura de restaurare sunt în [`reference/database.md`](reference/database.md).

## Fișiere încărcate

Imaginile și documentele se pot încărca din panou („Bibliotecă media”) sau
direct din formularele de conținut. Ele stau în `MEDIA_DIR` (implicit
`backend/media/`), care trebuie păstrat între deployment-uri și este inclus în
backup. Detalii: [`reference/media-storage.md`](reference/media-storage.md).

## Backup și restaurare

Formularele trimit către pagina `/confidentialitate`. Setează
`PRIVACY_CONTACT_EMAIL` în mediul frontend-ului înainte de build ca pagina să
afișeze adresa pentru cererile de ștergere.

Ideile și sesizările închise (rezolvate, arhivate, respinse) sunt șterse automat
după 12 luni de la închidere, împreună cu notificările și e-mailurile netrimise;
cele active nu sunt șterse automat. Ștergerea rulează în backend, la pornire și
apoi din oră în oră. Cererile de ștergere sunt procesate de administrator.
Copiile de siguranță se păstrează 30 de zile: nu mări `BACKUP_RETENTION_DAYS` și
șterge copiile externe după același termen.

Din `backend/`, creează o copie verificată a bazei de date:

```bash
uv run python -m app.core.database_backup backup
```

Baza de date este copiată prin API-ul de backup online al SQLite. Backup-urile
generate au prefixul `cse_cneab_`; fișierele mai vechi decât
`BACKUP_RETENTION_DAYS` (implicit 30) sunt eliminate la următoarea rulare.
`BACKUP_DIR` poate indica un volum protejat, preferabil separat de serverul
aplicației. Pe Linux directoarele noi și fișierele create primesc permisiunile
`0700`/`0600`; pentru un director existent sau pe Windows configurează ACL-uri
restrictive. Backup-urile includ
sesizări și date de contact, deci nu le publica și păstrează o copie criptată
în afara hostului.

Verifică o arhivă sau restaureaz-o în SQLite într-un fișier nou:

```bash
uv run python -m app.core.database_backup verify /cale/catre/cse_cneab_....sqlite3
uv run python -m app.core.database_backup restore /cale/catre/cse_cneab_....sqlite3
```

Înainte de `restore`, setează `RESTORE_DATABASE_URL` în `backend/.env` către un
fișier separat; restaurarea refuză să suprascrie un fișier existent. Restore
drill-ul creează o copie nouă, o restaurează într-o bază temporară și apoi o
șterge:

```bash
uv run python -m app.core.database_backup drill
```

Programează backupul zilnic și restore drill-ul săptămânal la nivel de host;
de exemplu:

```cron
0 2 * * * cd /cale/catre/cse-cneab/backend && /cale/catre/uv run python -m app.core.database_backup backup
0 3 * * 0 cd /cale/catre/cse-cneab/backend && /cale/catre/uv run python -m app.core.database_backup drill
```

Pe Windows, creează o activitate zilnică în Task Scheduler cu programul
`uv.exe`, argumentele `run python -m app.core.database_backup backup` și
directorul de pornire `backend/`; configurează separat o activitate săptămânală
cu argumentul `run python -m app.core.database_backup drill`. Programarea nu
este activată de repository. Păstrează o copie criptată în afara hostului și
configurează monitorizarea eșecurilor cron/Task Scheduler.
Testele exercită backupul/restaurarea și aplică toate migrările pe o bază
temporară, apoi verifică schema față de modele:

```bash
uv run pytest -q
```

## Verificări automate

Aceleași verificări rulează local și în GitHub Actions; ambele folosesc
`scripts/check.py` (din rădăcina proiectului):

```bash
python scripts/check.py            # tot: teste, lint și build
python scripts/check.py polls      # un singur grup
python scripts/check.py --list     # numele grupurilor
```

- **La fiecare push**, hook-ul `.githooks/pre-push` rulează totul și oprește
  push-ul dacă ceva eșuează sau dacă există modificări necomise. Se activează
  singur la `npm ci` sau `npm install` în `frontend/`.
- **Pe GitHub**, verificările rulează la fiecare push și pull request. În `main`
  se poate ajunge doar printr-un pull request cu toate verificările trecute.
- Grupul `load-smoke` pornește o copie de unică folosință a aplicației și o
  supune unui [test de sarcină scurt](reference/load-testing.md).
- Grupul `coverage` eșuează dacă un test nu rulează în exact un grup sau dacă
  `ci.yml` nu rulează toate grupurile.

Sunt necesare Python 3.11 (sau mai nou), `uv`, Node 24 și Git Bash pe Windows.
Porturile 3010, 3011 și 3013–3016 trebuie să fie libere (se pot schimba cu
`E2E_PORT`, care mută și 3013–3016, și `E2E_STUB_PORT`). Testele ignoră
`backend/.env`. `check.py` construiește frontendul cu `/api/v1` îndreptat spre
serverul de test, deci rulează din nou `npm run build` înainte de `npm run start`.

## Deployment

`npm run start` ascultă pe toate adresele, iar reverse proxy-ul poate rula pe
alt server din aceeași rețea. **Portul 3005 trebuie permis din firewall doar
pentru adresa proxy-ului.** Altfel, oricine ajunge direct la el poate trimite un
`X-Forwarded-For` fals, ocolind întârzierea la login și votând de mai multe ori.
De exemplu, pe Linux cu `ufw` (în această ordine; permite SSH înainte de a
activa firewall-ul):

```bash
sudo ufw allow from <IP_PROXY> to any port 3005 proto tcp
sudo ufw deny 3005/tcp
```

Proxy-ul trebuie să trimită `X-Forwarded-For` ca în exemplul de mai jos (cu
adresa serverului Next.js în `proxy_pass`, dacă este alt server): fără adresa
reală a vizitatorului, toți ar împărți aceeași întârziere la login și același
vot în sondaje.

Frontendul Next.js este servit în production pe `0.0.0.0:3005` prin
`npm run start`; `npm run dev` păstrează portul local 3000. Construiește din
`frontend/` cu `npm run build`. Setează `BACKEND_URL` înainte de build pentru
adresa la care procesul Next.js poate accesa FastAPI (implicit
`http://127.0.0.1:8000`, valabil când ambele procese rulează pe același host).
Păstrează această variabilă disponibilă procesului Next și la runtime;
metadatele paginilor individuale de articol citesc articolul direct din API.
API-ul browserului folosește căi relative `/api/v1/*`, iar Next.js le
proxy-uiește către backend. Înainte de build, instalează dependențele cu
`npm ci`.

În `backend/.env`, configurează `ENVIRONMENT=production`,
`BACKEND_HOST=127.0.0.1`, `BACKEND_PORT=8000`,
`CORS_ORIGINS=["https://cse-cneab.adv.ro"]` și
`FRONTEND_URL=https://cse-cneab.adv.ro`. `run.py` dezactivează reîncărcarea
automată în production. Dacă frontendul și backendul rulează în containere sau
pe hosturi diferite, setează `BACKEND_HOST` la o interfață de ascultare
accesibilă frontendului (de obicei `0.0.0.0` în container) și `BACKEND_URL` la
adresa API-ului accesibilă procesului Next.js. Nu expune API-ul direct public
dacă traficul trebuie să treacă prin frontend/proxy. Păstrează TLS la proxy-ul
sau platforma existentă.

Nu există configurație de reverse proxy sau process manager în repository.
Adaugă o regulă/vhost separată doar pentru `cse-cneab.adv.ro`, cu destinația
`http://127.0.0.1:3005`; nu modifica vhost-urile `parkshare.adv.ro` sau
`faith.adv.ro`. Dacă hostul folosește Nginx, următoarea locație se adaugă în
vhost-ul TLS existent pentru domeniul CȘE:

```nginx
upstream cse_frontend {
    server 127.0.0.1:3005;
    keepalive 16;
}

# în server { ... }
location / {
    proxy_pass http://cse_frontend;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Real-IP $remote_addr;
}
```

Compresia, cache-ul, Brotli și cine stabilește fiecare antet sunt descrise în
[reference/asset-delivery.md](reference/asset-delivery.md).

Dacă hostul folosește alt proxy/platformă, configurează echivalentul acestei
reguli numai pentru domeniul CȘE. Configurația TLS, DNS-ul și pornirea automată
după reboot rămân pași la nivel de host; nu au fost schimbate aici.

După publicarea unei versiuni, verifică readiness-ul API-ului, un endpoint API
public, sitemap-ul, optimizatorul de imagini și antetele de livrare prin URL-ul
site-ului:

```bash
bash scripts/deployment-smoke-check.sh https://cse-cneab.adv.ro
```

Smoke check-ul folosește `curl` și `python3`; rulează-l după deploy sau din
monitorizarea existentă. Repository-ul nu definește un proces de deploy sau
un process manager, deci verificarea nu este legată de un anumit host.

## Conținut și media

Pașii de pregătire, verificare, publicare și arhivare apar în panoul de
administrare, sub „Verificări înainte de publicare”. Imaginile și documentele
sunt linkuri HTTPS; aplicația nu încarcă fișiere. Imaginile de copertă și
fotografiile membrilor au un câmp pentru text alternativ, iar fără el se
folosește o descriere generică. Nu se adaugă portrete fără acordul și fișierele
primite, iar infrastructura de upload se adaugă numai după o decizie despre
furnizor, buget, drepturi și backup.

Imaginile de la `https://cneab.ro/wp/wp-content/uploads/` (fără parametri în
adresă, nu SVG) sunt redimensionate și convertite automat de site în AVIF sau
WebP. Celelalte adrese se încarcă direct de la sursă, la dimensiunea
originală, deci pregătește-le deja micșorate. Adresele care redirecționează nu
sunt urmate de optimizator: folosește adresa finală a fișierului.
