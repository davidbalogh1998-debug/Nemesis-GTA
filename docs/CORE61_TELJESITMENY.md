# CORE 6.1 – teljesítmény- és stabilitási jelentés

> Ág: `core-7.0-dev` (a 6.1 a 7.0 előfeltétele, ugyanazon az ágon). Gép: 2 vCPU fejlesztői konténer, a terhelésgenerátor ugyanezen a gépen.
> A mért abszolút értékek ehhez a géphez tartoznak – éles hardveren újra kell mérni.

## 1. Kiinduló probléma (6.0)

300 vegyes felhasználónál a pénzmozgások p50-e ~1,7 s volt (ISMERT_HIBAK_6.0 A3). A gyanú: a főkönyv globális hash-láncát védő
tranzakciós advisory lock (727002) sorosít.

## 2. Vizsgálat

| Vizsgált tényező | Megállapítás |
|---|---|
| Globális zár | A zárat a tétel írása veszi fel és **COMMIT-ig** tartja. A `pg_stat_activity` szerint a zár birtokosa jellemzően `idle in transaction / ClientRead` állapotban volt: a zár alatt **Node ↔ adatbázis oda-vissza utak** (további lekérdezések) futottak. A sorosítás tehát nem a hash-számítás, hanem a zár alatti tranzakcióhossz miatt volt drága. |
| Tranzakciók | Önálló könyvelésnél külön BEGIN/COMMIT + több utasítás; boltvásárlásnál a könyvelés a tranzakció **elején** történt, utána még tárgy- és eseményírás (zár alatt). |
| Indexek | `pg_stat_statements` alapján hiányzó kifejezés-indexek (`id::text` szerinti keresések 12 táblán) és `ledger_accounts (owner_id, kind)`. |
| Kapcsolatkészlet | Nem volt szűk keresztmetszet; a Connect-belépés viszont csatornánként több lekérdezést futtatott (N+1). |
| Hash-lánc | A lánc számítása mikroszekundumos; nem ez korlátoz. |
| Párhuzamos tranzakciók | A `life_counters` számlálósor forró pont volt (minden azonosító-kiadás egy sorra írt). |
| CPU | 2 vCPU-n a PostgreSQL és az API osztozik; a terhelés alatt a gép ~90–99%-on. |
| WS szétválasztás | Külön WebSocket-folyamat (`WS_WORKERS=1`) **2 vCPU-n nem javított**, kissé rontott (több folyamat ugyanazon a két magon). |

## 3. Javítások (a főkönyvi integritásvédelem érintetlen)

1. **Önálló könyvelés egyetlen utasítás** (autocommit): a zár a tétel írásától a COMMIT-ig csak az adatbázison belül tart, oda-vissza út nélkül.
2. **Boltvásárlás**: minden más írás előbb, a könyvelés **utoljára**, előre generált tételazonosítóval (a tárgyesemény erre hivatkozik; a FK-k halasztottak – 0007 óta).
3. **Connect-belépés**: szervezeti terek létrehozása egy lekérdezéssel; tagságok előzetes, egyszeri lekérdezése; korlátozott párhuzamosság; olvasatlan-számlálás 100-as ablakkal.
4. **Indexek** (`0016`): `(id::text)` kifejezés-indexek, `ledger_accounts (owner_id, kind)`.
5. **Azonosító-szekvenciák** (`0016`): `life_next_id()` előtagonkénti szekvenciából (nincs forró számlálósor).
6. **Életállapot-olvasás**: változatlan offline állapotnál nem ír.
7. **7.0-ban ugyanez a minta**: a feketepiaci adásvétel és a Connect-hozzáférés (bandacsatornák) is ezt követi (TESZTJELENTES_7.0 4.).

## 4. Eredmény – 10 perces, 300 felhasználós vegyes teszt (6.1, a 7.0 előtt)

Nyers kimenet: `meresek/terheles-6.1-vegyes-300-10perc.txt`. Konfiguráció: 2 API-folyamat, WS az API-folyamatokban.

