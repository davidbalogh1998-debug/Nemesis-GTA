# Infrastruktúra és szerverkövetelmények – CORE ENGINE 5.0-dev

> A konfigurációs fájlok (Docker Compose, LiveKit, Caddy) elkészültek és szintaktikailag ellenőrzöttek, de **Dockerrel és valódi
> LiveKit-szerverrel nem futottak** ebben a környezetben. Élesítés előtt a helyi Docker-teszt és a hangteszt kötelező.

## 1. Szolgáltatások

| Szolgáltatás | Kép / komponens | Feladat | Kötelező |
|---|---|---|---|
| `postgres` | postgres:16-alpine | adatok, főkönyv, üzenetek | igen |
| `redis` | redis:7-alpine | WS-eseményelosztás (pub/sub), jelenlét, rate limit, várószoba | igen |
| `api` | `apps/api` (Node 22, cluster) | REST + WebSocket (`/api/ws`) | igen |
| `web` | caddy:2-alpine | HTTPS, statikus felület, `/api` és `/rtc` proxy | igen |
| `livekit` | livekit/livekit-server:v1.8 (`voice` profil) | WebRTC SFU + beépített TURN | csak hanghoz |
| `backup` | postgres:16-alpine | időzített mentés | élesben igen |

Új kötet: `uploads` (az API-ban `/data/uploads`) – a Connect feltöltései. **A mentési stratégiának ezt is tartalmaznia kell**
(a meglévő `backup` szolgáltatás csak az adatbázist menti).

## 2. Portok és tűzfal

| Port | Protokoll | Szolgáltatás | Kívülről |
|---|---|---|---|
| 80, 443 | TCP | Caddy (HTTPS, WS `/api/ws`, LiveKit jelzés `/rtc`) | igen |
| 3478 | UDP | LiveKit beépített TURN | igen (hang esetén) |
| 7881 | TCP | LiveKit ICE/TCP tartalék (ha az UDP tiltott) | igen (hang esetén) |
| 50000–50200 | UDP | LiveKit média (RTP) | igen (hang esetén) |
| 5432, 6379, 3000, 7880 | TCP | adatbázis, Redis, API, LiveKit belső | **nem** |

A médiaforgalom nem megy át a Caddyn – a böngésző közvetlenül UDP-n éri el az SFU-t; ha ez tiltott, a TURN (3478/UDP) vagy az
ICE/TCP (7881) a tartalék. Szigorú vállalati tűzfal mögötti klienseknél TLS-es TURN kell a 443-as porton (külön domain és
tanúsítvány – `turn.tls_port`, `turn.domain`, `turn.cert_file` a `livekit.yaml`-ban).

## 3. Környezeti változók (új)

| Változó | Példa | Megjegyzés |
|---|---|---|
| `UPLOAD_DIR` | `/data/uploads` | feltöltések könyvtára |
| `LIVEKIT_URL` | `wss://nemesisrp.hu` | a böngészőnek átadott cím; a kliens a `/rtc` útvonalra kapcsolódik, amit a Caddy a `livekit:7880`-ra továbbít |
| `LIVEKIT_INTERNAL_URL` | `http://livekit:7880` | az API szerver-oldali hívásaihoz (állapot, résztvevők) |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | `nemesis` / 48 bájt véletlen | ugyanaz kerül a LiveKit `LIVEKIT_KEYS` változójába |
| `COMPOSE_PROFILES` | `voice` | a `livekit` szolgáltatás indítása |
| `DOCUMENT_SIGNING_KEYS` / `DOCUMENT_SIGNING_ACTIVE_KID` | `k2026a=…` / `k2026a` | 4.1 okmány-kulcsgyűrű |

A három LiveKit-változót vagy mind meg kell adni, vagy egyiket sem; élesben `wss://` és legalább 32 karakteres titok kell,
különben az API nem indul el.

## 4. Méretezés (javaslat – nem mérésből extrapolált garancia)

