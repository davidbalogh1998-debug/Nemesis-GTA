# Frissítés 2.0 → 3.0 (migrációs útmutató)

A frissítés **nem töröl és nem ír át meglévő adatot**: új táblákat, oszlopokat, katalógus-sorokat és megkötéseket ad hozzá. Ennek ellenére mindig ments előtte.

## 1. Mentés

```bash
./nemesis.sh prod backup                 # vagy kézzel:
pg_dump -Fc -d "$DATABASE_URL" -f backups/prod/pre_core3_$(date +%Y%m%d_%H%M%S).dump
pg_restore --list backups/prod/pre_core3_*.dump | head      # a mentés olvasható-e
```

## 2. Új kód telepítése

```bash
git pull            # vagy a ZIP kicsomagolása a régi mappa helyére (a .env.* fájlokat tartsd meg!)
./nemesis.sh prod build
```

## 3. Környezeti változók (`.env.prod`)

Add hozzá (lásd `.env.prod.example`):

```
BRIDGE_MOCK=off
BRIDGE_LIVE=off
GAME_TIME_SCALE=4
GAME_TIME_EPOCH=2026-11-01T00:00:00Z
SCHEDULER=on
SCHEDULER_INTERVAL_MS=15000
ADMIN_REQUIRE_2FA=true
```

Az éles indítás ellenőrzése (`assertProductionConfig`) a szerver indulását megtagadja, ha a JWT-titok rövid vagy példa-érték, ha az adatbázis-jelszó a példa-jelszó, ha `COOKIE_SECURE` vagy a rate limit ki van kapcsolva, ha nincs admin 2FA, ha nincs valódi SMTP, ha a `WEB_ORIGIN` localhost, vagy ha `BRIDGE_MOCK=on`.

## 4. Migrációk

```bash
./nemesis.sh prod migrate               # a konténerben: node dist/db/migrate-cli.js
```

Lefutó új fájlok:

| Fájl | Tartalom |
|---|---|
| `0005_economy.sql` | vállalkozások, telephelyek, engedélyek, üzletrész-ajánlatok, készlet és készletnapló, receptek, gyártás, nyersanyagforrások, szállítmányok, boltok, árak, nyugták, ügyletnapló, munkakörök, álláshirdetések, jelentkezések, munkaszerződések, műszakok, bérszámfejtés, bank, hiteltermékek, hitelek, részletek, bankkártyák, költségvetés, állami beszerzések, ütemezett események, bridge-kliensek és -események, statisztikai pillanatképek; új főkönyvi tételtípusok, letéti számla, `users.is_test`, 19 új nyersanyag / termék, Nemesis Nemzeti Bank |
| `0006_economy_guards.sql` | append-only triggerek (ügyletnapló, bridge-események, bérjegyzékek törlése), azonosító-változtathatatlanság (szállítmány, hitel, munkaszerződés) |

A migrációs futtató ellenőrzőösszeggel dolgozik: egy már lefutott fájl módosítását megtagadja.

## 5. Ellenőrzés

```bash
curl -s https://<domain>/api/health                       # "version":"3.0.0"
# Owner felület → Gazdaság → Főkönyv-ellenőrzés  (vagy GET /api/admin/economy/verify)
# Owner felület → Élő gazdaság → Világidő: az ütemező eseményei DONE állapotba kerülnek
```

Első induláskor az ütemező létrehozza a havi eseményeket: **a folyó hónapra az ingatlan- és gépjárműadót, valamint a telephely-bérleti díjat azonnal beszedi** (ez eddig kézi „Adóbeszedés” volt). Egy időszakra csak egyszer terhel; ha a kézi adóbeszedés erre a hónapra már lefutott, az ütemező nem terhel újra (azonos idempotencia-kulcs). Ha ezt a hónapot ki szeretnéd hagyni, az első indítás előtt `SCHEDULER=off`, majd az Owner felületen döntsd el.

## 6. Bank feltöltése

A Nemesis Nemzeti Bank tartaléka 0-ról indul, a minimális tartalék 10 000 000 NFt – tőke nélkül nem tud hitelezni. Owner felület → Élő gazdaság → Bankok mérlege → **Tőkeemelés** (Államkincstár → bank, indoklással).

## Visszaállítás

```bash
# az API leállítása után
pg_restore --clean --if-exists -d "$DATABASE_URL" backups/prod/pre_core3_….dump
# és a 2.0-s kód visszatelepítése
```
