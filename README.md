# NEMESIS RP – Core Engine 1.0 (1. fázis: Core + Gazdaság)

A NEMESIS Budapest RP webes platformjának valódi háttérrendszere. A meglévő prémium dashboard (és a beépített budapesti térkép) változatlan dizájnnal, **élő módban** most már valódi API-ból dolgozik:
regisztráció → e-mail-megerősítés → whitelist-jelentkezés → szabályzatvizsga → adminisztrátori elbírálás és interjú → karakterkészítés → NFt Bank (valódi főkönyv).

| Réteg | Technológia |
|---|---|
| API | Node 22, TypeScript, NestJS 10, REST, Swagger (`/api/docs`) |
| Adatbázis | PostgreSQL 16, Kysely (típusos SQL), verziózott SQL-migrációk |
| Gyorsítótár / rate limit | Redis 7 |
| Web | a meglévő `apps/web/index.html` (élő + demó mód) |
| Kiszolgálás | Caddy (statikus web + `/api` proxy, automatikus HTTPS) |
| Üzemeltetés | Docker Compose (közös alap + dev/prod rátét), automatikus mentés |

## Gyors indítás (saját gépen)

Előfeltétel: **Docker Desktop** (Windows-on WSL2 háttérrel). A `nemesis.sh` Windows-on Git Bash-ből vagy WSL-ből fut.

```bash
./nemesis.sh dev up        # build + indítás + migráció + tulajdonosi fiók + fejlesztői pénzkészlet
```

Ezután:
- Weboldal: http://localhost:8080
- API dokumentáció: http://localhost:8080/api/docs
- Fejlesztői levelek (a megerősítő linkek itt jelennek meg, valódi e-mail nem megy ki): http://localhost:8080/api/dev/mail
- Tulajdonosi belépés: `owner` / `Tulajdonos2026` (a `.env.dev`-ben állítható)

Hasznos parancsok:

```bash
./nemesis.sh dev logs api      # naplók
./nemesis.sh dev verify        # teljes főkönyv-ellenőrzés (egyenleg + hash-lánc)
./nemesis.sh dev backup        # kézi mentés
./nemesis.sh dev restore backups/dev/nemesis_….dump
./nemesis.sh dev psql          # adatbázis-konzol
./nemesis.sh dev down
```

Éles környezet: lásd [docs/UZEMELTETES.md](docs/UZEMELTETES.md).

## Dokumentáció

- [docs/ARCHITEKTURA.md](docs/ARCHITEKTURA.md) – felépítés, modulok, szerepkörök, biztonság, döntések
- [docs/GAZDASAG.md](docs/GAZDASAG.md) – NFt főkönyv: kettős könyvelés, garanciák, számlák
- [docs/API.md](docs/API.md) – végpontok áttekintése
- [docs/UZEMELTETES.md](docs/UZEMELTETES.md) – dev/prod szétválasztás, mentés, visszaállítás, VPS-költöztetés
- [docs/TERHELESTESZT.md](docs/TERHELESTESZT.md) – 300 játékos terhelésteszt és eredmények
- [docs/UTITERV.md](docs/UTITERV.md) – mi van kész, mi jön a következő fázisokban

## Tesztek

```bash
cd apps/api && npm ci && npm run build
DATABASE_URL=postgres://…/nemesis_test REDIS_URL=redis://localhost:6379/1 RATE_LIMIT=off npm test
```
14 integrációs teszt valódi PostgreSQL-lel és Redisszel: hitelesítés, refresh-token újrahasználat-észlelés, 2FA, jelszó-visszaállítás, kitiltás, rangvédelem, teljes whitelist-folyamat, karakterkorlát és megváltoztathatatlan mezők, átutalás, idempotencia, párhuzamosság, főkönyv-védelem, pénzkibocsátási jogosultság, főkönyv-ellenőrzés.
