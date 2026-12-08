# NEMESIS – Tesztjelentés: CORE 12.1-Security és CORE 13.0-dev (Player Experience 1.0)

> Minden teszt helyi fejlesztői környezetben futott (2 CPU, PostgreSQL 16, Redis 7, Node 22, Chrome a böngészős tesztekhez). A FiveM-szervert a jest- és Lua-tesztekben HMAC-aláírt kérések / Lua-harness helyettesíti – **ez nem valódi FiveM-klienses teszt**. A böngészős NUI-előnézet **nem játékteszt**. Valódi GTA V FiveM-kliensben semmi nincs kipróbálva.

## 1. Összesítés

| Csomag | CORE 12.0 (kiinduló) | CORE 12.1 (`core-12.1-security`) | CORE 13.0 (`core-13.0-dev`) |
|---|---|---|---|
| Automatikus tesztek (jest, valódi PG + Redis + HTTP) | 337 | **349/349** (+12) – tiszta git-munkafából | **365/365 (+16 NUI, +1 12.1-es)** |
| Lua-ellenőrzés (FiveM-harness) | 48 | **48/48** | **48/48** |
| Statikus ellenőrzés (`validate_fivem.py`) | 141 | **141/141** | **163/163** (+22 a `[nemesis-ui]`-ra) |
| Böngészős elfogadás 12.0 / 11.0 / 10.0 / 9.0 | zöld | zöld | 15/15 · 11/11 · 15/15 · 8/8 |
| Böngészős NUI-előnézet (13.0) | – | – | **22/22** + 1 „nem ellenőrzött” (valódi FiveM) |
| Dinamikus XSS-vizsgálat | – | 226 nézet, 0 lefutás (javítás után) | a webes kliens változatlan (csak verziószám) |
| Titokkeresés (git-előzmény + ZIP-ek) | – | 0 valódi titok | 0 valódi titok (ld. 5.) |
| Terhelés 50–500 VU, 2 adatbázisméret | – | 10 futás, főkönyv mindenhol ép | – (NUI-mérés a 4. pontban) |

A 12.1-es regresszió **minden jelentős függőségfrissítés után** lefutott (Kysely → 337/337 a javítás után; nodemailer → 340/340; Nest 11 → 340/340 + Lua + statikus + 4 böngészős elfogadás; `npm audit fix` → 340/340; kódjavítások → 348/348; végül a 3.9-es javítás és a csomagolási hiba után 349/349).

## 2. CORE 12.1 – új tesztek
* `core121.security.e2e.spec.ts` (9): `TRUST_PROXY` értelmezése; hamis `X-Forwarded-For` nem kerüli meg az IP-korlátot; TOTP-visszajátszás és fiókonkénti MFA-korlát; idegen munkamenet nem bontható; jelszócsere-találgatás korlátja; FiveM-nonce visszajátszás; `BRIDGE_REQUIRE_NONCE`; **DB-kapcsolatkészlet kimerítése 48 párhuzamos kéréssel** (javítás nélkül 30 s elakadás – bizonyítottan elbukik); Kysely 0.28 tranzakció-viselkedés.
* `mail.smtp.spec.ts` (3): nodemailer 10 – valódi SMTP-protokoll helyi tesztszerverrel (kézbesítés, CRLF-fejlécinjekció ellen, elutasító szerver).
* `scripts/security/xss_seed.py` + `xss_crawl.js`: 199 oszlop, 226 nézet tulajdonosként és játékosként.
* Mentés/visszaállítás próbája; a legkisebb jogosultságú szerepkörrel 12.0/10.0/9.0 elfogadás és 100 VU terhelés (0 hiba).

## 3. CORE 13.0 – új tesztek (a specifikáció 9. pontja szerint)

