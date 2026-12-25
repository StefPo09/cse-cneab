# CSE CNEAB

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
frontend-ului. Dacă numele membrilor se schimbă, actualizează și variabila
corespunzătoare `BEX_N_NAME`; repornește backend-ul după orice modificare a
conturilor sau a cheii de sesiune.

Adminul poate gestiona toate resursele. Membrii BEx pot citi și actualiza
statusul sesizărilor, își pot edita propria biografie, iar președintele și
secretarul executiv pot adăuga evenimente. Președintele poate edita prezentarea
și ordinea/funcțiile/fotografiile echipei. Sesiunile sunt cookie-uri HTTP-only,
semnate și cu expirare; API-ul aplică permisiunile independent de interfață.
Panoul reîmprospătează notificările la fiecare 30 de secunde.

### Sondaje, feedback și documente

Elevii pot trimite feedback din formularul de pe pagina principală, pot
participa la sondajele deschise din `/sondaje` și pot consulta documentele
publice din `/documente`. Echipa gestionează feedback-ul, sondajele și
documentele din panoul de administrare. Documentele publice folosesc linkuri
HTTPS sau HTTP către fișiere găzduite. Votul este anonim și limitat la un vot
per adresă IP. Baza de date păstrează un HMAC al adresei IP folosind cheia
`AUTH_SECRET_KEY`, nu adresa brută; persoanele care folosesc aceeași rețea
publică partajează limita de vot. În cazul unui reverse proxy, configurează
Uvicorn să accepte antetele proxy numai de la adrese proxy de încredere.

### Notificări prin e-mail

Completează `ADMIN_EMAIL` și `BEX_1_EMAIL` până la `BEX_5_EMAIL` în
`backend/.env`, apoi configurează serverul SMTP folosit de furnizorul tău:
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` și
`SMTP_FROM_EMAIL`. În mod obișnuit se folosește STARTTLS pe portul 587; pentru
SSL implicit pe portul 465 setează `SMTP_USE_SSL=true` și
`SMTP_STARTTLS=false`. `FRONTEND_URL` controlează linkul din mesaj. E-mailurile
se trimit după salvarea sesizării sau a evenimentului; dacă SMTP-ul nu este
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