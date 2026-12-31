# Teste de sarcină

Unealta din `backend/loadtest/` arată cum se poartă site-ul, API-ul și baza
SQLite când sunt folosite de mai mulți oameni deodată.

## Cum rulezi

Din `backend/`:

```bash
uv run python -m loadtest                                  # test scurt (smoke), fără pagini
uv run python -m loadtest --profile mixed --frontend       # trafic mixt, în trepte
uv run python -m loadtest --profile writes --stages 10,25  # numai scrieri
```

`--frontend` cere un build (`npm run build` în `frontend/`). Cu
`--report-dir <folder>` se salvează `report.md`, `report.json` și logurile
serverelor. `--help` arată restul opțiunilor.

| Profil | Ce face |
| --- | --- |
| `smoke` | 8 utilizatori, mereu aceleași acțiuni; rulează la fiecare push |
| `read` | vizitatori: pagina principală, noutăți, evenimente, documente, echipă, căutare, întrebări |
| `writes` | voturi, idei trimise, articole create și publicate |
| `mixed` | 80% vizitatori, 8% voturi, 3% idei, 7% panou de administrare, 2% editare |

La final, orice profil trimite și scrieri simultane (același vot, aceeași
adresă de articol, limita de fixare, limita de mesaje) și verifică baza de date:
integritate, numărul de voturi, nimic dublat sau pierdut, e-mailurile.

## Siguranță

- Unealta **nu primește nicio adresă țintă**. Își pornește propriul API (și,
  opțional, `next start`) pe porturi libere din `127.0.0.1` și refuză orice altă
  cerere. Pe serverul de producție API-ul ascultă tot pe loopback, așa că o
  verificare a numelui nu ar fi fost suficientă.
- Baza de date, fișierele și secretele sunt create într-un folder temporar,
  șters la final. `backend/.env` și setările din terminal nu sunt citite.
- E-mailurile ajung într-un server fals local; adresele sunt `@example.com`.
- Cel mult 200 de utilizatori virtuali, 1000 de cereri pe secundă și 10 minute
  pe treaptă.

Nu porni teste de sarcină împotriva site-ului public.

## Când eșuează

Un răspuns neașteptat, o regulă încălcată la scrieri simultane, o problemă de
integritate sau un „database is locked”. Profilul `smoke` eșuează și dacă
95% din cereri nu răspund în 5 s sau dacă rămân e-mailuri netrimise. În
celelalte profiluri, coloana „Within budget” este doar informativă: 95% din
citiri sub 500 ms, din scrieri sub 1 s, din pagini sub 1,5 s.

GitHub Actions rulează `smoke` (cu pagini) la fiecare push, prin grupul
`load-smoke` din `scripts/check.py`. Fluxul `Load test` rulează profilurile
lungi în fiecare luni sau la cerere și păstrează raportul.

## Rezultate de referință (29 decembrie 2026)

**Mediu:** AMD Ryzen AI 7 350 (16 fire), 31 GB RAM, Windows 11, Python 3.11.9,
SQLite 3.45.1, un singur proces API, `next start`. Clientul de test rulează pe
același calculator, pe care erau deschise și alte programe.

**Date:** 300 de articole, 120 de evenimente, 150 de documente, 30 de întrebări,
5 sondaje, 200 de mesaje, 7 conturi, 280 de notificări.

**Configurație:** trepte de 30 s, pauză medie 1 s între acțiuni, limită de
200 cereri/s, lot de e-mailuri la 15 s ca în producție.

p95 în milisecunde (erori în paranteză):

| Utilizatori | `mixed`, rularea 1 | `mixed`, rularea 2 | `read` | `writes` |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 114 | 40 | 58 | 37 |
| 5 | 151 | 41 | 40 | 44 |
| 10 | 52 | 46 | 53 | 46 |
| 25 | 203 | 169 | 156 | 172 |
| 50 | 752 | 710 | 661 | 1450 (7) |

La 50 de utilizatori, `mixed` face aproximativ 137 de cereri/s, iar `read` 154.
Fără pauze (`--think 0 --max-rps 1000`, profil `mixed`) procesul se oprește la
aproximativ **150 de cereri/s**: 134 ms p95 la 5 utilizatori, 591 ms la 25,
1,2 s la 50, fără erori.

Prima trecere (la rece): p50 14–24 ms, cel mult 155 ms. Memoria maximă a
API-ului: 185 MB.

Valorile de mai sus sunt dinaintea [monitorizării](monitoring.md). O rulare
`mixed` cu monitorizarea activă a dat rezultate apropiate: p95 773 ms și 136 de
cereri/s la 50 de utilizatori, fără erori.

### Intervale verificate

- **Trafic obișnuit:** până la 25 de utilizatori simultani, confortabil.
- **50 de utilizatori:** fără erori la trafic mixt sau de citire, dar peste
  buget; căutarea și fluxurile sunt cele mai lente (p95 până la 1,1 s).
- **Numai scrieri:** curat până la 25. La 50, 7 din 1939 de cereri au primit 500.

Un „utilizator” face o acțiune la aproximativ o secundă, deci mult mai des
decât un vizitator real.

## Ce limitează

1. **Procesorul unui singur proces API.** Este primul prag (~150 cereri/s aici).
2. **Lacătul de scriere din SQLite.** La 50 de autori simultani, unele scrieri
   așteaptă peste `busy_timeout` (5 s) și răspund 503 cu `Retry-After` (la
  măsurătoarea de mai sus, încă 500). Datele rămân corecte.
   Instrucțiunile care apar lente la `INSERT`/`DELETE` așteaptă în principal
   lacătul, nu calculează.
3. **Coada de e-mail.** Trimite cel mult 50 de mesaje la 15 s (200 pe minut),
   iar fiecare idee sau articol creează câte unul pentru fiecare cont cu adresă.
   La scrieri continue coada crește; la volumul obișnuit se golește.
4. **Mărunt:** fiecare cerere `/api/v1` citește `login_attempts` pentru blocarea
   browserului; costul este mic la aceste volume.

## Defecte găsite și reparate

- Cereri simultane cu aceeași adresă de articol sau eveniment răspundeau 500 în
  loc de 409.
- Limita de două articole fixate pe secțiune putea fi depășită (6 din 6
  acceptate).

## Propuneri, neaplicate

Niciuna nu este necesară la traficul așteptat. Fiecare trebuie măsurată din nou
înainte și după:

- `PRAGMA synchronous=NORMAL` sau tranzacții de scriere mai scurte, pentru
  punctul 2 (NORMAL poate pierde ultimele tranzacții la o pană de curent);
- mai multe procese API, pentru punctul 1, după ce cozile din fundal sunt
  verificate cu mai mulți lucrători.

Un singur test sintetic nu justifică schimbarea bazei de date; comparați mai
multe rulări cu observații din producție.

## Limite ale măsurătorii

- Clientul și serverul împart același procesor.
- Fiecare utilizator virtual așteaptă răspunsul înainte de următoarea acțiune,
  deci sub supraîncărcare latențele reale ar fi mai mari.
- Nu sunt măsurate proxy-ul, TLS, rețeaua, imaginile și fișierele sau
  JavaScript-ul din browser.
- `--frontend` cere paginile direct de la Next, iar API-ul direct de la FastAPI.
