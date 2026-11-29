# Követelményenkénti megfelelőségi táblázat – CORE 7.2 és CORE 8.0 (a specifikáció 12 pontja)

> **Állapotok:**
> - **TESTED** – megvalósítva, és automatikus teszt igazolja.
> - **IMPLEMENTED** – megvalósítva, célzott automatikus teszt nélkül.
> - **PARTIAL** – részben kész; a hiányzó rész meg van nevezve.
> - **UNTESTED** – elkészült, de ebben a környezetben nem ellenőrizhető.
> - **BLOCKED_BY_GAME_ADAPTER** – a szerveroldal kész, a játékbeli rész hiteles GTA VI adapter nélkül nem működik.
> - **NOT_MET** – a cél nem teljesült.
>
> **Tesztfájlok:**
> - `C80` = `apps/api/test/core80.e2e.spec.ts` (28 teszt);
> - `C72` = `core72.e2e.spec.ts` (11);
> - `B80` = böngészős elfogadás (`scripts/acceptance-8.0`, 17 lépés);
> - `WK` = WebKit-smoke (21);
> - `LT` = 10 perces terhelési teszt (TELJESITMENY_8.0).

## 1. Alapelvek

| Követelmény | Állapot | Bizonyíték / megjegyzés |
|---|---|---|
| Külön `core-8.0-dev` ág, a korábbi verziók megőrzése | TESTED | Az ág külön; a `core-7.1-dev` és a régebbi ágak érintetlenek |
| A 210 korábbi teszt biztonsági elvárásainak megőrzése | TESTED | 210/210; 3 adaptáció, egyik sem lazít (CORE72_JAVITASI_JELENTES 6.) |
| PostgreSQL, Kysely, NFt-főkönyv, közös Gameplay SDK | TESTED | 11 `police.*` SDK-modul; minden pénzmozgás a főkönyvön |
| Prémium dizájn és térkép változatlan | TESTED | A meglévő komponensekkel készült (B80 képernyőképek, WK); a térképkód nem változott |
| Nincs párhuzamos rendőrségi, karakter- vagy járműnyilvántartás; a 4.0 MDT bővítése | TESTED | 4.0 `institution_members`, `duty_sessions`, `police_cases`, `evidence`, `vehicles`, `fines`; az MDT 2.0 a 4.0 nézetekre épül |
| Csak fiktív mechanika; nincs kitalált GTA VI API vagy modell | IMPLEMENTED | Kódáttekintés; a GTA6_FUGGOSEGEK_8.0 csak eseményformátumokat ír le |
| Fizikai akciót csak a jövőbeli adapter igazol | BLOCKED_BY_GAME_ADAPTER | `physical_verified=false`; 4 új bridge-esemény |
| Mock csak elkülönített tesztkörnyezetben | TESTED | C80 „Mock elkülönítés”, a `UNIT_POSITION` / `SPEED_EVENT` / `PLATE_READ` / `CAMERA_EVENT` éles fiókra elutasítva |
| Nem élesre kész | – | ISMERT_HIBAK_8.0, A-pontok |

## 2. CORE 7.2 javítások

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| Absztrakt fiktív pénzügyi minijátékok | TESTED | C72; felület az Alvilág tisztázási táblázatában |
| Bűnözési akciók az Interaction Engine-ben | TESTED | C72 (`BUNOZES_FIZIKAI`, adapterOnly) |
| Célzott börtönlátogatási teszt | TESTED | C72 (kérés, jóváhagyás, megtartás, MISSED, felfüggesztés) – valódi hibát talált és javított |
| Párhuzamos jutalom- és pénzduplikációs regresszió | TESTED | C72; LT (0 duplikáció) |
| Napi illegális NPC-keret 1,5× referencia nettó bérrel, owner UI-n szerkeszthető, dokumentált viszony a többi kerethez | TESTED | C72 (auto keret, owner módosítás); CORE72_JAVITASI_JELENTES 4. |
| Főkönyvi teljesítmény-eltérés kivizsgálása (friss és meglévő adatbázis, azonos profil, zárak, méret, index, pool, terv) | TESTED | CORE72_JAVITASI_JELENTES 5.; `meresek/kivizsgalas-7.2-*`, `fokonyv-mikrobenchmark-7.2.txt`; integritásvédelem megtartva |

