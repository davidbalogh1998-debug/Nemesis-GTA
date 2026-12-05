# Migrációs útmutató – CORE 9.5 → 10.0

> Csak fejlesztői / teszt környezetre. A rendszer nem éles. A már lefuttatott migrációk nem módosultak; két új migráció jött.

## Új migrációk
| Fájl | Tartalom | Visszafordítható? |
|---|---|---|
| `0038_core100_automotive.sql` | katalógus-bővítés (13 kategória, 23 új típus), rendszámsablonok, `vehicles` bővítése és km-óra-trigger, telemetria, szervizkönyv, balesetek, beépített elemek, kulcsok, szerződések, használt készlet, kezdőautó-keret, kutak és készlet, parkolás, útdíj, kárügyek, `auto_ops`, `auto_seq`; DIZEL cikk és recept, 17 alkatrész/tuning cikk, NPC-import források, új munkalap-fajták, naplótípusok, tulajdonváltási fajták, 3 állami kút | Nem automatikusan (adatot hoz létre); mentésből állítható vissza |
| `0039_core100_contract_arrears.sql` | elmaradt részletek: késedelmi tétel egyedisége esedékességhez kötve | igen (index-csere) |

## Lépések
1. **Mentés**: `pg_dump` a céladatbázisról (lásd `docs/MENTES.md`).
2. Kód: `git checkout core-10.0-dev`, `cd apps/api && npm ci && npm run build`.
3. Migráció: `DATABASE_URL=... node dist/db/migrate-cli.js` (a 0038 és 0039 fut le).
4. API újraindítása; a web újraépítése: `cd apps/web/src && python3 build.py && mv index.html ../index.html`.
5. Ellenőrzés: `GET /api/health` → `10.0.0-dev`; `GET /api/auto/catalog` → 34 típus; `GET /api/admin/economy/verify` → `ok: true`.
6. FiveM-teszt DB (ha van): ugyanígy migrálni (`nemesis_fivem`), majd a FiveM-előnézetes API újraindítása (`FIVEM_PREVIEW=on`).

## Meglévő adatok
- **Járművek**: az új oszlopok alapértéke 100% állapot, 20 l üzemanyag és 0 kWh töltöttség (elektromos régi típus nincs); a régi `condition_pct` megmarad, a következő telemetria/szerviz az alkotóelemekből számolja újra. A régi járműveknek nincs évjárata (`model_year` NULL → a típus `year_from` értéke számít).
- **Kulcsok**: a régi járművekhez nincs kulcssor – a tulajdonos kulcs nélkül is használhatja (a `canUse` a tulajdonost mindig engedi). Az első tulajdonosváltáskor jön létre mesterkulcs.
- **Árak**: a 11 régi típus ára nem változott; a `javasolt-9.6` profil alkalmazása (`node scripts/economy/apply-profile.js javasolt-9.6`) csak a jövőbeli vásárlások árát módosítja.
- **FiveM-tankolás**: a kúthoz rendelt Energy-állomás miatt a FiveM-előnézetben a tankolás ára dinamikus lett (a 9.5-ben fix 620 NFt/l). A `fivem_fuel_price_l` csak a kúthoz nem rendelt FiveM-pontoknál érvényes.
- **Beállítások**: kb. 45 új kulcs („Járművek – …” csoportok, `demand_taxi_*`, `starter_lease_*`, `fuel_*`, `vignette_prices`, `toll_unpaid_surcharge`); az alapértékek konzervatívak, a kezdőautó-program és az éles NPC-taxi **KI**.

## Visszaállás
A 0038 sok adatot hoz létre; a megbízható visszaállás a mentésből történik. A kód visszaállítása (`core-9.5-fivem-preview`) migrált adatbázison is elindul (az új oszlopokat a 9.5 kód nem olvassa), de a 9.5-ös FiveM-tankolás ekkor a régi fix árat használja.
