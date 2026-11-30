# CORE 8.1 – stabilizálási és javítási jelentés

**Ág:** `core-9.0-dev` (a 8.1 a 9.0 fejlesztés első lépése, külön commitban: `e225a38`) · **Állapot:** fejlesztői, nem éles üzemre kész.

A 8.1 négy területet érintett: a rendőrségi modulok ki- és bekapcsolását, a migrációk kompatibilitását, a pénzügyi tranzakciók zárolását és lassulását, valamint a gazdasági egyensúlyt. A főkönyv integritása egyik változtatásnál sem gyengült.

## 1. Rendőrségi modulok ki- és bekapcsolása

**Talált hiba:** a 8.0-ban sok rendőrségi végpont (pl. járőrstátusz, MDT-listák) nem ellenőrizte a saját modulja állapotát. Kikapcsolt modul mellett is működtek.

**Javítás:**
- Mind a 41 `officer(...)` hívás megkapta a saját `module:` azonosítóját: `police.org`, `patrol`, `traffic`, `custody`, `investigation`, `cameras`, `special`, `equipment`, `ia`, `mdt`.
- A `UNIT_POSITION` bridge-esemény is ellenőrzi a `police.patrol` modult.
- **Szándékos kivétel:** az állampolgári járműkiváltás (`traffic.release`) kikapcsolt `police.traffic` mellett is működik, hogy egy modulkikapcsolás ne ragasszon be lefoglalt járművet.

**Teszt:** `test/core81.e2e.spec.ts`, 6 teszt, mind sikeres.

| Teszt | Ellenőrzés |
|---|---|
| Modulonkénti ki/be | Minden modulnál: reprezentatív végpont → `MODULE_DISABLED`. Adatpillanatkép előtte és utána azonos (nincs adatvesztés). Visszakapcsolás után működik. Auditnapló. |
| Függőségi sorrend | A függő modul (`police.special`) nélkül a `police.patrol` nem kapcsolható ki (`HAS_DEPENDENTS`). Inaktív függőség mellett nem kapcsolható be (`DEPENDENCY_INACTIVE`). |
| Nincs beragadt őrizet | Kikapcsolt `police.custody` mellett az időzített őrizetkezelés és az OOC vészkioldás is működik. |
| Felszerelés | A szolgálat vége kikapcsolt modulok mellett is visszaveszi a kiadott eszközöket. |
| Járműkiváltás | Kikapcsolt `police.traffic` mellett is lehetséges. |
| Bridge | Kikapcsolt modulnál `MODULE_DISABLED`, nincs részleges állapot. |

A `core80` csomag (28 teszt) a modulkapuk után is hibátlan.

## 2. Migrációk

**Áttekintés:** a 8.0 fejlesztése közben a `0026_core80.sql` alkalmazás után módosult. Egy korábbi fejlesztői adatbázison ezért eltérő checksum és bigint típusú `duty_session_id` maradhatott.

**Megoldás:** az alkalmazott migrációt nem módosítottuk. Helyette dokumentált kompatibilitási eljárás készült:
- **`0029_core81_compat.sql`:**
  - létrehozza a `schema_migration_compat` táblát;
  - idempotens blokkban uuid-ra alakítja a `duty_session_id` oszlopot ott, ahol még bigint (`police_equipment_checkouts`, `dispatch_unit_members`, `police_shift_reports`).
- **`migrate.ts`:**
  - `SUPERSEDED` lista tartalmazza a 0026 ismert régi checksumját.
  - Ilyen checksum esetén a futás naplózza az eseményt, bejegyzi a `schema_migration_compat` táblába, frissíti a checksumot, és azonnal lefuttatja a javító migrációt.
  - Ismeretlen checksum-eltérésnél továbbra is hibával leáll.

**Ellenőrzés:**

| Eset | Eredmény |
|---|---|
| A) Üres adatbázis | Minden migráció lefut. |
| B) A 8.0 (a45b906) migrációival készült adatbázis | Kompatibilitási bejegyzés, az oszlopok uuid-ra váltanak, az újrafuttatás nem változtat semmit. |
| C) Ismeretlen checksum-eltérés | Hiba, a migráció leáll. |
| D) 7.1-es mentés | Worktree-ből felépítve, adatokkal és 40 terheléses felhasználóval feltöltve, `pg_dump` + `pg_restore` után migrálva. A jelenlegi API működik rajta, a főkönyv ép. |

A 9.0 migrációi ugyanezt a szabályt követik: a 0032/0033 utáni hiányokat a **`0034_core90_fixes.sql`** javító migráció pótolja.

## 3. Pénzügyi tranzakciók zárolása és lassulása

