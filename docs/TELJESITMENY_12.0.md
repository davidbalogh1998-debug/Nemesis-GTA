# Teljesítményjelentés – CORE 11.1 / 12.0

> Fejlesztői gépen mért eredmények, **nem a célgépen**. A terhelésgenerátor ugyanazon a 2 magos gépen fut, mint az API és a PostgreSQL. Nyers kimenetek: `docs/meresek/perf-12.0/`. Megismétlés: `bash scripts/bench/perf-12.0.sh`.

## 1. Módszer

- **Gép:** 2 CPU, 7,8 GB RAM, PostgreSQL 16.15, Node 22; API egy munkafolyamattal (`API_WORKERS=1`), ütemező kikapcsolva, sebességkorlát kikapcsolva.
- **Terhelési profil (minden futásnál azonos):** `dist/loadtest/life.js` – 300 egyidejű virtuális felhasználó, 180 mp, vegyes forgalom (közösség, gazdaság, állam, LIFE, alvilág, rendőrség, munka, autó), WebSocket, kettős kérés- és kettős bírság-próba, a végén teljes főkönyv-ellenőrzés.
- **Adatbázisok:**

| DB | Előállítás | Méret | Főkönyvi tétel | Felhasználó |
|---|---|---:|---:|---:|
| friss | üres migrált DB + seed + megjelölt fejlesztői kincstári feltöltés (`dev_only_entries`) | 31 MB (futás előtt) | 0 | 1 |
| közepes | a friss futás utáni állapot + valódi `ledger_post` hívásokkal növelt főkönyv | 308 MB | 260 972 | 301 |
| nagy | a fejlesztői DB pillanatképe (sok korábbi terhelési futás adata) | 1 585 MB | 760 230 | 18 208 |

- **Verzió-összevetés:** a 10.0 (24a6279), 11.0 (fdd5873) és 12.0 lefordított kódja **ugyanarról a nagy pillanatképről** (`CREATE DATABASE … TEMPLATE`, minden futás előtt friss másolat), ugyanazzal a terheléssel. A régebbi kód a 12.0-s sémán fut (a migrációk additívak).

## 2. Eredmények

### 2.1 Verziók ugyanazon a nagy DB-n (300 VU)

| Verzió | Kérés/s | Nem pénzügyi p95 | Pénzügyi p95 | Összes p95 | Hiba | Elveszett tx | Duplikáció | Főkönyv |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| 10.0 | 78,8 | **7 790 ms** | 4 287 ms | 7 496 ms | 0 | 0 | 0 | ok |
| 11.0 | 266,7 | 1 175 ms | 769 ms | 1 129 ms | 0 | 0 | 0 | ok |
| 12.0 | 254,7 | 1 283 ms | 803 ms | 1 232 ms | 1 | 0 | 0 | ok |
| 12.0 + 0048 indexek | 259,4 | **1 220 ms** | **767 ms** | 1 168 ms | 0 | 0 | 0 | ok |

