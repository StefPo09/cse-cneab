# Retenția datelor din formularele CȘE

**Draft intern.** Intervalele de păstrare pentru idei și sesizări nu sunt
stabilite. Acest document inventariază comportamentul tehnic actual și
deciziile care trebuie aprobate înainte de publicarea unei politici finale.
Nu activează ștergerea automată și nu înlocuiește o revizuire juridică.

## Date stocate și utilizare

| Date | Sursa și utilizarea |
| --- | --- |
| Nume, e-mail și telefon | Completate în formular; folosite pentru a răspunde. Pentru o sesizare sunt necesare numele și cel puțin o metodă de contact; la idei sunt opționale. |
| Categorie și mesaj | Conținutul trimis de persoană, folosit de Consiliul Elevilor pentru analizarea ideii sau sesizării. |
| Stare și dată de creare | Folosite în panoul securizat pentru organizarea și urmărirea mesajului. Schimbarea stării nu șterge mesajul. |
| Hash HMAC al adresei IP, contor, începutul ferestrei și blocarea temporară | Protecție anti-abuz pentru formular. Nu se păstrează adresa IP brută în tabela de limitare. Înregistrările expirate sunt curățate la o trimitere ulterioară, nu de un job programat. |

Notificările e-mail conțin integral ideea sau sesizarea, inclusiv numele,
e-mailul și telefonul completate în formular, și ajung în căsuțele personale ale
administratorului și membrilor BEx care au o adresă salvată (decizie a
proprietarului proiectului, decembrie 2026). Aplicația nu poate șterge copiile
deja trimise. Notificările din panou păstrează aceleași detalii; ștergerea
mesajului le șterge împreună cu e-mailurile netrimise. Baza de date și
backupurile ei conțin mesajele și datele de contact.

Formularele afișează o informare scurtă, cu link către `/confidentialitate`.
Adresa pentru cererile de ștergere se setează la build prin
`PRIVACY_CONTACT_EMAIL`. Textul este o ciornă care trebuie aprobată de școală
înainte de lansare.

## Acces și ștergere curente

- Mesajele sunt private, nu sunt listate în API-ul public.
- Endpointurile securizate permit citirea și actualizarea stării de către
  administrator și rolurile Biroului Executiv.
- Ștergerea unui mesaj individual este disponibilă doar rolului de
  administrator; aplicația nu anonimizează datele și nu le șterge automat.
- Un backup poate păstra o copie după ștergerea din baza de date activă.
  Backupurile locale expiră după `BACKUP_RETENTION_DAYS` (implicit 30 de zile),
  iar eliminarea are loc la următoarea creare de backup. Retenția copiilor
  externe depinde de infrastructura configurată și nu este cunoscută de
  aplicație.

Acestea descriu permisiunile tehnice curente, nu constituie o promisiune despre
identitatea operatorului de date sau despre drepturi și termene legale.

## Decizii necesare înainte de politica finală

1. Aprobarea intervalelor pentru ideile active, ideile închise, sesizările
   active și sesizările închise.
2. Aprobarea regulilor pentru cererile de ștergere și a persoanei responsabile
   de procesarea lor.
3. Stabilirea perioadei de retenție pentru copiile externe și confirmarea
   modului în care acestea sunt protejate.
4. Confirmarea datelor de contact și a textului public al informării de
   confidențialitate.

Până la aprobarea acestor decizii, nu se configurează o perioadă nouă și nu se
adaugă ștergere automată pentru idei sau sesizări. După aprobare, documentația
și orice modificare tehnică trebuie actualizate împreună, cu test pentru
datele active, cele închise și backupuri.
