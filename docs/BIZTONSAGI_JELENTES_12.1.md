# Biztonsági jelentés – CORE 12.1 (saját ellenőrzés, NEM független audit)

> Ág: `core-12.1-security` (a `core-12.0-dev` b355d16/bf2fe9a állapotából). Ez a fejlesztő saját vizsgálata – a független kódaudithoz külön csomag készült: `docs/FUGGETLEN_AUDIT_CSOMAG_12.1/`. **A rendszer nem élesíthető**; a kötelező élesítési feltételek (Docker, LiveKit, ClamAV, push, böngésző-kompatibilitás, célgépes terhelés, valódi FiveM-kliens, külső biztonsági audit) nyitottak.

## 1. Összefoglalás

| Terület | Eredmény |
|---|---|
| Függőségek (éles) | **14 → 0** ismert sebezhetőség (8 magas, 6 közepes javítva); fejlesztői: 1 kritikus → 0, 24 közepes marad (csak fejlesztői eszközlánc) – `FUGGOSEGI_SEBEZHETOSEGEK_12.1.md` |
| Kódszintű javítások | 10 (lásd 3. fejezet): DB-kapcsolatkészlet kimerítése egy játékossal (3.9), IP-hamisítás, TOTP-visszajátszás, MFA-korlát, munkamenet-bontás idegen azonosítóval, FiveM-visszajátszás, 4 tárolt XSS, CSP, legkisebb jogosultságú DB-szerepkör, külső betűtípus-kérés |
| Titkok | teljes git-előzmény (1558 szöveges objektum) és 4 korábban átadott ZIP átvizsgálva: **valódi titok nincs**, csak dokumentált fejlesztői/példaértékek (élesben a kód tiltja őket) |
| Regresszió | jest 349/349 (a 3.9 javítás után), Lua-harness 48/48, statikus 141/141, böngészős elfogadás 12.0/11.0/10.0/9.0 zöld – `TESZTJELENTES_12.1_13.0.md` |
| CORE 13.0 feltétele | teljesült: nincs regresszió, nincs megoldatlan kritikus/magas éles függőségi sebezhetőség |

## 2. Ellenőrzött területek