## 3. Szervezet és karrier

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| Kapitányságok, járőr, közlekedés, bűnügy, nyomozók, különleges, belső ellenőrzés, akadémia | TESTED | 10 seed-egység; C80, owner-teszt |
| Konfigurálható rendfokozat, jog, beosztás, képzés, vizsga, előléptetés, fizetés, értékelés, fegyelmi | TESTED | C80 (vizsga, előléptetés négy szem elvével, értékelés, felfüggesztés, owner órabér és jogok) |
| Szolgálat aktiválja a jogokat, azon kívül korlátozott | TESTED | C80, B80 1. és 14. lépés |
| Szolgálati eszköz, jármű, adatbázis csak jogosultnak | TESTED | C80 felszerelés és jármű; adatbázis `NOT_ON_DUTY` / 403 |

## 4. Járőr, diszpécser, rádió

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| Járőregység, azonosító, jármű, terület, státusz, eseményhez rendelés, erősítés, jelentés, műszaknapló | TESTED | C80, 20 lépéses folyamat (kirendelés) |
| Élő diszpécsertérkép | PARTIAL | A 4.0 térkép mutatja a 8.0 egységeket és eseményeket; élő pozíció csak adapterből (BLOCKED_BY_GAME_ADAPTER) |
| A 7.1 bűnözési esemény konfigurálható riasztást ad, elkövető nélkül | TESTED | C80 (kikapcsolás, részletesség, prioritás) |
| Élesben helyadat csak valódi adapterből | TESTED (dev) / UNTESTED (éles) | A szűrés a 8.0 és a 4.0 táblán is megvan; éles környezetben nem futott |
| Rádiócsatornák a Connecten, szerep- és szolgálatfüggő jogokkal | TESTED | C80 rádió, 20. lépés |
| LiveKit csak valódi teszt után | UNTESTED | Nem jelölve működőnek |

## 5. Közlekedésrendészet

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| Igazoltatás, jogosítvány, forgalmi, biztosítás ellenőrzése | TESTED | C80 (5 ellenőrzés, naplózva) |
| Sebesség-esemény, fix és mobil traffipax-nyilvántartás | TESTED (Mock) / BLOCKED_BY_GAME_ADAPTER | C80 |
| ANPR, körözött járművek | TESTED (Mock) / BLOCKED_BY_GAME_ADAPTER | C80 (metagaming-védelem) |
| Bírság, büntetőpont, jogosítvány-felfüggesztés | TESTED | C80 (párhuzamos idempotencia, pont, ponthatárnál automatikus visszavonás) |
| Baleseti jegyzőkönyv | TESTED | C80 |
| Lefoglalás, autómentő, telephely, ellenőrzött kiadás | TESTED | C80 (dupla lefoglalás, nem tulajdonos, biztosítás, párhuzamos kiadás → 1 díj) |
| Fizikai mérés és ANPR csak szimulált adapter-eseményként | TESTED | Csak bridge-eseményből; kliensvégpont nincs rá |

## 6. Rendőri intézkedések állapotgépe

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| Igazoltatás → … → bv. befogadás (13 lépés) | TESTED | C80 állapotgép, 20 lépéses folyamat |
| Jogalap, jog, időbélyeg, résztvevők, indok, auditnapló | TESTED | C80 (append-only napló) |
| Motozás és lefoglalás nem másol tárgyat | TESTED | C80 (összmennyiség változatlan, 5 párhuzamosból 1) |
| Jogellenes fogvatartás és admin-visszaélés megakadályozása | TESTED | C80 (maximum, automatikus szabadulás és IA, OOC vészkioldás auditált IA-val) |
| Fizikai bilincselés és mozgatás csak adapterrel | BLOCKED_BY_GAME_ADAPTER | `physicalPending`, a felületen „adapterre vár” |

## 7. Nyomozás

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| Ügy, nyomozó, gyanúsított, tanú, vallomás | TESTED | 4.0 + C80 (kijelölés, kihallgatási vallomás) |
| Fiktív ujjlenyomat és DNS, virtuális nyom, fotó, kamera, raktár, labor, felügyeleti lánc, idővonal | TESTED | C80 (bio-azonosító, laborösszevetés, lánc, idővonal); a fotó végpont célzott teszt nélkül: IMPLEMENTED |
| Házkutatási és elfogatóparancs, körözés | TESTED | 4.0 + 20 lépéses folyamat (bírói elfogatóparancs) |
| Ügyészi továbbítás, lezárás | TESTED (lezárás) / IMPLEMENTED (továbbítás) | C80 |
| Nincs valódi biometrikus vagy személyes adat | TESTED | Véletlen fiktív azonosítók |
| Nincs automatikus rálátás titkos tagságra, küldetésre, hírnévre | TESTED | C80, B80 8. lépés |
| Bizonyíték törlése vagy módosítása nem maradhat észrevétlen | TESTED | C80 (törlés tiltva, hash-lánc, a hamis láncszemet a verify kimutatja) |

