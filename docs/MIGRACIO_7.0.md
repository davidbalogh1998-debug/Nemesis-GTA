# Migrációs útmutató – 6.0.0-dev → 7.0.0-dev (CORE 6.1 + UNDERWORLD)

> Csak fejlesztői / teszt környezetben. A 7.0 **nem élesíthető** (Docker-teszt, LiveKit-hangteszt és hiteles játékadapter nyitott).
> A 6.0 a `core-6.0-dev` ágon változatlanul megmaradt; a 6.1 + 7.0 a `core-7.0-dev` ágon van.

## 1. Mentés

```bash
./nemesis.sh dev backup            # vagy: pg_dump -Fc "$DATABASE_URL" > nemesis-pre-7.0.dump
```

## 2. Kód és függőségek

```bash
git fetch && git checkout core-7.0-dev
cd apps/api && npm ci && npm run build
cd ../web/src && python3 build.py && mv index.html ../index.html   # app.js + life.js + uw.js
```
Új npm-függőség nincs.

## 3. Adatbázis-migrációk (induláskor automatikusan, vagy `npm run migrate`)

| Fájl | Tartalom | Visszafordíthatóság |
|---|---|---|
| `0016_core61_perf.sql` | `(id::text)` kifejezés-indexek 12 táblán, `ledger_accounts (owner_id, kind)` index, azonosító-szekvenciák (`life_seq_*`, a `life_counters` aktuális értékéről indítva), `life_next_id()` szekvenciás változata | additív; a `life_counters` tábla megmarad |
| `0017_phone_internal_ids.sql` | **Telefonszám-csere**: minden `+36 99 …` szám → belső, nem tárcsázható `NMS-ddd-dddd` azonosító (hívás, SMS, szál, névjegy, SIM-tárgy metaadat, `direct_key`); új CHECK. A régi és új szám 1:1 megfeleltetésű, a beszélgetések megmaradnak. | **adatmódosító** – visszaállítás csak mentésből |
| `0018_underworld.sql` | ~45 új tábla (csoportok, akciók, nyomok, piac, műhely, tisztázás, versenyek, területek, tapasztalat); kiterjesztett CHECK-ek: jogcímek (14 új), számla-tulajdonos/-fajta (CRIME_GROUP, RACE / DIRTY_CASH, GROUP_FUND), tárolók (CRIME_GROUP, LAB, EVIDENCE), tárgyesemények (9 új), chat-tulajdonos CRIME_GROUP, helyszíntípusok (TERRITORY, JEWELRY, CASINO) + `map_locations_territory_staff`, diszpécserforrás CRIME_ENGINE; `vehicles.holder_character_id` | additív |
| `0019_underworld_seed.sql` | 12 SDK-modul (`crime.*`, aktív), `game.crime` → ACTIVE, 14 fiktív tárgy, 3 interakció (BUNOZES_LEPES, HELYSZINELES, LABORVIZSGALAT) + interakciótípusok, 5 NPC-kapcsolat, 13 bűncselekmény-típus, 14 feketepiaci tétel, 3 műhelyciklus | adat |
| `0020_underworld_fixes.sql` | „egy helyszínen egy aktív esemény” egyedi index javítása (NULL célpontnál is ütközzön) | index-csere |

A migrációk checksummal védettek; alkalmazott fájlt nem szabad módosítani (a javítás ezért külön, 0020-as fájl).

## 4. Fontos változások a meglévő funkciókban

* **Telefonszámok (6.1):** a korábbi `+36 99 …` formátum egy valós magyar körzetszámmal ütközött. Új formátum: `NMS-123-4567`.
  A `+36…` bevitelt a rendszer elutasítja. Ha valahol (dokumentáció, makró, játékszerver) régi számot tároltatok, frissítsétek.
* **Főkönyv (6.1):** a különálló főkönyvi könyvelés egyetlen utasításként fut (a globális sorrendi zár rövidebb ideig van fogva);
  a hash-lánc és minden integritásvédelem változatlan. Lásd `CORE61_TELJESITMENY.md`.
* **Térképszerkesztő:** új helyszíntípus `TERRITORY` (mindig csak a stáb látja), `JEWELRY`, `CASINO`.
* **Game Bridge v1:** új eseménytípusok `CRIME_STEP`, `RACE_CHECKPOINT`, `RACE_FINISH` (a meglévő típusok változatlanok).
* **Jogosultságok:** új `crime.use` (minden játékos), `crime.manage` (SUPER_ADMIN), `crime.audit` (OWNER).
* **6.0 teszt:** egy 6.0-s teszt a `game.crime` modult használta „tervezett, nem bekapcsolható” példaként; mivel a 7.0 éppen ezt a modult
  valósítja meg, a teszt ugyanazt a szabályt most a még tervezett `game.fuel` modullal ellenőrzi (lásd TESZTJELENTES_7.0).

## 5. Ellenőrzés a migráció után

```bash
curl -s localhost:3000/api/health            # "version":"7.0.0-dev"
npm run test                                  # 188 teszt
cd ../../scripts/acceptance-7.0 && sh reset.sh && node accept.js    # csak dev adatbázison!
```
Tulajdonosként: Adminisztráció → Alvilág → Műveletek → „Alvilági ütem most”, és Gazdaság → Főkönyv-ellenőrzés.

## 6. Visszaállítás

A 0016 és 0018–0020 additív, a 0017 adatmódosító. Visszaállítás: a mentés visszatöltése és a `core-6.0-dev` ág kódja.
