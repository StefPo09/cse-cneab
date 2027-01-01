# Pagina „Contact” (`/contact`)

## Datele de identificare

Textul se află în `frontend/src/app/contact/page.tsx`. Excepții:

- „Reprezentant” și „E-mail” vin din profilul activ din echipă cu funcția exact „Președinte” (`components/contact-president.tsx`). „E-mail” este adresa publică de contact din profil; fără ea, rândul nu apare. Adresa contului nu este folosită.
- „Website” este `SITE_URL`.

## Formularul de contact

`POST /api/v1/contact` cere numele, e-mailul, subiectul și mesajul.

- Mesajul ajunge pe e-mail la `CONTACT_EMAIL` (implicit `contact@csecneab.ro`), cu `Reply-To` setat la expeditor. Trimiterea folosește coada de e-mailuri, cu aceleași reîncercări.
- După trimitere este șters din baza de date. Dacă nu poate fi trimis, rămâne cel mult 30 de zile, iar administratorul îl poate retrimite din „E-mailuri”. Conținutul lui nu se vede în panou.
- Administratorul, președintele, secretarul și vicepreședinții bifați primesc în panou doar anunțul că a sosit un mesaj, fără e-mail personal.
- Limita (5 pe zi per browser, 5 la 15 minute per IP) este comună cu ideile și sesizările (`app/core/message_limits.py`).

## Când se schimbă echipa

- La „Conturi”, bifează „Primește notificări pentru mesajele de contact” la vicepreședintele ales. Migrarea a bifat contul existent al lui Matei Udrea; un cont creat după migrare trebuie bifat manual.
- Completează adresa publică de contact în profilul noului președinte.
- Dacă schimbi `CONTACT_EMAIL`, actualizează adresa din `/confidentialitate` și din `privacy-notice.tsx`.
