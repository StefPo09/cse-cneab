# CȘE CNEAB

Platforma pentru Consiliul Școlar al Elevilor de la Colegiul Național Economic „Andrei Bârseanu” din Brașov.

## Structura proiectului

- `frontend/` - Next.js, React, TypeScript și Tailwind CSS
- `backend/` - FastAPI, SQLAlchemy și Alembic
- `docker-compose.yml` - PostgreSQL pentru dezvoltare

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

## Health checks și loguri

- `GET /api/v1/health/live` verifică dacă procesul API răspunde, fără să depindă
  de baza de date.
- `GET /api/v1/health/ready` verifică și conexiunea la baza de date. Folosește
  acest endpoint pentru verificările de disponibilitate.
- `GET /api/v1/health` rămâne alias pentru readiness și este folosit de
  interfața site-ului.

Backend-ul înregistrează erorile HTTP 5xx și excepțiile cu metoda, calea și
durata cererii; nu înregistrează parole, cookie-uri sau corpul cererii.

## Conturi pentru panoul de administrare

Panoul este disponibil la http://localhost:3000/admin/login. Înainte de
prima pornire, configurează în `backend/.env` cheia de sesiune și exact șase
conturi: unul de admin și cinci pentru membrii BEx. Poți porni de la
`backend/.env.example`; nu adăuga niciodată parola reală în Git.

Generează cheia de sesiune în Git Bash:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Pune rezultatul la `AUTH_SECRET_KEY`, apoi setează nume de utilizator unice și
parole diferite, de cel puțin 12 caractere, pentru `ADMIN_*` și `BEX_1_*` până
la `BEX_5_*`. Conturile BEx sunt asociate, în această ordine, cu președintele,
cei trei vicepreședinți și secretarul executiv. Parolele și cheia rămân doar în
fișierul local `backend/.env`, ignorat de Git. În producție setează
`ENVIRONMENT=production` și configurează `CORS_ORIGINS` cu originea reală a
frontend-ului; loginul și logoutul resping cererile cu o origine neautorizată.
Dacă numele membrilor se schimbă, actualizează și variabila
corespunzătoare `BEX_N_NAME`; repornește backend-ul după orice modificare a
conturilor sau a cheii de sesiune.
După a patra încercare nereușită de autentificare într-un profil de browser
într-un interval de 15 minute, pagina de login avertizează că mai există o
singură încercare. A cincea încercare nereușită blochează permanent acel profil
de browser, iar autentificarea este redirecționată către pagina `/ip-blocat`.
Identitatea browserului este un identificator aleatoriu semnat, păstrat într-un
cookie `HttpOnly`, `SameSite=Lax`, cu durată de un an; baza de date stochează
doar un HMAC al identificatorului. Profilurile diferite au contoare separate,
inclusiv când folosesc aceeași adresă IP. Blocarea supraviețuiește închiderii
browserului cât timp cookie-ul și datele site-ului sunt păstrate. Ștergerea
cookie-urilor, folosirea navigării private sau crearea unui profil nou poate
ocoli această identificare; nu este o amprentă hardware și nu identifică sigur
Chrome, Edge sau Opera. Pentru deblocare, administratorul elimină înregistrarea
browserului din tabela `login_attempts`. Administratorul primește o notificare
importantă în panou. Nu mai există blocare permanentă pe IP pentru autentificare.

Sesiunile autentificate sunt înregistrate în tabela `auth_sessions`; logoutul
marchează sesiunea ca revocată pe server, astfel încât copierea cookie-ului
după logout nu mai permite reutilizarea sesiunii. În producție, setează
`ENVIRONMENT=production`; cookie-urile de autentificare și de identificare
a browserului vor avea atributul `Secure`, iar documentația OpenAPI publică
este dezactivată. Migrarea bazei de date trebuie aplicată înainte de pornirea
versiunii noi (`alembic upgrade head`).

Fișierul `backend/.env` rămâne local și nu este urmărit de Git. Pentru
PostgreSQL prin Docker Compose, configurează `POSTGRES_DB`,
`POSTGRES_USER` și o parolă puternică `POSTGRES_PASSWORD` în
`backend/.env`; portul bazei de date este publicat doar pe localhost. Nu
folosi credențiale implicite sau nu publica portul PostgreSQL pe internet.
de încredere.

Adminul poate gestiona toate resursele. Membrii BEx pot citi și actualiza
statusul sesizărilor și își pot edita propriul profil: biografie,
responsabilități, proiecte, realizări și date de contact opționale. Datele de
contact completate sunt publice pe profilul membrului. Președintele și
secretarul executiv pot adăuga evenimente. Președintele poate edita prezentarea
și ordinea/funcțiile/fotografiile echipei; administratorul poate gestiona toate
profilurile. Sesiunile sunt cookie-uri HTTP-only,
semnate și cu expirare; API-ul aplică permisiunile independent de interfață.
Panoul reîmprospătează notificările la fiecare 30 de secunde.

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
Pagina `/evenimente` oferă calendar lunar, filtre pentru evenimente viitoare și
trecute și pagini individuale `/evenimente/<slug>` cu descărcarea unui fișier
calendar (`.ics`); înscrierile la evenimente nu sunt activate și nu se colectează
date personale.

