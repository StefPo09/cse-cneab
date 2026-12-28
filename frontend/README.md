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
Aceeași adresă apare în linkurile distribuite și în codurile QR ale
evenimentelor (panou, secțiunea Evenimente, „Cod QR”); setează-o și la build.

Site-ul poate fi instalat ca PWA prin manifestul `/pwa/manifest`, disponibil
doar echipei autentificate. Service
worker-ul păstrează local doar pagina simplă `offline.html` și o afișează când
lipsește conexiunea; nu salvează pagini, formulare, date private sau răspunsuri
API. Instalarea pe dispozitive necesită HTTPS.

## Verificări frontend

```bash
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Testele Playwright pornesc buildul production local pe portul 3010 (și un API fals pe 3011), separat de
portul 3005 folosit de aplicația production. Toate verificările, locale și din
GitHub Actions, sunt definite în `scripts/check.py` și rulează automat la push și
pull request (vezi „Verificări automate” în README-ul din rădăcină). Testele browserului verifică și focalizarea vizibilă la tastatură,
precum și respectarea preferinței pentru mișcare redusă.
