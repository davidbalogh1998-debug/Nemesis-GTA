# Tesztjelentés – CORE 9.0-dev (CORE 8.1 + WORKFORCE)

**Dátum:** 2026-11-30 · **Ág:** `core-9.0-dev` · **Környezet:** fejlesztői konténer (PostgreSQL 16, Redis 7, Node 22)

## 1. Összesítés

| Csomag | Eredmény |
|---|---|
| Teljes automatikus tesztcsomag (`npx jest --runInBand`) | **292 / 292 sikeres**, 18 / 18 csomag |
| – ebből a korábbi tesztek | 249 / 249 |
| – CORE 8.1 (`core81.e2e.spec.ts`) | 6 / 6 |
| – CORE 9.0 (`core90.e2e.spec.ts`) | 21 / 21 |
| – CORE 9.0, 2. rész (`core90b.e2e.spec.ts`) | 16 / 16 |
| Böngészős elfogadás (`scripts/acceptance-9.0`, Chromium / Playwright, `nemesis_dev`) | **18 / 18** |
| WebKitGTK füstpróba (`scripts/compat/webkit-smoke.js`, 9.0 oldalakkal) | **23 / 23** |
| 30 napos gazdasági szimuláció ≥300 karakterrel | lásd `GAZDASAGI_SZIMULACIO_9.0.md` |
| 10 perces, 300 felhasználós terhelés | sértetlenség teljesült, késleltetési célok nem – `TELJESITMENY_9.0.md` |
| Migrációk: üres, 7.1-es mentés, 8.0-s és fejlesztői adatbázis | sikeres – `MIGRACIO_9.0.md` |
| Típusellenőrzés (`tsc --noEmit`) | hibátlan |

A korábbi tesztek közül egy módosult: a `core72` csomag `beforeAll` része kifejezetten 150%-ra állítja a `crime_char_cap_factor_pct` értékét, mert az alapérték 80% lett (CORE 8.1 döntés). Az elvárások nem változtak.

## 2. CORE 9.0 tesztek (`core90.e2e.spec.ts`)

| Terület | Teszt |
|---|---|
| Job Engine | webes műszak csak adapter-igazolt jelenléttel aktív; `SHIFT_OPEN`; Mock éles fiókon `MOCK_LIVE_ACCOUNT`; jelenlét nélkül nincs feladat |
| AFK | az aktív perc nem lehet több az eltelt időnél; azonos perc ismétlése nem számít |
| AFK | jelenlét nélküli műszak `VOID`, 0 perc bér; ütemezett zárás |
| Taxi | telefonos rendelés, összerendelés, `RIDE_OPEN` |
| Taxi | `ADAPTER_REQUIRED`, `TOO_EARLY`, viteldíj egyszer; késői ismétlés `replayed` |
| Dupla bér | a teljesített fuvar egyszer kerül bérjegyzékre; értékelés egyszer (`ALREADY_RATED`) |
| Futár | valódi tárgy: a feladótól elkerül, a címzetthez az igazoláskor; `NOT_CUSTOMER`; nincs duplikáció |
| Étterem | ársáv; főzés a cég készletéből; `INSUFFICIENT_STOCK`; megszakított főzés anyaga vissza; `TOO_EARLY`; `TASK_CLOSED` |
| Étterem | vendég: ÁFA, valódi étel az inventoryban, pincérjutalék, idempotencia, `OWN_BUSINESS`, `SELF_DEAL` |
| Nyersanyag | bemenet nélküli FARM-receptek kikapcsolva |
| Bányászat | jelentett mennyiség a plafonra vágva, a lelőhelyből fogy, költség; dupla tárolás nincs; `NODE_DEPLETED` |
| Föld | bérlet (`NOT_MANAGER`), vetőmag NPC-beszerzésből raktári bevételezéssel (`PO_NOT_SHIPPED`), vetés, `NOT_READY`, aratás a cég készletébe egyszer, `NO_CROP` |
| NPC-kereslet | feltöltés, generálás (idempotens), letét = lefoglalt összeg, `NOT_MANAGER`, `ORDER_TAKEN`, adapteres útjavítás, kifizetés nettó + ÁFA, **a teljes pénzmennyiség változatlan** |
| NPC-kereslet | lejárt megrendelés letétje vissza |
| Hírportál | szerkesztőségi szerepek, `NOT_EDITOR`, publikálás, portál |
| Vagyonőr | rendőrségi végpont 403 / 404; bejelentés `CITIZEN` forrással |
| Cégpénz | nem vezető: flotta, beszerzés, eredménykimutatás tiltva |
| Modul | kikapcsolt `wf.taxi` → `MODULE_DISABLED`, adat megmarad, visszakapcsolás |
| Szerződés | elbocsátás felmondási idővel → lezárt műszak, feladatok, `CONTRACT_ENDED` |
| Főkönyv | hash-lánc ép |
| **14 lépéses elfogadás** | képzés (C kat.) → bizonyítvány → jelentkezés → szerződés (próbaidő) → műszak → adapteres feladat (aratás) → termék → kamionos fuvar (`CARGO_LOADED` ismétlés `replayed`) → bolti bevételezés → vásárlás → bér → cégbevétel → adó és könyvelés (ÁFA, eredménykimutatás, főkönyv) → **API-újraindítás után az adatok megvannak** |

