# Teljesítményjelentés – CORE ENGINE 7.1-dev

> 2 vCPU fejlesztői gép; a terhelésgenerátor ugyanezen a gépen fut (~20% CPU). Az abszolút értékek ehhez a géphez tartoznak.

## 1. 10 perces vegyes terhelés (300 felhasználó)

| | 7.0 végleges mérés (TESZTJELENTES_7.0) | 7.1 mérés |
|---|---:|---:|
| Kérés/s | 422,6 | 329,3 |
| Összes p50 / p95 / p99 | 27 / 194 / 413 ms | 168 / 705 / 1 090 ms |
| Nem pénzügyi p95 (cél < 300) | 167 ✔ | 520 ✘ |
| Pénzügyi p95 (cél < 1000) | 335 ✔ | 1 101 ✘ |
| Hiba | 0 | 0 |
| Főkönyvi tételek a mérés végén | 294 293 | 355 984 |
| Üzleti elutasítás | 4 136 (fedezethiány a feketepiaci vételeknél) | 2 703 |
| PostgreSQL CPU átlag | 34% | 102% |

Végpontonként (p95, ms): `uw.crimes` 364, `uw.market` 468, `uw.reputation` 305, `uw.groups` 747, `uw.deposit` 917, `uw.trade` 3 014,
`prison.me` 612 (új), `connect.bootstrap` 524, `eco.transfer` 855, `life.ix.complete` 1 087, `life.buy` 1 172, `life.sms` 900.

## 2. Kivizsgálás

1. **A/B ugyanazon a környezeten** (90 mp, 300 felhasználó, azonos adatbázis):

| Kód | Kérés/s | Összes p95 | Pénzügyi p95 | PG CPU |
|---|---:|---:|---:|---:|
| 7.0 (`core-7.0-dev`, külön munkafából fordítva) | 307,8 | 822 ms | 2 337 ms | 98% |
| 7.1 | 303,4 | 861 ms | 2 632 ms | 99% |

   A különbség a mérési szóráson belül van → **a 7.1 kódja nem okoz visszaesést**. Változatlan kódú végpont (`connect.bootstrap`) is
   ugyanúgy lassult, ami szintén környezeti okra utal.
2. **`pg_stat_statements`** (90 mp): az adatbázisidő ~95%-a két utasításé: `ledger_post` (5 114 hívás, átlag 242 ms) és a feketepiaci
   készletcsökkentés (411 hívás, átlag 2,36 s). Mindkettő **várakozás**: a főkönyv egy globális tranzakciós zárral sorosít (hash-lánc),
   ezen a gépen ~50 könyvelés/s az áteresztőképesség; a népszerű feketepiaci áru sorzárja addig él, amíg a tranzakció a főkönyvi zárra vár.
3. **Mi változott a 7.0-s mérés óta a környezetben:** a fejlesztői adatbázis az ismételt terhelési futásoktól nőtt (12 000+ fiók,
   356 000 főkönyvi tétel, 803 MB), és a feketepiaci teszt-áru készlete nagy, így a 7.1-es futásban a vételek szinte mind sikeresek
   (a 7.0-s futásban 4 136 vétel fedezethiány miatt korán, könyvelés nélkül elutasítva) → több könyvelés ugyanarra a zárra.
   A rendszer így a főkönyvi szűk keresztmetszet telítettségénél fut, ahol kis keresletnövekedés nagy késleltetésnövekedést okoz.
4. Kizárt okok: CPU-lopás nincs (vmstat), kóbor folyamat nincs; a forró táblák kézi `VACUUM ANALYZE`-ja nem javított.

## 3. Következtetés és teendő (élesítés előtt)

- A 7.1 kódja a 7.0-hoz képest teljesítmény-semleges; a teljesítménycélok **ezen a gépen, ezzel az adatállapottal nem teljesülnek**.
- A globális főkönyvi zár a pénzügyi áteresztőképesség felső korlátja (6.1-es elemzés: `CORE61_TELJESITMENY.md`). Élesítés előtt
  célgépen, friss adatbázison és valós terhelési összetétellel újra kell mérni; ha ott sem teljesül, a főkönyvi sorosítás
  (pl. számlacsoportonkénti hash-lánc) átgondolása szükséges – ez a 7.1 hatókörén kívül esik, nem kezdtük el.
- A feketepiaci vétel hosszú végét (max 15 s) a népszerű áru sorzárja okozza; a késői zárolás (7.0) megmaradt, de a főkönyvi várakozás
  alatt a sorzár él. Lehetséges javítás: a készletcsökkentés és a könyvelés külön, kompenzációs mintával – ez nem készült el.

## 4. Gazdasági szimuláció futásideje

30 virtuális nap, 26 szereplő, ~900 akció, ~9 000 kérés: ~110 mp forgatókönyvenként (külön `nemesis_sim` adatbázis).
