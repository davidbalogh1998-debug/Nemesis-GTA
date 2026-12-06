# Biztonsági jelentés – CORE 12.0 (belső önellenőrzés, NEM külső audit)

> Ez a fejlesztő saját ellenőrzése. Külső biztonsági audit nem történt – nyitott feladat.

## 1. Új támadási felületek és védelmük

| Felület | Kockázat | Védelem | Teszt |
|---|---|---|---|
| `GET /api/world/files/:id/:file` (nyilvános) | útvonal-bejárás, tetszőleges fájl olvasása, letiltott eszköz kiszolgálása, SVG-ben futó szkript | szigorú regex az azonosítóra és a fájlnévre (csak `.png`/`.svg`); a fájlnak szerepelnie kell az eszköz **nyilvántartott** fájllistájában; letiltott eszköz → 404; `X-Content-Type-Options: nosniff`; SVG-re `Content-Security-Policy: default-src 'none'` (a böngésző nem futtat benne szkriptet); a fájlokat a projekt generálja – felhasználói grafika-feltöltés **nincs** | `core120.e2e` – hiányzó fájl / letiltott eszköz |
| Owner világszerkesztő (`/api/owner/world/*`) | jogosulatlan térképszerkesztés, publikálás | `world.edit` (SUPER_ADMIN), `world.moderate` (ADMIN+), `world.publish` (csak OWNER); minden módosítás kötelező indoklással a `world_change_log`-ba; a szerkesztés csak vázlat, a játékba csak publikált verzió kerül | `core120.e2e` – jogosulatlan szerkesztés |
| Import (`/api/owner/world/import`) | túlméretes kérés (DoS), hibás/rosszindulatú adat | csak ezen az útvonalon 8 MB-os törzslimit (máshol változatlan); teljes validáció (azonosító-formátum, duplikált kód, koordináta-tartomány, címformátum, hamis GTA VI azonosító) – hiba esetén semmi nem íródik; próbafuttatás (`dryRun`) | `core120.e2e` – import/export |
| Platformleképezés | kitalált GTA VI azonosító; nem létező FiveM-katalóguspont | GTA6 platformra adatbázis-kényszer (`gta6_blocked`) és API-hiba (`NO_FAKE_GTA6_ID`); a katalóguspontnak léteznie kell (`BAD_ADAPTER_MAPPING`); „ellenőrzött” jelölés csak mérési leírással (`VERIFY_NOTE_REQUIRED`) | `core120.e2e` – hibás adapter-leképezés |
| Épülethasználat (`POST /api/world/buildings/:code/use`, FiveM `hu.world.use`) | jogosulatlan belépés személyzeti területre, nyitvatartáson kívüli használat, távoli „teleport-interakció” | szerveroldali ellenőrzés: szolgálat, minimális rang, céges tagság, munkaszerződés, nyitvatartás (Europe/Budapest); FiveM-en a szerver a játékos pozíciójából ≤ 8 m távolságot követel (`TOO_FAR`); minden használat naplózva (`world.building_use`) | `core120.e2e` – jogosulatlan épülethasználat; Lua harness |
| Hirdetés (`POST /api/world/ads`) | dupla díjlevonás, ingyenes megjelenés, átfedő kampányok, lejárt hirdetés megjelenítése | kötelező idempotencia-kulcs + tranzakciós zár; a díj egyetlen főkönyvi tétel (`AD_FEE`, egyedi `fee_entry_id`); átfedés-tilalom adatbázis-kizárási kényszerrel (`ad_no_overlap`, btree_gist) – versenyhelyzetben is; visszatérítés egyszer (`refund_entry_id` egyedi, kulcs `ad-refund:<id>`); lejárt kampány nem jelenik meg és nem hagyható jóvá (`AD_EXPIRED`); csak engedélyezett `AD_GRAPHIC` eszköz | `core120.e2e` – duplikált reklámdíj, lejárt hirdetés |
| Cégarculat-kérelem | sértő/megtévesztő név, valós márka | moderáció kötelező (`BEKULDVE` → jóváhagyás/elutasítás indoklással); színformátum- és hosszellenőrzés | `core120.e2e` – arculat-moderáció |

## 2. Pénzügyi integritás

- Minden új pénzmozgás (reklámdíj, visszatérítés) a meglévő főkönyvön (`ledger_post`) megy: kettős könyvvitel, hash-lánc, idempotencia. Párhuzamos pénzrendszer nincs.
- **Fejlesztői pénz éles DB-ben:** `dev_only_entries` (nem törölhető jelölés) + éles indulási őr (`DEV_MONEY_IN_PRODUCTION`) + éles módban tiltott fejlesztői szövegezésű kibocsátás (`DEV_MINT_FORBIDDEN`). Lásd `CORE111_JAVITASI_JELENTES.md` 3.
- A terheléses mérésekben: elveszett tranzakció 0, duplikált tétel 0, főkönyv-ellenőrzés `ok` – lásd `TELJESITMENY_12.0.md`.

## 3. Bemenetek a weben

A `world.js` minden szerverről jövő szöveget `esc()`-pel escape-el; a színek csak `#RRGGBB` formában kerülnek a stílusba (szerveroldali ellenőrzés). Kép csak a saját `/api/world/files` végpontról töltődik.

## 4. FiveM

- A kliens nem dönt: minden interakció a szerveren (bridge-aláírással) megy az API-hoz, a jogosultságot és a távolságot az API ellenőrzi.
- A demó-erőforrás csak `nemesis_env=development` + `nemesis_hu_demo=true` mellett indul (statikusan ellenőrizve).
- A statikus ellenőrző kiszűri a GTA VI- és valódi pénzes szövegeket a világ-erőforrásokból.

## 5. Ismert korlátok

- Külső audit, behatolásteszt nem volt.
- A nyilvános fájlvégpont felsorolható azonosítókkal (a katalógus nyilvános tartalom – szándékos).
- Valódi FiveM-kliensben a távolság-ellenőrzés és a jogosultság-kezelés nincs kipróbálva (csak Mock harness).
- **Függőségek (`npm audit --omit=dev`, 2026-12-06): 14 sebezhetőség (8 magas, 6 közepes).** Közvetlen: `@nestjs/*` (core, common, platform-express, schedule, swagger), `kysely`, `nodemailer`; tranzitív: `body-parser`, `multer`, `js-yaml`, `lodash`, `qs`, `file-type`, `uuid`. A javítások többsége **főverzió-váltás** (NestJS 12, Kysely 0.29, nodemailer 10), ezért ebben a kiadásban nem frissítettünk (a 12.0 elve: a PostgreSQL + Kysely alap megtartása, regresszió nélkül). **Élesítés előtt kötelező:** a frissítés külön ágon, a teljes tesztkészlettel; addig a rendszer nem élesíthető.
