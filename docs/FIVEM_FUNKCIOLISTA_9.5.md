# CORE 9.5 – Mi játszható, és mi nincs még valódi kliensben ellenőrizve

> **Fontos:** ebben a fejlesztői környezetben az FXServer nem tölthető le (a runtime.fivem.net 403-at ad), és nincs GTA V kliens. **Valódi FiveM-teszt nem futott.** Ami lent „ellenőrizve” jelölést kap, azt az alábbi szinteken ellenőriztük – egyik sem valódi FiveM-teszt:
>
> - **API-teszt:** `test/core95.e2e.spec.ts` – a FiveM-szervert aláírt HTTP-hívások helyettesítik (8/8).
> - **Lua-harness:** `scripts/fivem/harness/run_harness.py` – a VALÓDI szerveroldali Lua-erőforrások futnak (Lua 5.4) csonkolt FiveM-natívokkal, a valódi API ellen, valódi HMAC-kal, két szimulált játékossal (48/48, `docs/meresek/fivem-harness-9.5.txt`).
> - **Fordítás:** minden `.lua` fájl Lua 5.4-gyel lefordul (35 fájl, 0 hiba); a NUI JavaScript szintaktikailag hibátlan.
> - **NUI-előnézet:** a NUI HTML böngészőben renderelve (`docs/screens95/`) – **NEM játékbeli képernyőkép**.

## 1. Funkciólista

| Funkció | Szerveroldali logika (API) | Szerveroldali Lua | Kliens-Lua / NUI | Valódi FiveM-kliensben |
|---|---|---|---|---|
| Csatlakozás, whitelist, tiltás | API-teszt ✓ | harness ✓ | – | **nincs ellenőrizve** |
| Fiókpárosítás (Adaptive Card, egyszer használatos kód) | API-teszt ✓ | harness ✓ | – | **nincs ellenőrizve** |
| Egy fiók – egy munkamenet | API-teszt ✓ | harness ✓ | – | **nincs ellenőrizve** |
| Karakterválasztás, spawn, utolsó pozíció | API-teszt ✓ | harness ✓ | lefordul, előnézet | **nincs ellenőrizve** (spawnmanager, modell) |
| Betöltőképernyő | – | – | előnézet | **nincs ellenőrizve** |
| HUD: valódi készpénz, bank, életjelek | API-teszt ✓ | harness ✓ (= főkönyv) | előnézet | **nincs ellenőrizve** |
| Sebességmérő, üzemanyagkijelző | – | – | előnézet | **nincs ellenőrizve** |
| Telefon: mobilbank, üzenetek, munka, járművek | API-teszt ✓ (bank) | harness ✓ (bank, munka) | előnézet | **nincs ellenőrizve** |
| Bank / ATM: befizetés, felvétel, átutalás | API-teszt ✓ | harness ✓ | lefordul | **nincs ellenőrizve** |
| Bolt, táska, étel/ital | API-teszt ✓ (vásárlás) | – | előnézet | **nincs ellenőrizve** |
| Autóvásárlás, kiadás magyar stílusú rendszámmal, leadás | API-teszt ✓ | harness ✓ | lefordul | **nincs ellenőrizve** (szerveroldali jármű létrehozása) |
| Tankolás (teszt-üzemanyag), szerveroldali fogyasztás | API-teszt ✓ | harness ✓ | lefordul | **nincs ellenőrizve** |
| Taxi: műszak, sárga munkataxi, útvonal, teljesítés, kifizetés | API-teszt ✓ | harness ✓ | lefordul | **nincs ellenőrizve** |
| Kamion: rakodás, szállítás, lerakodás | API-teszt ✓ | – (API-teszt fedi) | lefordul | **nincs ellenőrizve** |
| Fiktív esemény (kódfejtő), riasztás a rendőrnek | API-teszt ✓ | harness ✓ | előnézet | **nincs ellenőrizve** |
| Rendőr: szolgálat, igazoltatás, elfogás, virtuális bírság | API-teszt ✓ | harness ✓ | lefordul | **nincs ellenőrizve** |
| Kilépés, újracsatlakozás, perzisztencia | API-teszt ✓ | harness ✓ | – | **nincs ellenőrizve** |
| Webes egyenleg = játékbeli egyenleg | API-teszt ✓ | harness ✓ | – | **nincs ellenőrizve** |

