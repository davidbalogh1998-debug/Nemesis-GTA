# CORE 5.1 – javítási jelentés

> Ág: `core-6.0-dev` (a `core-5.0-dev` ágból indítva; az 5.0 változatlanul megmaradt). A 5.1 a CORE 6.0 első fejlesztési szakasza.
> **Nem élesíthető** – a helyi Docker-teszt és a valódi hangteszt továbbra is nyitott (lásd [`ISMERT_HIBAK_6.0.md`](ISMERT_HIBAK_6.0.md)).

## Összefoglaló

| # | Követelmény (CORE 6.0 spec., 1. pont) | Állapot | Ellenőrzés |
|---|---|---|---|
| 1 | ClamAV karantén-ellenőrzés; sikertelen ellenőrzés vagy elérhetetlen víruskereső esetén a fájl **soha** nem nyilvános | **Kész** | 5 automatikus teszt valódi `clamd` 1.5.4-gyel (EICAR) |
| 2 | Web push felhasználói hozzájárulással | **Kész** (szerver + felület + service worker) | 3 teszt saját HTTPS push-mock szerverrel; valódi szolgáltatóval (FCM / Mozilla / Apple) **nem tesztelve** |
| 3 | Owner-felület a késedelmes bírságokhoz | **Kész** | Owner → Adminisztráció → Állam fül; API-teszt |
| 4 | Biztonságos aláírókulcs-felület, a titok nem kerül a böngészőbe | **Kész** | teszt: a válasz nem tartalmaz kulcsanyagot; önellenőrzés auditált |
| 5 | Chrome / Firefox / Edge / Safari kompatibilitás, ahol a környezet engedi | **Részleges** | Chrome: 15 lépéses elfogadás + 5.0 teszt; **WebKitGTK** (a Safari motorja) 16/16; Firefox, Edge, valódi Safari: **nem tesztelhető** ebben a környezetben |
| 6 | Közösségi és gazdasági erőforrások szétválasztása, gazdasági prioritás, WS-optimalizálás | **Kész** (konfigurálható) | szerepkör-teszt; vegyes terhelési teszt |
| 7 | LiveKit valódi hangteszt | **Nyitott – dokumentált feladat** | nincs LiveKit a környezetben |

## 1. Kártevőellenőrzés (ClamAV)

- Minden feltöltés először **karanténkönyvtárba** kerül (`QUARANTINE_DIR`), állapota `PENDING`.
- A `clamd` INSTREAM protokollon kapja a tartalmat (`src/connect/av.service.ts`). Eredmény: `CLEAN` / `INFECTED` / hiba.
- `INFECTED`: a tartalom azonnal törlődik, a kérés `400 FILE_INFECTED`, moderációs naplóbejegyzés készül.
- Hiba vagy elérhetetlen `clamd`: a fájl **karanténban marad**, 30 másodpercenként újrapróbál (Redis-zár: egyszerre egy worker), `AV_MAX_ATTEMPTS` után `FAILED`.
- Kiszolgálás és csatolás csak `CLEAN` állapotban (fejlesztői módban `SKIPPED` is, ha nincs víruskereső); egyébként a tulajdonos `409 FILE_NOT_SCANNED`-et, más felhasználó `404`-et kap.
- Profilkép / borító csak kiszolgálható (ellenőrzött) fájl lehet.
- **Élesben** a szerver nem indul el `AV_MODE=clamav` nélkül (konfigurációs ellenőrzés).
- Felület: a csatolmány mellett az ellenőrzés állapota látszik („ellenőrzés…”, „ellenőrizve”), fertőzött fájlnál figyelmeztetés; a profilkép csak sikeres ellenőrzés után cserélődik.
- Docker Compose: új `clamav` szolgáltatás (`clamav/clamav:1.4`, `clamdb` kötet a vírusadatbázisnak).

**Környezeti korlát:** a hivatalos ClamAV-vírusadatbázis letöltése ebben a környezetben tiltott. A tesztek egy saját, csak az EICAR tesztmintát tartalmazó adatbázissal (`nemesis-test.hdb`) futottak; a valódi detektálási képesség a hivatalos adatbázissal élesítés előtt ellenőrizendő.

## 2. Web push

