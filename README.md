# CSE CNEAB

Platforma pentru Consiliul Școlar al Elevilor de la Colegiul Național Economic „Andrei Bârseanu” din Brașov.

## Structura proiectului

- `frontend/` - Next.js, React, TypeScript și Tailwind CSS
- `backend/` - FastAPI, SQLAlchemy și Alembic
- `docker-compose.yml` - PostgreSQL pentru dezvoltare

## Pornire rapidă cu SQLite

```powershell
cd backend
Copy-Item .env.example .env
uv run uvicorn app.main:app --reload
```

În alt terminal:

```powershell
cd frontend
Copy-Item .env.local.example .env.local
npm run dev
```

- Frontend: http://localhost:3000
- API: http://localhost:8000
- Documentație API: http://localhost:8000/docs

## PostgreSQL

Dacă Docker este disponibil:

```powershell
docker compose up -d postgres
```

Apoi setează în `backend/.env`:

```text
DATABASE_URL=postgresql+asyncpg://cse:cse_password@localhost:5432/cse_cneab
```