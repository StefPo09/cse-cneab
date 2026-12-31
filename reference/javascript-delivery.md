# JavaScript trimis vizitatorilor

## Regula

Paginile publice nu primesc codul de autentificare și de administrare.

- `frontend/src/lib/api.ts`: tipurile comune și cererile pe care le poate face un vizitator.
- `frontend/src/lib/admin-api.ts`: autentificarea și cererile echipei. Îl importă doar paginile de sub `/admin`. O componentă prezentă pe toate paginile (cum este cea de instalare a aplicației) își face singură cererea.
- Legăturile din paginile publice spre `/admin/login` au `prefetch={false}`, altfel Next.js descarcă pagina de autentificare imediat ce legătura apare pe ecran.

`frontend/e2e/javascript-delivery.spec.ts` (grupa `javascript-delivery` din `scripts/check.py`) deschide paginile publice pe versiunea de producție și pică dacă vreuna descarcă acel cod.

Este o măsură de dimensiune și de ordine, nu de securitate: codul rămâne disponibil pe `/admin/login`, iar permisiunile sunt verificate de API.

## Măsurători (29.12.2026)

JavaScript cerut de prima încărcare (scripturile din HTML), în KB comprimați gzip:

| Pagină | Înainte | După |
| --- | ---: | ---: |
| `/` | 170,4 | 167,8 |
| `/noutati`, `/echipa/1` | 168,6 | 166,1 |
| `/sondaje` | 157,5 | 154,9 |
| `/implica-te` | 153,8 | 150,2 |
| `/confidentialitate` | 148,7 | 145,2 |
| `/cautare` | 157,6 | 155,0 |
| `/admin` | 156,3 | 155,4 |
| `/admin/login` | 151,4 | 150,5 |

Pe pagina principală, tot ce se descarcă după derulare (inclusiv în avans): de la 204,2 la 197,5 KB.

Cea mai mare parte rămasă este React și Next.js (două fișiere, circa 118 KB gzip). Descărcările în avans ale paginilor `/admin` pot include și modulul public (aproximativ 3 KB în plus).

Timpul în care firul principal este blocat (procesor încetinit de 4 ori) a variat prea mult de la o rulare la alta pentru a trage o concluzie.

## Verificat și lăsat neschimbat

- Nu există scripturi de la terți.
- Biblioteca pentru coduri QR ajunge doar în secțiunea „Evenimente” din panou, încărcată la cerere.
- Componentele cu date (echipă, profil, prezentare) rămân componente client: versiunea lor client este necesară ca rezervă și pentru reîmprospătare, deci nu ar dispărea cod.
- `web-vitals.tsx` ține de monitorizarea din producție (`reference/monitoring.md`), care are și bugete pentru dimensiunea JavaScriptului.

Pentru o nouă măsurătoare: `npm run build`, `npm run start`, apoi comparați fișierele `/_next/static/chunks/*.js` cerute de fiecare pagină, înainte și după schimbare.
