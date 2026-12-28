# Flux editorial și media

Acest ghid se aplică noutăților și rezultatelor, evenimentelor, documentelor
și profilurilor echipei. Publică doar informații verificate și materiale pentru
care CȘE are dreptul și acordul necesar de publicare.

## Ce permite aplicația acum

| Conținut | Câmpuri media și publicare |
| --- | --- |
| Noutăți și rezultate | Rezultatele folosesc articole de tip `impact`; articolele au URL opțional pentru imaginea de copertă și stare draft/publicat/arhivat. |
| Evenimente | URL opțional pentru copertă, date, locație și stare. |
| Membrii echipei | URL opțional pentru fotografie și comutator de activare. |
| Documente | URL-ul fișierului, numele, categoria și vizibilitatea publică. |

Editorul folosește URL-uri; aplicația nu oferă încă încărcare directă de fișiere.
Contractele pentru articole, evenimente și membri nu au un câmp separat pentru
textul alternativ al imaginilor. Până când există suport explicit, înregistrează
textul alternativ propus în checklist-ul editorial și include informația
esențială în textul sau descrierea alăturată imaginii. Nu presupune că URL-ul
imaginii este și descrierea ei.

### Optimizarea imaginilor

Imaginile de la `https://cneab.ro/wp/wp-content/uploads/` (fără parametri în
adresă, nu SVG) sunt redimensionate și convertite automat de site în AVIF sau
WebP. Celelalte adrese se încarcă direct de la sursă, la dimensiunea
originală, deci pregătește-le deja micșorate. Adresele care redirecționează nu
sunt urmate de optimizator: folosește adresa finală a fișierului.

## Pașii de publicare

1. **Pregătire:** stabilește tipul conținutului, publicul, data publicării,
   titlul, rezumatul și sursele faptelor. Pentru rezultate, verifică datele și
   formularea înainte de a le prezenta ca rezultate oficiale.
2. **Verificare:** un al doilea membru autorizat verifică numele, datele,
   locațiile, linkurile, ortografia și informațiile care pot identifica elevi.
   Elimină datele personale care nu sunt necesare publicării.
3. **Media:** folosește un URL HTTPS stabil. Verifică proveniența, permisiunea
   de utilizare, acordul persoanelor identificabile și faptul că imaginea nu
   expune informații private. Scrie o descriere alternativă scurtă și
   contextuală; pentru o imagine pur decorativă, notează că nu transmite
   informație care lipsește din text.
4. **Publicare:** salvează conținutul, verifică ruta publică pe telefon și
   desktop și confirmă că textul rămâne ușor de înțeles fără imagine. Verifică
   linkurile și datele după publicare.
5. **Actualizare/arhivare:** corectează informațiile depășite, actualizează
   data și arhivează conținutul care nu mai trebuie prezentat ca actual.

### Checklist pentru fiecare material

- Tip, titlu, autor și persoana care a verificat materialul.
- Sursă factuală și data la care a fost verificată.
- Stare și dată de publicare/actualizare.
- URL-ul media, proveniența și permisiunea de utilizare.
- Text alternativ propus și informația echivalentă din textul alăturat.
- Date personale, acorduri și linkuri verificate.

## Fotografii și stocare

Nu au fost primite fotografii noi ale membrilor; nu se adaugă imagini de
înlocuire sau portrete fără acordul și fișierele furnizate. Pentru fotografiile
echipei, păstrează sursa originală și acordul, pregătește o versiune decupată
și optimizată și revizuiește imaginea după publicare.

| Opțiune | Avantaje | Limitări |
| --- | --- | --- |
| URL extern (comportamentul actual) | Nu cere infrastructură nouă sau încărcare în editor. | Depinde de disponibilitatea și politicile terțului; drepturile, stabilitatea URL-ului și confidențialitatea trebuie verificate. |
| Fișiere publice găzduite împreună cu aplicația | Control direct asupra fișierelor și fără furnizor separat. | Actualizarea cere acces la deployment/repository; fișierele măresc artefactele și necesită proceduri proprii de backup. |
| Stocare media administrată separat | Poate oferi upload și scalare fără a mări buildul aplicației. | Introduce cost, configurare, permisiuni, backup și dependență de furnizor. |

Nu este ales un furnizor și nu se adaugă infrastructură de upload până când
nevoia, bugetul, responsabilitatea pentru drepturi și cerințele de backup nu
sunt confirmate. Pentru moment, folosește numai URL-urile existente și
materialele aprobate.
