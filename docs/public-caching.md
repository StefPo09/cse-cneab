# Cache-ul conținutului public

Citirile publice repetate folosesc o copie pentru scurt timp. Nimic personal sau
specific unei sesiuni nu se păstrează.

## Politica

| Conținut | Server Next.js | Browser | Când apare o modificare |
|---|---|---|---|
| Pagina unui articol (noutăți, rezultate) | eticheta `posts` | — | imediat după modificarea din panou |
| Pagina unui eveniment | eticheta `events` | — | imediat după modificarea din panou |
| `sitemap.xml` | `posts`, `events`, `team-members` | — | imediat după modificarea din panou |
| Listele de noutăți, rezultate, evenimente și pagina principală | — | 60 s | în cel mult un minut |
| Echipa, profilurile și prezentarea BEx | — | 60 s | în cel mult un minut |
| Documentele publice | — | 60 s | în cel mult un minut |
| Căutarea publică | — | niciodată | imediat |
| Sondaje și voturi | — | niciodată | imediat |
| Sesiune, conturi, mesaje, notificări, e-mailuri, health | — | niciodată | imediat |

Personalul conectat primește mereu date proaspete: API-ul răspunde cu `no-store`
oricărei cereri care poartă cookie-ul de sesiune, iar apelurile panoului folosesc
`cache: "no-store"`.

## Server (Next.js)

`use cache` în `frontend/src/lib/server/` și `frontend/src/app/sitemap.ts`, cu
duratele din `lib/server/cache-life.ts`: reîmprospătare în fundal după 60 s și
nicio copie servită după 5 minute. Cererile serverului nu trimit cookie-uri, deci
primesc doar ce vede un vizitator. O eroare a API-ului nu se păstrează; un
răspuns „nu există” se păstrează, sub aceeași etichetă.

## Invalidare

După ce API-ul confirmă crearea, modificarea sau ștergerea unui articol,
eveniment sau profil, panoul cere `POST /revalidare` cu eticheta respectivă
(`lib/api.ts`, `publicChange`). Ruta întreabă API-ul cine e conectat și acceptă
doar un cont de personal cu parola schimbată; altfel nu invalidează nimic. Nu e
nevoie de un secret comun între frontend și backend.

Dacă invalidarea nu reușește, modificarea rămâne salvată și copia expiră în cel
mult 5 minute. La fel pentru modificările făcute în afara panoului (linia de
comandă, restaurarea bazei de date, apeluri directe la API).

## Browser

`backend/app/core/cache_policy.py` pune `Cache-Control: private, max-age=60` și
`Vary: Cookie` doar pe răspunsurile `200` la `GET` pentru conținutul din tabel,
cerute fără sesiune și fără cookie nou în răspuns. Restul `/api/v1` primește
`no-store`. Copia din browser nu poate fi invalidată; de aici durata scurtă.

## La publicare și la adăugarea de rute

- Proxy-ul invers nu trebuie să păstreze răspunsurile `/api/v1/*` și nu trebuie
  să ignore `Cache-Control`.
- Cache-ul serverului e în memorie, separat pentru fiecare proces Next.js. Cu mai
  multe procese, `/revalidare` îl golește doar pe al celui care primește cererea;
  celelalte se actualizează la expirare.
- O rută publică nouă nu e păstrată până nu e adăugată în `_PUBLIC_PATHS`. Se
  adaugă doar dacă răspunsul e același pentru orice vizitator.
