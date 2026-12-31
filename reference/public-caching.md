# Cache-ul conținutului public

Citirile publice repetate folosesc o copie pentru scurt timp. Nimic personal sau
specific unei sesiuni nu se păstrează.

## Politica

| Conținut | Server Next.js | Browser | Când apare o modificare |
|---|---|---|---|
| Pagina unui articol (noutăți, rezultate) | eticheta `posts` | — | imediat după modificarea din panou |
| Pagina unui eveniment | eticheta `events` | — | imediat după modificarea din panou |
| Listele de noutăți, rezultate, evenimente și pagina principală | `posts`, `events` | 60 s | imediat la deschiderea paginii |
| Echipa și profilurile | `team-members` | 60 s | imediat la deschiderea paginii |
| Prezentarea BEx | `team-presentation` | 60 s | imediat la deschiderea paginii |
| Documentele publice | `documents` | 60 s | imediat la deschiderea paginii |
| Întrebările frecvente | `faq` | 60 s | imediat la deschiderea paginii |
| `sitemap.xml` | `posts`, `events`, `team-members` | — | imediat după modificarea din panou |
| Căutarea publică | — | niciodată | imediat |
| Fișiere încărcate, folosite de conținut publicat | — (nu trec prin optimizatorul de imagini) | 60 s | cel mult 60 s după retragere |
| Sondaje și voturi | — | niciodată | imediat |
| Sesiune, conturi, mesaje, notificări, e-mailuri, health | — | niciodată | imediat |

Panoul și cererile browserului ale personalului conectat primesc mereu date
proaspete: API-ul răspunde cu `no-store` oricărei cereri care poartă cookie-ul de
sesiune, iar apelurile panoului folosesc `cache: "no-store"`. Paginile publice
randate pe server arată tuturor aceeași copie.

## Server (Next.js)

`use cache` în `frontend/src/lib/server/` (inclusiv listele randate pe server din
`public.ts`) și `frontend/src/app/sitemap.ts`, cu duratele din
`lib/server/cache-life.ts`: reîmprospătare în fundal după 60 s și nicio copie
servită după 5 minute. Cererile serverului nu trimit cookie-uri, deci primesc
doar ce vede un vizitator. O eroare a API-ului nu se păstrează; la pagina unui
articol sau eveniment, răspunsul „nu există” se păstrează, sub aceeași etichetă.

Browserul cere singur o listă doar când serverul nu a putut-o aduce, la
reîncercare sau la întoarcerea pe o pagină deja deschisă. Acele cereri urmează
regula de 60 s de mai jos.

## Invalidare

După ce API-ul confirmă crearea, modificarea sau ștergerea unui articol,
eveniment, profil, document, întrebare frecventă sau a prezentării BEx, panoul cere `POST /revalidare` cu eticheta respectivă
(`lib/admin-api.ts`, `publicChange`). Ruta întreabă API-ul cine e conectat și acceptă
doar un cont de personal cu parola schimbată; altfel nu invalidează nimic. Nu e
nevoie de un secret comun între frontend și backend.

Dacă invalidarea nu reușește, modificarea rămâne salvată și copia expiră în cel
mult 5 minute. La fel pentru modificările făcute în afara panoului (linia de
comandă, restaurarea bazei de date, apeluri directe la API).

La fel pentru expirarea unui anunț: nu e o modificare din panou, deci prima
pagină îl poate arăta încă până la 5 minute după `expires_at`.

## Browser

`backend/app/core/cache_policy.py` pune `Cache-Control: private, max-age=60` și
`Vary: Cookie` doar pe răspunsurile `200` la `GET` pentru conținutul din tabel
(inclusiv paginile `/posts/feed`, `/events/feed` și `/documents/feed`),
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