- VAPID (aes128gcm), `web-push` könyvtár. A három VAPID-érték csak együtt adható meg (különben a szerver nem indul).
- Feliratkozás **csak kifejezett hozzájárulással**, a pontos, verziózott hozzájárulási szöveggel (`v1: …`) – a szöveg és az időpont tárolva.
- SSRF-védelem: csak `https://` és ismert push-szolgáltatói hosztok (FCM, Mozilla, Apple, Windows) engedélyezettek.
- A privát üzenet **tartalma soha nem kerül** a push értesítésbe (csak „új üzenet érkezett”); a Connect értesítési beállításai (kategóriák, `push` kapcsoló) érvényesek.
- 404/410 válaszra a feliratkozás automatikusan megszűnik; a visszavonás naplózott.
- Felület: Beállítások → „Push értesítések (ezen az eszközön)” – hozzájárulás + bekapcsolás, próbaértesítés, kikapcsolás, eszközlista. A service worker (`sw.js`) `push` eseménykezelőt kapott.

## 3–4. Owner-felület: késedelmes bírságok és aláírókulcsok

Adminisztráció → **Állam** fül, két új panel:
- **Késedelmes bírságok**: a kapcsolók állapota (késedelmi jelölés / behajtás), előnézet (érintett bírságok, pótlék, várható művelet – az előnézet semmit nem módosít), „Végrehajtás most” indoklással, a korábbi futások naplója.
- **Okmány-aláírókulcsok**: kulcsazonosító, verzió, **ujjlenyomat** (HMAC-alapú, visszafejthetetlen), aktív kulcs, okmányszám, hiányzó kulcsok figyelmeztetése, mintavételes aláírás-önellenőrzés (indoklás kötelező, auditált). A titkos kulcs értéke soha nem kerül a válaszba és nem módosítható a böngészőből; a kulcscsere menete a felületen és az [`INFRASTRUKTURA_6.0.md`](INFRASTRUKTURA_6.0.md) dokumentumban.

## 5. Böngészőkompatibilitás

| Böngésző / motor | Eredmény | Megjegyzés |
|---|---|---|
| Chrome (Chromium) | **PASS** – 15/15 elfogadási lépés, 5.0 kétfelhasználós teszt | Playwright |
| WebKitGTK 2.4x (MiniBrowser, a Safari WebKit-motorja) | **PASS – 16/16** (betöltés, bejelentkezés, 12 oldal, WebSocket) | `scripts/compat/webkit-smoke.js`; ezen a buildön nincs `PushManager` → a felület „nem támogatott”-at ír ki |
| Firefox | **Nem tesztelve** | a környezetben csak snap-csonk van, a letöltés tiltott |
| Edge | **Nem tesztelve** | Chromium-alapú, de külön nem futott |
| Safari (macOS / iOS) | **Nem tesztelve** | a WebKitGTK nem azonos a Safarival (eltérő push, médiakezelés) |

## 6. Közösségi és gazdasági erőforrások szétválasztása

- Új folyamatszerepek: `NEMESIS_ROLE=api` (REST, WebSocket nélkül) és `NEMESIS_ROLE=ws` (csak WebSocket). `WS_WORKERS>0` esetén a fő folyamat külön WS-workereket indít a `WS_PORT`-on, **alacsonyabb ütemezési prioritással** (`WS_NICE=10`), saját kis adatbázis-kapcsolatkerettel (`WS_DB_POOL`), ütemező nélkül → a gazdasági (REST) kérések elsőbbséget élveznek.
- Caddy: a `/api/ws` útvonal a `WS_UPSTREAM`-re mehet (alapértelmezés: ugyanaz az API).
- Fanout-optimalizálás: üzenetenként egyszer szerializált JSON változatonként, a hozzáférés felhasználónként egyszer ellenőrizve.
- Alapértelmezés: `WS_WORKERS=0` (a korábbi, egyfolyamatos viselkedés).

## 7. LiveKit valódi hangteszt

Továbbra is **nyitott**. A teszt forgatókönyve az [`ISMERT_HIBAK_6.0.md`](ISMERT_HIBAK_6.0.md) A2 pontjában. Ugyanez vonatkozik a CORE 6.0 telefonos hanghívására: az alapból kikapcsolt (`phone_voice_enabled=0`), a felület őszintén „nem elérhető”-t mutat.

## Fájlok

`migrations/0012_core51.sql` · `src/connect/av.service.ts` · `src/connect/files.service.ts` · `src/connect/push.service.ts` · `src/state/state.controller.ts` (signing-keys) · `src/main.ts` (szerepkörök, WS-workerek) · `src/ws/ws.gateway.ts` · `docker-compose.yml` (clamav) · `infra/caddy/Caddyfile` · `apps/web/src/life.js` (5.1 felületi részek) · `apps/web/sw.js` · `test/core51.e2e.spec.ts` (11 teszt).