## 2. Amit TE kell lefuttatni egy valódi FiveM-kliensben (elfogadási teszt)

Előfeltétel: a [`FIVEM_TELEPITES_HU.md`](FIVEM_TELEPITES_HU.md) szerinti telepítés, 2 tesztfiók (A: sofőr + „rabló”, B: rendőr), két gép vagy két FiveM-példány.
Minden lépésnél jegyezd fel: OK / HIBA + a szerverkonzol `[NEMESIS]` sorai + `GET /api/owner/fivem/overview`.

| # | Lépés | Elvárt eredmény |
|---|---|---|
| 1 | `connect 127.0.0.1:30120` | Megjelenik a párosító ablak (első alkalommal) |
| 2 | Weben kód kérése, beírás | Továbblép; rossz kódra hibaüzenet; ugyanaz a kód másodszor nem jó |
| 3 | Karakterválasztás | A saját karaktereid; idegen nem látszik |
| 4 | Spawn | Légió tér (első alkalommal), a karakter látható, irányítható |
| 5 | HUD | Készpénz és bank = a weben látott összeg; életjelek |
| 6 | F1 telefon | Bank app: egyenleg, tételek; Munka app: fuvarok |
| 7 | Bank: ATM-nél felvétel 5000 | A HUD és a web is változik, egyszer |
| 8 | Autóház: autóvásárlás, kiadás | Levonás a katalógusáron; a jármű rendszáma „ABCD-123” formájú |
| 9 | Benzinkút: tankolás | Fizetés, a szint nő; vezetés közben csökken; 0-nál leáll a motor |
| 10 | Taxi vagy kamion: műszak, fuvar, célpontok | Útvonal-jelölés; túl gyors leadás elutasítva; teljesítés után üzenet |
| 11 | NFt-kifizetés | A cég megkapja a díjat; a cégvezető a weben bérfizetést indít → a sofőr bankja nő |
| 12 | Webes egyenleg | Egyezik a játékbeli HUD-dal |
| 13 | Két játékos: fiktív esemény + rendőr | Riasztás a rendőrnek; `/igazoltat` 6 m-en belül; `/elfog`; `/birsag` (NKRESZ-1, 15 000–60 000) |
| 14 | Kilépés, újracsatlakozás | Kód nélkül be; ugyanott jelensz meg |
| 15 | Perzisztencia | Pénz, jármű, tárgy, pozíció megmaradt |

**Külön tesztek:**

| Teszt | Hogyan | Elvárt |
|---|---|---|
| Szakadás | Fuvar közben húzd ki a hálózatot / zárd be a FiveM-et | A munkamenet lezárul, a jármű törlődik; újracsatlakozás után a feladat folytatható vagy lejár |
| Ismételt esemény | Nyomd meg sokszor gyorsan az [E]-t a célpontnál | Egyszeri teljesítés, egyszeri kifizetés; 12 kérés / 3 mp felett RATE_LIMIT |
| Dupla jutalom | Ugyanazt a fuvart próbáld kétszer leadni | A második „replayed”, nincs második kifizetés |
| Jogosulatlan kérés | Egy kliens-oldali menüből (pl. executor nélkül, F8 konzolból) küldj `TriggerServerEvent('nemesis-taxi:progress','FEL-…')` idegen feladatra | `NOT_ASSIGNEE`, jelzés az `overview` → flags között |
| Párhuzamos belépés | Ugyanazzal a fiókkal két kliens | A második elutasítva |
| Kalibrálás | Minden ponton `/nmpos` | Ha egy pont nem érhető el, a koordinátát javítsd a katalógusban |

Az eredményt kérlek küldd vissza (konzolnapló + overview JSON) – ezek alapján jelölhetjük a funkciókat valódi kliensben ellenőrzöttnek.
