# Infrastruktúra és szerverkövetelmények – CORE ENGINE 6.0-dev (frissítés)

> Az [`INFRASTRUKTURA_5.0.md`](INFRASTRUKTURA_5.0.md) tartalma (portok, LiveKit, TURN, hangterhelés-mérés, mentés) érvényes; itt a
> 6.0 változásai. A konfiguráció **Dockerrel nem futott** ebben a környezetben – élesítés előtt a helyi Docker-teszt kötelező.

## 1. Szolgáltatások (változás)

| Szolgáltatás | Kép | Feladat | Kötelező |
|---|---|---|---|
| `postgres`, `redis`, `api`, `web`, `backup` | változatlan | | igen |
| **`clamav`** (új) | `clamav/clamav:1.4` | `clamd` – a feltöltések vírusellenőrzése (TCP 3310, csak belső hálózat) | **élesben igen** – nélküle az API nem indul (`AV_MODE=clamav`) |
| `livekit` | változatlan (`voice` profil) | hang / videó; a telefonos hanghívás is erre épülne | csak hanghoz (nem tesztelt) |

**`clamav` megjegyzések:** az első indításkor a `freshclam` letölti a vírusadatbázist (~300 MB, a `clamdb` kötetre) – ez percekig tart,
közben a feltöltések karanténban várnak (nem vesznek el). Memóriaigény: **1,5–2 GB RAM** (a betöltött adatbázis miatt); erre a
méretezésnél külön számolni kell. Kifelé csak a `database.clamav.net` tükrök felé kell kimenő HTTPS.

## 2. Környezeti változók (új, 6.0)

| Változó | Alap | Megjegyzés |
|---|---|---|
| `AV_MODE` | prod: `clamav` | `off` csak fejlesztésben |
| `CLAMAV_HOST` / `CLAMAV_PORT` / `CLAMAV_TIMEOUT_MS` | `127.0.0.1` / `3310` / `30000` | Compose-ban `clamav` |
| `AV_MAX_ATTEMPTS` | `6` | ennyi sikertelen ellenőrzés után `FAILED` |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | – | web push; mind a három vagy egyik sem; a `SUBJECT` `mailto:` vagy `https://` |
| `NEMESIS_ROLE` | `all` | `api` (REST, WS nélkül) / `ws` (csak WS) |
| `WS_WORKERS` / `WS_PORT` / `WS_NICE` / `WS_DB_POOL` | `0` / `3001` / `10` / `8` | külön, alacsonyabb prioritású WS-workerek |
| `WS_UPSTREAM` (Caddy) | `api:3000` | ha `WS_WORKERS>0`: `api:3001` |

Az okmány-aláírókulcsok (`DOCUMENT_SIGNING_KEYS`, `DOCUMENT_SIGNING_ACTIVE_KID`) a CORE 6.0 szakmai bizonyítványait és házassági
kivonatait is aláírják. **Kulcscsere**: új `kid=titok` bejegyzés hozzáadása, az aktív kid átállítása, újraindítás; a régi kulcsot ne
töröld, amíg vele aláírt érvényes okmány van (az Owner „Állam” fül kulcspanelje mutatja az okmányszámot kulcsonként).

## 3. Közösségi és gazdasági erőforrások szétválasztása (megvalósítva, alapból kikapcsolva)

Az 5.0 INFRASTRUKTURA 5. pontjában javasolt szétválasztás elkészült:

```
Caddy ── /api/*  ─────────► api:3000  (NEMESIS_ROLE=all|api, API_WORKERS db REST-worker, normál prioritás)
      └─ /api/ws ─────────► api:3001  (WS_WORKERS db WS-worker, nice +10, saját kis DB-kapcsolatkeret, ütemező nélkül)
                              ▲ Redis pub/sub: az események a REST-workerektől a WS-workerekhez
```