**Mérés:**
- `0030_core81_ledger_timing.sql`: a `ledger_post` funkcionálisan változatlan, időmérést kapott.
- `ledger-metrics.ts`, `LEDGER_METRICS=1` mellett.
- `GET /api/admin/economy/ledger-metrics`.
- Külön mért szakaszok: lánczár-várakozás, sorzár-várakozás, készletszakasz, tényleges munka, utasításidő, COMMIT előtti tartás, teljes tranzakció.

Két adatbázison mértünk, 300 felhasználóval, 180 másodpercig:

| Átlag (ms) | dev (488 ezer tétel, 1082 MB) | friss (42 ezer tétel, 121 MB) |
|---|---:|---:|
| Lánczár-várakozás | 138,6 (p95 750) | 86 |
| Sorzár-várakozás | 0,25 | 0,23 |
| Munka a zár alatt | 2,78 | 1,17 |
| Tartás a COMMIT-ig | 7,26 (p95 30) | 6,22 |
| Utasítás | 154 | 98 |
| Tranzakció | 291 | 207 |

| Terhelés | dev | friss |
|---|---:|---:|
| Átviteli sebesség | 386 req/s | 398 req/s |
| Pénzügyi p95 | 904 ms | 796 ms |
| Nem pénzügyi p95 | 286 ms | 271 ms |

Nyers adatok: `docs/meresek/fokonyv-zarmetrika-8.1-*.json` és `terheles-8.1-*.txt`.

**Következtetés:**
- A lassulást a globális főkönyvi lánczárra (advisory lock 727002) való várakozás okozza.
- A zár alatti munka az adatbázis méretével nő (5 index véletlen kulcsú B-fa beszúrása, ~250 MB).
- A tartás nagy részét a Node COMMIT oda-vissza útja adja. Ez akkor is így van, ha a főkönyvi tétel a tranzakció utolsó lépése.
- A gyorsítótár-találati arány 98–99%, tehát nem I/O-korlátról van szó.

**Döntés:** a hash-lánc integritását **nem gyengítettük**. A lehetséges irányokat (pl. késleltetett hash-számítás) csak dokumentáltuk, megvalósítás nélkül.

## 4. Gazdasági egyensúly – a bűnözés előnye gyenge rendőri jelenlétnél

**Mechanizmus:**
- **`0031_core81_crime_tier.sql`:** a kibocsátási rekord `tier` mezőt kapott (ROUTINE / HIGH).
- A magas kockázatú akciók (`risk ≥ crime_highrisk_min_risk`) külön heti keretből fizetnek (`crime_highrisk_weekly_factor_pct`). Így egy-egy kockázatos esemény többet hozhat anélkül, hogy a rutinakciók napi kerete nőne.
- A referenciabér-nézet a szakképzett civil munkák nettó órabérét is mutatja (`economy_skilled_percentile`, alapértéke a 75. percentilis).

**Szimulációk** (30 virtuális nap, külön adatbázis; nyers adatok: `docs/sim/econsim-7.1-s81-*.json`):

| Forgatókönyv | Lebukás | Keret | LEGÁLIS NFt/ó | BŰNÖZŐI NFt/ó | VEGYES NFt/ó |
|---|---:|---:|---:|---:|---:|
| alap | 12% | 150% | 1463 | −5467 | 1172 |
| gyenge rendőrség | 4% | 150% | 1463 | 670 | 3169 |
| gyenge rendőrség | 4% | 80% | 1463 | −1692 | 2243 |
| gyenge rendőrség | 4% | 60% | 1463 | −2533 | 1856 |
| gyenge rendőrség + magas kockázat heti 500% | 4% | 80% | 1463 | −1905 | 2116 |
| alap | 12% | 80% | 1463 | −6445 | 44 |

**Összehasonlítás:** a szakképzett civil nettó órabér 2128 NFt/ó. Gyenge rendőri jelenlétnél a 150%-os keret mellett a vegyes életút ennek 1,49-szeresét hozta, 80%-os kerettel 1,05-szörösét. Ez a cél szerinti „nem lényegesen több”.

**Döntés:** a `crime_char_cap_factor_pct` alapértéke **80**, a tulajdonos továbbra is módosíthatja.
- A CORE 7.2 tesztcsomag az 1,5-szeres keret mechanizmusát ellenőrzi, ezért az az értéket most kifejezetten beállítja.
- Ez a 249 eredeti teszt egyetlen változása: az elvárás (a keret a referenciabér × szorzó, és ténylegesen korlátoz) megmaradt, csak a platform alapértéke módosult.

**Ismert korlátok:**
- A szimuláció a rendőri szerepjátékot lebukási valószínűséggel helyettesíti.
- A modell szerint csak a rendőri jelenlét és a keret együtt tartja egyensúlyban a bűnözést.
- A 9.0 szimuláció (`GAZDASAGI_SZIMULACIO_9.0.md`) ugyanezt a 80%-os keretet használja.
