# CȘE CNEAB Frontend

Frontend-ul proiectului este construit cu Next.js, React, TypeScript și Tailwind CSS.

## Pornire în Git Bash

Din rădăcina proiectului:

```bash
cd frontend
npm install
npm run dev
```

Aplicația va fi disponibilă la http://localhost:3000.

## Build și pornire production

Configurează `BACKEND_URL` (implicit `http://127.0.0.1:8000`) pentru serverul
FastAPI, apoi rulează din acest folder:

```bash
npm ci
npm run build
npm run start
```

Comanda `npm run start` ascultă pe `0.0.0.0:3005`; `npm run dev` rămâne pe
portul local 3000. Cererile către `/api/v1/*` sunt proxy-uite de Next.js către
`BACKEND_URL`, astfel încât browserul folosește aceeași origine cu site-ul.
În producție, setează și `SITE_URL` la adresa publică a site-ului (de exemplu
`https://cse-cneab.adv.ro`) pentru URL-urile canonical și sitemap.
