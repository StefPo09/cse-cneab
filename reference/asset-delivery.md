# Livrarea fișierelor în producție

Cum ajung paginile, scripturile și imaginile la vizitator și cine decide
fiecare antet. Datele din API au politica lor: [public-caching.md](public-caching.md).

Lanțul este `browser → nginx (TLS) → next start → FastAPI`. Nu există CDN.

## Cine stabilește ce

| Ce | Cine | Valoare |
| --- | --- | --- |
| TLS, HTTP/2, HSTS, redirecționarea `http` → `https` | nginx (pe host) | un singur pas, 301 |
| Compresie | Next.js | gzip pentru text (HTML, JS, CSS, SVG, JSON mare); fonturile și PNG nu |
| `/_next/static/*` (nume cu hash) | Next.js, nu se poate schimba | `public, max-age=31536000, immutable` |
| Pagini prerandate | `frontend/src/lib/delivery-headers.ts` | `public, max-age=0, must-revalidate` (cu `ETag`, deci 304) |
| Pagini randate la cerere | Next.js | `private, no-store` |
| Imaginile din `public/` | `delivery-headers.ts` | o zi, apoi `stale-while-revalidate` |
| `sw.js`, `offline.html`, `robots.txt`, `sitemap.xml` | Next.js | revalidate la fiecare folosire |
| `/_next/image` | Next.js (`images` în `next.config.ts`) | implicit 4 ore |
| `/api/v1/*` | backend (`app/core/cache_policy.py`); Next.js doar le transmite | `no-store`, cu excepția listei publice |
| `/pwa/manifest` | ruta Next.js | `private, no-store` |
| Source maps | nu se publică | 404 |
| `nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy` | `delivery-headers.ts` | tot ce servește Next.js; pe `/api/` backendul trimite `nosniff` |
| `Content-Security-Policy` (încadrare, `object`, `base`, formulare) | `delivery-headers.ts` | tot în afară de `/api/` (vizualizatorul PDF nu merge sub CSP); scripturile nu sunt restricționate |

nginx nu trebuie să păstreze răspunsuri (`proxy_cache`), să rescrie
`Cache-Control` sau să comprime din nou.

O pagină prerandată nouă trebuie adăugată în `PRERENDERED_PAGES`, altfel
Next.js o trimite cu `s-maxage=31536000`; testul `delivery: no page is kept by
a shared cache past a deploy` o găsește. O imagine nouă din `public/` se adaugă
în `PUBLIC_PICTURES` numai dacă poate rămâne veche o zi.

## La publicare

- HTML-ul nu este reutilizat fără întrebare, deci o pagină deschisă după
  publicare cere fișierele noi.
- O filă rămasă deschisă peste publicare face o reîncărcare completă la
  următoarea navigare. O secțiune din panou al cărei cod nu mai există afișează
  „Reîncarcă pagina”.
- `next build` rescrie `.next/`; repornește serverul imediat după build.

## Conexiuni

`npm run start` păstrează conexiunile inactive 65 de secunde, mai mult decât
cele 60 ale nginx, ca nginx să nu scrie într-o conexiune deja închisă. Next.js
refolosește singur conexiunile spre FastAPI.

nginx le refolosește numai cu un `upstream` care are `keepalive` și fără
antetul `Connection: close` (restul antetelor sunt în README):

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
}
```

## Brotli (opțional, pe host)

Site-ul trimite doar gzip. Brotli cere modulul `ngx_brotli`, care nu vine cu
nginx. Dacă este instalat, nginx trebuie să primească răspunsurile necomprimate
de la Next.js și să comprime el în ambele formate:

```nginx
proxy_set_header Accept-Encoding "";
gzip on;
gzip_vary on;
gzip_proxied any;
gzip_types text/css application/javascript application/json image/svg+xml application/xml text/plain;
brotli on;
brotli_types text/css application/javascript application/json image/svg+xml application/xml text/plain;
```

Configurația nu a fost încercată pe host; verific-o cu `nginx -t` și cu
verificarea de mai jos.

## Verificare

```bash
python3 scripts/delivery_check.py https://cse-cneab.adv.ro
```

Face parte din `scripts/deployment-smoke-check.sh`. Trimite numai cereri `GET`
anonime, semnalează antetele greșite și arată protocolul și dacă există Brotli.
Repository-ul nu are mediu de staging: după o schimbare în nginx, rulează
verificarea imediat.