| Követelmény | Teszt | Eredmény |
|---|---|---|
| Jogosulatlan NUI-kérések | `core130.nui` – ismeretlen művelet (`economy.grant`) → `UI_OP_UNKNOWN` + megjelölés; idegen FiveM-munkamenet → 403; karakterválasztás előtt csak 3 művelet | ✅ |
| Manipulált kliensadatok | path traversal / túl hosszú / üres paraméter → `UI_BAD_PARAM`; `characterId`/`character`/`cid` a lekérdezésben és a törzsben felülírva (az eredmény bájtra azonos a saját karakter webes válaszával) | ✅ |
| Hamis egyenlegmódosítás | 4 nem létező „pénzművelet” + hamis `balance` mező → a főkönyv összege és a karakter egyenlege változatlan | ✅ |
| Dupla tárgymozgatás, dupla vásárlás, dupla átutalás | ugyanaz az `actionId` kétszer → 1 naplósor, a második `replayed`, azonos eredmény, a pénz egyszer mozdul; 3 párhuzamos azonos kérés → 1 végrehajtás, zárt főkönyv | ✅ |
| Tárgyátadás | > 5 m → `TARGET_NOT_NEAR`; ≤ 5 m → a közelség rendben; elavult (> 30 s) pozíció → elutasítva; önmagának → `TARGET_SELF` | ✅ |
| Telefonhozzáférés | idegen karakter mobilbankja a NUI-n át nem érhető el (a szerver a saját karaktert használja; B egyenlege változatlan); a telefon válaszában csak NMS-szám, sem `+36`, sem e-mail (böngészős elfogadás 8.) | ✅ |
| IC/OOC elkülönítés | az engedélylistán nincs Connect-, bridge-, fejlesztői, tulajdonosi pénzügyi vagy `auth/*` végpont (a saját „me” kivételével) | ✅ |
| Adminisztrátori jogosultságok | `admin.users/dashboard/fivem` játékosként → elutasítva (a meglévő guard); MDT szolgálat nélkül → elutasítva; a böngészőben az admin panel játékosnak rejtve | ✅ |
| Hibás kapcsolat | előnézet: megszakadt kapcsolat → figyelmeztetés, a kérések `NO_RESPONSE` hibát adnak (hamis siker nincs) | ✅ (böngésző) |
| Újracsatlakozás | előnézet: újracsatlakozás után a figyelmeztetés eltűnik, a HUD frissül; munkamenet vége → a NUI API-munkamenete visszavonva, új kérés 403 `SESSION_ENDED` | ✅ |
| Felület bezárása, fókusz visszaállítása | Escape a telefon, táska, interakció, panelek, HUD-szerkesztő után → `__nuiFocus.on=false`; karakterválasztás után fókusz vissza | ✅ (böngésző) |
| Képernyőfelbontások | 1280×720, 1366×768, 1920×1080, 2560×1440, 3840×2160 – a telefon és a HUD a képernyőn belül | ✅ (böngésző) |
| Felület-teljesítmény | `ui.call` átlag 8 ms (30 egymás utáni); NUI-kéréskorlát (40/5 s → `UI_RATE`); 48 párhuzamos kérés ugyanarra a karakterre < 1 s; böngésző: HUD-renderelés 0,15 ms, panel ≤ 64 ms, 53 olvasási művelet mediánja 14 ms | ✅ |

### 3.1 Böngészős NUI-előnézet (`scripts/acceptance-13.0/accept.js`) – NEM játékteszt
Betöltőképernyő (valódi API-állapot) · bejelentkezés · karakterválasztó a valódi karakterekkel · üres karakterűrlapot a szerver elutasítja · spawn → HUD valódi NFt-egyenleggel · 53 olvasási felületi művelet valódi API ellen (0 szerverhiba; a jogosultság nélküliek elutasítva) · telefon 17/17 alkalmazás JS-hiba nélkül · táska · interakció (ATM) · pozícióhoz kötött művelet → `CSAK_JATEKBAN` · 15/15 szakmai panel · HUD-szerkesztő · jármű-műszerfal (szimulált adat) · kapcsolatmegszakadás/helyreállás · 5 felbontás · teljesítmény · nincs JS-hiba és 5xx. Képernyőképek: a csomag `docs/meresek/nui-elonezet-13.0/` mappája (**böngészős előnézet, nem játékbeli képek**).

### 3.2 Valódi FiveM-kliensben NEM ellenőrzött
Betöltőképernyő a FiveM `loadProgress` eseményeivel · `deferrals.handover` · spawn, modellváltás, előnézet · HUD játékbeli natívjai (sebesség, fordulatszám, sérülés, öv, helynév) · NUI-fókusz a játékban · billentyűkiosztás · interakciós pontok felismerése · tárgyátadás valódi pozícióval · minden `[nemesis-ui]` Lua-kód futása (csak szintaxis-ellenőrzés) · FPS-hatás. Útmutató: `FIVEM_ELFOGADASI_UTMUTATO_13.0.md`.

## 4. Talált és javított hibák a tesztelés során
Ld. `ISMERT_HIBAK_12.1_13.0.md` C) rész – köztük a **DB-kapcsolatkészlet kimerítése** (magas, 12.1-re visszavezetve) és a **hiányzó `assets-hu/data` / `world-hu/data`** csomagolási hiba (11.0 óta; a tiszta git-munkafás teszt mutatta ki).

## 5. Futtatás
```
bash /tmp/up.sh   # vagy: docs/FUGGETLEN_AUDIT_CSOMAG_12.1/FUTTATAS.md
cd apps/api && npx jest --runInBand --forceExit --testPathIgnorePatterns test/sim
python3 assets-hu/tools/validate_fivem.py
cd scripts/fivem/harness && … python3 run_harness.py        # ld. FIVEM_PREVIEW_TESZT.md
PLAYWRIGHT=… CHROME=… OUT=/tmp/acc130 node scripts/acceptance-13.0/accept.js
python3 scripts/security/scan_secrets.py --git ; python3 scripts/security/scan_secrets.py --zip <zip>
```