A mérések 2 CPU-magon készültek, ahol a terhelésgenerátor is futott (lásd tesztjelentés). Ebből kiindulva:

| Profil | Közösség | Ajánlott gép |
|---|---|---|
| Fejlesztés / zárt teszt | ≤ 50 felhasználó, hang nélkül | 2 vCPU, 4 GB RAM |
| Indulás | 300 egyidejű felhasználó, 1000 WS, néhány hangszoba (≤ 30 hangos résztvevő) | API + DB + Redis: 4 vCPU, 8 GB RAM; LiveKit ugyanott vagy külön 2 vCPU |
| Bővített | 300+ felhasználó, 50 fős hangszoba, párhuzamos szobák, videó | API+DB: 4–8 vCPU, 16 GB; **LiveKit külön gépen**: 4 vCPU, 8 GB, ≥ 300 Mbit/s szimmetrikus |

Sávszélesség-becslés hangra (Opus ~32 kbit/s / hangsáv, SFU): egy N fős szobában, ahol egyszerre k ember beszél, a kimenő forgalom
≈ N × k × 32 kbit/s (pl. 50 fő, 3 beszélő ≈ 4,8 Mbit/s). Videó és képernyőmegosztás ennek sokszorosa (szimulcast mellett
résztvevőnként 0,3–2,5 Mbit/s) – ezért javasolt a LiveKitet külön gépre tenni.

Tárhely: üzenetek ~0,5–1 KB/üzenet adatbázisban; feltöltések a kvóta szerint (alap 500 MB / felhasználó – élesben érdemes csökkenteni).

## 5. A közösségi forgalom elválasztása a gazdaságtól

A 4× csúcsmérés szerint a nagy WS-kézbesítési forgalom ugyanazon a CPU-n lassítja a gazdasági kéréseket. Lehetőségek
(egyik sincs még megvalósítva vagy mérve):

1. **Külön gép / konténer a Connect WS-nek**: a WS-átjáró ugyanazzal a kóddal, külön API-példányban futhat (Redis pub/sub-on át
   kommunikál), a Caddy a `/api/ws`-t erre irányítja. Ehhez szükséges egy indítási kapcsoló, amely a példányt csak WS-re korlátozza –
   **ez még nincs implementálva**.
2. Több mag az API-nak (`API_WORKERS`) és külön mag a PostgreSQL-nek.
3. PostgreSQL: a Connect-táblák (üzenetek) és a főkönyv azonos adatbázisban vannak; nagy forgalomnál külön táblatér vagy
   külön adatbázis-példány megfontolható.

## 6. Hangterhelés mérése (élesítés előtt elvégzendő)

1. `COMPOSE_PROFILES=voice` mellett indítsd el a rendszert.
2. A LiveKit saját terhelésgenerátorával (`lk load-test`, LiveKit CLI) indíts 50 résztvevős szobát (pl. 3 aktív beszélő, 47 hallgató),
   majd 5 párhuzamos 10 fős szobát, végül 2 videós szobát.
3. Mérd: SFU CPU / sávszélesség, csomagvesztés, jitter; közben futtasd a `connect.js` és az `economy.js` terheléses tesztet, és
   hasonlítsd az API-késleltetést a hang nélküli méréssel.
4. Teszteld a TURN-t: kliens UDP-tiltással / mobilneten.

## 7. Mentés és visszaállítás

- Adatbázis: a meglévő `backup` szolgáltatás (pg_dump), változatlan.
- Feltöltések: az `uploads` kötet fájlszintű mentése (pl. `docker run --rm -v nemesis-prod_uploads:/d -v $PWD/backups:/b alpine tar czf /b/uploads_$(date +%F).tgz -C /d .`).
  Az adatbázis és a feltöltések mentése között eltérés lehet (hiányzó fájlra a letöltés 404-et ad, a rendszer nem hibásodik meg).