| Mutató | Cél | Mért |
|---|---|---|
| Kérések | – | 252 742 (421 kérés/s), 0 hiba |
| Nem pénzügyi p95 | < 300 ms | **183 ms** ✔ |
| Pénzügyi p95 | < 1000 ms | **289 ms** ✔ |
| Összes p95 / p99 | – | 198 / 402 ms |
| Elveszett tranzakció | 0 | **0** / 18 229 átutalás, **0** / 7 486 vásárlás ✔ |
| Pénzduplikáció | 0 | 928 párhuzamos kettős kérés → mind ugyanarra az egy tételre ✔ |
| Főkönyvi eltérés | 0 | hash-lánc ép, egyenleg-összeg 0, 225 383 tétel ✔ |
| SMS kézbesítés | – | 3793 / 3793 (100%) |
| CPU / memória | – | API 61%, PostgreSQL 70%, gép 93% (2 mag); PSS: API 638 MB, PG 659 MB |

**Végpontonként a 300 ms-os célt meghaladók (p95):** `life.ix.complete` 554 ms, `life.sms` 433 ms, `life.buy` 401 ms, `life.consume` 349 ms,
`life.ix.start` 264 ms-ra közelít. Ezek több írást végző, összetett műveletek; a kategória-szintű célok teljesülnek, de végpontonként
nem minden 300 ms alatti ezen a 2 vCPU-s gépen. A 7.0-s mérés (TESZTJELENTES_7.0) ugyanezt mutatja.

## 5. A globális hash-lánc skálázhatósága – szükséges-e alternatív ág?

A specifikáció szerint, ha a globális lánc nem skálázódik, külön ágon alternatívát kell építeni. **Mérés** (`meresek/fokonyv-mikrobenchmark-6.1.txt`,
`scripts/bench/ledger-bench.js`): `ledger_post()` közvetlenül, 1/4/16/50 párhuzamos klienssel:

| Párhuzamosság | Könyvelés/s | p95 |
|---|---|---|
| 1 | 831 | 1,7 ms |
| 4 | 841 | 6,2 ms |
| 16 | 864 | 22,2 ms |
| 50 | 706 | 91,8 ms |

A 300 felhasználós vegyes terhelés pénzügyi igénye ~50–70 könyvelés/s (6.1: 25 715 tétel / 600 s ≈ 43/s; 7.0: ≈ 55/s). A globális lánc
plafonja ezen a gépen **~700–860 könyvelés/s**, vagyis **12–15-szörös tartalék**. Döntés: **alternatív főkönyvi ág nem készült**, mert a mérés
szerint nem szükséges; a 6.0-s lassulás oka a zár alatti tranzakcióhossz volt, nem a lánc.

**Ha a jövőben mégis kellene** (dokumentált terv, nem megvalósítva): számlánkénti (vagy N partícióra bontott) hash-láncok + periodikus,
aláírt globális „horgony” (a partíciófejek láncolt kivonata); a sorrendi zár partíciónként; a `verify` partíciónként + horgonyonként.
Kockázat: a jelenlegi egyetlen, teljes sorrendet adó lánc egyszerűségének és auditálhatóságának elvesztése – ezért csak mért szükség esetén.

## 6. WebSocket-szétválasztás (60 mp-es összehasonlítás)

Nyers kimenet: `meresek/ws-szetvalasztas-6.1.txt`.

| Konfiguráció | kérés/s | pénzügyi p95 | nem pénzügyi p95 |
|---|---|---|---|
| A: 2 API, WS az API-ban | 377 | 563 ms | 467 ms |
| B: 2 API + 1 külön WS | 358 | 621 ms | 572 ms |
| C: 1 API + 1 külön WS | 357 | 472 ms | 586 ms |
| A2: A, a Connect-optimalizálás után | 414 | 459 ms | 218 ms |

Következtetés: 2 vCPU-n a szétválasztás nem hoz javulást (a folyamatok ugyanazon a két magon versenyeznek). A lehetőség megmarad
(`WS_WORKERS`), és több maggal / külön géppel várhatóan hasznos – **ez nincs mérve**.

## 7. Telefon: belső azonosítók

A `+36 99` előtag valós magyar körzetszám. `0017`: minden szám `NMS-ddd-dddd` belső, nem tárcsázható azonosítóra cserélve (1:1 megfeleltetés,
a beszélgetések, névjegyek, hívásnapló és SIM-tárgyak frissítve), új CHECK, `+36…` bevitel elutasítva. A 6.0 tesztjei az új formátummal zöldek.