## 3. CORE 9.0 tesztek, 2. rész (`core90b.e2e.spec.ts`)

| Terület | Teszt |
|---|---|
| Autószerelő | diagnosztika, `USE_QUOTE`, `CUSTOMER_APPROVAL`, alkatrész a készletből, `TOO_EARLY`, fizetés pontosan az ajánlat összegével, jármű helyreállítva, előzmény, garanciális javítás 0 NFt |
| Építőipar | anyagfoglalás a kivitelező raktárából, `ADAPTER_REQUIRED`, `SUPERVISOR_REQUIRED`, `SELF_APPROVE`, részszámla, kiegyenlítés egyszer, átadás |
| Busz | `NOT_IN_TIMETABLE`, `TRIP_EXISTS`, `ALREADY_VALIDATED`, `WRONG_STOP`, `STOPS_MISSING`, utasszám; **5 párhuzamos azonos kulcsú jegyvásárlás → 1 jegy** |
| Mentő | vállalás, `ALREADY_TAKEN`, `NOT_ON_SCENE`, ellátás, szállítás, átadás → a hívás lezárul |
| Tűzoltó | parancsnok és csatlakozó, mentési plafon (`RESCUE_CAP`), `NOT_OUT`, `NOT_COMMANDER`, lezárás, a nem teljesített feladat megszakítva |
| Ingatlan | `NO_AGENT`, `SELF_DEAL`, díj 3%, tulajdonátszállás, közvetítői feladat igazolva |
| Járműkereskedő és biztosítás | ársáv, `SELF_DEAL`, ÁFA, tulajdonátszállás, `OFFER_CLOSED`, biztosítás meghosszabbítva |
| Bank | ügyfél-igazolás, `NOT_CUSTOMER` |
| Ügyvéd | letét → irodának; vitatás → visszatérítés |
| Könyvelő | `TOO_EARLY`, beszámoló a megbízó főkönyvéből, más nem látja (404), elfogadás |
| Újrahasznosítás | `INSUFFICIENT_STOCK`, megszakítás → bemenet vissza, kimenet; gyári munka `ORDER_NOT_FOUND` |
| Business 2.0 | szerepkör nélkül `NOT_MANAGER`, SALES szerepkörrel ajánlat, számla és kiegyenlítés, CRM, eredménykimutatás csak FINANCE / vezető |
| B2B | beszállító készletéből, raktáros bevételezés, `PO_NOT_SHIPPED`, számla a bevételezéskor, kiegyenlítés |
| Csőd | eljárás, `INSOLVENT`, `STILL_INSOLVENT`, felszámolás: a teljes egyenleg a hitelezőnek, a cég megszűnik |
| NPC | `TEST_ONLY`; NPC-építés részszámlája a letétből, a keretig |
| Tulajdonos | `REASON_REQUIRED`, napi korlát naplózva, `HAS_DEPENDENTS`, nem tulajdonos 403, főkönyv ép |

## 4. Böngészős elfogadás (`docs/screens90/`)

18 / 18 lépés (`results.json`):
1. Munkahelyem
2. Műszak „Jelenlétre vár”
3. Mock jelenlét → aktív
4. Taxi rendelése telefonról
5. Feladat részletei
6. Adapteres felvétel és leadás, viteldíj
7. Cégvezérlő
8. Szerepkör kiosztása
9. Árajánlat (munkatársnak tiltva, külső ügyfélnek elküldve)
10. Pénzügy
11. Megrendelések és NPC-börze
12. Műszak vége
13. Hírportál
14. Tulajdonos: Munkaerő fül, napi korlát
15. NPC-keret feltöltése
16. Mobil nézet
17. Főkönyv
18. Nincs JavaScript-hiba

## 5. Nem tesztelt / korlátos

- A teljes gyári munka útvonal (gyártási megrendelés + gyári feladat) nem tesztelt.
- Firefox, Edge, valódi Safari és valódi mobilkészülék nem tesztelt.
- Hiteles GTA VI adapter nem létezik; minden fizikai lépés Mock.
- Docker, LiveKit, ClamAV, push és célgépes terhelés: nyitott élesítési feltétel.
