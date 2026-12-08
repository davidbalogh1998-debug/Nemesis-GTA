# Független audit – ellenőrzőlista

Jelölés: a „Fejlesztő állítása” oszlop a fejlesztő saját vizsgálatának eredménye – **ellenőrizendő, nem elfogadott**.

| # | Terület | Ellenőrizendő | Hol | Fejlesztő állítása | Auditor eredménye |
|---|---|---|---|---|---|
| A1 | Belépés | időzítés alapú felhasználó-felderítés; jelszó-hash; korlátok IP- és fiókszinten; tiltott fiók | `auth.service.ts login()` | argon2id; hamis hash; IP (req.ip/TRUST_PROXY) + fiók korlát | |
| A2 | 2FA | TOTP-ablak, visszajátszás, helyreállító kódok, admin-kényszer | `auth.service.ts totpOk/loginMfa`, `auth.guard.ts` | ±1 lépés, egyszer használatos kód, fiókonként 10/10 perc | |
| A3 | Munkamenet | JWT algoritmus/kibocsátó rögzítése, visszavonás, refresh-rotáció és újrahasználat | `auth.module.ts`, `auth.service.ts refresh()` | HS256 + issuer; reuse → minden munkamenet visszavonva | |
| A4 | Jelszó-visszaállítás | token entrópia, lejárat, egyszeri használat, munkamenetek visszavonása | `issueToken/consumeToken/resetPassword` | 32 bájt, 1 óra, egyszeri, revokeAll | |
| A5 | Jogosultság | minden nem nyilvános végpont mögött guard; `@Public()` lista indokolt; tulajdonjog-ellenőrzés minden karakter/cég/jármű/ingatlan műveletnél | `grep -rn "@Public()" apps/api/src`; `myChar`, `managed` segédek | a globális guard alapból zár | |
| A6 | Admin | rangsor, önmódosítás tilalma, indoklás és audit minden admin-/tulajdonosi írásnál | `admin.controller.ts`, `owner/*`, `audit.service.ts` | igen | |
| A7 | Főkönyv | kettős könyvvitel, egyenleg = 0, hash-lánc, UPDATE/DELETE/TRUNCATE tilalom, idempotencia, versenyhelyzetek | `ledger.service.ts`, migrációk triggerei | terhelés alatt 0 duplikáció, ép lánc | |
| A8 | Fejlesztői pénz | `dev_only_entries`, éles indulási őr, éles kibocsátás-tilalom | `devmoney.guard.ts`, `main.ts`, `economy.service.ts mint()` | visszaállított dev-mentéssel az éles API nem indul | |
| A9 | SQL | nyers SQL, dinamikus azonosítók | `grep -rn "sql.raw\|sql.ref\|sql.lit\|\.query(" apps/api/src` | 1–1 rögzített érték | |
| A10 | XSS | minden HTML-be kerülő szerveradat escape-elve | `apps/web/src/*.js`; dinamikus: `scripts/security/xss_*.{py,js}` | 4 javítás után 0 lefutás 226 nézetben | |
| A11 | CSP / fejlécek | CSP, HSTS, nosniff, frame-ancestors | `infra/caddy/Caddyfile` | inline szkript még engedélyezett | |
| A12 | CSRF | süti-alapú hitelesítés hiánya az API-n; refresh-süti attribútumai | `auth.controller.ts` | Bearer + SameSite=Strict | |
| A13 | WebSocket | hitelesítés, Origin, csatorna-hozzáférés feliratkozáskor ÉS kézbesítéskor, visszavonás | `ws.gateway.ts` | igen | |
| A14 | Feltöltés | típusfelismerés, méret, karantén, AV, letöltési fejlécek | `files.service.ts`, `connect.controller.ts` | igen; memóriabeli puffer kockázat | |
| A15 | Rate limiting | lefedettség, megkerülhetőség, élesben kötelező | `redis.service.ts hit()`, `config.ts` | nincs globális korlát | |
| A16 | IC/OOC | OOC-azonosító nem kerül IC-végpontra / játékosnak | `grep -rn "username\|email" apps/api/src` | csak staff-kontextus | |
| A17 | Bridge/FiveM | HMAC, időablak, nonce, módonkénti tiltás, Mock csak teszt-fiókon | `bridge.service.ts`, `fivem.service.ts auth()` | titok-hash = HMAC-kulcs (dokumentált) | |
| A18 | Titkok | git-előzmény, ZIP-ek, naplók | `scripts/security/scan_secrets.py`; saját eszköz ajánlott | valódi titok nincs | |
| A19 | DB-jogosultság | futásidejű szerepkör jogai, migráció külön | `infra/postgres/app-role.sql` | Docker még nem használja | |
| A20 | Docker/infra | nem root, kitett portok, erőforráskorlátok, Redis-jelszó | `docker-compose*.yml`, `Dockerfile` | Redis jelszó nélkül (belső) | |
| A21 | Mentés | titkosítás, külső tárolás, visszaállítási próba | `backup-loop.sh` | titkosítatlan, helyi | |
| A22 | Függőségek | `npm audit --omit=dev`, osv-scanner | `apps/api/package-lock.json` | 0 éles sebezhetőség (2026-12-07) | |
| A23 | NUI (CORE 13.0) | a NUI nem módosíthat pénzt/tárgyat/tulajdont, minden művelet szerveroldali | `fivem/resources/[nemesis-ui]/`, `apps/api/src/fivem/*` | a NUI csak a meglévő végpontokat hívja | |
| A24 | Erőforrás-kimerítés | tranzakción belül tranzakción kívüli lekérdezés (`this.db`/`this.k.db` egy `tx(async (t) => …)` visszahívásban) – párhuzamos kérésekkel a DB-kapcsolatkészlet holtpontra vihető | `grep -rn "tx(async" apps/api/src` + a visszahívások átnézése; teszt: `core121.security.e2e` „erőforrás-kimerítés” | a LIFE-ben javítva (3.9); teljes átnézés nincs | |
