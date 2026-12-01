# Tesztjelentés – CORE 9.5 FiveM PREVIEW (és 9.1 stabilizálás)

> **A Mock / szimulált tesztek egyike sem valódi FiveM-teszt.** Valódi FXServer és GTA V kliens itt nem futtatható; a valódi elfogadási tesztet a tulajdonos végzi ([`FIVEM_FUNKCIOLISTA_9.5.md`](FIVEM_FUNKCIOLISTA_9.5.md) 2. fejezet).

## 1. Automatizált tesztek (valódi PostgreSQL + Redis + HTTP)
| Csomag | Eredmény |
|---|---|
| Teljes e2e + unit (`npx jest --runInBand`) | **302 / 302 átment** (a korábbi 292 + 8 FiveM-adapter + 2 CORE 9.1) |
| `test/core95.e2e.spec.ts` – FiveM-adapter, API-szinten (NEM valódi FiveM) | 8/8: védőkorlátok (kikapcsolt / jelöletlen DB / FIVEM_DEV / általános bridge tiltva / hamis aláírás / idegen kliens), párosítás (whitelist, zár, egyszeri és lejáró kód, hash-tárolás, probe), munkamenet (egyetlen aktív, idegen karakter, teleport-jelzés, perzisztencia, elévülés), bank (helyszín, idempotencia, pénzkínálat), autó + tankolás (katalógusár, idegen jármű, szerveroldali fogyasztás, fizetett tankolás, teli tank), taxi és kamion (rossz hely, túl gyors, munkajármű nélkül, egyszeri kifizetés, nem saját feladat), fiktív esemény + rendőrség két játékossal (fejtörő megoldás nélkül, menekülési távolság, igazoltatás/elfogás/bírság csak közelről, nem rendőr, idegen szerver, letiltott kliens) |
| `test/core91.e2e.spec.ts` | 2/2: gyári munka teljes útvonala; párhuzamos idempotencia-audit |

## 2. FiveM-szerverkód harness (`scripts/fivem/harness`, NEM valódi FiveM)
A valódi szerveroldali Lua-erőforrások (bridge + 9 funkcióerőforrás) futnak Lua 5.4-ben, csonkolt FiveM-natívokkal, a valódi API ellen (FiveM-tesztadatbázis), valódi HMAC-kal és HTTP-vel, két szimulált játékossal: **48 / 48 ellenőrzés sikeres** (`docs/meresek/fivem-harness-9.5.txt`, `.json`).

## 3. Statikus ellenőrzés
- Lua 5.4 fordítás: 35 fájl, 0 hiba. Tiszta Lua SHA-256/HMAC: egyezik a Python `hashlib`/`hmac` eredményével (több hossz, ékezetes törzs).
- NUI JavaScript és a webes `index.html` szkriptjei: szintaktikailag hibátlanok.
- TypeScript: `tsc --noEmit` hibátlan.

## 4. NUI-előnézet (böngésző, NEM játékbeli képernyőkép)
`docs/screens95/01–05`: betöltőképernyő, HUD (egyenleg és életjel a FiveM-tesztadatbázisból), karakterválasztó, bolt (valódi katalógus) + telefon, kódfejtő. Minden képen piros „BÖNGÉSZŐS NUI-ELŐNÉZET” felirat. Játékbeli képernyőkép nincs, mert valódi kliens nem futott.

## 5. Gazdasági szimuláció és mérés
- 4 × 10 napos szimuláció (alap, javasolt, javasolt 6% lebukással, takarékos), mindegyikben: főkönyv rendben, összeg 0, fedezetlen kibocsátás 0 – [`GAZDASAGI_SZIMULACIO_9.5.md`](GAZDASAGI_SZIMULACIO_9.5.md).
- Főkönyvi mikrobenchmark előtte/utána – [`CORE91_JAVITASI_JELENTES.md`](CORE91_JAVITASI_JELENTES.md). A 300 VU-s terhelési teszt ebben a körben nem futott újra.

## 6. Nem tesztelt
Valódi FXServer, OneSync, GTA V kliens, kliensoldali Lua, NUI a játékban, hálózati szakadás valódi kliensnél, több mint két játékos, Docker, célgépes terhelés.