- Egy konténeren belül: `WS_WORKERS=1..n` + `WS_UPSTREAM=api:3001`.
- Külön konténerben / gépen: egy második `api` példány `NEMESIS_ROLE=ws`-sel; a fő példány `NEMESIS_ROLE=api`.
- A PostgreSQL kapcsolatkeretet a fő folyamat osztja szét (`poolBudget`), hogy a WS-workerek ne vegyék el a gazdaság kapcsolatait.
- **Mérés:** a 6.0 vegyes terheléses tesztje alapbeállítással (`WS_WORKERS=0`) futott; a szétválasztás hatásának mérése nyitott (2 magon
  nem értelmezhető – nagyobb gépen mérendő).

## 4. Méretezés (javaslat – a 6.0 mérésből, nem garancia)

A 6.0 vegyes mérés (300 felhasználó, 280 kérés/s, 2 vCPU, a terhelő ugyanazon a gépen): 0 hiba, de a gép 98 %-on; az API 0,54 magot,
a PostgreSQL 1,24 magot használt; memória (PSS) API 578 MB, PostgreSQL 638 MB. **A szűk keresztmetszet a főkönyvi írások sorosítása
és a PostgreSQL**, nem az API-CPU (lásd ISMERT_HIBAK_6.0 A3).

| Profil | Közösség | Ajánlott gép |
|---|---|---|
| Fejlesztés / zárt teszt | ≤ 50 felhasználó, hang nélkül | 2 vCPU, 6 GB RAM (ClamAV-val) |
| Indulás | 300 egyidejű felhasználó, LIFE aktív, kevés hang | API + Redis + ClamAV: 4 vCPU, 8 GB; **PostgreSQL külön** (vagy ugyanott) 2–4 vCPU, 4–8 GB, gyors SSD; LiveKit külön 2 vCPU |
| Bővített | 300+ felhasználó, nagy hangszobák, videó | API: 4–8 vCPU, 8 GB; PostgreSQL: 4–8 vCPU, 16 GB, NVMe; LiveKit külön gépen 4 vCPU, 8 GB, ≥ 300 Mbit/s |

PostgreSQL-hangolás a pénzmozgások gyorsításához (mérés nélküli javaslat): `synchronous_commit` **maradjon `on`** (főkönyv!);
gyors, alacsony késleltetésű tároló (a commit-idő közvetlenül a zártartás része); `shared_buffers` ≈ a RAM 25 %-a.

## 5. Tárhely (LIFE)

- Életállapot-napló (`vitals_events`), fogyasztási napló, XP-események, SMS: ~0,3–1 KB / esemény. 300 aktív játékosnál napi
  nagyságrendileg 100–500 ezer sor → havi néhány GB. Archiválási / ritkítási stratégia (pl. 90 napnál régebbi `vitals_events`
  összesítése) a CORE 7.0 előtt kidolgozandó – **jelenleg nincs automatikus ritkítás**.
- Feltöltések: a karanténkönyvtár az `uploads` köteten belül van – a mentés automatikusan tartalmazza.

## 6. Ütemezett feladatok

`SCHEDULER=on` egyetlen folyamatban (Redis-zárral védve) futtatja: `LIFE_TICK` (5 perc), `UTILITY_BILLING` (havi, alapból nem tervez),
ClamAV-újraellenőrzés (30 mp, Redis-zár), valamint a korábbi gazdasági / állami eseményeket.

## 7. Élesítés előtti infrastruktúra-teendők (6.0)

1. Helyi Docker-teszt a teljes stackkel, **`clamav` szolgáltatással** (első `freshclam` letöltés kivárása, EICAR-teszt, valódi minta).
2. VAPID-kulcsok generálása, push-teszt Chrome / Firefox / Safari (iOS 16.4+ telepített PWA) böngészővel.
3. Saját okmány-aláírókulcs beállítása (fejlesztői alapkulcs helyett).
4. LiveKit hangteszt (5.0 6. pont), majd – csak sikeres teszt után – a telefonos hanghívás próbája.
5. Vegyes terheléses teszt (`node dist/loadtest/life.js 300 120`) a célgépen, külön terhelő géppel, `WS_WORKERS=0` és `WS_WORKERS=2` mellett.
6. Mentés-visszaállítási próba (adatbázis + `uploads` + `clamdb` nem szükséges).
