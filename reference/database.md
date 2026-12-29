# Baza de date SQLite: performanță, întreținere și limite

## Configurare

`backend/app/core/db.py` pornește fiecare conexiune cu WAL, chei străine
activate, `busy_timeout` de 5 secunde și WAL limitat la 64 MB după checkpoint.
`synchronous` rămâne cel implicit (`FULL`): o tranzacție confirmată rezistă la o
cădere de tensiune. Cu `NORMAL` nu s-a măsurat un câștig vizibil.

Nicio tranzacție de scriere nu rămâne deschisă cât se trimite un e-mail: toate
trimiterile au loc după `commit`.

## Ce se scrie în jurnal

Loggerul `app.database` scrie textul SQL fără valori (parametrii sunt ascunși și
din mesajele de eroare):

- `Slow statement`: o interogare de cel puțin `SLOW_QUERY_MS` (implicit 250).
  Include și așteptarea pentru blocaj.
- `Long write transaction`: timpul de la prima scriere până la `commit`.
- `Database lock timeout`: un scriitor a așteptat tot `busy_timeout`. Cererea
  primește `503` cu `Retry-After`; nu se reîncearcă automat, pentru că nu orice
  cerere poate fi repetată în siguranță.

## Verificări automate și alerte

Cât rulează backendul:

| Verificare | Cât de des | Alertă când |
| --- | --- | --- |
| `integrity_check` și `foreign_key_check` | la pornire și zilnic | orice problemă |
| Fișierul WAL | orar | peste 64 MB și checkpointul nu îl poate copia |
| Dimensiunea bazei | orar | peste 1 GB |
| Blocaje | orar | cel puțin 5 în ultima oră (în acest proces) |
| Vârsta ultimului backup | orar, doar în producție | peste 48 de ore |

Alerta ajunge la administratori în panou și prin e-mail, cel mult o dată la 24 de
ore pentru același fel de problemă (deteriorare sau avertisment). Apare și în
jurnal (`CRITICAL` pentru deteriorare), utilă dacă baza nu mai poate fi scrisă.
Dacă nu există niciun backup, se scrie doar în jurnal. Endpoint-ul public de
sănătate nu expune aceste informații.

## Comenzi

Din `backend/`:

```bash
uv run python -m app.core.database_maintenance status
uv run python -m app.core.database_maintenance check        # cod 1 dacă are probleme
uv run python -m app.core.database_maintenance checkpoint   # nu blochează
uv run python -m app.core.database_maintenance checkpoint --truncate
```

`--truncate` golește fișierul WAL, dar scriitorii așteaptă cât durează. Înainte de
un `VACUUM` manual, faceți un backup verificat și opriți backendul.

## Backup, restaurare și obiective

Comenzile și programarea sunt în [README](../README.md#backup-și-restaurare).
`drill` restaurează o copie nouă într-o bază temporară și compară schema și
numărul de rânduri din fiecare tabel cu backupul, apoi verifică cheile străine.
Un eșec anunță administratorii și dă un cod de ieșire diferit de zero.

Obiective propuse, de confirmat de proprietar:

- **RPO 24 de ore**: cu backup zilnic se pierde cel mult o zi.
- **RTO 4 ore**: timpul pentru restaurarea manuală de mai jos.
- **Retenție**: 30 de zile, neschimbată.

Înlocuirea bazei active (numai după un backup verificat):

1. Oprește backendul.
2. Setează `RESTORE_DATABASE_URL` (și `RESTORE_MEDIA_DIR`) spre locații noi și
   rulează `database_backup restore`.
3. Mută deoparte baza veche **împreună cu** fișierele `-wal` și `-shm`.
4. Pune baza restaurată în locul ei și pornește backendul cu `run.py`.
5. Rulează `database_maintenance check`.

Directorul `BACKUP_DIR` nu trebuie servit de nginx sau alt server web.

## Indexuri

Măsurat cu 50 000 de notificări și livrări de e-mail și câte 500 de articole,
evenimente și documente:

| Interogare | Timp | Decizie |
| --- | --- | --- |
| Notificările unui cont (înainte) | 13,9 ms, sortare temporară | index `(user_id, created_at)` |
| Notificările unui cont (după) | 0,11 ms | înlocuiește indexul `user_id` |
| Lista de e-mailuri netrimise | 3,2 ms | fără index |
| Fluxul de articole | 2,1 ms | fără index |
| Lista de evenimente | 1 ms | fără index |
| Documente, e-mailuri scadente | sub 0,2 ms | fără index |

Indexul nu a schimbat costul inserării (20 000 de rânduri, circa 94 ms) și ocupă
în plus circa 1,4 MB la 50 000 de rânduri.

## Concurență

Măsurat în decembrie 2026 pe un laptop cu Windows 11, în proces (fără rețea și
fără nginx). Sunt cifre orientative, nu cele ale serverului.

Cereri simultane de vot, mesaje, editări, citiri de notificări, trimitere de
e-mail și verificare de integritate, cu `busy_timeout` de 5 secunde:

| Cereri (în paralel) | p50 | p95 | p99 | Erori |
| --- | --- | --- | --- | --- |
| 105 (10) | 0,45 s | 1,8 s | 2,1 s | 0 |
| 420 (25) | 0,29 s | 1,3 s | 4,1 s | 0 |
| 1 050 (50) | — | — | — | 8 răspunsuri `503` |

- O singură scriere durează 16–40 ms. SQLite acceptă un singur scriitor odată,
  deci la trimiteri simultane unele așteaptă câteva secunde.
- La 50–200 de scrieri în paralel, circa 0,3–3% primesc `503`.
- Peste o mie de cereri pornite în același moment se epuizează și conexiunile
  (5 + 10, așteptare 30 s).
- Nu s-au pierdut și nu s-au dublat voturi, mesaje sau e-mailuri.

Reproducere:

```bash
CONCURRENCY_SCALE=4 CONCURRENCY_IN_FLIGHT=25 CONCURRENCY_BUSY_TIMEOUT_MS=5000 \
  uv run pytest -q -s app/tests/test_database_concurrency.py -k concurrent
```

## Când se reevaluează arhitectura

SQLite rămâne soluția. O evaluare separată a migrării se face numai dacă, în
producție, apare unul dintre cazuri și nu se rezolvă prin optimizarea
interogării sau scurtarea tranzacției:

- alerta de blocaje revine în mai multe zile dintr-o săptămână;
- scrierile obișnuite apar repetat ca `Slow statement` sau
  `Long write transaction` peste 1 secundă;
- sunt necesare în mod normal mai mult de 25 de scrieri simultane;
- baza depășește 1 GB sau verificarea și backupul nu mai încap în fereastra lor;
- backendul trebuie să ruleze pe mai multe servere.
