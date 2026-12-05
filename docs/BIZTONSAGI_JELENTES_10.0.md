# Biztonsági jelentés – CORE 10.0 AUTOMOTIVE

> Belső, fejlesztői ellenőrzés. **Külső biztonsági audit nem történt** – ez továbbra is nyitott feltétel.
> A Mock adapteres ellenőrzések nem valódi játékbeli tesztek.

## 1. Célzottan tesztelt visszaélések (`test/core100.e2e.spec.ts`, valódi PostgreSQL + Redis + HTTP)

| Támadás | Védelem | Teszt eredménye |
|---|---|---|
| Járműduplikáció (azonos vásárlás 5× párhuzamosan) | tranzakciós zár a kulcson + `auto_ops` eredménytábla | 1 jármű, 1 terhelés ✔ |
| Párhuzamos vásárlás (két vevő ugyanarra a használt autóra) | járművenkénti tanácsadó zár + `sold_at` sorzár | egy nyer, a másik `ALREADY_SOLD`, a pénzmennyiség változatlan ✔ |
| Dupla tankolás (azonos eventRef 2× párhuzamosan) | zár + `fuel_sales.idempotency_key` egyedi | 1 eladás, 1 terhelés ✔ |
| Alkatrész-duplikáció (IN_REPAIR 2× párhuzamosan) | munkalap-állapotgép + készletzár | a készlet egyszer csökken ✔ |
| Alkatrész nélküli szerelés | `PARTS_MISSING` a lezáráskor | (a folyamatteszt a kötelező alkatrésszel zár) ✔ |
| Km-óra visszatekerés | `ODOMETER_ROLLBACK` + adatbázis-trigger (közvetlen SQL is elutasítva) | ✔ |
| Hihetetlen km-ugrás | `ODOMETER_IMPLAUSIBLE` (max. sebesség × eltelt idő) | ✔ |
| Jogosulatlan járműhasználat | `canUse`: tulajdonos vagy érvényes kulcs; visszavont pótkulcs; eladás után a régi tulajdonos | `NOT_AUTHORIZED_DRIVER` / `NO_KEY` ✔ |
| Hamis kliensesemény | aláíratlan bridge-kérés elutasítva; hiányos payload `BRIDGE_PAYLOAD`; Mock adapter élő fiókon `MOCK_LIVE_ACCOUNT` | ✔ |
| Finanszírozott autó továbbadása | `finance_lock`: hirdetés és ajándékozás `VEHICLE_ENCUMBERED`, az `ownership` szinten is | ✔ |
| Részletek elmaradása | 3 elmaradás → visszavétel, kulcsok érvénytelenek, használt készletbe | ✔ |
| Biztosítási csalás | casco nélküli baleset, tulajdonos által rögzített „baleset”, dupla (párhuzamos) bejelentés, lejárt határidő | elutasítva / `CLAIM_EXISTS`, egyszeri kifizetés ✔ |
| Kezdőautó-program kihasználása | alapból KI; keret nélkül `BUDGET_EXHAUSTED`; fiókonként egyszer `ALREADY_USED` | ✔ |
| Kitalált GTA VI azonosító | `NO_FAKE_GTA6_ID` | ✔ |
| Tulajdonosi végpont játékosként | `economy.manage` jogosultság | 403 ✔ |
| Szerver-újraindítás | állapot és idempotens visszajátszás megmarad | ✔ |
| FiveM-izoláció | az `automotive` modul nem importál FiveM-kódot (forráskód-ellenőrzés a tesztben); a FiveM-adapter csak `FIVEM_PREVIEW=on` + megjelölt DB mellett él | ✔ |

## 2. Pénzügyi integritás
- Minden pénzmozgás a meglévő kettős könyvelésen (`ledger_post`); a tesztek a teljes pénzmennyiséget (összes számla egyenlege) a folyamat előtt és után összevetik – változatlan.
- Kibocsátás nincs: kereskedés → kincstár; kártérítés, roncsátvétel, kaució-visszatérítés ← kincstár; kezdőautó-program ← előre elkülönített keret; NPC-taxi ← előre letétbe tett NPC-keresleti keret.
- Arbitrázs-ellenőrzés (alapértékekkel): beszámítás 70%, használt eladás 115%, roncsérték 6% a becsült értékből – vétel-beszámítás vagy vétel-bontás körrel nem lehet nyerni. A beállítások felső korlátja (beszámítás max. 100%, árrés min. 0%) mellett a tulajdonos **elméletileg** beállíthat nullszaldós kört; a beállítási felület ezt nem tiltja (lásd ismert hibák).

## 3. Kockázatok, amelyek NEM zárultak le
1. **A játékadapter a bizalmi határ.** A sérülés és a baleset súlyossága az adapter jelentése; egy kompromittált adapterkulccsal felfújt kár jelenthető (eseményenként alkotóelemenként max. 60 százalékpont, a kár a javító alkatrész árához kötött). Valódi FiveM-kliensben az adapter nem igazolt.
2. **Telemetria-gyakoriság.** A hihetőség-vizsgálat az utolsó elfogadott méréshez viszonyít; sok kis lépésben, a max. sebesség alatt „vezetett” hamis km csak az adapterkulccsal küldhető.
3. **Régi járművek kulcs nélkül.** A 10.0 előtti járműveknek nincs kulcssora (a tulajdonos használhatja); az első tulajdonosváltásig pótkulcs nem kérhető rájuk biztonságosan visszavonható módon – ez nem jogosultsági rés, csak hiányzó adat.
4. **Tulajdonosi km-óra-korrekció** felülírja a triggert – auditált, de visszaélhető tulajdonosi fiókkal (2FA ajánlott, a meglévő szabályok szerint).
5. Külső audit, valódi FiveM-kliens, terheléses célgép: nyitott.
