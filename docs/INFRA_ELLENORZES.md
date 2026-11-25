# Infrastruktúra-ellenőrzés (CORE 2.0 indulása előtt – 15.7. pont)

Dátum: 2026-11-25. Az ellenőrzés a fejlesztői környezetben (Linux, 2 mag) történt.

| Ellenőrzés | Eredmény |
|---|---|
| Docker Compose konfiguráció – fejlesztői (`docker compose … config`) | **Rendben** |
| Docker Compose konfiguráció – éles, a `.env.prod.example` alapján | **Rendben** |
| Docker démon | elindítható volt |
| Konténerképek letöltése (postgres, redis, caddy, node) | **BLOKKOLÓ:** a Docker Hub, a mirror.gcr.io, a public.ecr.aws és a ghcr.io sem érhető el a fejlesztői gép hálózatáról (403). |
| A `Dockerfile` lépései natívan, tiszta mappában (`npm ci` → `npm run build` → `npm prune --omit=dev`) | **Rendben** – a csak éles függőségekkel lefordított API `NODE_ENV=production` módban elindult, lefuttatta a migrációkat, a `/api/health` `ok`. |
| Natív modul (argon2) az Alpine-képhez | megvan: `linux-x64-musl` és `linux-arm64-musl` előre fordított bináris (Apple Silicon Mac-en is jó) |
| Meglévő 14 automatikus teszt | **14/14 sikeres** a 2.0 változtatások előtt és után is |
| Adatbázismentés a fejlesztés előtt | `backups/dev/pre_core2_20261125_170917.dump` (2,6 MB, `pg_dump -Fc`) |
| Migrációk | 0001–0003 lefutva, ellenőrzőösszegek egyeznek; az új `0004_property.sql` a meglévő adatok mellé futott le adatvesztés nélkül |

## Mit jelent ez?

**A Dockeres indítás még NINCS ténylegesen lefuttatva**, mert a fejlesztői gépről a konténerképek nem tölthetők le. Minden más (konfiguráció, build-lépések, az éles módú indulás, migráció, mentés/visszaállítás) ellenőrizve van.

## Teendő a saját gépeden (kb. 5 perc)

```bash
./scripts/docker-smoke.sh
```
A szkript: ellenőrzi a Compose-konfigurációt → felépíti és elindítja a fejlesztői környezetet → megvárja, hogy az API egészséges legyen → lekéri a weboldalt → lefuttatja a teljes főkönyv-ellenőrzést → készít egy mentést. Ha bármelyik lépés hibát ad, a kimenetet küldd el, és javítom.

## Javítások ebben a körben

- A `Dockerfile` a fejlesztői kezdő helyszíneket (`seed/dev-locations.json`) is bemásolja a képbe.
- Éles környezetben a seed megtagadja a fejlesztői/példa tulajdonosi jelszót, és legalább 12 karaktert kér; a `Tulajdonos2026` jelszóval élesben belépni sem lehet (`DEFAULT_PASSWORD_BLOCKED`).
- Élesben az adminisztrátori végpontokhoz kötelező a kétlépcsős azonosítás (`ADMIN_REQUIRE_2FA`, élesben alapból bekapcsolva).

## CORE 3.0 infrastruktúra-ellenőrzés (2026. 11. 25.)

| Ellenőrzés | Eredmény |
|---|---|
| Mentés a 3.0 előtt | `backups/dev/pre_core3_20261125_182156.dump` (+ SHA-256), `pg_restore --list`: 328 bejegyzés |
| Meglévő 44 teszt a 3.0 előtt / után | 44/44 / 44/44 (+ 18 új: összesen 62/62) |
| Migrációk | 0005 és 0006 próba-adatbázison és a fejlesztői adatbázison is hibátlanul lefutott |
| Docker smoke | **ismét nem futott le** – képletöltés tiltva (403) a fejlesztői gépen |
| Éles konfiguráció | `assertProductionConfig()` – lásd `docs/CORE3.md` |
| Valódi PostgreSQL-újraindítás | adatok változatlanok, ütemező nem futott duplán (lásd tesztjelentés) |