A 10.0 → 11.0 javulás (6,6×) a 11.0-s indexeknek és N+1-javításoknak köszönhető. A 12.0 és 11.0 közti különbség (±5–9%) a mérés szórásán belül van ezen a telített gépen; a 12.0 új világ-modulja a terhelési profilban nem szerepel, a háttérben nem fut lekérdezés. A 12.0-s futás egyetlen hibája egy azonosítatlan kérés (a terhelésgenerátor nem naplózza a hibák részletét – ismert hiba #9); a megismételt futásban 0 hiba.

### 2.2 12.0 a DB méretének függvényében (300 VU)

| DB | Kérés/s | Nem pénzügyi p95 | Pénzügyi p95 | Elveszett tx | Duplikáció | Főkönyv |
|---|---:|---:|---:|---:|---:|---|
| friss | 319,2 | 708 ms | 581 ms | 0 / 6 455 | 0 / 181 próba | ok |
| közepes | 309,5 | 777 ms | 620 ms | 0 / 6 263 | 0 / 167 | ok |
| nagy | 259,4 | 1 220 ms | 767 ms | 0 / 5 213 | 0 / 122 | ok |

A friss → nagy DB-n az átbocsátás 19%-kal csökken, a nem pénzügyi p95 72%-kal nő.

### 2.3 Ugyanaz a nagy DB alacsonyabb terheléssel (12.0, 100 VU, 180 mp)

| Kérés/s | Nem pénzügyi p95 | Pénzügyi p95 | Gép CPU | Hiba | Elveszett / duplikált |
|---:|---:|---:|---:|---:|---|
| 153,9 | **35 ms** | **49 ms** | 53% | 0 | 0 / 0 |

**Ez a döntő megfigyelés:** ugyanazon a nagy adatbázison, nem telített gépen mindkét cél (nem pénzügyi < 300 ms, pénzügyi < 1000 ms) bőven teljesül. 300 VU-nál a gép összesen ~83–85%-on (a PostgreSQL ~1,7 magon) fut, a késleltetés zöme **CPU-sorban állás**.

## 3. A 10 leglassabb végpont (12.0 + 0048, nagy DB, 300 VU)

| # | Végpont | n | p50 | p95 | p99 | p95 100 VU-nál | Fő ok |
|---|---|---:|---:|---:|---:|---:|---|
| 1 | `police.fine` (bírság kiszabása) | 344 | 1 458 | 2 022 | 2 269 | 62 | főkönyvi tétel + bírságszám-generálás (`gov_next_id`, soros) + értesítés egy tranzakcióban |
| 2 | `uw.groups` (bandáim) | 884 | 1 346 | 1 939 | 2 139 | 49 | több allekérdezés (tagság, szerepek, hírnév) – sorban állás |
| 3 | `life.ix.complete` (interakció lezárása) | 976 | 1 264 | 1 687 | 1 882 | 71 | tárgymozgás + főkönyv + képességpont egy tranzakcióban |
| 4 | `wf.me` (munkaerő-összesítő) | 534 | 1 092 | 1 569 | 1 771 | 44 | sok független részlekérdezés |
| 5 | `prison.me` | 315 | 1 035 | 1 477 | 1 702 | 31 | sorban állás |
| 6 | `police.me` | 312 | 999 | 1 393 | 1 791 | 29 | sorban állás |
| 7 | `police.board` | 519 | 803 | 1 220 | 1 553 | 34 | diszpécserhívások + egységek |
| 8 | `connect.bootstrap` | 2 896 | 839 | 1 215 | 1 414 | 48 | csatornák + olvasottság + kategóriák minden betöltéskor |
| 9 | `life.sms` | 633 | 868 | 1 209 | 1 382 | 67 | üzenet + WS-kézbesítés |
| 10 | `uw.market` | 1 128 | 719 | 1 054 | 1 266 | 27 | sorban állás |

(ms). 100 VU-nál a leglassabb végpont p95-e is 71 ms.

## 4. Lekérdezésterv-, index- és erőforrás-vizsgálat

`pg_stat_statements` a 12.0 nagy-DB-s futás alatt (`docs/meresek/perf-12.0/pg_stat_statements-v120-nagy*.txt`):

| Lekérdezés | Hívás | Átlag | Teljes idő | Megállapítás |
|---|---:|---:|---:|---|
| `ledger_post(…)` | 7 571 | 65 ms | 492 s | a DB-idő ~¾-e. A hash-lánc miatt a főkönyvi írás **szándékosan soros** (globális sorrend); az átlag nagy része zárra várás. **Nem gyengítettük.** |
| rendőrségi személykeresés | 462 | 32,6 ms | 15 s | gyakori névrésznél a rendezés miatt teljes táblaolvasás (EXPLAIN: Seq Scan, 16 442 sor, 12 ms) → **0048: rendezett részindex → 0,1 ms** (kevés találatnál a trigram-index marad, változatlan 0,3 ms) |
| parancsnoki bírságlista | 151 | 25,7 ms | 3,9 s | teljes táblaolvasás + rendezés (14,5 ms) → **0048: `(institution_id, created_at DESC)` → 1,0 ms** |
| `pg_advisory_xact_lock` | 8 178 | 1,9 ms | 15 s | idempotencia-zárak; várakozás a soros főkönyv miatt |
| `gov_next_id` | 393 | 8,1 ms | 3,2 s | hatósági sorszám – számlálósor-zár; soros, szándékos (hézagmentes sorszám) |
| `connect.bootstrap` 3 lekérdezése | 3 × 2 819 | 1,3–2,0 ms | 13 s | `chat_categories` minden betöltéskor újraolvasva → gyorsítótárazható (javaslat) |

- **Lapozás:** a 12.0-s listavégpontok (`/world/places`, `/owner/world/layers`, változásnapló, reklámok) mind korlátozottak (`limit`, legfeljebb 200–500 sor); a helyszínkereső lapoz.
- **Kapcsolatkészlet:** API-oldali pool 40 (`DB_POOL_MAX`); a szűk keresztmetszet nem a kapcsolatszám, hanem a CPU és a soros főkönyvi szakasz (a `ledger_post` zárra vár) – a nagyobb pool nem segítene, a soros főkönyvi szakaszt növelné.
- **Gyorsítótár:** meglévő (kutak 5 s, beállítások, katalógus); a 12.0 FiveM-végpontja a publikált verziót olvassa (egy lekérdezés).
- **Memória (PSS):** API csúcs 317–384 MB, PostgreSQL csúcs 372–563 MB – nem szűk keresztmetszet.

## 5. Célok teljesülése

| Cél | Eredmény ezen a gépen | Teljesül? |
|---|---|---|
| Nem pénzügyi p95 < 300 ms | 300 VU: 708 ms (friss) – 1 220 ms (nagy); **100 VU, nagy DB: 35 ms** | 300 VU-nál **nem**; 100 VU-nál igen |
| Pénzügyi p95 < 1000 ms | 300 VU: 581–767 ms; 100 VU: 49 ms | **igen** (minden DB-méretnél) |
| 0 elveszett tranzakció | 0 minden futásban | **igen** |
| 0 duplikáció | 0 minden futásban (kettős kérés- és kettős bírság-próba) | **igen** |
| Főkönyvi integritás | minden futás után `ok`, hash-lánc ép | **igen** |

### Miért nem teljesül a nem pénzügyi cél 300 VU-nál – és mit kell még vizsgálni

1. **CPU-telítettség:** 2 mag, rajta a terhelésgenerátor (~18% CPU) is. A 100 VU-s mérés mutatja, hogy a lekérdezések maguk gyorsak; a p95 a sorban állástól nő. → **Célgépes mérés kell** (külön terhelésgenerátor-géppel, legalább 4–8 mag a DB-nek).
2. **Soros főkönyvi szakasz:** a pénzügyi tranzakciók a hash-lánc miatt sorban futnak; terhelés alatt ez a nem pénzügyi kéréseket is lassítja (közös CPU, zárak). A lánc gyengítése nem opció. → Vizsgálandó: a hash-számítás egyszerűsítése a soros szakaszon belül, a főkönyvi írás külön munkafolyamatba/DB-kapcsolatkészletbe tétele.
3. **DB-méret hatása:** friss → nagy: −19% átbocsátás. → Vizsgálandó: a nagy táblák (`postings`, `journal_entries`, `item_events`) particionálása / archiválása, `autovacuum` hangolás.
4. **Gyorsítótárazható olvasások:** `connect.bootstrap` (kategóriák), `uw.groups`, `wf.me` összesítők.
5. **API-munkafolyamatok:** a mérés `API_WORKERS=1` mellett készült; több mag esetén több munkafolyamat.

## 6. Változtatások ebben a kiadásban

- `migrations/0048_core111_perf_indexes.sql` – két index (személykeresés, bírságlista). Új migráció; korábbi migráció nem módosult.
- `scripts/bench/perf-12.0.sh` – a teljes, megismételhető mérés.
- A terhelésgenerátor bandaalapítása rövidítés-ütközésnél újrapróbál (csak az előkészítést érinti; a nagy DB-n egy futás emiatt állt meg).
