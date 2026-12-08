# NEMESIS CORE 12.1 – Teljesítményjelentés (50 / 100 / 200 / 300 / 500 egyidejű felhasználó)

> **Mérési körülmény:** fejlesztői gép, **2 CPU, 7,8 GB RAM**, PostgreSQL 16.15, Node 22; az API, a PostgreSQL, a Redis és a terhelésgenerátor **ugyanazon a gépen** futott (`API_WORKERS=1`, ütemező BE, `LEDGER_METRICS=1`). Ez NEM a célgép. A számok egymáshoz viszonyítva érvényesek; a célgépen újra kell mérni (ld. `INFRASTRUKTURA_TERV_12.1_13.0.md`).
> **Nem valódi játékosok:** egy virtuális felhasználó (VU) vegyes API-forgalmat generál (közösség, gazdaság, állam, LIFE, alvilág, rendőrség, munka, autó) és egy WebSocket-kapcsolatot tart. Átlagosan ≈1,5 kérés/s/VU. Egy valódi FiveM-játékos alapforgalma a NUI-val ≈0,3–0,5 kérés/s (szívverés 15 mp, HUD-frissítés 4 kérés/15 mp, telefon 20 mp) + a műveletei – **becslés**, FiveM-ben nem mérve.

## 1. Reprodukálás
```
bash scripts/bench/perf-12.1.sh          # VUS="50 100 200 300 500" DBS="friss nagy" LT_DURATION_S=120
```
* `friss`: üres, migrált + seedelt adatbázis (32 MB).
* `nagy`: a fejlesztői adatbázis pillanatképe: **1585 MB, 760 239 főkönyvi tétel, 18 208 felhasználó**.
* A szkript a fejlesztői adatbázison 5 milliárd NFt **csak fejlesztői** tesztkezdőtőkét bocsát ki (éles indításkor a `DEV_MONEY_IN_PRODUCTION` védelem megtagadja az indulást – ellenőrizve, ld. `biztonsag-12.1/mentes-visszaallitas-proba.md`).
* Nyers adatok: `docs/meresek/perf-12.1/` – `terheles-*` (végpontonkénti percentilisek, hibák, CPU, RAM, főkönyv-ellenőrzés), `fokonyv-*` (főkönyvi várakozás), `pgstat-*` / `pgact-*` (DB-terhelés), `hatter-*` (háttérfeladatok), `osszefoglalo.txt`.

## 2. Eredmények
| DB | VU | kérés/s | hiba % | pénzügyi p50/p95/p99 ms | nem pénzügyi p50/p95/p99 ms | főkönyvi lánc-várakozás átlag / p95 ms | API CPU átl/csúcs % | PG CPU átl/csúcs % | gép CPU % | API RAM MB | PG RAM MB | WS | SMS p50/p95 ms | háttér kész/lejárt | főkönyv-ellenőrzés |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| friss | 50 | 76.2 | 0.000 | 9/21/39 | 6/15/26 | 1.4 / 150 | 20/27 | 16/20 | 26 | 295 | 303 | 50/50 | 13/26 | 19/0 | OK |
| friss | 100 | 154.8 | 0.000 | 13/42/67 | 7/29/52 | 1.6 / 150 | 35/41 | 32/39 | 59 | 266 | 347 | 100/100 | 18/60 | 19/0 | OK |
| friss | 200 | 298.3 | 0.000 | 26/184/379 | 15/106/238 | 5.0 / 150 | 54/62 | 61/78 | 77 | 347 | 524 | 200/200 | 44/283 | 26/0 | OK |
| friss | 300 | 354.1 | 0.000 | 300/504/598 | 146/505/780 | 69.5 / 300 | 60/65 | 85/89 | 85 | 355 | 547 | 300/300 | 399/620 | 21/0 | OK |
| friss | 500 | 341.2 | 0.110 | 561/930/15002 | 698/2023/15195 | 16.5 / 100 | 50/69 | 63/83 | 67 | 395 | 548 | 500/500 | 1114/1591 | 26/0 | OK |
| nagy | 50 | 76.5 | 0.000 | 9/23/46 | 5/18/29 | 7.5 / 500 | 21/27 | 12/23 | 26 | 258 | 390 | 50/50 | 12/23 | 24/0 | OK |
| nagy | 100 | 154.9 | 0.000 | 10/36/78 | 6/26/51 | 6.0 / 750 | 33/40 | 22/40 | 52 | 301 | 422 | 100/100 | 16/53 | 31/0 | OK |
| nagy | 200 | 291.2 | 0.000 | 39/327/545 | 23/165/316 | 15.1 / 750 | 58/63 | 72/82 | 77 | 368 | 616 | 200/200 | 61/366 | 31/0 | OK |
| nagy | 300 | 343.8 | 0.000 | 313/523/629 | 169/546/797 | 66.6 / 500 | 62/66 | 82/85 | 84 | 379 | 619 | 300/300 | 442/656 | 26/0 | OK |
| nagy | 500 | 280.6 | 0.089 | 676/1072/15216 | 874/2503/15361 | 16.3 / 100 | 57/69 | 66/79 | 73 | 442 | 610 | 500/500 | 1438/1754 | 33/0 | OK |

