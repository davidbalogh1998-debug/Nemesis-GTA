# CORE 10.1 javítási jelentés (a CORE 11.0 része)

> Fejlesztői környezetben mért eredmények. A szimuláció modell, nem valódi játékosforgalom. Fedezetlen pénz nem keletkezett: minden futásban a főkönyv egyenlege 0, a szimuláció alatti pénzkibocsátás 0.

## 1. NPC-taxi
- Elérhető marad, de **élesben kikapcsolva** (`demand_taxi_live = 0`); bekapcsolása külön tulajdonosi döntés (a profil ezt „Tulajdonosi döntés kell” sorként jelzi, nem kapcsolja be).
- Élő játékos elsőbbsége: az NPC-keret = min(alapigény, sofőrök × sofőrönkénti limit) − előző napi élő fuvarok.
- Nincs korlátlan pénz: napi és heti taxikeret; minden NPC-utas díja a NPC_DEMAND számláról előre letétbe kerül.
- A szimulációban (teszt-profil engedéllyel) 30 nap alatt taxis: **1177 NFt / aktív óra**.

## 2. A javasolt profil alkalmazása elkülönített tesztkörnyezetben
- Környezet: `nemesis_profile` adatbázis (a fejlesztői adatbázis másolata), külön API-példány (3200-as port, külön Redis-adatbázis); a fejlesztői és éles adatok nem változtak.
- Parancs: `API=http://127.0.0.1:3200/api node scripts/economy/apply-profile.js javasolt-10.1` – minden módosítás a tulajdonosi végpontokon át, indoklással.
- Eredmény: 3 beállítás (`ins_pricing_mode=1`, `res_regen_factor_pct=150`, `res_stock_ceiling=60000`), 3 NPC-keresletprofil, 12 lelőhely, 1 új jogszabály (NBTK-31), 8 járműár (csak jövőbeli vásárlásokra). Ellenőrzés: 9 beállítás-előzmény + 34 auditbejegyzés, mind indoklással. Napló: `docs/sim/apply-profile-10.1.log` (a naplóban még a régi, 2600-as bányász-bérajánlás szerepel; a profil azóta 12 NFt/egység darabbért ajánl – a bér a cég döntése, a profil nem állítja be).

## 3. Bűnözés – arányos bírság
- Új tényállás: **NBTK-31 Bolti lopás (kisebb érték, szabálysértés)**, bírság 15 000–120 000 NFt, 15–90 perc; visszaesés vagy nagyobb érték: NBTK-1.
- A jogszabály verziózott; korábbi ügyekre, szerződésekre **nem hat vissza**.
- 30 napos eredmény (30 bűnöző karakter): 1714 akció, 1380 sikeres, 170 lebukás; átlagos bírság lebukásonként **26 529 NFt** (a 9.5-ös NBTK-1 alatt a bírság a zsákmány ~1,9-szerese volt). Nettó: 2781 NFt / óra a börtönidővel együtt, de karakterenként napi 3628 NFt (a legális pályák 7–9 ezre alatt) – **változó kimenetelű, kockázatos pálya** marad, a lebukás valódi veszteség.

## 4. Biztosítás – értékarányos, nem napi átalány
- KGFB (kötelező) és casco **külön** termék. KGFB = kategória-alapdíj + a jármű értékének évi 1,5%-a napra vetítve; casco = érték × kategóriatétel × csomagszorzó; mindkettő **bonus-malus** szorzóval (0 kár: 0,85; 1: 1,0; 2: 1,3; 3: 1,7; 4+: 2,2 – az elmúlt 365 nap fizetett kárigényei + nem tulajdonosi ≥3 súlyosságú balesetek).
- Casco-csomagok: Kedvezményes (0,7×, 25% önrész) · Alap (1,0×, 10%) · Teljes (1,3×, 3%). Intézményi járművek: 0 (önbiztosítás).
- Árajánlat: `GET /api/auto/vehicles/:id/insurance-quote`. A régi átalány visszakapcsolható (`ins_pricing_mode=0`).
- **Időelszámolás:** 1 biztosítási nap = 1 **valós naptári nap** (`insured_until`, `casco_until` dátum). A NEMESIS játékideje a valós időt követi, nincs gyorsított játékóra. A gazdasági szimulátor gyorsított, de ott is naptári napokra számol.

Díjpéldák (NFt/nap, a tényleges árazó függvénnyel számolva):

