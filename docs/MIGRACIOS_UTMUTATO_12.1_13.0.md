# NEMESIS – Migrációs útmutató: 12.0 → 12.1 → 13.0-dev

> Fejlesztői változatok. Egyik sem éles üzemre kész. Mentés nélkül ne frissíts.

## 1. 12.0 → 12.1 (ág: `core-12.1-security`)

### 1.1 Adatbázis
* **Nincs új migráció** a 12.1-ben; a séma változatlan. A meglévő migrációkat nem módosítottuk.
* Új, **ajánlott** futásidejű szerepkör: `infra/postgres/app-role.sql` (csak DML; nem üríthet, nem kapcsolhat ki triggert, nem módosíthat sémát).
  ```
  psql "$MIGRATION_DATABASE_URL" -v app_role=nemesis_app -v app_password='…' -f infra/postgres/app-role.sql
  DATABASE_URL=postgresql://nemesis_app:…@host:5432/nemesis
  MIGRATION_DATABASE_URL=postgresql://<séma-tulajdonos>:…@host:5432/nemesis
  ```
  Ha a `MIGRATION_DATABASE_URL` nincs megadva, a migráció a `DATABASE_URL`-lel fut (régi viselkedés). A Docker-compose bekötése élesítési feladat.

### 1.2 Új / módosult környezeti változók
| Változó | Alap | Jelentés |
|---|---|---|
| `TRUST_PROXY` | `loopback, linklocal, uniquelocal` | mely proxyk `X-Forwarded-For` fejlécét fogadjuk el. Közvetlenül kitett API-nál `false`; ismert proxynál annak címe. Rossz beállítás = rossz kliens-IP a korlátokban. |
| `MIGRATION_DATABASE_URL` | – | a migrációk kapcsolata (séma-tulajdonos) |
| `BRIDGE_REQUIRE_NONCE` | `false` | `true`: minden aláírt FiveM-kérés egyszer használatos `_nonce`-ot igényel (a 12.1-es bridge küldi). Frissített bridge után kapcsold be. |

### 1.3 Függőségek (éles: 14 ismert sebezhetőség → 0)
* NestJS 10 → **11.2.12** (Express 5), `@nestjs/swagger` 11.4.8, `@nestjs/schedule` 6.1.3, `@nestjs/jwt` 11.0.2; a nem használt `@nestjs/throttler` eltávolítva.
* Kysely 0.27 → **0.28.20**. Viselkedésmegőrzés: a `DbService.tx` a 0.28 `AbortedTransactionError`-át a 0.27 szerint kezeli (ha a visszahívás befejeződött, annak eredményét adja vissza; a tranzakció nem ír). Saját kódban **mindig `DbService.tx`-et** használj, ne közvetlen `db.transaction()`-t.
* nodemailer 6 → **10.6.4** (`@types/nodemailer` eltávolítva – a csomag saját típusokat ad). SMTP-beállítás változatlan.
* `npm ci` szükséges (új `package-lock.json`).

### 1.4 Viselkedésváltozások
* **TOTP:** egy kód fiókonként egyszer fogadható el (a bekapcsoláskor beírt kód belépéshez már nem jó – várd meg a következőt). Fiókonkénti MFA-korlát 10 / 10 perc; jelszócsere, 2FA be/ki korlátozva.
* Munkamenet visszavonása idegen azonosítóval nem bont kapcsolatot (korábban jelzést küldött).
* CSP + HSTS a Caddyben és a dev-proxyban; a `map.html` Inter betűkészlete beágyazva (Google Fonts kivezetve).
* Tárolt XSS javítások a webes kliensben (tárgy, ügy, szakma, engedélytípus nevek).
* FiveM-bridge (`nemesis-bridge/server/main.lua`): `_nonce` minden aláírt kérésben – **a bridge-erőforrást frissíteni kell**.

## 2. 12.1 → 13.0-dev (ág: `core-13.0-dev`)

### 2.1 Adatbázis
* **Nincs új migráció.** A NUI a meglévő `sessions`, `fivem_sessions`, `fivem_actions`, `fivem_flags` táblákat használja.

### 2.2 API
* Új adapterművelet: `action='ui.call'` (`apps/api/src/fivem/ui-ops.ts` engedélylista, ≈110 művelet). Új végpont: `GET /api/fivem/ui-ops` (bejelentkezve; a NUI-előnézetnek és a dokumentációnak).
* `POST /api/fivem/v1/info` most `server{engine, onlinePlayers, apiTime, uiOps}` mezőt is ad (betöltőképernyő).
* A FiveM-munkamenet vége (`end`) visszavonja a NUI-hoz kiadott API-munkamenetet.
* Javítás (12.1-re is visszavezetve): LIFE életállapot/telefon – tranzakción belül a tranzakció kapcsolata (DB-kapcsolatkészlet kimerülése ellen).

### 2.3 FiveM-erőforrások
* Új: `fivem/resources/[nemesis-ui]/nemesis-ui` (betöltőképernyő, karakterválasztó, HUD 2.0, Telefon 2.0, tárgylista, interakció, szakmai felületek). `provide 'nemesis-hud'` – a régi erőforrások `exports['nemesis-hud']` hívásai működnek.
* `server.cfg`: `fivem/server.cfg.13.0.example` – **`ensure nemesis-ui`, és ne indítsd a `nemesis-hud`-ot és a `nemesis-character`-t** (ütköző billentyűk és betöltőképernyő).
* Billentyűk: F1 telefon, I tárgylista, E interakció, F6 szakmai felületek, F7 HUD-szerkesztő, B öv (a GTA beállításaiban átállítható). `/telefon` parancs változatlanul működik.
* Tulajdonosi beállítások: `nemesis-ui/config.lua` (szervernév, szabályzat-kivonat, frissítések, webcímek). Titkot ide ne írj – a kliens is megkapja.

### 2.4 Fejlesztői eszközök
* NUI-előnézet: `node scripts/dev-proxy.js` → `http://localhost:8080/nui/` (csak fejlesztői proxy).
* Új tesztek: `apps/api/test/core130.nui.e2e.spec.ts`, `scripts/acceptance-13.0/accept.js`; a statikus ellenőrzés a `[nemesis-ui]`-t is vizsgálja (163 ellenőrzés).

## 3. Visszalépés
* 13.0 → 12.1: állítsd vissza a `server.cfg`-t (`nemesis-hud`, `nemesis-character`), az API-t a `core-12.1-security` ágról. Adatbázis-visszaállítás nem kell (nincs sémaváltozás).
* 12.1 → 12.0: a függőségváltás miatt `npm ci` a 12.0-s lockfájllal; a `BRIDGE_REQUIRE_NONCE` legyen `false`. Séma változatlan.
