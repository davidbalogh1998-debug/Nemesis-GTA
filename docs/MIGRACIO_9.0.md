# Migrációs útmutató – 8.0.0-dev → 9.0.0-dev (CORE 8.1 stabilizálás + CORE 9.0 WORKFORCE)

> Csak fejlesztői vagy teszt környezetben. A 9.0 **nem élesíthető** (lásd [`ISMERT_HIBAK_9.0.md`](ISMERT_HIBAK_9.0.md), A pontok).
> A 8.0 a `core-8.0-dev` ágon változatlan.

## 1. Mentés

```bash
./nemesis.sh dev backup            # vagy: pg_dump -Fc "$DATABASE_URL" > nemesis-pre-9.0.dump
```

## 2. Kód és webes felület

```bash
git fetch && git checkout core-9.0-dev
cd apps/api && npm ci && npm run build
cd ../web/src && python3 build.py && mv index.html ../index.html   # + wf.js
```

Új npm-függőség nincs.

## 3. Adatbázis-migrációk

A migrációk induláskor automatikusan lefutnak, vagy kézzel: `npm run migrate`.

| Fájl | Tartalom | Visszafordíthatóság |
|---|---|---|
| `0029_core81_compat.sql` | `schema_migration_compat` tábla. A `duty_session_id` idempotens uuid-ra alakítása, ha egy korai 0026 bigint típussal hozta létre. | additív, idempotens |
| `0030_core81_ledger_timing.sql` | A `ledger_post` funkcionálisan azonos új változata időméréssel (`timing` mező a válaszban). | a függvény cseréje; a főkönyvi szabályok változatlanok |
| `0031_core81_crime_tier.sql` | `uw_emissions.tier` (ROUTINE / HIGH) + index | additív |
| `0032_core90_workforce.sql` | A WORKFORCE séma: Job Engine, szállítás, műszaki, nyersanyag, kereskedelem, közszolgálat, Business 2.0, NPC-kereslet táblái. Új oszlopok: `employment_contracts`, `job_postings`, `work_shifts`, `shipments`, `vehicles.owner_business_id`, `businesses.reputation`/`insolvency_*`. Bővített CHECK-ek: `item_events.kind`, `journal_entries.type`, `ledger_accounts.kind`, `containers.kind`, `work_shifts.source`. Új rendszerszámlák: `NFT-0000-0000-0005` (NPC_DEMAND), `NFT-0000-0000-0006` (NPC_DEMAND_ESCROW). | additív |
| `0033_core90_seed.sql` | 36 szakma, 22 munkakör, 19 tárgy, 8 szakmai képzés kérdésekkel, termények, földterületek, lelőhelyek, buszjáratok, 9 keresleti profil, vetőmag-források, 39 `wf.*` SDK-modul, NPC-flotta. **Viselkedésváltozás:** a bemenet nélküli FARM-receptek (BUZA_TERMESZTES, PAMUT_TERMESZTES) kikapcsolva. | additív; a receptkikapcsolás szándékos |
| `0034_core90_fixes.sql` | **Javító migráció** (a 0032/0033 már alkalmazott és checksum-védett): az új képzések engedélytípusai a `character_licenses` CHECK-ben; munkafolyamat-készletmozgási okkódok (`WORK_CONSUME`, `WORK_OUTPUT`, `WORK_RETURN`, `WORK_ISSUE`, `PURCHASE_IN`, `B2B_OUT`); `vehicles_one_owner` a vállalkozást is engedi tulajdonosként. | additív (lazább CHECK-ek) |

### 3.1 Kompatibilitási eljárás (CORE 8.1)

- Ha a `0026_core80.sql` checksumja a dokumentált korábbi változatéval egyezik, a futtató:
  1. naplózza az eltérést;
  2. bejegyzi a `schema_migration_compat` táblába;
  3. frissíti a checksumot;
  4. azonnal lefuttatja a `0029`-et.
- Ismeretlen eltérésnél leáll.
- Alkalmazott migrációt soha nem módosítunk; javítás csak új migrációval történik.

## 4. Ellenőrzés (ezen a fejlesztőgépen)

| Eset | Eredmény |
|---|---|
| Üres adatbázis (`nm_mig90`), 0001–0034 | sikeres; újrafuttatás: nincs változás; főkönyvi összeg 0 |
| 7.1-es mentés (`/tmp/nemesis-7.1-mentes.dump`, `pg_restore` → `nm_71r`) | 0001–0034 rálefutott; 36 szakma; meglévő 40 karakter megmaradt; főkönyvi összeg 0 |
| 8.0-s állapot (`nemesis_fresh`, 0001–0031 után) | 0032–0034 sikeres |
| Fejlesztői adatbázis (`nemesis_dev`, korai 0026-tal) | 0029 kompatibilitási eljárás, majd 0030–0034 sikeres; a jelenlegi API működik rajta (böngészős elfogadás 18/18) |
| 8.0 (a45b906) migrációival készült adatbázis | kompatibilitási bejegyzés, uuid oszlopok (CORE 8.1 jelentés) |

## 5. Beállítások

| Beállítás | Változás |
|---|---|
| `crime_char_cap_factor_pct` | Alapértéke **150 → 80**. A szimuláció alapján (CORE 8.1): ha a tulajdonos korábban kifejezetten beállította, az az érték marad. |
| Új csoportok | „Munkaerő (WORKFORCE)”, „– díjak”, „– NPC-kereslet”, „– termelés” (`wf_*`, `demand_*`, `land_lease_days`, `insolvency_grace_days`), `crime_highrisk_*`, `economy_skilled_percentile` |

## 6. Első lépések migráció után (tulajdonos)

1. Adminisztráció → **Munkaerő**: a szakmák és korlátok áttekintése.
2. Az NPC-keret feltöltése a kincstárból, ha kell NPC-kereslet (`demand_enabled`). Az NPC-megrendelések csak olyan szakmában generálódnak, ahol van aktív szolgáltató cég.
3. A Mock adapter csak teszt-fiókra hat. Éles környezetben a hiteles játékadapterig a fizikai lépések nem igazolhatók (lásd `GTA6_FUGGOSEGEK_9.0.md`).

## 7. Visszaállás

```bash
pg_restore --clean -d "$DATABASE_URL" nemesis-pre-9.0.dump
git checkout core-8.0-dev
```

Lefelé irányuló migráció nincs.