## 8. Kamerák és különleges egység

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| Kamerakatalógus, térképi elhelyezés, jogvédett kezelés | TESTED | C80 (owner telepítés, kamerajog) |
| Testkamera, autókamera, ANPR, bizonyítékhoz rendelés, megőrzés | TESTED (Mock) / BLOCKED_BY_GAME_ADAPTER | C80 |
| Nincs valódi kamera, számítógép-figyelés vagy hamis élő videó | TESTED | Csak metaadat; a név szűrve |
| TEK: jogok, felszerelés, vezetés, incidens, fiktív túsz, tárgyalás, jármű, képzés, jelentés; nincs valós taktika | TESTED | C80 különleges művelet; a jármű a katalógusban, a képzés KULONLEGES |

## 9. Magyar stílusú eszközök

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| NEMESIS-azonosító, magyar név, kategória, jog, licenc- és integrációs állapot | TESTED | 16 eszköz (`NMS-RND-…`), owner-teszt, B80 11. lépés |
| Valódi modellek és textúrák | NOT_IMPLEMENTED (szándékosan későbbre) | Licenc szükséges |

## 10. MDT 2.0

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| A 17 menüpont | TESTED | B80 1–10. lépés, WK |
| Owner: szerkezet, létszám, rang, fizetés, jog, eszköz, jármű, riasztási szabály, statisztika | TESTED | C80 owner, B80 11–12. lépés |
| Belső ellenőrzési modul | TESTED | C80 IA |
| OOC admin nem ad IC-hozzáférést | TESTED | C80, B80 13. lépés |

## 11. Tesztelés

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| A 210 korábbi teszt és új regressziós és biztonsági tesztek | TESTED | 249/249 |
| A 20 lépéses összefüggő RP-sor | TESTED | C80 „Teljes RP-eseménysor” |
| Párhuzamos intézkedés, dupla bírság, dupla lefoglalás, bizonyítékmanipuláció, jogvisszavonás, metagaming, Mock-elkülönítés | TESTED | C80 |
| ≥10 perc, 300 felhasználó vegyes terhelés | TESTED | LT: 2 × 600 mp |
| Nem pénzügyi p95 < 300 ms | **NOT_MET** | 468 ms (7.1-es profil) / 588 ms (rendőrségi profil) |
| Pénzügyi p95 < 1 000 ms | **NOT_MET** | 1 154 ms / 1 052 ms |
| Nincs elveszett tranzakció, pénz- vagy tárgyduplikáció; hibátlan főkönyv | TESTED | LT: mind 0; főkönyv ép |
| Összevetés a 7.1-gyel azonos feltételek mellett | TESTED | TELJESITMENY_8.0 1. pont |

## 12. Átadás

| Követelmény | Állapot |
|---|---|
| `NEMESIS-CoreEngine-8.0-dev.zip` | elkészült |
| CORE 7.2 javítási jelentés | `CORE72_JAVITASI_JELENTES.md` |
| Magyar műszaki dokumentáció | `CORE8.md` |
| Rendőrségi SDK-dokumentáció modulonként | `modulok/nemesis-police-*.md` (11) |
| Migrációs útmutató | `MIGRACIO_8.0.md` |
| Teljesítmény-, biztonsági és tesztjelentés | `TELJESITMENY_8.0.md`, `BIZTONSAGI_JELENTES_8.0.md`, `TESZTJELENTES_8.0.md` |
| Megfelelőségi táblázat | ez a dokumentum |
| Ismert hibák | `ISMERT_HIBAK_8.0.md` |
| Adapterfüggő funkciók | `GTA6_FUGGOSEGEK_8.0.md` |
| Kötelező élesítési feltételek (Docker, LiveKit, ClamAV, push, böngészők, célgépes terhelés, külső audit, GTA VI adapter) | nyitva – ISMERT_HIBAK_8.0 A-pontok |
| A CORE 9.0 nem kezdődött el | igen |
