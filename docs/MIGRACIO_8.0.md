# Migrációs útmutató – 7.1.0-dev → 8.0.0-dev (CORE 7.2 javítások + LAW ENFORCEMENT)

> Csak fejlesztői vagy teszt környezetben. A 8.0 **nem élesíthető** (lásd [`ISMERT_HIBAK_8.0.md`](ISMERT_HIBAK_8.0.md), A-pontok).
> A 7.1 a `core-7.1-dev` ágon változatlan.

## 1. Mentés

```bash
./nemesis.sh dev backup            # vagy: pg_dump -Fc "$DATABASE_URL" > nemesis-pre-8.0.dump
```

## 2. Kód és függőségek

```bash
git fetch && git checkout core-8.0-dev
cd apps/api && npm ci && npm run build
cd ../web/src && python3 build.py && mv index.html ../index.html   # app.js + life.js + uw.js + prison.js + police.js (új)
```

Új npm-függőség nincs.

## 3. Adatbázis-migrációk

A migrációk induláskor automatikusan lefutnak, vagy kézzel: `npm run migrate`.

| Fájl | Tartalom | Visszafordíthatóság |
|---|---|---|
| `0023_core72_perf.sql` | Indexek: `phone_thread_members (number, thread_id) WHERE left_at IS NULL` és `chat_channels (owner_type, owner_ref)` | additív |
| `0024_core72_perf2.sql` | `messages_unread_cover_idx` (olvasatlan-számláló fedő index) | additív |
| `0025_core72.sql` | `laundering_jobs.minigame_status` / `minigame_type`; interakciók: `PENZUGYI_MINIJATEK`, `BUNOZES_FIZIKAI` (adapterOnly) | additív |
| `0026_core80.sql` | A rendőrségi séma: szervezet, képzés, előléptetés, értékelés, fegyelmi, eszközök, járőr- és diszpécserbővítés, rádiócsatorna-mezők, közlekedés, intézkedés, lefoglalás, kihallgatás, nyomozás, fiktív bio-azonosítók, bizonyíték-audit (hash-lánc és triggerek), kamerák, különleges művelet, belső ellenőrzés; ID-szekvenciák. Kiterjesztett CHECK-ek: `dispatch_units.status`, `dispatch_calls.source`, `item_events.kind`. **Új tiltás:** a 4.0 `evidence` és a 7.1 `crime_evidence` sora többé nem törölhető (trigger). | additív; a törlési tiltás szándékos viselkedésváltozás |
| `0027_core80_seed.sql` | Jogok a RENDORSEG rangjainak; új rangok: ZASZLOS, ORNAGY, EZREDES; 10 egység, 7 képzés, előléptetési feltételek, 16 eszköz (`NMS-RND-…`), 7 riasztási szabály, 11 `police.*` SDK-modul | additív |
| `0028_core80_fine_key.sql` | `fines.idempotency_key` + részleges egyedi index | additív |

**Ellenőrzés:**
- A migrációk checksummal védettek.
- Ellenőrizve friss adatbázison (`nemesis_mig`, 0001–0028) és a meglévő fejlesztői adatbázison (`nemesis_dev`), valamint a `nemesis_fresh` adatbázison.

**Fejlesztői megjegyzés (`nemesis_dev`):**
- A `0026` egy korai változata (`duty_session_id bigint`) a fejlesztés közben lefutott a fejlesztői adatbázison.
- Egy javított változat (`uuid`) került a fájlba, a fejlesztői adatbázist pedig kézi `ALTER` és checksum-frissítés igazította hozzá.
- Más adatbázist ez nem érint, mert a `0026` sehol máshol nem futott a javítás előtt.

## 4. Változások a meglévő funkciókban

1. **Szolgálathoz kötött rendőrségi jogok:**
   - A `police.*` és `dispatch.*` IC-jogok rendőrségi tagságnál csak szolgálatban érvényesek (`police_offduty_access = 0`), és fegyelmi felfüggesztéskor megszűnnek.
   - A 4.0 MDT-t használó kliensek szolgálaton kívül `NOT_ON_DUTY` választ kapnak. A 4.0 tesztek (31/31) ezt már így várják.
2. **Nyomok:** a 7.1 ujjlenyomat- és DNS-nyom személyre utaló ténye a fiktív bio-azonosító, nem a karakterazonosító. A meglévő, már begyűjtött nyomok értékei nem változnak.
3. **Bűnözési riasztás:** a `police_alert_rules` szabályozza (kategória vagy `*`). Kikapcsolt szabálynál nincs diszpécseresemény (`POLICE_ALERT_SUPPRESSED` naplóbejegyzés).
4. **Karakterenkénti illegális keret (7.2):**
   - Alapból automatikus: `crime_char_cap_auto = 1`, a referencia nettó bér 150%-a.
   - A korábbi kézi értékekhez `crime_char_cap_auto = 0` beállítással lehet visszatérni.
5. **Feketepiaci vétel:** a könyvelés a készletsor zárolása előtt történik. Fedezethiánynál a készlet nem változik, ahogy eddig sem.
6. **4.0 diszpécsertábla:** élesben az egységpozíció csak `GAME_BRIDGE` forrásból jelenik meg; a feloszlatott 8.0 járőregységek nem látszanak.

## 5. Ellenőrzés a migráció után

```bash
curl -s localhost:3000/api/health          # version: 8.0.0-dev
cd apps/api && npx jest --runInBand --forceExit       # 249 teszt
cd scripts/acceptance-8.0 && sh reset.sh && node accept.js   # csak dev adatbázison
```

## 6. Visszaállás

Visszaállás a mentésből (`pg_restore`) és a `core-7.1-dev` ágra. A 0023–0028 migrációk lefelé irányuló változata nincs megírva, mert additívak. A 7.1-es kód a többletoszlopokkal és -táblákkal is fut, kivéve a bizonyítéktörlési tiltást: a 7.1-es kódban nincs olyan útvonal, amely bizonyítékot törölne.
