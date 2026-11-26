# Frissítés 4.0 → 5.0 (migrációs útmutató – fejlesztői kiadás)

> **Az 5.0.0-dev nem élesíthető.** Ez az útmutató fejlesztői és teszt-környezet frissítéséhez, illetve a későbbi éles frissítés
> előkészítéséhez készült. Élesítés előtt kötelező: helyi Docker-teszt, valódi LiveKit-tel végzett hangteszt, és az
> [`ISMERT_HIBAK_5.0.md`](ISMERT_HIBAK_5.0.md) „A” pontjainak lezárása.

Az 5.0 **nem töröl adatot és funkciót**. Két új migrációt hoz:

| Migráció | Tartalom |
|---|---|
| `0010_core41.sql` | `documents.sig_kid` (alap: `legacy-v1`) és `sig_version` (alap: 1); a megváltoztathatatlansági trigger ezekre is kiterjed; `fines.status` új értéke `OVERDUE`, új oszlopok `late_fee`, `overdue_at`, `collected_automatically`; új tábla `fine_overdue_runs`; új beállítások (mindegyik kikapcsolt / óvatos alapértékkel) |
| `0011_connect.sql` | a NEMESIS Connect összes táblája (lásd [`CORE5.md`](CORE5.md) 2. pont), alap kategóriák, csatornák, hangszobák, közösségi rangok, jelvények; az `interviews` tábla új, opcionális oszlopai (`slot_id`, `voice_room_id`, `waiting_since`, `scores`); új Connect-beállítások |

A meglévő táblák oszlopai közül egyik sem törlődik és egyik sem változik típusban; az új oszlopok mind alapértékkel vagy NULL-ozhatóan jönnek.

## 1. Mentés

```bash
./nemesis.sh dev backup            # élesben: ./nemesis.sh prod backup
```

A fejlesztés során a dev adatbázisról teljes mentés készült (`pg_dump`) a 0011 futtatása előtt; a migráció a meglévő adatokon hibátlanul
lefutott. A 0010 → 4.0-s okmányok kompatibilitását automatikus migrációs teszt igazolja (`core41.e2e` 1. teszt: 0009-ig migrál,
4.0-s aláírással okmányt hoz létre, majd 0010+ után ellenőrzi).

## 2. Kód

```bash
git fetch
git checkout core-5.0-dev          # a 3.1 (master / v3.1.0) és a 4.0 (core-4.0-dev) változatlan
cd apps/api && npm ci && npm run build
```

Új függőségek: `ws@8`, `livekit-server-sdk@2` (API), `livekit-client` 2.25.0 (a webes felületbe szállítva: `apps/web/vendor/`).

## 3. Környezeti változók

Lásd `.env.prod.example` „CORE ENGINE 4.1” és „CORE ENGINE 5.0” szakasz.

**Okmány-kulcsgyűrű (4.1)** – ajánlott, nem kötelező:

```
DOCUMENT_SIGNING_KEYS=k2026a=<legalább 32 karakteres véletlen titok>
DOCUMENT_SIGNING_ACTIVE_KID=k2026a
```

- Ha nincs megadva, az új okmányok a korábbi módon (`legacy-v1`, 1-es verzió) készülnek – a 4.0 viselkedése változatlan.
- A `DOCUMENT_SIGNING_SECRET`-et **ne töröld és ne cseréld**: ezzel ellenőrizhetők tovább a 4.0-ban kiállított okmányok.
- Kulcscsere: adj hozzá új bejegyzést (`k2026a=…;k2027a=…`), állítsd át az aktív kid-et. A régi kulcsot csak akkor vedd ki, ha már
  nincs vele aláírt okmány – különben azok „nem ellenőrizhető” (nem „hamis”) állapotot mutatnak.

**Connect:**

```
UPLOAD_DIR=/data/uploads               # Docker Compose-ban már be van állítva
# hang – csak ha kell (mindhármat vagy egyiket sem):
COMPOSE_PROFILES=voice
LIVEKIT_URL=wss://<domain>
LIVEKIT_INTERNAL_URL=http://livekit:7880
LIVEKIT_API_KEY=<kulcsnév>
LIVEKIT_API_SECRET=<legalább 32 karakteres titok>
```

Hang nélkül minden más Connect-funkció működik; a hangszobák „nincs beállítva” állapotot mutatnak.

## 4. Migráció

```bash
./nemesis.sh dev up                # a migrációk induláskor automatikusan lefutnak
# vagy kézzel:
cd apps/api && DATABASE_URL=… node dist/db/migrate-cli.js
```

Várt kimenet: `→ migráció: 0010_core41.sql`, `→ migráció: 0011_connect.sql`, `Migrációk kész.`

## 5. Infrastruktúra

- `docker-compose.yml`: új `uploads` kötet az API-hoz; új `livekit` szolgáltatás a `voice` profilban.
- `infra/livekit/livekit.yaml`: SFU-beállítás (média: UDP 50000–50200, TURN: UDP 3478, ICE/TCP: 7881; felvétel nincs).
- `infra/caddy/Caddyfile`: `/rtc*` → `livekit:7880`; `Permissions-Policy` engedi a kamerát, mikrofont és képernyőmegosztást a saját originre.
- Tűzfal: lásd [`INFRASTRUKTURA_5.0.md`](INFRASTRUKTURA_5.0.md) 2. pont.

## 6. Frissítés utáni ellenőrzés

1. `GET /api/health` → `version: 5.0.0-dev`, `db: ok`, `redis: ok`.
2. Bejelentkezés után a menüben megjelenik a **NEMESIS Connect**, **Hangszobák**, **Közösség**, **Támogatás**; a Connect fejlécében
   zöld pont jelzi az élő WebSocket-kapcsolatot.
3. Owner → Admin → **Connect** fül: szolgáltatás-állapot (adatbázis, Redis, feltöltési könyvtár írható, LiveKit beállítva / nincs).
4. Automatikus tesztek: `cd apps/api && npx jest --runInBand` → 130/130.
5. Böngészős elfogadás: [`../scripts/acceptance-5.0/`](../scripts/acceptance-5.0/) (csak dev adatbázison – a `reset.sh` teszt-adatokat módosít).

## 7. Visszalépés

```bash
git checkout core-4.0-dev          # vagy v3.1.0
./nemesis.sh dev restore backups/dev/<a frissítés előtti mentés>.dump
```

Azt, hogy a 4.0 kód hibátlanul fut-e a 0010/0011 utáni adatbázison, **nem teszteltük** – visszalépéshez a frissítés előtti
mentés visszaállítása a helyes út. Ismert eltérés: a 0010 után létrejövő `OVERDUE` állapotú bírságokat a 4.0 kód nem ismeri.
