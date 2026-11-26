# NEMESIS RP – Core Engine 4.0-dev (Állam & közszolgáltatások – fejlesztői ág, NEM élesíthető)

A NEMESIS Budapest RP webes platformjának valódi háttérrendszere. A meglévő prémium dashboard (és a beépített budapesti térkép) változatlan dizájnnal, **élő módban** most már valódi API-ból dolgozik:
regisztráció → e-mail-megerősítés → whitelist-jelentkezés → szabályzatvizsga → adminisztrátori elbírálás és interjú → karakterkészítés → NFt Bank (valódi főkönyv) → **járművek, ingatlanok, bérletek, inventory, piactér, adatbázisból töltött térkép** és **Owner Control Center** (irányítóközpont, gazdasági szabályozás, térképszerkesztő, játékos adatlap, gyanús tranzakciók).

> **4.0.0-dev – Government & Public Services (`core-4.0-dev` ág).** A fiktív NEMESIS RP államigazgatás: 12 intézmény saját főkönyvi számlával, rangokkal és IC jogosultságokkal; **Ügyfélkapu** (aláírt, megváltoztathatatlan fiktív okmányok, kérelmek, bírságok, adó, járműügyek); **rendőrségi MDT** (naplózott, szolgálathoz kötött lekérdezések, esetek, bizonyítékok, elfogatóparancs, letartóztatás); **diszpécserközpont** jogosultsághoz kötött térképpel; **mentőszolgálat** (csak virtuális IC adatok); **igazságszolgáltatás** verziózott törvénykönyvvel, ítélettel, fellebbezéssel és végrehajtással; **büntetés-végrehajtás** szerveroldali, megkerülhetetlen időszámítással; **közlekedési hatóság**; Owner „Állam” fül. 90/90 automatikus teszt zöld (69 korábbi + 21 új), böngészős teszt lefutott. **A helyi Docker-teszt továbbra is kötelező, nyitott élesítési feltétel – a 4.0 nem élesíthető.** A 3.1 a `master` ágon / `v3.1.0` címkén változatlan. Részletek: [`docs/CORE4.md`](docs/CORE4.md) · [`docs/MIGRACIO_4.0.md`](docs/MIGRACIO_4.0.md) · [`docs/TESZTJELENTES_4.0.md`](docs/TESZTJELENTES_4.0.md) · [`docs/ISMERT_HIBAK_4.0.md`](docs/ISMERT_HIBAK_4.0.md).

**3.1 – stabilizációs mérföldkő:** az időszakosan bukó teszt azonosítva és javítva (adatbázis-kapcsolatkeret); gyorsabb, holtpontmentes könyvelés (`ledger_post()`); számlaegyenleg csak főkönyvi tétellel változhat (adatbázis-trigger); az ütemező automatikus terhelései alapból kikapcsolva; forgalom nélkül nincs árcsökkenés; a mock adapter élesben technikailag tiltott. Részletek: [`docs/CORE31.md`](docs/CORE31.md) · [`docs/TESZTJELENTES_3.1.md`](docs/TESZTJELENTES_3.1.md) · [`docs/MIGRACIO_3.1.md`](docs/MIGRACIO_3.1.md) · [`docs/ISMERT_HIBAK_3.1.md`](docs/ISMERT_HIBAK_3.1.md) · **helyi Docker-teszt: [`docs/DOCKER_HELYI_TESZT.md`](docs/DOCKER_HELYI_TESZT.md)**.

**Újdonság a 3.0-ban – élő gazdaság:** vállalkozások (EV, Bt., Kft., Zrt.) saját céges számlával, telephelyekkel, engedélyekkel és üzletrésszel; 15 munkakör, állásportál, munkaszerződés, bérszámfejtés; nyersanyag-import, gyártás receptek alapján; fuvarozás szállítólevéllel és fuvarbörzével; játékosboltok valódi készlettel; Bank 2.0 (hitelek, ütemterv, bankkártya); adók és állami költségvetés; árindex, infláció, munkanélküliség csak teljesült ügyletekből; szerveroldali világidő idempotens ütemezett eseményekkel; Game Bridge v1 (jelenleg csak Mock Adapter). Részletek: [`docs/CORE3.md`](docs/CORE3.md) · frissítés: [`docs/MIGRACIO_3.0.md`](docs/MIGRACIO_3.0.md) · tesztjelentés: [`docs/TESZTJELENTES_3.0.md`](docs/TESZTJELENTES_3.0.md) · ismert hibák: [`docs/ISMERT_HIBAK_3.0.md`](docs/ISMERT_HIBAK_3.0.md).

> Az NFt kizárólag virtuális játékpénz – nincs valódi pénzre váltás, kriptovaluta vagy blokklánc.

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

Dockeres füstteszt (első indításkor ajánlott): `./scripts/docker-smoke.sh`

Éles környezet: lásd [docs/UZEMELTETES.md](docs/UZEMELTETES.md).

## Dokumentáció

- [docs/CORE2.md](docs/CORE2.md) – **2.0: tulajdonrendszer, piactér, térképszerkesztő, Owner Control Center, elfogadási kritériumok**
- [docs/INFRA_ELLENORZES.md](docs/INFRA_ELLENORZES.md) – infrastruktúra-ellenőrzés és a Dockeres indítás állapota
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
**44 automatikus teszt** valódi PostgreSQL-lel és Redisszel (4 tesztcsomag):
- `core.e2e` (14): fiókrendszer, 2FA, whitelist, karakterek, NFt főkönyv – az 1.0 tesztjei változatlanul.
- `property.e2e` (23): járművek, ingatlanok, bérletek, inventory, piactér, térképszerkesztő, Owner Control Center, valamint a kötelező biztonsági esetek: pénz- és tárgyduplikáció, jogosulatlan tulajdonátruházás, negatív egyenleg, párhuzamos vásárlás, többször elküldött tranzakció, jogosulatlan admin-hozzáférés, más játékos adatai, manipulált kliensoldali ár, szerverújraindítás.
- `security.e2e` (2): kötelező adminisztrátori 2FA, fejlesztői alapjelszó tiltása.
- `unit` (5): értékszámítás, jogosultsági invariánsok, főkönyvi hash, beállítás-definíciók.

Böngészős E2E (Playwright, futó rendszer ellen): `tests/e2e/prepare_players.py`, majd `tests/e2e/acceptance_browser.py` és `tests/e2e/owner_center_browser.py` (`NEMESIS_URL` környezeti változóval).
