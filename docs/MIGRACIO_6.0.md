# Migrációs útmutató – 5.0.0-dev → 6.0.0-dev

> Csak fejlesztői / teszt környezetben. A 6.0 **nem élesíthető** (Docker-teszt és hangteszt nyitott).
> Az 5.0 a `core-5.0-dev` ágon változatlanul megmaradt; a 6.0 a `core-6.0-dev` ágon van.

## 1. Mentés

```bash
./nemesis.sh dev backup            # vagy: pg_dump -Fc "$DATABASE_URL" > nemesis-pre-6.0.dump
```
A feltöltések kötetét (`uploads`) is mentsd – a 0012 karanténkönyvtárat vezet be.

## 2. Kód és függőségek

```bash
git fetch && git checkout core-6.0-dev
cd apps/api && npm ci && npm run build
cd ../web/src && python3 build.py && mv index.html ../index.html   # a webes felület (app.js + life.js)
```
Új npm-függőség: `web-push` (5.1).

## 3. Adatbázis-migrációk (automatikusan futnak induláskor, vagy `npm run migrate`)

| Fájl | Tartalom | Visszafordíthatóság |
|---|---|---|
| `0012_core51.sql` | `files`: `scan_status` (alap `PENDING`), `scan_engine`, `scan_signature`, `scan_attempts`, `scanned_at`, `quarantined`; új táblák `push_subscriptions`, `push_deliveries` | additív |
| `0013_life.sql` | 50 új tábla (LIFE); kiterjesztett CHECK-ek: `containers.kind` + `FURNITURE`, `item_events.kind` + 10 új fajta, `character_licenses.type` + 8 új engedély, tulajdonváltás + `INHERITANCE`/`CO_OWNERSHIP`; `properties.condition_pct`; `life_next_id()` | additív (a CHECK-bővítés nem érint meglévő sort) |
| `0014_life_seed.sql` | katalógusadatok: 23 SDK-modul (13 aktív, 10 tervezett), új tárgyak (élelmiszer, ital, alapanyag, gyógyszer, bútor, ruha, egyenruha, telefon, SIM, töltő), fogyaszthatók, receptek, bútor- és ruhadefiníciók, telefonmodellek, 15 képesség, 9 képzés + 45 kérdés, 2 új okmánytípus, munkaköri képesítési követelmények, 17 interakció, 25 eszközkatalógus-elem | adat |
| `0015_doc_subject.sql` | `documents.subject_ref`; a `documents_one_valid` egyediség kiegészül a tárgyhivatkozással (több különböző szakmai bizonyítvány egy karakternél) | index-csere |

**Meglévő fájlok (0012):** a korábban feltöltött fájlok `PENDING` állapotba kerülnek, és élesben csak sikeres ellenőrzés után lesznek
újra kiszolgálva. Indulás után a háttér-újraellenőrzés (30 mp-enként) végigmegy rajtuk – amíg a ClamAV nem fut, **nem érhetők el**.
Fejlesztői módban (`AV_MODE=off`) `SKIPPED`-ként kiszolgálhatók.

**Meglévő karakterek:** az életállapot-sor az első lekérdezéskor jön létre alapértékekkel (100/80/80…); visszamenőleges romlás nincs.

**Meglévő tárgyak:** a régi `KENYER`, `LANGOS`, `VIZ`, `KAVE`, `GYOGYSZER`, `KOTSZER`, `ELSOSEGELY` fogyasztható lett; a régi `TELEFON`
(„Okostelefon”) telefonként működik (SIM-et kell venni hozzá); `POLO`, `KABAT`, `NAPSZEMUVEG` ruhaként viselhető.

**Állásportál:** az autószerelő, építőipari, raktáros, mentős, orvos és rendőr munkakörhöz képesítés kell (`edu_requirements_enabled=1`).
A meglévő munkaszerződéseket ez **nem** bontja fel – csak új jelentkezésnél ellenőrzött. Ha a szerveren nincs még képzett karakter,
a tulajdonos átmenetileg kikapcsolhatja (Gazdasági szabályozás → Életvitel – oktatás).

## 4. Új / módosult környezeti változók

| Változó | Alap | Megjegyzés |
|---|---|---|
| `AV_MODE` | prod: `clamav` (kötelező), egyébként `off` | `clamav` / `off` |
| `CLAMAV_HOST`, `CLAMAV_PORT`, `CLAMAV_TIMEOUT_MS` | `127.0.0.1`, `3310`, `30000` | Docker Compose-ban `CLAMAV_HOST=clamav` |
| `AV_MAX_ATTEMPTS` | 6 | utána `FAILED` |
| (karanténkönyvtár) | `<UPLOAD_DIR>/quarantine` | nem állítható külön; az `uploads` köteten belül van |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | – | mindhárom vagy egyik sem; generálás: `npx web-push generate-vapid-keys` |
| `NEMESIS_ROLE` | `all` | `all` / `api` / `ws` |
| `WS_WORKERS`, `WS_PORT`, `WS_NICE`, `WS_DB_POOL` | `0`, `3001`, `10`, `8` | külön, alacsonyabb prioritású WS-workerek |
| `WS_UPSTREAM` (Caddy) | `api:3000` | `/api/ws` célja |

## 5. Új beállítások (Owner → Gazdasági szabályozás, „Életvitel – …” csoportok)

Szükségletek ütemei, kijelentkezett karakter védelme (alap: **be**), szükségletek életerő-alsó határa (25), gyógyulás, véralkohol-lebomlás,
kórházi idő és díj, romlott étel, XP-szorzók és -plafon, ismétlési csökkentés, képzési követelmények, díjszorzó, közüzemi számlázás
(alap: **ki**) és díjak, bútorjavítás, SIM-díjak, **telefonos hanghívás (alap: ki – csak tesztelt hangszolgáltatással kapcsolható be)**,
SMS-korlát, értékelési korlátok, válási várakozás. Minden módosítás indoklással, előzménynaplóval.

## 6. Ellenőrzés frissítés után

```bash
curl -s localhost:3000/api/health             # "version":"6.0.0-dev"
cd apps/api && npx jest --runInBand           # 168 teszt (130 korábbi + 11 CORE 5.1 + 27 LIFE)
# Owner → Adminisztráció → Életvitel (LIFE) → Modulok: 13 aktív, 10 tervezett
# Owner → Gazdaság → Főkönyv-ellenőrzés: ok
```

## 7. Visszaállás 5.0-ra

A 0012–0015 additív; az 5.0 kódja a bővített sémán is fut. Teljes visszaálláshoz a 1. pont mentését állítsd vissza
(`pg_restore --clean`), majd `git checkout core-5.0-dev`. **Figyelem:** a 6.0 alatt keletkezett LIFE-adatok (telefonok, bizonyítványok,
kapcsolatok, bútorok) mentés-visszaállítással elvesznek; főkönyvi tételt visszamenőleg törölni nem szabad.