| # | Terület | Vizsgálat | Megállapítás | Állapot |
|---|---|---|---|---|
| 1 | Bejelentkezés | `auth.service.ts` átnézése; argon2id; időzítéses felhasználó-felderítés elleni hamis hash; fiók- és IP-korlát; tiltás; e-mail-megerősítés | az IP-korlát a hamisítható `X-Forwarded-For` miatt megkerülhető volt | **javítva** (3.1) |
| 2 | Munkamenetek | JWT HS256 (algoritmus és kibocsátó rögzítve), 30 mp-es Redis-állapot, refresh-rotáció újrahasználat-észleléssel, httpOnly + SameSite=Strict süti | idegen munkamenet-azonosítóval a `DELETE /auth/sessions/:id` más felhasználó WebSocket-kapcsolatát bontotta (a DB-t nem módosította) | **javítva** (3.4) |
| 3 | Kétlépcsős hitelesítés | TOTP (±1 időlépés), helyreállító kódok (hash-elve, egyszer használatosak), admin-2FA kényszer élesben | egy érvényes TOTP-kód az ablakon belül újra felhasználható volt; az MFA-próbálkozási korlát csak IP-alapú volt | **javítva** (3.2, 3.3) |
| 4 | Jelszó-visszaállítás | egyszer használatos, 1 órás, hash-elt token; minden munkamenet visszavonása; felhasználó-felderítés ellen egységes válasz | rendben; a jelszócserénél nem volt próbálkozási korlát | **javítva** (3.3) |
| 5 | Jogosultságkezelés | globális guard (alapból minden végpont hitelesített), `@RequirePerms`, szerepkör-rangsor | rendben | – |
| 6 | Adminisztrátori visszaélések | szerepkör-módosítás: saját magára és azonos/magasabb rangra tiltva, indoklás + audit; pénzkibocsátás csak tulajdonos, indoklás + audit; világ-publikálás csak tulajdonos | rendben. Javaslat: négy-szem elv (két tulajdonosi jóváhagyás) a pénzkibocsátásra élesben | nyitott javaslat |
| 7 | API-hitelesítés | Bearer JWT, nincs süti-alapú API-hitelesítés (CSRF-mentes), CORS csak a WEB_ORIGIN-re | rendben | – |
| 8 | FiveM adapter-hitelesítés | HMAC-SHA256 (időbélyeg + törzs), időablak 300 mp, `timingSafeEqual`, módonkénti engedélyezés; élesben a FiveM-adapter kódszinten tiltott | a titok SHA-256-ja a DB-ben = HMAC-kulcs (DB-szivárgás esetén aláírás hamisítható) | dokumentálva (5.) |
| 9 | Visszajátszott kérések | bridge-események és FiveM-műveletek idempotensek (`eventId`/`actionId`); munkamenet-végpontok nem | **javítva**: egyszer használatos `_nonce` (3.5); pénzmozgások idempotencia-kulccsal (meglévő tesztek) |
| 10 | SQL injection | Kysely paraméterezés; `sql.raw` 1 helyen (rögzített „LIKE/=”), `sql.ref` 1 helyen (rögzített oszlopnevek); pg-kliens nyers lekérdezés csak a terheléses eszközben és a migrátorban; Kysely JSONPath/`sql.lit` nincs használatban | rendben; a Kysely-közlemények kitettsége alacsony volt, a frissítés megtörtént | – |
| 11 | XSS | heurisztikus kódkeresés + **dinamikus vizsgálat**: 199 szöveges oszlopba jelölt payload, 226 nézet bejárása tulajdonosként és játékosként | 4 tárolt XSS (szakmanév a Munka oldalon – ténylegesen lefutott; jogosítványtípus; elfogatóparancs tárgya és ügyszáma) | **javítva** (3.6), javítás után 0 lefutás |
| 12 | CSRF | API: Bearer-token (a böngésző nem küldi automatikusan); refresh-süti `SameSite=Strict`, `path=/api/auth` | rendben | – |
| 13 | WebSocket-jogosultságok | hitelesítés 5 mp-en belül, Origin-ellenőrzés, kapcsolat- és üzenetkorlát, feliratkozás és kézbesítés előtt hozzáférés-ellenőrzés, visszavonáskor azonnali bontás | a kliens-IP itt is a hamisítható fejlécből jött | **javítva** (3.1) |
| 14 | Fájlfeltöltések | bájtminta-alapú típusfelismerés (nincs SVG/HTML), karantén + ClamAV, kvóta, óránkénti korlát, letöltéskor `nosniff`, `CSP: sandbox`, `attachment` | rendben; a 105 MB-os memóriabeli puffer párhuzamos feltöltéseknél RAM-terhelést okozhat | javaslat (5.) |
| 15 | Rate limiting | művelet-szintű Redis-korlátok (belépés, regisztráció, MFA, jelszó, feltöltés, SMS, hívás…); élesben a kikapcsolás tiltott | IP-hamisítással megkerülhető volt; nincs globális kérésszintű korlát | **javítva** az IP-részt; globális korlát → Caddy `rate_limit`/WAF élesítési javaslat |
| 16 | IC/OOC adatszivárgás | OOC-azonosítók (felhasználónév, e-mail, user-ID) lekérdezései csak admin/tulajdonosi/támogatási kontextusban; a bűnözői hírnév nem kerül játékosvégpontra (meglévő teszt) | rendben | – |
| 16b | Erőforrás-kimerítés | párhuzamos kérések ugyanarra a karakterre (a CORE 13.0 NUI-terhelési tesztje során) | a LIFE életállapot- és telefonlekérdezés tranzakción belül tranzakción kívüli kapcsolatot kért → ~40 párhuzamos kérés az egész API-t megakasztotta | **javítva** (3.9) |
| 17 | Pénz- és tárgyduplikáció | idempotencia-kulcsok, tranzakciós zárak, hash-láncolt főkönyv; terhelés alatt kettős kérés- és kettős bírság-próba | 0 duplikáció minden mérésben (12.0 és 12.1) | – |
| 18 | Titkok tárolása | jelszó argon2id; tokenek, helyreállító kódok SHA-256; JWT/okmány-titok környezeti változóból, élesben a példaérték tiltott; `.env.prod` gitignore-ban | bridge-titok: lásd #8; a `.gitignore` bővítve (`.env`, `*.pem`, `*.key`, FiveM `license.cfg`/`server.cfg`, `fxclient.json`) | **javítva** a .gitignore |
| 19 | Docker-konfigurációk | `docker-compose*.yml`, `Dockerfile`, Caddyfile átnézése: nem root felhasználó, tini, `npm prune --omit=dev`, éles rátétben DB/Redis nem publikált | nem volt CSP és HSTS; a Redisnek nincs jelszava (csak belső hálózat) | **CSP + HSTS** a Caddyfile-ban; Redis-jelszó javaslat. **Docker itt nem futtatható – nem tesztelt** |
| 20 | Adatbázis-hozzáférések | az API a séma tulajdonosaként (Docker-képben szuperfelhasználóként) futott – egy kompromittált alkalmazás a főkönyvvédő triggereket is kikapcsolhatta volna | **javítva**: `infra/postgres/app-role.sql` + `MIGRATION_DATABASE_URL` (3.7); ellenőrizve |
| 21 | Mentés és visszaállítás | `pg_dump -Fc` + `pg_restore --list` + sha256; visszaállítási próba | rendben (kis DB-n); a fejlesztői mentésből visszaállított DB-vel az éles API nem indul (`DEV_MONEY_IN_PRODUCTION`) – `biztonsag-12.1/mentes-visszaallitas-proba.md`. A mentések titkosítása és külső tárolása nincs megoldva | javaslat (5.) |