Formularele de feedback acceptă cel mult cinci trimiteri valide per adresă IP
în 15 minute; la depășire blochează trimiterea timp de 15 minute și răspund cu
HTTP 429 și `Retry-After`. Baza păstrează doar un HMAC al IP-ului, nu adresa
brută. Administratorul și membrii BEx autentificați pot vedea mesajele și
datele de contact; accesul public la lista și la detaliile feedbackului este
interzis. În panoul securizat, mesajele pot fi marcate „Nepotrivită / spam”
pentru moderare.

### Notificări prin e-mail

Sesizările au un formular separat de Cutia cu idei și cer numele persoanei plus
cel puțin o metodă de contact. Doar administratorul și membrii BEx autentificați
pot vedea detaliile și actualiza stadiul sesizării; notificarea este marcată
importantă în panou.

Completează `ADMIN_EMAIL` și `BEX_1_EMAIL` până la `BEX_5_EMAIL` în
`backend/.env`, apoi configurează serverul SMTP folosit de furnizorul tău:
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` și
`SMTP_FROM_EMAIL`. În mod obișnuit se folosește STARTTLS pe portul 587; pentru
SSL implicit pe portul 465 setează `SMTP_USE_SSL=true` și
`SMTP_STARTTLS=false`. `FRONTEND_URL` controlează linkul din mesaj. E-mailurile
se trimit după salvarea unei sesizări, a unei idei sau a unui eveniment; dacă SMTP-ul nu este
configurat ori nu răspunde, notificarea rămâne în panou și eroarea este
înregistrată în logul backend-ului.

## PostgreSQL

Dacă Docker este disponibil:

```powershell
docker compose up -d postgres
```

Apoi setează în `backend/.env`:

```text
DATABASE_URL=postgresql+asyncpg://cse:cse_password@localhost:5432/cse_cneab
```

## Backup și restaurare

Inventarul datelor din formularele de idei/sesizări și deciziile de retenție
care așteaptă aprobare sunt documentate în
[`docs/feedback-data-retention.md`](docs/feedback-data-retention.md). Nu este
activată ștergerea automată a mesajelor.

Din `backend/`, creează o copie verificată a bazei de date:

```bash
uv run python -m app.core.database_backup backup
```

SQLite este copiat prin API-ul său de backup online; PostgreSQL folosește
`pg_dump` în format custom și verifică arhiva cu `pg_restore --list`. Pentru
PostgreSQL, instalează și pune `pg_dump`, `pg_restore`, `createdb` și `dropdb`
în `PATH`. Backup-urile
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

Înainte de `restore`, setează `RESTORE_DATABASE_URL` în `backend/.env` către o
bază separată. Restaurarea SQLite refuză să suprascrie un fișier existent;
pentru PostgreSQL, creează manual o bază goală și configurează URL-ul ei.
Restaurarea PostgreSQL nu șterge și nu curăță obiecte existente. Comanda de
restore drill creează o copie nouă și o restaurează într-o bază temporară
SQLite, apoi o șterge. Pentru PostgreSQL, setează `BACKUP_DRILL_DATABASE_URL`
la o bază de mentenanță de pe un server de recovery separat; rolul trebuie să
poată crea și șterge baze de date. Drill-ul restaurează copia într-o bază cu
nume unic și o elimină la final, inclusiv când restaurarea eșuează:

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
Testele exercită backupul/restaurarea SQLite și aplică toate migrările pe o
bază temporară, apoi verifică schema față de modelele:

```bash
uv run pytest -q
```

## Deployment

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
location / {
    proxy_pass http://127.0.0.1:3005;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Real-IP $remote_addr;
}
```

Dacă hostul folosește alt proxy/platformă, configurează echivalentul acestei
reguli numai pentru domeniul CȘE. Configurația TLS, DNS-ul și pornirea automată
după reboot rămân pași la nivel de host; nu au fost schimbate aici.

După publicarea unei versiuni, verifică readiness-ul API-ului, un endpoint API
public, sitemap-ul și manifestul PWA prin URL-ul site-ului:

```bash
bash scripts/deployment-smoke-check.sh https://cse-cneab.adv.ro
```

Smoke check-ul folosește `curl` și `python3`; rulează-l după deploy sau din
monitorizarea existentă. Repository-ul nu definește un proces de deploy sau
un process manager, deci verificarea nu este legată de un anumit host.

Fluxul de pregătire, verificare, publicare și arhivare a conținutului, împreună
cu limitele actuale ale câmpurilor media, este descris în
[`docs/editorial-media-workflow.md`](docs/editorial-media-workflow.md).
