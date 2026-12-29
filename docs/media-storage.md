# Fișiere încărcate (biblioteca media)

## Decizia de stocare

Fișierele sunt păstrate pe **discul local al serverului aplicației**, în
`MEDIA_DIR` (implicit `backend/media/`), iar în SQLite doar datele despre ele.
Variantă aleasă de proprietarul depozitului în decembrie 2026, în locul
stocării de obiecte. Nu cere furnizor, credențiale sau costuri noi; spațiul
folosit este cel al serverului existent.

Consecințe:

- `MEDIA_DIR` trebuie să supraviețuiască deployment-urilor. Pe un sistem de
  fișiere temporar (container fără volum) fișierele se pierd.
- Un singur server: mai multe instanțe ar avea nevoie de un disc comun.
- Dacă discul cedează, se recuperează doar ce a fost copiat în afara lui.
- Mutarea pe alt tip de stocare înseamnă copierea fișierelor și înlocuirea
  funcțiilor de citire/scriere din `app/core/media.py`; adresele din conținut
  rămân aceleași.

## Configurare

| Variabilă | Implicit | Rol |
| --- | --- | --- |
| `MEDIA_DIR` | `./media` | Directorul fișierelor. |
| `MEDIA_MAX_TOTAL_MB` | `1024` | Spațiul total permis, variante și coș incluse. |
| `RESTORE_MEDIA_DIR` | nesetat | Director gol în care se restaurează fișierele. |

Un reverse proxy din fața aplicației trebuie să accepte cereri de cel puțin
10 MB (în nginx: `client_max_body_size 11m;`), altfel încărcările eșuează cu 413.

## Ce se acceptă

- Imagini JPEG, PNG și WebP, cel mult 8 MB și 40 de megapixeli. Sunt rescrise ca
  WebP (cel mult 2048 px pe latura lungă), cu variante de 480, 960 și 1600 px.
  Datele EXIF și GPS nu se păstrează, iar originalul nu este salvat.
- Documente PDF, DOCX, XLSX, PPTX, ODT, ODS și ODP, cel mult 10 MB. Documentele
  cu macrocomenzi sunt refuzate. SVG și HTML nu sunt acceptate.
- Cel mult 40 de încărcări pe oră pentru un cont.

**Nu există scanare antivirus.** Verificările confirmă formatul, nu că un PDF
sau un document este inofensiv. Încarcă numai fișiere din surse de încredere.
Metadatele documentelor (de exemplu numele autorului) nu sunt șterse.

## Cine poate face ce

| Rol | Imagini | Documente |
| --- | --- | --- |
| Administrator | încarcă, modifică, șterge, șterge definitiv | la fel |
| Președinte, secretar | încarcă; modifică și șterge doar ce au încărcat | nu |
| Vicepreședinte, utilizator | nu | nu |

## Vizibilitate

Încărcarea nu publică nimic. Un fișier este servit vizitatorilor numai cât timp
îl folosește un articol publicat, un eveniment publicat, un membru activ sau un
document public. Altfel îl poate deschide doar personalul autentificat cu drept
de încărcare. Browserul poate păstra un fișier public 60 de secunde (niciun
proxy nu îl păstrează), deci atât durează până dispare după retragerea
conținutului ([`public-caching.md`](public-caching.md)). Copiile
descărcate deja nu pot fi retrase.

## Ștergere

1. Un fișier folosit nu poate fi șters: scoate-l întâi din conținut.
2. „Șterge” îl mută în coș; rămâne pe disc și poate fi restaurat.
3. „Șterge definitiv” (doar administratorul) elimină fișierul și variantele.

Coșul nu se golește automat. Când se retrage acordul pentru o fotografie,
folosește ștergerea definitivă. Fișierul rămâne în backup-urile existente până
expiră (`BACKUP_RETENTION_DAYS`) sau până le ștergi manual.

## Backup și restaurare

`python -m app.core.database_backup backup` salvează baza de date și, lângă ea,
un director `cse_cneab_<dată>.media` cu fișierele la care aceasta se referă.
Fișierele neschimbate sunt legate (hard link) de backup-ul anterior, deci nu
ocupă loc de două ori; fișierul `.sqlite3` și directorul `.media` cu același
nume se păstrează și se copiază **împreună**. Copiază periodic backup-urile în
afara serverului (cu o unealtă care păstrează hard link-urile, de exemplu
`rsync -H`).

`verify` și `drill` controlează și prezența fișierelor. Pentru restaurare:

```bash
RESTORE_DATABASE_URL=sqlite+aiosqlite:///./restored.db RESTORE_MEDIA_DIR=./restored-media \
  uv run python -m app.core.database_backup restore ./backups/cse_cneab_<dată>.sqlite3
```

Apoi setează `DATABASE_URL` și `MEDIA_DIR` pe copiile restaurate.

## Conținutul existent

Linkurile externe rămân valabile și nu sunt importate. Pentru a muta un
material, încarcă fișierul și alege-l în formularul conținutului.
