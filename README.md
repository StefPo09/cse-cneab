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

## PostgreSQL

Dacă Docker este disponibil:

```powershell
docker compose up -d postgres
```

Apoi setează în `backend/.env`:

```text
DATABASE_URL=postgresql+asyncpg://cse:cse_password@localhost:5432/cse_cneab
```