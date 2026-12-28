# Retenția datelor din formularele CȘE

**Politică aprobată** de proprietarul proiectului în decembrie 2026, în numele
Consiliului Elevilor. Consiliul este separat de școală, deci aprobarea școlii nu
este necesară. Documentul nu înlocuiește o revizuire juridică.

## Reguli de retenție

| Date | Păstrare |
| --- | --- |
| Idei și sesizări închise (rezolvate, arhivate, respinse) | 12 luni (365 de zile) de la închidere, apoi sunt șterse automat și definitiv. |
| Idei și sesizări active (noi, în analiză) | Nu sunt șterse automat. |
| Copii de siguranță locale și externe | 30 de zile. |

Cererile de ștergere sunt procesate de administratorul platformei. Redeschiderea
unui mesaj anulează termenul; o nouă închidere îl pornește din nou. Mesajele
închise înainte de introducerea regulii primesc termenul de la data migrării.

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
`PRIVACY_CONTACT_EMAIL`. 
## Acces și ștergere curente

- Mesajele sunt private, nu sunt listate în API-ul public.
- Endpointurile securizate permit citirea și actualizarea stării de către
  administrator și rolurile Biroului Executiv.
- Ștergerea manuală a unui mesaj este disponibilă doar rolului de
  administrator. Aplicația nu anonimizează datele.
- Un backup poate păstra o copie după ștergerea din baza de date activă.
  Backupurile locale expiră după `BACKUP_RETENTION_DAYS` (30 de zile, de
  păstrat la cel mult 30), iar eliminarea are loc la următoarea creare de
  backup. Copiile externe trebuie șterse după 30 de zile de cine administrează
  serverul; aplicația nu le controlează.
