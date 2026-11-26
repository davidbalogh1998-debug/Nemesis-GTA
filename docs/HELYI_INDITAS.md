# Helyi indítás – pontos lépések (CORE ENGINE 5.0-dev)

Két út van. **A) Docker** – ajánlott, ez az éleshez legközelebbi; **B) Docker nélkül** – így készült és tesztelődött az 5.0
ebben a fejlesztői környezetben. Mindkettő a `core-5.0-dev` ágon.

```bash
git clone <repó> nemesis && cd nemesis
git checkout core-5.0-dev
```

---

## A) Docker Compose (Windows: Docker Desktop + WSL2; Linux/macOS: Docker Engine)

> A Dockeres indítást ebben a környezetben **nem tudtuk lefuttatni**. A lépések a meglévő, 3.x óta használt `nemesis.sh`-ra
> épülnek; az 5.0 a `uploads` kötettel és az opcionális `livekit` szolgáltatással bővítette a Compose-fájlt.

1. Indítás (első alkalommal build is):
   ```bash
   ./nemesis.sh dev up
   ```
   Ez felépíti a képeket, elindítja a PostgreSQL-t, a Redist, az API-t és a Caddyt; az API induláskor lefuttatja a migrációkat
   (0001…0011), a seed létrehozza a tulajdonosi fiókot és a fejlesztői pénzkészletet.
2. Megnyitás: **http://localhost:8080** · API-dokumentáció: http://localhost:8080/api/docs ·
   fejlesztői levelek (megerősítő linkek): http://localhost:8080/api/dev/mail
3. Belépés: `owner` / `Tulajdonos2026` (a `.env.dev`-ben állítható).
4. Hang bekapcsolása (opcionális): a `.env.dev`-be:
   ```
   COMPOSE_PROFILES=voice
   LIVEKIT_URL=ws://localhost:8080
   LIVEKIT_INTERNAL_URL=http://livekit:7880
   LIVEKIT_API_KEY=devkey
   LIVEKIT_API_SECRET=dev_only_livekit_secret_0123456789abcdef
   ```
   majd `./nemesis.sh dev down && ./nemesis.sh dev up`. A böngésző a mikrofonhoz `localhost`-on HTTP-n is engedélyt kér;
   **más gépről** (pl. telefonról a helyi hálózaton) csak HTTPS-en működik a mikrofon/kamera.
5. Hasznos: `./nemesis.sh dev logs api`, `./nemesis.sh dev psql`, `./nemesis.sh dev backup`, `./nemesis.sh dev down`.

---

## B) Docker nélkül (így futott a fejlesztés és minden teszt)

### Előfeltételek

| Komponens | Verzió |
|---|---|
| Node.js | 22.x |
| PostgreSQL | 16 |
| Redis | 7 |
| (böngészős teszthez) Playwright + Google Chrome | opcionális |

### 1. Adatbázis és Redis

```bash
# PostgreSQL (példa: helyi, jelszó nélküli postgres felhasználó – csak fejlesztéshez!)
createdb -U postgres nemesis_dev
# Redis
redis-server --daemonize yes
```

### 2. API build

```bash
cd apps/api
npm ci
npm run build
```

### 3. Első indítás: migráció és seed

```bash
export DATABASE_URL=postgresql://postgres@localhost:5432/nemesis_dev
export REDIS_URL=redis://localhost:6379/2
export OWNER_EMAIL=owner@nemesis.local OWNER_PASSWORD=Tulajdonos2026
node dist/db/migrate-cli.js          # → migráció: 0001… 0011_connect.sql, Migrációk kész.
node dist/db/seed.js --dev           # tulajdonosi fiók, alapadatok
```

### 4. API indítása

```bash
DATABASE_URL=postgresql://postgres@localhost:5432/nemesis_dev \
REDIS_URL=redis://localhost:6379/2 \
API_WORKERS=2 SCHEDULER=on \
node dist/main.js
```

- Alapport: 3000 (`PORT`). A `RATE_LIMIT=off` csak terheléses teszthez kell, normál használathoz ne kapcsold ki.
- Feltöltések: `apps/api/data/uploads` (gitignore-ban; `UPLOAD_DIR`-rel máshová tehető).
- Hang (opcionális): futó LiveKit-szerver (pl. a hivatalos binárissal: `livekit-server --dev`, ami `devkey` / `secret` kulccsal a
  7880-as porton indul) és `LIVEKIT_URL=ws://localhost:7880 LIVEKIT_INTERNAL_URL=http://localhost:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret`.
  A fejlesztői proxy a `/rtc`-t nem továbbítja, ezért itt a LiveKit közvetlen címét kell megadni. Nélküle a hangszobák „nincs beállítva”
  állapotot mutatnak. (Ezt az összeállítást ebben a környezetben nem tudtuk kipróbálni.)

### 5. Webes felület + proxy (a Caddy helyett)

Új terminálban, a repó gyökeréből:

```bash
node scripts/dev-proxy.js 8080      # statikus apps/web + /api proxy + WebSocket-továbbítás
```

Megnyitás: **http://localhost:8080** → élő mód, bejelentkezés `owner` / `Tulajdonos2026`. A NEMESIS Connect fejlécében zöld pont jelzi
az élő WebSocket-kapcsolatot.

### 6. Webes felület módosítása után

```bash
cd apps/web/src
python3 build.py && cp index.html ../index.html && rm index.html
```

### 7. Tesztek

```bash
cd apps/api
createdb -U postgres nemesis_test                       # egyszer
DATABASE_URL=postgresql://postgres@localhost:5432/nemesis_test REDIS_URL=redis://localhost:6379/1 RATE_LIMIT=off npx jest --runInBand
# várt eredmény: Tests: 130 passed, 130 total
```

Böngészős elfogadási teszt (csak dev adatbázison!):

```bash
cd scripts/acceptance-5.0
./reset.sh                                              # teszt-előkészítés a dev adatbázison
PLAYWRIGHT=/út/a/playwright CHROME=/usr/bin/google-chrome node accept.js
```

Terheléses tesztek (csak dev / teszt adatbázison – teszt-fiókokat hoznak létre):

```bash
cd apps/api
API_URL=http://localhost:3000 DATABASE_URL=… OWNER_LOGIN=owner OWNER_PASSWORD=Tulajdonos2026 node dist/loadtest/connect.js 300 1000 60 50
API_URL=http://localhost:3000 DATABASE_URL=… OWNER_LOGIN=owner OWNER_PASSWORD=Tulajdonos2026 node dist/loadtest/gov.js 200 30
```
(A terheléses teszthez az API-t `RATE_LIMIT=off`-fal kell indítani, különben a rate limit a tesztet fékezi.)

## Gyakori hibák

| Jelenség | Ok / megoldás |
|---|---|
| A Connect fejlécében nincs zöld pont | a WS nem csatlakozik: proxy nélkül nyitottad meg a fájlt (`file://`), vagy más originről – mindig a `http://localhost:8080`-at használd |
| „A hangszolgáltatás nincs beállítva” | nincs `LIVEKIT_*` beállítás vagy nem fut LiveKit – ez várt állapot |
| Mikrofon nem kér engedélyt telefonon | HTTP-n csak `localhost` kap mikrofont; más eszközről HTTPS kell |
| `CHANNEL_FORBIDDEN` frakciócsatornánál | a karakter nem tagja az intézménynek / cégnek, vagy a rangja kisebb a küszöbnél |
| Feltöltés: `FILE_TYPE_FORBIDDEN` | a fájl tartalma nem engedélyezett típus (pl. átnevezett HTML, SVG, ZIP) |