## 3. Javítások

### 3.1 Kliens-IP hamisítás (közepes)
A `ClientIp` dekorátor és a WebSocket a nyers `X-Forwarded-For` első elemét használta – ezt a kliens szabadon küldheti, így minden IP-alapú korlát (belépés, regisztráció, MFA, jelszó-visszaállítás) címváltogatással megkerülhető volt (a Caddy élesben felülírta a fejlécet, de közvetlenül kitett API-nál – pl. FiveM-fejlesztői gépen – nem). **Javítás:** `req.ip` az Express `trust proxy` szerint, amely a `TRUST_PROXY` változóból jön (alap: `loopback, linklocal, uniquelocal` – a Docker-hálózatbeli Caddy megbízható, a nyilvános kliens nem); a WebSocket ugyanazt a szabályt használja (`proxy-addr`). Teszt: 21 belépési kísérlet 21 különböző hamis címmel → 429.

### 3.2 TOTP-kód visszajátszása (közepes)
Egy érvényes kód (±30 mp) többször is felhasználható volt. **Javítás:** fiókonként egyszer fogadjuk el (`SET NX`, 120 mp), a visszautasított ismétlés naplózva (`auth.totp_replay_blocked`). Független a `RATE_LIMIT` kapcsolótól. A korábbi `core.e2e` teszt ugyanazt a kódot használta a bekapcsoláshoz és a belépéshez – a teszt a következő időlépés kódjára módosult (szándékos viselkedésváltozás).

### 3.3 MFA- és jelszópróbálkozási korlátok (közepes)
Az MFA-belépés csak IP-alapú korlátot kapott. **Javítás:** fiókonként 10 próbálkozás / 10 perc; 2FA be-/kikapcsolás és jelszócsere fiókonként korlátozva.

### 3.4 Munkamenet-visszavonás idegen azonosítóval (alacsony)
A DB-módosítás a felhasználóra szűrt, de a gyorsítótár-törlés és a WebSocket-bontási jelzés minden azonosítóra lefutott. **Javítás:** csak ténylegesen visszavont saját munkamenetnél. Teszt: idegen azonosítóval nincs bontási jelzés, a másik munkamenet él.

### 3.5 FiveM-kérések visszajátszása (alacsony – a FiveM-adapter élesben tiltott)
Az aláírt munkamenet-végpontok (`connect`, `pair`, `select`, `heartbeat`, `end`) az időablakon belül újraküldhetők voltak. **Javítás:** a törzsbeli `_nonce` (az aláírás része) egyszer használatos (330 mp); `BRIDGE_REQUIRE_NONCE=true` mellett kötelező. A Lua-kliens minden kéréshez küld nonce-ot. Az általános bridge-eseményeket és műveleteket szándékosan nem érinti: ezek tervezetten idempotens újraküldést támogatnak.

### 3.6 Tárolt XSS (közepes) és CSP
A dinamikus vizsgálat egy ténylegesen lefutó payloadot talált (`wf_professions.name` a Munka oldal összesítőjében – a `stat()` segédfüggvény HTML-t vár); kódvizsgálattal további 3 escape nélküli mezőt (jogosítványtípus, elfogatóparancs tárgya, ügyszáma). **Javítás:** `esc()`; a `stat()` mellé figyelmeztető megjegyzés. **CSP** (Caddy + fejlesztői proxy): külső szkript, keret, kapcsolat tiltva; `object-src 'none'`, `frame-ancestors 'self'`, `base-uri 'self'`. Az inline szkript az egyfájlos felépítés miatt egyelőre engedélyezett (nonce/hash alapú CSP: élesítés előtti feladat). A CSP kimutatta, hogy a beágyazott térkép a Google Fonts-ról töltötte az Inter betűtípust – a betűtípus most beágyazott (SIL OFL, azonos megjelenés), külső kérés nincs.

