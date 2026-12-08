# NEMESIS – Infrastruktúra-terv (CORE 12.1 / 13.0)

> **Minden hardverszám BECSLÉS**, amely a `TELJESITMENY_12.1.md` 2 magos fejlesztői gépen mért adataiból és általános tapasztalati arányokból származik. Érvényes méretezéshez **a célgépen kell mérni** (`scripts/bench/perf-12.1.sh`, valamint valódi FiveM-kliensekkel). A FiveM-szerver (FXServer) erőforrásigényét nem mértük.
> A rendszer **nem éles üzemre kész**: a kötelező telepítési feltételeket a 4. pont sorolja fel.

## 1. Összetevők

| Összetevő | Szerep | Megjegyzés |
|---|---|---|
| Caddy | TLS, HSTS, CSP, statikus web, `/api` továbbítás | `infra/caddy/Caddyfile` |
| NEMESIS API (Node 22, NestJS 11) | üzleti logika, főkönyv, WebSocket | `API_WORKERS` folyamat; `TRUST_PROXY` a valós proxyhoz igazítva |
| PostgreSQL 16 | egyetlen igazságforrás (főkönyv) | futás a legkisebb jogosultságú `nemesis_app` szereppel (`infra/postgres/app-role.sql`); migráció külön `MIGRATION_DATABASE_URL`-lel |
| Redis 7 | munkamenet-gyorsítótár, korlátok, nonce, pub/sub | jelszóval, csak belső hálón (jelenleg a compose-ban jelszó nélkül – ld. ismert hibák) |
| ClamAV (clamd) | feltöltések vírusellenőrzése | ~1,5–3 GB RAM a vírusadatbázissal |
| LiveKit (opcionális) | hang/videó a Connectben és – ellenőrzött hangszolgáltatásként – a telefonban | külön gépen javasolt; nincs beállítva → hanghívás „nem elérhető” |
| FXServer + `[nemesis]`, `[nemesis-ui]`, `[nemesis-world]` | játékszerver | a FiveM-licenckulcsot a tulajdonos adja meg; slotkorlát a Cfx.re feltételei szerint (48 fölött előfizetés kell – a hivatalos oldalon ellenőrizendő) |
| Mentés | `pg_dump` + WAL / pillanatkép | titkosítva, gépen kívül (jelenleg a helyi mentés titkosítatlan – ismert hiba) |

## 2. Három kiépítési szint (becslés)

### A) Privát fejlesztői szerver (1–10 tesztelő)
* **1 gép:** 4 vCPU, 16 GB RAM, 100 GB NVMe. Minden összetevő Docker Compose-szal (`infra/`), FXServer ugyanitt.
* `API_WORKERS=1`, `DB_POOL_MAX=20`. Fejlesztői kezdőtőke csak itt; az adatbázis nem kerülhet élesbe.
* Mentés: napi `pg_dump` másik gépre.

### B) Zárt béta – 50–100 játékos
* **Játékszerver:** 4 vCPU magas órajellel (≥ 4 GHz), 8–16 GB RAM, NVMe – csak FXServer.
* **Alkalmazásgép:** 4 vCPU, 8–16 GB RAM – Caddy, API (`API_WORKERS=2`), Redis, ClamAV.
* **Adatbázisgép:** 4 vCPU, 16 GB RAM, NVMe RAID1 vagy menedzselt PostgreSQL; `shared_buffers` ≈ 4 GB.
* Indoklás: a mérésen 100 VU 2 magon ~35 % API- és ~30 % PG-CPU-t vett fel, p95 < 50 ms; a külön DB-gép és a 2 API-folyamat tartalékot ad az FXServer-eseményekre és a NUI-forgalomra (becslés: 100 játékos ≈ 30–60 kérés/s alapforgalom + csúcsok).
* LiveKit külön (2–4 vCPU) csak akkor, ha a hang engedélyezett.

### C) Tervezett élő üzem – 200–300 játékos
* **Játékszerver:** 8 vCPU magas órajellel, 16–32 GB RAM; OneSync; a slotszámhoz szükséges Cfx.re-feltételek a tulajdonos felelőssége.
* **Alkalmazásréteg:** 2 × (4–8 vCPU, 16 GB) vagy 1 × 8–16 vCPU, `API_WORKERS=4–6`, külön WebSocket-worker (`WS_WORKERS`) – a mérés szerint 300 VU-nál 2 mag telítődött, így legalább 3–4× CPU-tartalék javasolt.
* **Adatbázis:** 8 vCPU, 32 GB RAM, NVMe; streaming-replika (olvasási tartalék és gyors visszaállítás); PITR-mentés (WAL-archív) titkosítva, földrajzilag külön.
* **Redis:** 2 vCPU, 4 GB, jelszó + TLS vagy csak belső háló.
* **Megfigyelés:** API-latencia (p95/p99), `DB_BUSY` arány, PG-kapcsolatok, főkönyvi lánc-várakozás (`LEDGER_METRICS`), lemez-I/O, mentés sikeressége, riasztás.
* Elfogadási küszöb (javaslat): a célgépen 1,5× tervezett csúcsterhelésnél pénzügyi p95 < 500 ms, hiba < 0,1 %, főkönyv-ellenőrzés OK.

## 3. Kapacitás-kockázatok
* A **CPU** a szűk keresztmetszet (RAM nem). A PostgreSQL CPU-igénye 200 VU fölött meredeken nő.
* A főkönyvi lánczár szerializál: nagyon nagy pénzügyi csúcsnál a várakozás nő (300 VU-nál átlag ~70 ms) – a garanciák nem lazíthatók; skálázni CPU-val és gyorsabb lemezzel kell.
* 500 VU-nál a kapcsolatkészlet betelik (`503 DB_BUSY`) – ez helyes viselkedés (nincs hamis siker), de a kiszolgálás romlik.

## 4. Kötelező telepítési feltételek (élesítés előtt)
1. Docker-alapú teljes telepítés kipróbálása a célgépen (`DOCKER_HELYI_TESZT.md`).
2. LiveKit beállítása és ellenőrzése (ha hang lesz).
3. ClamAV éles vírusadatbázissal, a feltöltési útvonal próbája.
4. Push-értesítések (VAPID) beállítása és próbája.
5. Böngésző-kompatibilitás (Chrome, Firefox, Safari, Edge; mobil).
6. Terheléses mérés a célgépen (ld. 2. C elfogadási küszöb).
7. Valódi GTA V FiveM-kliens első teljes próbája (`FIVEM_ELFOGADASI_UTMUTATO_13.0.md`).
8. Független, külső biztonsági audit (`FUGGETLEN_AUDIT_CSOMAG_12.1/`).
9. Fejlesztői adatbázis, jelszavak és a 5 mrd NFt-os teszt-kibocsátás NEM kerülhet élesbe (`DEV_MONEY_IN_PRODUCTION` védelem + friss éles adatbázis).