| Jármű | Érték | KGFB 0 kár | KGFB 2 kár | Casco Kedv. | Casco Alap | Casco Teljes | KGFB+Alap 30 nap (0 kár) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Olcsó használt (CIVIL) | 800 000 | 164 | 251 | 156 | 224 | 291 | 11 640 |
| Kisautó (CIVIL) | 2 500 000 | 223 | 342 | 489 | 699 | 908 | 27 660 |
| Családi (CIVIL) | 4 500 000 | 293 | 448 | 880 | 1258 | 1635 | 46 530 |
| Prémium (CIVIL) | 18 000 000 | 765 | 1170 | 3521 | 5030 | 6539 | 173 850 |
| Sport (CIVIL) | 45 000 000 | 1708 | 2612 | 8803 | 12575 | 16348 | 428 490 |
| Motor (MOTOR) | 2 500 000 | 181 | 277 | 734 | 1048 | 1362 | 36 870 |
| Taxi (TAXI) | 6 000 000 | 482 | 737 | 1565 | 2236 | 2906 | 81 540 |
| Furgon (FURGON) | 7 000 000 | 449 | 686 | 1483 | 2119 | 2755 | 77 040 |

A korábbi átalány 1500 NFt/nap (30 napra 45 000) volt minden járműre; most egy olcsó használt autó 164, egy sportautó 1708 NFt/nap KGFB-t fizet.

## 5. Bányászat
Változások: globális regenerációs szorzó (`res_regen_factor_pct`); **változó hozam** (a feladatonkénti hozam a lelőhely telítettségével arányosan csökken, `full_yield_fill_pct` alatt), így a lelőhely nem merül ki; 3 új lelőhely (KAVICS, AGYAG, második MESZKO); **keresletalapú termelés** (`res_stock_ceiling`: a telephely eladatlan készlete felett nincs új kitermelés) és NPC nyersanyag-felvásárlás (RAW_SUPPLY, alapáron, fedezett keretből); **arányos üzemköltség** (a kitermelt mennyiséggel arányos, teljes hozamnál a korábbi összeg).

Szimulációban talált és javított hibák:
1. A szimuláció a bányász darabbért (2600) *egységenként* fizette, egy feladat 400–500 egység → a cégek nem tudták fedezni, a bérszámfejtés (helyesen) semmit nem fizetett ki → 0 jövedelem. Javítás: a profil darabbére **12 NFt/egység**, dokumentálva.
2. A feladatonként fix üzemköltség kis hozamnál veszteségessé tette a kitermelést → arányos költség.
3. A szimulátor a 6 órás műszakot számolta aktív órának 1 kitermelésre → az aktív óra = teljesített kitermelés × 45 perc (modellfeltevés).
4. A `SIM_SET` felülírást a profil felülírta → a sorrend javítva.
5. A regenerációs szorzó és a készletplafon a szimulációban nem érvényesült megbízhatóan; a beállítás-olvasást a munkaerő-modul saját elérésére (`this.c.int`) cseréltük, és **új viselkedésteszt** igazolja (core90: regenerációs szorzó, változó hozam, arányos üzemköltség, STOCK_FULL). Javítás után a 100%-os és a 150%-os futás eltér, ahogy kell.

30 napos eredmény (40 bányász, 5 lelőhely, 1200 kitermelés):
| Futás | Regeneráció | Bányász NFt / aktív óra | Kimerülés | NPC-felvásárlás | Bányacégek eredménye (5 cég, 30 nap) |
|---|---|---:|---:|---:|---|
| javasolt101-30n | 150% | **1379** | 0 | 154 | 4 nyereséges (+38–121 ezer), 1 veszteséges (−161 ezer) |
| javasolt101-regen100-30n | 100% | **1017** | 0 | 157 | 4 nyereséges (+28–89 ezer), 1 veszteséges (−117 ezer) |

A cél (1000–1500 NFt / aktív óra kezdő bányásznak) **mindkét regenerációs beállítással teljesül** (1017 és 1379). A lelőhelyek egyik futásban sem merültek ki; a hozam a telítettséggel egyensúlyba állt (a 30. napon 116–589 egység maradt lelőhelyenként). A készletplafon (60 000) a 30 nap alatt nem lépett működésbe. A cégek eredménye a lelőhely nyersanyagárától függ; a veszteséges cég az olcsó KAVICS-ot (18 NFt) bányászta – a darabbér a cég döntése.

## 6. Teljesítmény
- `GET /api/economy/:id/history`: a lekérdezés számlánkénti LATERAL top-N-re átírva (a régi forma a postings elsődleges kulcsán visszafelé szkennelt, átlag ~2 s).
- `GET /api/auto/stations`: N+1 megszüntetve (3 lekérdezés + 1 beállítás-olvasás, 5 s gyorsítótár); egy NaN-hiba is javítva (a `margin_bps` nem volt lekérdezve).
- Karakter-névkeresés: GIN trigram-indexek (`pg_trgm`, 0041).
- A főkönyvi biztonság nem gyengült: az egyenleg-, idempotencia- és zárolási logika változatlan; a gyorsítótár csak a kutak listájára vonatkozik.
- Összehasonlítható 300 felhasználós mérés: ugyanazon az adatbázison a 10.0-s kód p95-je 8,6 s, a 11.0-sé 1,3 s; részletek: `TELJESITMENY_11.0.md`.