### 3.7 Legkisebb jogosultságú adatbázis-szerepkör (magas kockázatcsökkentés)
`infra/postgres/app-role.sql`: az API szerepköre csak `SELECT/INSERT/UPDATE/DELETE` (nincs `TRUNCATE`, `TRIGGER`, DDL); a migrációs napló csak olvasható; jövőbeli táblákra alapértelmezett jogok. A migrációk `MIGRATION_DATABASE_URL`-lel a tulajdonosként futnak. Ellenőrzés másolat-DB-n: a szerepkör nem tud triggert kikapcsolni, táblát üríteni, törölni vagy létrehozni, migrációt beírni; az API-val a 12.0/10.0/9.0 böngészős elfogadás zöld, 100 VU / 90 mp terhelés ütemezővel: 13 704 kérés, 0 hiba, 0 jogosultsági hiba, főkönyv ép. **A Docker-compose még a tulajdonosi felhasználót használja** – a bekapcsolás és Docker-teszt élesítési feladat (`MIGRACIOS_UTMUTATO_12.1_13.0.md`).

### 3.8 Függőségek
Lásd `FUGGOSEGI_SEBEZHETOSEGEK_12.1.md`. A Kysely 0.28 a megszakadt tranzakció COMMIT-jánál hibát dob (a 0.27 csendben visszagörgetett) – ez 5 tesztben valódi regressziót okozott; a `DbService.tx` a korábbi, tesztekkel lefedett viselkedést pontosan megtartja (teszt: `core121.security.e2e`).

### 3.9 DB-kapcsolatkészlet kimerítése egyetlen játékossal (magas – hitelesített szolgáltatásmegtagadás)
A CORE 13.0 NUI párhuzamos-terhelési tesztje mutatta ki (utólag, a 12.1-es audit után): a `VitalsService.view/settle` és a telefon akkumulátor-számítása a karaktersort záró tranzakción belül a `LifeCore.online()`-t hívta, amely **külön** kapcsolatot kért a készletből. Ugyanarra a karakterre érkező, a készletméretnél több párhuzamos kérésnél minden kapcsolatot a zárra váró tranzakciók foglaltak, a zár tulajdonosa pedig nem kapott kapcsolatot → holtpont a kapcsolatkészlet-időkorlátig; ez alatt az **összes** felhasználó kérése várt. Egy bejelentkezett játékos ~40 párhuzamos `GET /api/life/vitals` kéréssel kiválthatta. **Javítás:** `online(charId, t)` – tranzakción belül a tranzakció kapcsolata. Teszt: `core121.security.e2e` – 48 párhuzamos kérés < 1 s (javítás nélkül 30 s-os elakadás, a teszt hibát jelez). Más modulokban a minta teljes átnézése még nincs kész (ismert hibák B6; független audit fókuszpont).

## 4. Fejlesztői adatok és az 5 milliárdos tesztkibocsátás
- A fejlesztői tulajdonosjelszó (`Tulajdonos2026`) éles módban nem használható (`DEFAULT_PASSWORD_BLOCKED`, meglévő teszt).
- A fejlesztői DB-jelszó és JWT-példaérték éles indításkor elutasítva (`assertProductionConfig`).
- A dev/teszt kibocsátás nem törölhetően jelölt (`dev_only_entries`); éles indításkor az ilyen DB elutasítva – **mentésből visszaállítva is** (próba: kilépési kód 1, `DEV_MONEY_IN_PRODUCTION`).
- Titokkereső: `scripts/security/scan_secrets.py` (git-előzmény + ZIP-ek) – az átadandó 12.1/13.0 ZIP-ek is átvizsgálva (`TESZTJELENTES_12.1_13.0.md`).

## 5. Nyitott kockázatok és javaslatok (élesítés előtt)
| # | Kockázat | Javaslat | Akadály? |
|---|---|---|---|
| 1 | Bridge-titok: a DB-ben tárolt SHA-256 maga a HMAC-kulcs | titkosítás szerveroldali kulccsal (KMS / env), vagy aszimmetrikus aláírás | a FiveM-adapter élesben tiltott; élő adapter előtt **akadály** |
| 2 | Inline szkript a CSP-ben | szkriptek külön fájlba / nonce-alapú CSP | nem akadály, de erősen javasolt |
| 3 | Nincs globális kérésszintű korlát | Caddy `rate_limit` modul vagy WAF | javasolt |
| 4 | 105 MB-os memóriabeli feltöltési puffer | lemezes multer-tároló vagy proxyszintű törzslimit | javasolt |
| 5 | Mentések titkosítatlanok, helyben | `age`/GPG titkosítás + külső tároló, rendszeres visszaállítási próba nagy DB-vel | **akadály** |
| 6 | Docker-compose még nem a korlátozott szerepkörrel fut, Redis jelszó nélkül | `app-role.sql` bekötése, `requirepass` | **akadály** (Docker-teszttel együtt) |
| 7 | Pénzkibocsátás egy tulajdonosi jóváhagyással | négy-szem elv | javasolt |
| 8 | Fejlesztői függőségek (24 közepes) | jest 30, ts-node-dev kiváltása | nem akadály |
| 9 | Független kódaudit | `docs/FUGGETLEN_AUDIT_CSOMAG_12.1/` | **akadály** |
