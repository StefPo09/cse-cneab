# Autentificarea în doi pași

Opțională, pentru fiecare cont cu acces la panou. Se administrează din **Panou → Securitate**, numai de titularul contului.

## Instalare pe server

1. Generează cheia o singură dată:
   `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`
2. Pune-o în `TWO_FACTOR_ENCRYPTION_KEY` (`backend/.env`) și repornește. `run.py` aplică migrarea `a9c3f5e1b7d2`.
3. Pentru codurile pe e-mail trebuie configurat SMTP.

**Cheia se păstrează separat de copiile bazei de date.** Secretele sunt criptate cu ea și codurile sunt verificate cu ea. Fără cheie (sau cu alta), conturile care folosesc doi pași nu se pot autentifica; o bază restaurată are nevoie de aceeași cheie. Dacă este pierdută: setează o cheie nouă și rulează `reset-2fa` pentru fiecare cont afectat. O cheie scrisă greșit oprește pornirea; fără cheie, activarea este indisponibilă.

Autentificarea cu passkey cere deja verificarea utilizatorului, deci nu mai cere pasul al doilea; intrarea cu parola îl cere. Pe un cont cu doi pași, confirmarea identității cu parola cere și codul (un passkey o confirmă singur).

## Metode

- **Aplicație de autentificare** (recomandată): TOTP (RFC 6238), SHA-1, 6 cifre, pas de 30 s, toleranță ±1 pas; un cod acceptat nu poate fi refolosit. Orice persoană care are cheia sau codul QR poate genera coduri. Se pot adăuga până la 5 aplicații, fiecare cu propria cheie.
- **Cod pe e-mail**: valabil cel mult 10 minute, o singură dată; retrimitere după 60 s, cel mult 5 pe oră. Protejează mai puțin decât aplicația și nu rezistă la phishing. Dacă administratorul schimbă adresa, codurile sunt suspendate până când titularul verifică adresa nouă.
- **Coduri de recuperare**: 10, afișate o singură dată, fiecare de unică folosință. Se păstrează separat de telefon (manager de parole sau hârtie).

Cinci coduri greșite blochează browserul, ca la parolă; zece pentru același cont îl opresc 15 minute. Resetarea parolei și dezactivarea contului **nu** dezactivează verificarea în doi pași.

## Telefon nou

Cât încă ai acces: Securitate → confirmă identitatea → adaugă aplicația pe telefonul nou → elimină înrolarea veche.

## Acces pierdut

1. Folosește un cod de recuperare.
2. Dacă nu mai ai niciunul, un administrator verifică personal identitatea, apoi Panou → Conturi → „Recuperare în doi pași”. Se notează cine, pentru cine, când și de ce; metodele sunt șterse (niciodată afișate), sesiunile închise și titularul anunțat. Activarea din nou este la alegerea lui.
3. Pentru un cont de administrator (sau care a fost administrator în ultimele 30 de zile) cererea trebuie aprobată în 24 de ore de **alt** administrator.
4. **Urgență** (nu există al doilea administrator): pe server, din `backend/`:
   `uv run python -m app.core.users reset-2fa <utilizator> --reason "motivul"`

Aprobarea în doi nu protejează de un administrator rău intenționat care își creează singur alte conturi de administrator; limitează greșelile și folosirea unei singure sesiuni.

## Sesiuni și istoric

Securitate afișează sesiunile active și ultimele evenimente ale contului. Istoricul se păstrează 180 de zile și nu conține parole, coduri, chei sau identificatori de sesiune. Cererile de recuperare se păstrează.
