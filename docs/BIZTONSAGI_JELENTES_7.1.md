# Biztonsági jelentés – CORE ENGINE 7.1-dev

> Belső áttekintés, nem külső audit. Külső biztonsági áttekintés / behatolásteszt továbbra sem készült (élesítési feltétel).
> A 7.0 jelentése ([`BIZTONSAGI_JELENTES_7.0.md`](BIZTONSAGI_JELENTES_7.0.md)) változatlanul érvényes; ez a dokumentum a 7.1 változásait tárgyalja.

## 1. Tartalmi biztonság

A Prison Life minden eleme fiktív, absztrakt játékmenet: munkakörök, napirend, programok, fegyelmi típusok. Nincs valós
börtönbiztonsági, szökési vagy kijátszási módszer; a „szökési kísérlet” csak egy fegyelmi kategória neve. Valódi pénz, kriptovaluta,
blokklánc nincs; a börtönbér és a bolt NFt-ben, a közös főkönyvön.

## 2. Fogvatartási idő manipulálása

| Támadás | Védelem | Teszt |
|---|---|---|
| A kliens „eltelt időt” vagy jövőbeli időbélyeget küld | A végpontok nem fogadnak időadatot; az idő `now() − last_tick_at` a szerveren | C „időszámítás” (`served=9999`, `now=2099…` hatástalan) |
| Kijelentkezés / újracsatlakozás | `REAL` módban az idő telik; `ONLINE` módban csak Game Bridge szerinti jelenlét | C „időszámítás” |
| Ismételt lekérdezés duplán számol | sorzár + `last_tick_at` frissítés egy tranzakcióban | C (azonnali újrafrissítés: változatlan) |
| Szerverújraindítás | az idő adatbázisban, a különbség újraindítás után is egyszer számol | C „szerverújraindítás” |
| Bridge-esemény jövőbeli `at` mezővel | a szerver a saját idejét használja | C „időszámítás” |
| Börtönmunka-csalás | az időtartam az Interakciós keretrendszerből (szerveroldali `completes_at`), napi keret, munkakör / magaviselet feltétel; a jóváírás a lezáráskor egyszer | C „munkakör, börtönmunka” |
| Fegyelmi visszaélés | csak szolgálatban lévő őr (`prison.guard`), fogvatartott magára nem; felső határ; megsemmisítés csak `prison.manage` + indoklás, idővonalon | C „fegyelmi” |

## 3. Pénz- és tárgybiztonság

| Kockázat | Védelem | Teszt |
|---|---|---|
| Pénzteremtés börtönbérrel | a bér a BV számlájáról; fedezet nélkül 0 (a felület jelzi); kibocsátási napló | C „…fedezet nélkül nincs pénzteremtés” |
| Korlátlan NPC-kibocsátás | globális napi/heti keret sorzárral, karakterenkénti keret, minden forrás naplózva | C „nincs korlátlan NFt” (5 párhuzamos lezárás) |
| A 7.0 kerete kijátszható volt felvásárlással / területi jutalommal | **javítva**: minden kibocsátás a keretben | C (felvásárlás `MARKET_CLOSED`, tárgy visszagörgetve) |
| Félbemaradt tranzakció | minden lépés egy adatbázis-tranzakcióban, a főkönyvi könyvelés utolsóként; hibánál teljes visszagörgetés | C „megszakadt tranzakció” |
| Tárgyvesztés befogadáskor / modul kikapcsolásakor | megőrzési tároló, `PRISON_STORE` / `PRISON_RETURN` napló; a horgok a modultól függetlenül futnak | C (befogadás, kikapcsolás) |
| Bolti duplikált vásárlás | idempotencia-kulcs, napi darab- és összegkeret | C „…börtönbolt” |

## 4. Bizalmasság és jogosultság

| Terület | Védelem | Teszt |
|---|---|---|
| Ügyvédi levelezés | csak a kijelölt védő / jóváhagyott ügyvédi látogató és a fogvatartott; az őri nézetben sincs; nem rendőri esetbizonyíték | C „fegyelmi…”, B71 7 |
| Fogvatartotti adatlap | csak `prison.guard` szolgálatban; más játékos 403 | C teljes folyamat 15. |
| Tulajdonosi (OOC) betekintés | `crime.manage` / `crime.audit` / `prison.manage`; rendőr játékos 403; IC nézetben nincs felhasználónév / e-mail / teszt-jelző | C „OOC/IC” |
| Érzékeny tulajdonosi módosítás | indoklás nélkül 400; minden módosítás `audit_log`-ba (helyszín, küldetés-másolás, futás-lezárás, katalógus, modulállapot) | C, B71 10–11 |
| Modulállapot-váltás | csak tulajdonos; függőségek ellenőrizve (`HAS_DEPENDENTS`); tervezett modul nem kapcsolható be (`NOT_IMPLEMENTED`) | C regressziós szabály |
| Mock Game Adapter | minden eseménytípusnál `MOCK_LIVE_ACCOUNT` éles fiókra; pénz, tárgy, jutalom változatlan | C (7 eseménytípus) |

## 5. Visszaélés-felderítés (új)

`POST /api/uw/owner/economy/abuse` (indoklással, auditban): kerethez ért karakterek, egy nap alatt ≥5-ször ismételt akció, egy felhasználó
több karaktere egy csoportban, tisztázatlan pénz körforgása. A rendszer nem büntet automatikusan – a döntés a stábé.

## 6. Ismert biztonsági korlátok

- A kezdővédelem karakterkorra épül; egy régi, inaktív karakter azonnal bűnözhet. A felhasználói fiók korát a rendszer nem vizsgálja.
- A „saját alt” ellenőrzés a felhasználói fiókra épül; több fiókkal (multi-account) játszó személyt nem szűr (a 2.0-s regisztrációs védelem érvényes).
- A gazdasági egyensúly a lebukási arányra érzékeny (GAZDASAGI_SZIMULACIO_7.1) – a keretek alapértelmezései tulajdonosi felülvizsgálatot igényelnek.
- Külső audit, behatolásteszt nem készült.
