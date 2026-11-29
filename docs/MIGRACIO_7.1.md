# Migrációs útmutató – 7.0.0-dev → 7.1.0-dev (UNDERWORLD befejezés és validálás)

> Csak fejlesztői / teszt környezetben. A 7.1 **nem élesíthető** (Docker-teszt, LiveKit, hiteles GTA VI adapter, ClamAV-adatbázis,
> push-szolgáltatók, böngészőkompatibilitás, külső audit és célgépes terhelés nyitott). A 7.0 a `core-7.0-dev` ágon változatlan.

## 1. Mentés

```bash
./nemesis.sh dev backup            # vagy: pg_dump -Fc "$DATABASE_URL" > nemesis-pre-7.1.dump
```

## 2. Kód és függőségek

```bash
git fetch && git checkout core-7.1-dev
cd apps/api && npm ci && npm run build
cd ../web/src && python3 build.py && mv index.html ../index.html   # app.js + life.js + uw.js + prison.js (új)
```
Új npm-függőség nincs.

## 3. Adatbázis-migrációk (induláskor automatikusan, vagy `npm run migrate`)

| Fájl | Tartalom | Visszafordíthatóság |
|---|---|---|
| `0021_core71.sql` | Kiterjesztett CHECK-ek (jogcím: `PRISON_WAGE`, `PRISON_COMMISSARY`; tároló: `PRISON_PROPERTY`; tárgyesemény: `PRISON_STORE`, `PRISON_RETURN`, `PRISON_SHOP`; interakciótípus: `BORTON`). `inmates` új oszlopai (munkakör, magaviselet, kiváltság-felfüggesztés, jóváírás-bontás, fegyelmi perc, megőrzési tároló, feltételes szabadság vége / visszavonás) és `PAROLE_REVOKED` állapot. Új táblák: `prison_jobs`, `prison_routine`, `prison_activity_log`, `prison_time_events`, `prison_discipline`, `prison_shop_items`, `prison_programs`, `prison_program_enrollments`, `prison_lawyer_messages`, `reintegration_programs`, `uw_emissions` (append-only, törlést trigger tiltja), `uw_emission_days`, `economy_daily_snapshots`. `prison_visits`: `MISSED` állapot, `conducted_at`. `criminal_records`: `expunged_at`, `expunge_reason`. `sdk_modules.meta` (jsonb). | additív; a CHECK-bővítés visszafelé is kompatibilis |
| `0022_core71_seed.sql` | Új SDK-modulok: `crime.organizations`, `crime.burglary`, `prison.life` (aktív). **Adatáthelyezés:** a `BURGLARY` kategóriájú bűncselekmény-típusok a `crime.burglary`, a `KAPCSOLATTARTAS` a `crime.organizations` modulhoz kerül. 5 börtön-interakció, 5 munkakör, 8 napirendi sáv, 7 bolti áru, 4 program. | additív + modulhozzárendelés módosítása |

A migrációk checksummal védettek. Ellenőrizve friss adatbázison (`nemesis_mig`, 0001–0022) és a meglévő fejlesztői adatbázison (`nemesis_dev`, 0021–0022).

## 4. Fontos változások a meglévő funkciókban

* **Kibocsátási keret (viselkedésváltozás):** a 7.0-ban csak a bűnügyi kifizetés számított a napi keretbe. A 7.1-ben a feketepiaci
  felvásárlás és a területi jutalom is – ha a keret elfogyott, a felvásárlás `MARKET_CLOSED` hibát ad (a tárgy a játékosnál marad).
  Új karakterenkénti napi/heti keret is van (alapértelmezés: 400 000 / 1 800 000 NFt).
* **Új alapértelmezett védelmek:** kezdővédelem 24 óra (új karakter nem bűnözhet), áldozatvédelem 72 óra, rendőri létszám szerinti
  szorzó (0 rendőrnél 60%), ismétlési csökkenés (−20% / ismétlés, legalább 30%), ismétléskor hosszabb várakozás. Mind a Gazdasági
  szabályozás „Alvilág – egyensúly” csoportjában állítható; aki a 7.0 viselkedését akarja, a megfelelő értékeket 0-ra / 100-ra állíthatja.
* **Modulok:** a 7.0 `crime.groups` modulja kettévált (`crime.groups` = bandák, `crime.organizations` = szervezetek); a betörés saját modult
  kapott. Ha valaki kikapcsolta a `crime.groups`-ot, előbb a ráépülő modulokat kell kikapcsolni (a rendszer jelzi: `HAS_DEPENDENTS`).
* **Börtön (4.0):** a szabadulás feltétele `letöltött + munka + jó magaviselet + program ≥ büntetés + fegyelmi`. Jó magaviselet
  alapból 10%; aki a 4.0 viselkedését akarja: `prison_good_conduct_pct = 0`. A befogadáskor a karakter tárgyai megőrzésbe, a tiltott
  (feketepiaci) tárgyak a bizonyítéktárba kerülnek; szabaduláskor a megőrzöttek visszajárnak. A korábban (7.0 alatt) befogadott
  fogvatartottaknak nincs megőrzési tárolójuk – náluk a szabaduláskor nincs mit visszaadni (a tárgyaik végig náluk voltak).
* **Napirend:** alapból kikényszerített (`prison_routine_enforced = 1`), Budapest szerinti órával. Ha a szerver közössége más
  idősávokban játszik, a tulajdonosi felületen a sávok módosíthatók.
* **Bűnügyi nyilvántartás:** a mentesített bejegyzés a 4.0 „tiszta előélet” ellenőrzésénél nem számít.

## 5. Tesztváltozások (tájékoztatás)

1. A 6.0-s „tervezett modul” teszt már a 7.0-ban `game.crime` → `game.fuel` váltást kapott; a 7.1 emellett **általános regressziós
   szabályt** is ellenőriz egy szintetikus `test.planned71` modullal, ami nem függ egyetlen későbbi modultól sem.
2. A 7.0-s `underworld.e2e.spec.ts` a 7.1-es új alapértelmezett védelmeket (kezdővédelem, áldozatvédelem, rendőri szorzó, ismétlési csökkenés)
   a saját tesztkörnyezetében kikapcsolja, mert a 7.0-s elvárt értékek (pl. a pontos jutalomtartomány) ezek nélkül érvényesek; a védelmeket
   a `core71.e2e.spec.ts` külön teszteli. A modul-teszt az eredeti 12 azonosítót és a `^7.` verziót ellenőrzi.

## 6. Ellenőrzés a migráció után

```bash
curl -s localhost:3000/api/health            # "version":"7.1.0-dev"
npm run test                                  # 210 teszt
cd ../../scripts/acceptance-7.1 && sh reset.sh && node accept.js    # csak dev adatbázison!
```
Tulajdonosként: Adminisztráció → Alvilág → Gazdasági egyensúly → „Fedezetlen kibocsátás” = 0, és Gazdaság → Főkönyv-ellenőrzés.

## 7. Visszaállítás

A 0021–0022 additív (a modul-hozzárendelés kivételével). Visszaállítás: a mentés visszatöltése és a `core-7.0-dev` ág kódja.