* p50/p95/p99 ezredmásodpercben; „hiba %” = a nem várt hibák aránya (a várt üzleti elutasítás – pl. fedezethiány – nem hiba).
* Főkönyvi lánc-várakozás: a főkönyvi lánczárra várás (`LEDGER_METRICS`), műveletfajtánként a legrosszabb p95 vödörhatár.
* „háttér kész/lejárt” = a futás alatt végrehajtott ütemezett események / a végén lejárt, de még függő események (0 = az ütemező lépést tartott).

## 3. Megállapítások
1. **Főkönyvi integritás minden futásban rendben:** 0 elveszett átutalás/vásárlás, a kettős (duplikált) kérések mind ugyanarra az egy tételre futottak, a főkönyv-ellenőrzés (egyenleg, kiegyensúlyozott tételek, hash-lánc) OK, negatív készlet 0 – 500 VU-nál is. A főkönyvi garanciák nem lettek gyengítve a teljesítmény érdekében.
2. **200 VU-ig** a gép bírja: pénzügyi p95 ≤ 0,33 s, hiba 0 %, a nagy adatbázison is (az adatbázis mérete érdemben nem rontja az eredményt – az indexek működnek).
3. **300 VU-nál** a 2 magos gép telítődik (PostgreSQL CPU ~85 %, gép 85 %): p95 ~0,5 s, hiba továbbra is 0 %, de az SMS-kézbesítés p95 ~0,6 s-ra nő.
4. **500 VU-nál** a gép túlterhelt: az áteresztőképesség nem nő (≈280–340 kérés/s), a DB-kapcsolatkészlet várólistája betelik (`503 DB_BUSY`, 0,09–0,11 %), a p99 15 s (a kapcsolatkészlet-időkorlát). Hamis siker nincs: az elutasított kérés nem könyvel.
5. **RAM:** API csúcs 260–440 MB, PostgreSQL 300–620 MB – a memória nem szűk keresztmetszet; a CPU az.
6. **WebSocket:** minden futásban 100 % kapcsolat hitelesítve; a valós idejű kézbesítés késése a CPU-telítettséggel nő.

## 4. CORE 13.0 – NUI-adapter (kiegészítő mérés)
* `ui.call` olvasási művelet, egymás után 30 kérés: **átlag 8 ms** (jest, helyi gép).
* Böngészős előnézet, 53 olvasási felületi művelet a fejlesztői API ellen: medián 14 ms; HUD-renderelés 0,15 ms; szakmai panel ≤ 64 ms; telefon megnyitása ≈ 13 ms (`scripts/acceptance-13.0`).
* A mérés közben talált és javított hiba: ugyanarra a karakterre érkező sok párhuzamos olvasás (életállapot, telefon) **kimeríthette a DB-kapcsolatkészletet** (tranzakción belüli, tranzakción kívüli lekérdezés). Javítva (`life.core.online(…, t)`), regressziós tesztek: `core130.nui.e2e` (13.0, NUI-n át) és `core121.security.e2e` (12.1, webes végponton át) – 48 párhuzamos kérés < 1 s, javítás nélkül 20–30 s-os elakadás.
* **FiveM-szerveroldali (FXServer) terhelést nem mértünk** – valódi kliens és szerver kell hozzá.

## 5. Korlátok
* Egy gép, közös CPU a generátorral (generátor ≈15 % egy magból); `API_WORKERS=1`. Több API-folyamattal és külön DB-géppel az eredmény várhatóan jobb – **nem mért**.
* A `hatter-*.json` `lag_avg_ms` mezője az esemény létrehozásától számít (a szándékos késleltetéssel együtt), ezért ütemezési késésként nem értelmezhető; a „lejárt függő = 0” a releváns adat.
