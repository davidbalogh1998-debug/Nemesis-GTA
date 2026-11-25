# Architektúra

```
böngésző ──HTTPS──► Caddy (web) ──► statikus index.html
                         │
                         └─/api──► api (NestJS, N worker – Node cluster) ──► PostgreSQL 16
                                                                     └────► Redis 7
                     backup (pg_dump ciklus) ──► ./backups/<env>/
```

## Könyvtárszerkezet

```
apps/api/            NestJS háttérrendszer
  migrations/        verziózott SQL-migrációk (0001_core, 0002_exam_questions, 0003_refresh_history)
  src/auth/          regisztráció, belépés, 2FA, munkamenetek, jelszó
  src/whitelist/     jelentkezés, vizsga, elbírálás, interjú, kérdésbank
  src/characters/    IC karakterek
  src/economy/       főkönyv (ledger.service) + banki logika (economy.service) + ütemezett feladatok
  src/admin/         felhasználókezelés, figyelmeztetés, kitiltás, audit napló
  src/common/        szerepkörök/jogosultságok, guard, audit, hibakezelés
  src/db/            adatbázis, Redis, migráció, seed, ellenőrző CLI
  src/loadtest/      terhelésteszt
  test/              integrációs tesztek
apps/web/index.html  a dashboard (élő mód az API-val, demó mód fájlként megnyitva)
infra/caddy/         Caddyfile
scripts/             automatikus mentési ciklus
nemesis.sh           üzemeltetési parancsok
```

## OOC fiók és IC karakter szétválasztása

- `users` = OOC fiók (e-mail, jelszó, szerepkör, 2FA, kitiltások). Játékon belül soha nem látszik.
- `characters` = IC személy (név, születési dátum, NB-##### azonosító, személyi azonosító, telefonszám, lakcím).
  A gazdasági számlák **a karakterhez** tartoznak, nem a fiókhoz.
- Az azonosítók (`public_id`, `personal_id`), a név, a születési dátum és a nem adatbázis-triggerrel védettek: játékos nem módosíthatja, csak `characters.manage` jogú admin, auditnaplózva.
- Karakterkorlát: `MAX_CHARACTERS` (alapból 2), a létrehozás a fiók sorának zárolásával versenyhelyzet-biztos.

## Szerepkörök és jogosultságok

Rangsor: Owner > Developer > Super Admin > Admin > Moderator > Support ≈ Whitelist Manager > Player > Applicant.
A jogosultságok a `src/common/roles.ts`-ben vannak (pl. `economy.mint` csak Owner, `whitelist.review` Whitelist Manager-től felfelé).
Senki nem adhat a sajátjával egyenlő vagy magasabb rangot, és nem módosíthat magasabb rangú fiókot.

## Hitelesítés

- Jelszó: Argon2id. Belépésnél időzítés elleni védelem (nem létező fióknál is lefut egy hash).
- Hozzáférési token: JWT (HS256, 15 perc), a memóriában tartva (nem localStorage).
- Frissítő token: véletlen, csak hash-e kerül az adatbázisba, `httpOnly` + `SameSite=Strict` sütiben (`/api/auth` útvonalon). Minden frissítéskor cserélődik; egy már felhasznált token újbóli bemutatása **a teljes munkamenetet visszavonja** (lopásészlelés).
- 2FA: TOTP (Google Authenticator stb.) + 10 egyszer használatos helyreállító kód.
- Kitiltás, jelszócsere, „kijelentkezés mindenhonnan” azonnal visszavonja a munkameneteket (Redis gyorsítótár max. 30 mp).
- Rate limit Redisben (belépés, regisztráció, jelszó-visszaállítás, átutalás).

## Audit

Minden adminisztratív és pénzügyi művelet az `audit_log` táblába kerül (ki, mit, kin, IP, részletek). A tábla csak bővíthető – trigger tiltja a módosítást és törlést.

## Fontos döntés: Prisma helyett Kysely

A specifikáció Prismát javasolt. A fejlesztői környezetben a Prisma motorjai nem voltak letölthetők, ezért **Kysely** (típusos SQL lekérdezésépítő) és kézzel írt SQL-migrációk kerültek bele. Ennek előnyei a gazdasági maghoz:
- triggerek, deferred constraint-ek, advisory lockok, `FOR UPDATE` és CHECK-ek natívan, migrációban leírva;
- nincs külön bináris motor a konténerben;
- a migrációk ellenőrzőösszeggel védettek (módosított, már lefutott migráció esetén az indítás leáll).

## Skálázás

- Az API állapotmentes: a munkamenet-állapot PostgreSQL-ben és Redisben van, így több konténer/gép is futtatható ugyanazzal az adatbázissal.
- Egy konténeren belül `API_WORKERS` darab Node worker fut (Node cluster).
- A főkönyvi írások szándékosan sorba rendezettek (advisory lock) – ez garantálja a hash-lánc folytonosságát; a mért átutalási kapacitás messze a 300 játékos igénye felett van (lásd TERHELESTESZT.md).
- A migrációk advisory lockkal futnak, így több példány egyszerre indulhat.
